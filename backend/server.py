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
    await seed_all()
    try:
        catalog.init_storage()
        logger.info("Storage initialized")
    except Exception as e:
        logger.error(f"Storage init failed: {e}")


@app.on_event("shutdown")
async def shutdown():
    client.close()
