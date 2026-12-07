import logging
import os
from fastapi import FastAPI, APIRouter
from starlette.middleware.cors import CORSMiddleware
from core import client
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

app.add_middleware(
    CORSMiddleware,
    allow_credentials=False,
    allow_origins=os.environ.get("CORS_ORIGINS", "*").split(","),
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
async def startup():
    missing = [name for name in ("SUPABASE_URL", "SUPABASE_SECRET_KEY", "JWT_SECRET") if not os.environ.get(name)]
    if missing:
        raise RuntimeError("Environment backend belum lengkap: " + ", ".join(missing))
    await seed_all()
    logger.info("Supabase database and storage configured")


@app.on_event("shutdown")
async def shutdown():
    await client.aclose()
