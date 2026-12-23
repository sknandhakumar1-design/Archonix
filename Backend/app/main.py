import logging
import shutil

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.core.config import settings
from app.routers import analyze

logging.basicConfig(
    level=getattr(logging, settings.LOG_LEVEL.upper(), logging.INFO),
    format="%(asctime)s | %(levelname)s | %(name)s | %(message)s",
)
logger = logging.getLogger(__name__)

app = FastAPI(
    title="Archonix API",
    description="AI-powered software intelligence platform that analyzes GitHub repositories, maps dependencies, visualizes architecture and generates actionable engineering insights.",
    version=settings.VERSION,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.ALLOWED_ORIGINS,
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Content-Type", "Accept", "Authorization"],
)


@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    logger.exception("Unhandled exception on %s %s", request.method, request.url.path)
    return JSONResponse(
        status_code=500,
        content={"detail": "An internal server error occurred."},
    )


app.include_router(analyze.router)


@app.get("/")
async def root():
    return {
        "message": "Welcome to Archonix API — Understand. Visualize. Architect.",
        "version": settings.VERSION,
    }


@app.get("/health")
async def health_check():
    provider = settings.active_ai_provider
    return {
        "status": "healthy",
        "service": "Archonix API",
        "version": settings.VERSION,
        "ai_provider": provider,
        "ai_configured": provider != "fallback",
        "git_available": shutil.which("git") is not None,
    }
