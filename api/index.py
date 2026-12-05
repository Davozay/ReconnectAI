"""Vercel serverless entrypoint for the ReConnect AI FastAPI backend.

Vercel's Python runtime treats the module-level ``app`` as an ASGI app,
so no adapter (e.g. Mangum) is needed. The FastAPI application itself
lives in ``backend/``; this file only puts it on the import path.
``vercel.json`` ships ``backend/**`` with the function via ``includeFiles``
and routes ``/api/*`` + ``/health`` here.
"""

import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent / "backend"
sys.path.insert(0, str(BACKEND_DIR))

from main import app  # noqa: E402  (import must come after sys.path setup)

__all__ = ["app"]
