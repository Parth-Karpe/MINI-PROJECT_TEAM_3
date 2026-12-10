"""Start the workflow engine on a throwaway SQLite file for end-to-end tests.

Usage: CAMPUS_GATEWAY_SECRET=test python scripts/run_test_engine.py PORT STATE_DIR

STATE_DIR must be an empty scratch folder. The engine never touches Supabase here
(CAMPUS_DATABASE_URL must be unset) or the developer's data/local-publication state.
"""
import os
import sys
from pathlib import Path

root = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(root), str(root / "src")]

if os.environ.get("CAMPUS_DATABASE_URL"):
    sys.exit("Refusing to start: unset CAMPUS_DATABASE_URL so tests cannot reach a real database.")
if not os.environ.get("CAMPUS_GATEWAY_SECRET"):
    sys.exit("Set CAMPUS_GATEWAY_SECRET to the secret the test sends.")

import uvicorn
from fastapi import FastAPI
import api.campus as campus

port, state_dir = int(sys.argv[1]), Path(sys.argv[2]).resolve()
if state_dir == campus.directory.resolve():
    sys.exit("Use a scratch folder, not data/local-publication.")
state_dir.mkdir(parents=True, exist_ok=True)
campus.directory = state_dir

app = FastAPI()
app.include_router(campus.router)
uvicorn.run(app, host="127.0.0.1", port=port, log_level="warning")
