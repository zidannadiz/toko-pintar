import json
from typing import Literal
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File
from fastapi.responses import Response
from pydantic import BaseModel, Field
from core import db, now_iso, audit, get_settings, date_range, any_user, manager, admin_only

router = APIRouter()
BACKUP_COLLECTIONS = ["users", "products", "categories", "transactions", "transaction_items", "payments",
                      "stock_movements", "customers", "suppliers", "purchases", "purchase_items", "expenses",
                      "cash_shifts", "returns", "audit_logs", "settings", "counters", "files"]


class SettingsIn(BaseModel):
    store_name: str = Field(min_length=2, max_length=100)
    address: str = Field("", max_length=300)
    phone: str = Field("", max_length=40)
    receipt_footer: str = Field("", max_length=200)
    tax_enabled: bool
    tax_rate: float = Field(ge=0, le=100)
    kasir_can_discount: bool
    max_discount_percent: float = Field(ge=0, le=100)
    paper_width: Literal["58", "80"]
    auto_print: bool
    session_hours: int = Field(ge=1, le=72)
    min_password_length: int = Field(ge=6, le=32)
    expiry_warning_days: int = Field(30, ge=1, le=365)


@router.get("/settings")
async def read_settings(user: dict = Depends(any_user)):
    return await get_settings()


@router.put("/settings")
async def update_settings(body: SettingsIn, user: dict = Depends(manager)):
    await db.settings.update_one({"key": "store"}, {"$set": {**body.model_dump(), "key": "store"}}, upsert=True)
    await audit(user, "ubah", "pengaturan", "store", "Memperbarui pengaturan toko")
    return await get_settings()


@router.get("/audit-logs")
async def audit_logs(start: str = "", end: str = "", q: str = "", user: dict = Depends(manager)):
    query = {}
    rng = date_range(start or None, end or None)
    if rng:
        query["created_at"] = rng
    if q:
        query["$or"] = [{f: {"$regex": q, "$options": "i"}} for f in ("user_name", "action", "entity", "detail")]
    return await db.audit_logs.find(query, {"_id": 0}).sort("created_at", -1).to_list(1000)


@router.get("/backup")
async def backup(user: dict = Depends(manager)):
    data = {"app": "tokopos", "version": 1, "created_at": now_iso(), "collections": {}}
    for c in BACKUP_COLLECTIONS:
        data["collections"][c] = await db[c].find({}, {"_id": 0}).to_list(None)
    await audit(user, "backup", "sistem", "", "Mengunduh backup data")
    return Response(json.dumps(data, default=str), media_type="application/json",
                    headers={"Content-Disposition": f"attachment; filename=backup-tokopos-{now_iso()[:10]}.json"})


@router.post("/restore")
async def restore(file: UploadFile = File(...), user: dict = Depends(admin_only)):
    try:
        data = json.loads(await file.read())
    except Exception:
        raise HTTPException(400, "File backup tidak valid (harus JSON)")
    cols = data.get("collections") if isinstance(data, dict) else None
    if data.get("app") != "tokopos" or not isinstance(cols, dict):
        raise HTTPException(400, "File ini bukan backup TokoPOS")
    if not any(u.get("role") == "admin" and u.get("active", True) for u in cols.get("users", [])):
        raise HTTPException(400, "Backup tidak berisi akun admin aktif, pemulihan dibatalkan")
    for c in BACKUP_COLLECTIONS:
        docs = cols.get(c)
        if not isinstance(docs, list):
            continue
        await db[c].delete_many({})
        if docs:
            await db[c].insert_many(docs)
    await audit(user, "restore", "sistem", "", f"Memulihkan data dari backup {data.get('created_at', '')}")
    return {"ok": True}
