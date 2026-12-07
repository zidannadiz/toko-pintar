import re
from datetime import datetime
from typing import List, Optional
from core import _WORKERS_RUNTIME, get_env
if _WORKERS_RUNTIME:
    from pyodide.ffi import to_js
    from js import Object, Uint8Array, fetch
else:
    import asyncio
    import requests
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Response
from pydantic import BaseModel, Field
from core import db, new_id, now_iso, audit, add_movement, any_user, manager

router = APIRouter()

ALLOWED_IMG = {"image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif"}


def init_storage(force: bool = False):
    key = get_env("SUPABASE_SECRET_KEY")
    if not get_env("SUPABASE_URL").startswith("https://") or not key:
        raise RuntimeError("Supabase Storage belum dikonfigurasi")
    return key


def storage_headers(key: str, content_type: str = ""):
    headers = {"apikey": key}
    if not key.startswith("sb_secret_"):
        headers["Authorization"] = f"Bearer {key}"
    if content_type:
        headers["Content-Type"] = content_type
    return headers


async def put_object(path: str, data: bytes, ctype: str) -> dict:
    from urllib.parse import quote
    key = init_storage()
    url = f"{get_env('SUPABASE_URL').rstrip('/')}/storage/v1/object/product-images/{quote(path, safe='/')}"
    headers = {**storage_headers(key, ctype), "x-upsert": "true"}
    if _WORKERS_RUNTIME:
        response = await fetch(url, to_js({
            "method": "POST", "headers": to_js(headers, dict_converter=Object.fromEntries), "body": to_js(data)
        }, dict_converter=Object.fromEntries))
        if int(response.status) >= 400:
            raise RuntimeError(f"Supabase Storage upload failed: {int(response.status)}")
    else:
        response = await asyncio.to_thread(requests.post, url, headers=headers, data=data, timeout=120)
        response.raise_for_status()
    return {"path": path}


async def get_object(path: str):
    from urllib.parse import quote
    key = init_storage()
    url = f"{get_env('SUPABASE_URL').rstrip('/')}/storage/v1/object/authenticated/product-images/{quote(path, safe='/')}"
    if _WORKERS_RUNTIME:
        response = await fetch(url, to_js({
            "method": "GET", "headers": to_js(storage_headers(key), dict_converter=Object.fromEntries)
        }, dict_converter=Object.fromEntries))
        if int(response.status) >= 400:
            raise RuntimeError(f"Supabase Storage download failed: {int(response.status)}")
        body = Uint8Array.new(await response.arrayBuffer()).to_bytes()
        return bytes(body), str(response.headers.get("content-type") or "application/octet-stream")
    response = await asyncio.to_thread(requests.get, url, headers=storage_headers(key), timeout=60)
    response.raise_for_status()
    return response.content, response.headers.get("Content-Type", "application/octet-stream")


class CategoryIn(BaseModel):
    name: str = Field(min_length=2, max_length=60)
    store_type: str = Field("umum", pattern="^(bangunan|pertanian|umum)$")
    description: str = ""


class TierIn(BaseModel):
    min_qty: float = Field(gt=1)
    price: float = Field(ge=0)


class ProductIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    sku: str = Field(min_length=1, max_length=40)
    barcode: str = ""
    category_id: Optional[str] = None
    unit: str = Field(min_length=1, max_length=20)
    buy_price: float = Field(ge=0)
    sell_price: float = Field(ge=0)
    stock: float = Field(0, ge=0)
    min_stock: float = Field(0, ge=0)
    image_path: str = ""
    active: bool = True
    expiry_date: Optional[str] = None
    wholesale_tiers: List[TierIn] = []


@router.get("/categories")
async def list_categories(user: dict = Depends(any_user)):
    cats = await db.categories.find({}, {"_id": 0}).sort("name", 1).to_list(500)
    for c in cats:
        c["product_count"] = await db.products.count_documents({"category_id": c["id"], "deleted": {"$ne": True}})
    return cats


@router.post("/categories")
async def create_category(body: CategoryIn, user: dict = Depends(manager)):
    if await db.categories.find_one({"name": {"$regex": f"^{re.escape(body.name.strip())}$", "$options": "i"}}):
        raise HTTPException(400, "Nama kategori sudah ada")
    doc = {"id": new_id(), **body.model_dump(), "name": body.name.strip(), "created_at": now_iso()}
    await db.categories.insert_one(doc)
    await audit(user, "tambah", "kategori", doc["id"], doc["name"])
    doc.pop("_id", None)
    return doc


@router.put("/categories/{cid}")
async def update_category(cid: str, body: CategoryIn, user: dict = Depends(manager)):
    res = await db.categories.update_one({"id": cid}, {"$set": {**body.model_dump(), "name": body.name.strip()}})
    if not res.matched_count:
        raise HTTPException(404, "Kategori tidak ditemukan")
    await db.products.update_many({"category_id": cid}, {"$set": {"category_name": body.name.strip()}})
    await audit(user, "ubah", "kategori", cid, body.name)
    return await db.categories.find_one({"id": cid}, {"_id": 0})


@router.delete("/categories/{cid}")
async def delete_category(cid: str, user: dict = Depends(manager)):
    if await db.products.count_documents({"category_id": cid, "deleted": {"$ne": True}}):
        raise HTTPException(400, "Kategori masih dipakai produk. Pindahkan produk terlebih dahulu.")
    res = await db.categories.delete_one({"id": cid})
    if not res.deleted_count:
        raise HTTPException(404, "Kategori tidak ditemukan")
    await audit(user, "hapus", "kategori", cid)
    return {"ok": True}


@router.get("/products")
async def list_products(q: str = "", category_id: str = "", active_only: bool = False, low_stock: bool = False,
                        user: dict = Depends(any_user)):
    query = {"deleted": {"$ne": True}}
    if q:
        query["$or"] = [{f: {"$regex": q, "$options": "i"}} for f in ("name", "sku", "barcode")]
    if category_id:
        query["category_id"] = category_id
    if active_only:
        query["active"] = True
    if low_stock:
        query["$expr"] = {"$lte": ["$stock", "$min_stock"]}
    return await db.products.find(query, {"_id": 0}).sort("name", 1).to_list(5000)


@router.get("/products/lookup/{code}")
async def lookup_product(code: str, user: dict = Depends(any_user)):
    p = await db.products.find_one({"deleted": {"$ne": True}, "$or": [{"barcode": code}, {"sku": code}]}, {"_id": 0})
    if not p:
        raise HTTPException(404, f"Produk dengan kode {code} tidak ditemukan")
    return p


async def validate_product(body: ProductIn, pid: Optional[str] = None) -> dict:
    if body.sell_price < body.buy_price:
        raise HTTPException(400, "Harga jual tidak boleh lebih kecil dari harga beli")
    excl = {"id": {"$ne": pid}} if pid else {}
    if await db.products.find_one({"sku": body.sku.strip(), "deleted": {"$ne": True}, **excl}):
        raise HTTPException(400, "SKU sudah digunakan produk lain")
    if body.barcode.strip() and await db.products.find_one(
            {"barcode": body.barcode.strip(), "deleted": {"$ne": True}, **excl}):
        raise HTTPException(400, "Barcode sudah digunakan produk lain")
    tiers = sorted(body.wholesale_tiers, key=lambda t: t.min_qty)
    if len({t.min_qty for t in tiers}) != len(tiers):
        raise HTTPException(400, "Jumlah minimum harga grosir tidak boleh sama")
    for t in tiers:
        if t.price >= body.sell_price:
            raise HTTPException(400, "Harga grosir harus lebih kecil dari harga jual normal")
        if t.price < body.buy_price:
            raise HTTPException(400, "Harga grosir tidak boleh di bawah harga beli")
    if body.expiry_date:
        try:
            datetime.strptime(body.expiry_date, "%Y-%m-%d")
        except ValueError:
            raise HTTPException(400, "Format tanggal kedaluwarsa tidak valid")
    cat_name = ""
    if body.category_id:
        cat = await db.categories.find_one({"id": body.category_id})
        if not cat:
            raise HTTPException(400, "Kategori tidak valid")
        cat_name = cat["name"]
    data = body.model_dump()
    data.update({"sku": body.sku.strip(), "barcode": body.barcode.strip(), "name": body.name.strip(),
                 "category_name": cat_name, "expiry_date": body.expiry_date or None,
                 "wholesale_tiers": [t.model_dump() for t in tiers]})
    return data


@router.post("/products")
async def create_product(body: ProductIn, user: dict = Depends(manager)):
    data = await validate_product(body)
    doc = {"id": new_id(), **data, "deleted": False, "created_at": now_iso()}
    await db.products.insert_one(doc)
    doc.pop("_id", None)
    if doc["stock"] > 0:
        await add_movement(doc, "initial", doc["stock"], doc["stock"], user, note="Stok awal produk")
    await audit(user, "tambah", "produk", doc["id"], f"{doc['name']} ({doc['sku']})")
    return doc


@router.put("/products/{pid}")
async def update_product(pid: str, body: ProductIn, user: dict = Depends(manager)):
    existing = await db.products.find_one({"id": pid, "deleted": {"$ne": True}}, {"_id": 0})
    if not existing:
        raise HTTPException(404, "Produk tidak ditemukan")
    data = await validate_product(body, pid)
    data.pop("stock")  # stock only changes via inventory movements
    await db.products.update_one({"id": pid}, {"$set": data})
    changes = []
    for k in ("buy_price", "sell_price"):
        if existing[k] != data[k]:
            changes.append(f"{k}: {existing[k]:.0f} -> {data[k]:.0f}")
    await audit(user, "ubah", "produk", pid, f"{data['name']} {'; '.join(changes)}")
    return await db.products.find_one({"id": pid}, {"_id": 0})


@router.delete("/products/{pid}")
async def delete_product(pid: str, user: dict = Depends(manager)):
    res = await db.products.update_one({"id": pid}, {"$set": {"deleted": True, "active": False}})
    if not res.matched_count:
        raise HTTPException(404, "Produk tidak ditemukan")
    await audit(user, "hapus", "produk", pid)
    return {"ok": True}


@router.post("/upload")
async def upload(file: UploadFile = File(...), user: dict = Depends(manager)):
    if file.content_type not in ALLOWED_IMG:
        raise HTTPException(400, "Format gambar harus JPG, PNG, WEBP, atau GIF")
    data = await file.read()
    if len(data) > 5 * 1024 * 1024:
        raise HTTPException(400, "Ukuran gambar maksimal 5 MB")
    path = f"products/{new_id()}.{ALLOWED_IMG[file.content_type]}"
    try:
        result = await put_object(path, data, file.content_type)
    except Exception:
        raise HTTPException(502, "Gagal mengunggah gambar, coba lagi")
    await db.files.insert_one({"id": new_id(), "storage_path": result["path"], "original_filename": file.filename,
                               "content_type": file.content_type, "size": len(data), "is_deleted": False,
                               "created_at": now_iso()})
    return {"path": result["path"]}


@router.get("/files/{path:path}")
async def download(path: str, user: dict = Depends(any_user)):
    record = await db.files.find_one({"storage_path": path, "is_deleted": False})
    if not record:
        raise HTTPException(404, "File tidak ditemukan")
    try:
        data, ctype = await get_object(path)
    except Exception:
        raise HTTPException(502, "Gagal memuat file")
    return Response(content=data, media_type=record.get("content_type", ctype),
                    headers={"Cache-Control": "private, max-age=86400"})
