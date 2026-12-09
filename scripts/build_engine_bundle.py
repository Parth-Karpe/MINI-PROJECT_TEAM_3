"""Assemble the Python engine into build/engine/ for `vercel deploy`.

The engine is a separate Vercel project (smart-campus-engine) deployed from
this folder with the Vercel CLI, not from GitHub: a GitHub build of this repo
produces the Next.js site because the root vercel.json selects Next.js.

    python scripts/build_engine_bundle.py
    cd build/engine
    vercel link --project smart-campus-engine --scope <team> --yes
    vercel deploy --scope <team>              # preview first
    vercel deploy --prod --scope <team>       # then production

See DEPLOYMENT.md ("Deploying the Python engine") for the full steps.
"""
from pathlib import Path
import shutil

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "build" / "engine"


def main() -> None:
    # Keep the Vercel link (.vercel/) between runs; replace everything else.
    if OUT.exists():
        for item in OUT.iterdir():
            if item.name == ".vercel":
                continue
            shutil.rmtree(item) if item.is_dir() else item.unlink()
    OUT.mkdir(parents=True, exist_ok=True)

    for item in (ROOT / "deploy" / "engine").iterdir():  # app.py, vercel.json, ...
        shutil.copy2(item, OUT / item.name)
    shutil.copy2(ROOT / "requirements.txt", OUT / "requirements.txt")

    (OUT / "api").mkdir()
    for name in ("campus.py", "main.py", "review.py"):
        shutil.copy2(ROOT / "api" / name, OUT / "api" / name)
    shutil.copytree(ROOT / "src" / "algorithm_engine", OUT / "src" / "algorithm_engine",
                    ignore=shutil.ignore_patterns("__pycache__", "*.pyc"))

    files = sorted(p.relative_to(OUT).as_posix() for p in OUT.rglob("*")
                   if p.is_file() and ".vercel" not in p.parts)
    print(f"Engine bundle ready in {OUT} ({len(files)} files)")


if __name__ == "__main__":
    main()
