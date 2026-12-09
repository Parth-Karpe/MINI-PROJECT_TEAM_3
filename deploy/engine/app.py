"""Vercel entry point for the persistent campus workflow."""
import os
import sys
from pathlib import Path

from fastapi import Depends, FastAPI, Header, HTTPException

sys.path.insert(0, str(Path(__file__).resolve().parent / "src"))
from api.campus import router as campus_router, trusted_gateway
from api.review import router as review_router

app = FastAPI(title="Smart Campus API", docs_url=None, redoc_url=None, openapi_url=None)
app.include_router(campus_router)

def require_gateway(x_review_key: str = Header(default=""), x_engine_api_key: str = Header(default="")):
    if not trusted_gateway(x_review_key or x_engine_api_key):
        raise HTTPException(403, "Trusted web gateway required")

app.include_router(review_router, dependencies=[Depends(require_gateway)])

@app.get("/health")
def health():
    return {"status": "ok"}

@app.get("/ready", dependencies=[Depends(require_gateway)])
def ready():
    url = os.environ.get("CAMPUS_DATABASE_URL")
    if not url:
        raise HTTPException(503, "Database not configured")
    try:
        from psycopg import connect
        with connect(url, connect_timeout=5, prepare_threshold=None) as db:
            db.execute("select id from smart_campus_private.workflow_state limit 1")
    except Exception as error:
        message = str(error).lower()
        sqlstate = getattr(error, "sqlstate", None)
        if isinstance(error, ImportError):
            detail = "PostgreSQL driver unavailable"
        elif sqlstate in ("42P01", "3F000"):
            detail = "Workflow storage schema or table is missing"
        elif sqlstate == "42501":
            detail = "Database account cannot read the workflow storage table"
        elif "password authentication failed" in message or "tenant or user not found" in message or "authentication failed" in message:
            detail = "Supabase rejected the database username, password, or pooler project"
        elif "timeout" in message or "timed out" in message:
            detail = "Timed out connecting to Supabase"
        elif "could not translate host" in message or "name resolution" in message:
            detail = "Could not resolve the Supabase pooler host"
        elif "invalid" in message and ("uri" in message or "connection" in message or "percent" in message):
            detail = "Invalid PostgreSQL connection string"
        else:
            detail = "Workflow database unavailable"
        raise HTTPException(503, detail) from None
    return {"status": "ready"}
