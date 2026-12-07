from typing import List, Literal
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from core import db, audit, add_movement, change_stock, date_range, manager

router = APIRouter()


class AdjustIn(BaseModel):
    product_id: str
    type: Literal["in", "out", "damaged"]
    qty: float = Field(gt=0)
    note: str = Field(min_length=3, max_length=300)


class OpnameItem(BaseModel):
    product_id: str
    actual: float = Field(ge=0)


class OpnameIn(BaseModel):
    items: List[OpnameItem] = Field(min_length=1)
    note: str = Field("Stok opname", max_length=300)


LABELS = {"in": "Stok masuk", "out": "Stok keluar", "damaged": "Barang rusak"}


@router.get("/stock/movements")
async def list_movements(product_id: str = "", type: str = "", start: str = "", end: str = "",
                         user: dict = Depends(manager)):
    query = {}
    if product_id:
        query["product_id"] = product_id
    if type:
        query["type"] = type
    rng = date_range(start or None, end or None)
    if rng:
        query["created_at"] = rng
    return await db.stock_movements.find(query, {"_id": 0}).sort("created_at", -1).to_list(2000)


@router.post("/stock/adjust")
async def adjust_stock(body: AdjustIn, user: dict = Depends(manager)):
    delta = body.qty if body.type == "in" else -body.qty
    p = await change_stock(body.product_id, delta)
    if not p:
        exists = await db.products.find_one({"id": body.product_id, "deleted": {"$ne": True}})
        raise HTTPException(400 if exists else 404, "Stok tidak cukup" if exists else "Produk tidak ditemukan")
    await add_movement(p, body.type, delta, p["stock"], user, "adjustment", "", body.note)
    await audit(user, body.type, "stok", p["id"], f"{LABELS[body.type]} {p['name']} {delta:+g}: {body.note}")
    return p


@router.post("/stock/opname")
async def stock_opname(body: OpnameIn, user: dict = Depends(manager)):
    results = []
    for it in body.items:
        p = await db.products.find_one({"id": it.product_id, "deleted": {"$ne": True}}, {"_id": 0})
        if not p:
            raise HTTPException(404, "Produk tidak ditemukan")
        diff = it.actual - p["stock"]
        if abs(diff) < 1e-9:
            results.append({"product_id": p["id"], "name": p["name"], "diff": 0})
            continue
        updated = await change_stock(p["id"], diff, False)
        await add_movement(updated, "opname", diff, updated["stock"], user, "opname", "",
                           f"{body.note} (sistem {p['stock']:g}, fisik {it.actual:g})")
        results.append({"product_id": p["id"], "name": p["name"], "diff": diff})
    changed = [r for r in results if r["diff"]]
    await audit(user, "opname", "stok", "", f"Stok opname {len(body.items)} produk, {len(changed)} selisih")
    return {"results": results}
