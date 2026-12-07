import logging
import os
import asyncio
from fastapi import FastAPI, APIRouter
from starlette.responses import Response
from core import client, get_env, reset_request_env, set_request_env
from seed import seed_all
from routes import auth, catalog, sales, inventory, partners, purchasing, cash, reports, system

logging.basicConfig(level=logging.INFO, format="%(asctime)s - %(name)s - %(levelname)s - %(message)s")
logger = logging.getLogger(__name__)

app = FastAPI(title="TokoPOS API")
api = APIRouter(prefix="/api")


@api.get("/")
async def root():
    return {"message": "TokoPOS API berjalan"}


@api.get("/health")
async def health():
    return {"status": "ok", "database": "Supabase"}


for r in (auth, catalog, sales, inventory, partners, purchasing, cash, reports, system):
    api.include_router(r.router)
app.include_router(api)

_worker_seeded = False
_seed_lock = asyncio.Lock()


@app.middleware("http")
async def worker_bindings(request, call_next):
    """Expose Worker secrets to the existing request handlers safely per request."""
    global _worker_seeded
    env = request.scope.get("env")
    token = set_request_env(env) if env is not None else None
    try:
        if env is not None and not _worker_seeded:
            async with _seed_lock:
                if not _worker_seeded:
                    await seed_all()
                    _worker_seeded = True
        origin = request.headers.get("origin", "")
        allowed_origins = [value.strip() for value in get_env("CORS_ORIGINS", "http://localhost:3000").split(",") if value.strip()]
        allowed = origin in allowed_origins
        if request.method == "OPTIONS" and request.headers.get("access-control-request-method"):
            response = Response(status_code=204)
        else:
            response = await call_next(request)
        if allowed:
            response.headers["Access-Control-Allow-Origin"] = origin
            response.headers["Access-Control-Allow-Methods"] = "GET, POST, PUT, PATCH, DELETE, OPTIONS"
            response.headers["Access-Control-Allow-Headers"] = "Authorization, Content-Type"
            response.headers["Vary"] = "Origin"
        return response
    finally:
        if token is not None:
            reset_request_env(token)


@app.on_event("startup")
async def startup():
    missing = [name for name in ("SUPABASE_URL", "SUPABASE_SECRET_KEY", "JWT_SECRET") if not os.environ.get(name)]
    if missing:
        # Cloudflare Worker secrets are request bindings, not process environment variables.
        # They are validated and the initial settings/admin are seeded on the first request.
        return
    await seed_all()
    logger.info("Supabase database and storage configured")


@app.on_event("shutdown")
async def shutdown():
    await client.aclose()
