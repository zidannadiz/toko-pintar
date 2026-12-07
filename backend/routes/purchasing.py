from datetime import datetime
from typing import List, Literal, Optional
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from core import (db, new_id, now_iso, money, audit, add_movement, change_stock, next_number, date_range,
                  open_shift_of, manager)

router = APIRouter()


class PurchaseItemIn(BaseModel):
    product_id: str
    qty: float = Field(gt=0)
    cost: float = Field(ge=0)
    expiry_date: Optional[str] = None


class PurchaseIn(BaseModel):
    supplier_id: str
    supplier_invoice: str = Field("", max_length=60)
    items: List[PurchaseItemIn] = Field(min_length=1)
    payment_status: Literal["lunas", "tempo"] = "lunas"
    note: str = Field("", max_length=300)


class ExpenseIn(BaseModel):
    category: str = Field(min_length=2, max_length=60)
    amount: float = Field(gt=0)
    date: str
    note: str = Field("", max_length=300)
    paid_from_cash: bool = False


@router.post("/purchases")
async def create_purchase(body: PurchaseIn, user: dict = Depends(manager)):
    supplier = await db.suppliers.find_one({"id": body.supplier_id}, {"_id": 0})
    if not supplier:
        raise HTTPException(400, "Pemasok tidak ditemukan")
    ids = [i.product_id for i in body.items]
    if len(set(ids)) != len(ids):
        raise HTTPException(400, "Produk duplikat dalam daftar pembelian")
    products = {p["id"]: p for p in await db.products.find(
        {"id": {"$in": ids}, "deleted": {"$ne": True}}, {"_id": 0}).to_list(500)}
    if len(products) != len(ids):
        raise HTTPException(400, "Ada produk yang tidak ditemukan")
    for i in body.items:
        if i.expiry_date:
            try:
                datetime.strptime(i.expiry_date, "%Y-%m-%d")
            except ValueError:
                raise HTTPException(400, "Format tanggal kedaluwarsa tidak valid")
    pid, ts = new_id(), now_iso()
    number = await next_number("PO")
    total = sum(money(i.qty * i.cost) for i in body.items)
    await db.purchases.insert_one({
        "id": pid, "purchase_no": number, "created_at": ts, "supplier_id": supplier["id"],
        "supplier_name": supplier["name"], "supplier_invoice": body.supplier_invoice, "total": total,
        "payment_status": body.payment_status, "note": body.note, "user_id": user["id"], "user_name": user["name"],
        "item_count": len(body.items)})
    await db.purchase_items.insert_many([{
        "id": new_id(), "purchase_id": pid, "product_id": i.product_id, "product_name": products[i.product_id]["name"],
        "unit": products[i.product_id]["unit"], "qty": i.qty, "cost": i.cost, "line_total": money(i.qty * i.cost),
        "expiry_date": i.expiry_date}
        for i in body.items])
    for i in body.items:
        p = await change_stock(i.product_id, i.qty, False)
        upd = {"buy_price": i.cost}
        old = products[i.product_id]
        if i.expiry_date and (not old.get("expiry_date") or old["stock"] <= 0 or i.expiry_date < old["expiry_date"]):
            upd["expiry_date"] = i.expiry_date
        await db.products.update_one({"id": i.product_id}, {"$set": upd})
        await add_movement(p, "purchase", i.qty, p["stock"], user, "purchase", pid, f"{number} - {supplier['name']}")
    await audit(user, "pembelian", "pembelian", pid, f"{number} dari {supplier['name']} Rp {total:,.0f}")
    return await get_purchase(pid, user)


@router.get("/purchases")
async def list_purchases(start: str = "", end: str = "", user: dict = Depends(manager)):
    query = {}
    rng = date_range(start or None, end or None)
    if rng:
        query["created_at"] = rng
    return await db.purchases.find(query, {"_id": 0}).sort("created_at", -1).to_list(1000)


@router.get("/purchases/{pid}")
async def get_purchase(pid: str, user: dict = Depends(manager)):
    doc = await db.purchases.find_one({"id": pid}, {"_id": 0})
    if not doc:
        raise HTTPException(404, "Pembelian tidak ditemukan")
    doc["items"] = await db.purchase_items.find({"purchase_id": pid}, {"_id": 0}).to_list(500)
    return doc


@router.post("/purchases/{pid}/mark-paid")
async def mark_paid(pid: str, user: dict = Depends(manager)):
    res = await db.purchases.update_one({"id": pid}, {"$set": {"payment_status": "lunas"}})
    if not res.matched_count:
        raise HTTPException(404, "Pembelian tidak ditemukan")
    await audit(user, "lunas", "pembelian", pid, "Tandai lunas")
    return {"ok": True}


@router.post("/expenses")
async def create_expense(body: ExpenseIn, user: dict = Depends(manager)):
    try:
        datetime.strptime(body.date, "%Y-%m-%d")
    except ValueError:
        raise HTTPException(400, "Format tanggal tidak valid")
    shift = None
    if body.paid_from_cash:
        shift = await open_shift_of(user)
        if not shift:
            raise HTTPException(400, "Buka shift kas untuk mengambil uang dari laci kas")
    doc = {"id": new_id(), **body.model_dump(), "amount": money(body.amount), "created_at": now_iso(),
           "user_id": user["id"], "user_name": user["name"], "shift_id": shift["id"] if shift else None}
    await db.expenses.insert_one(doc)
    doc.pop("_id", None)
    await audit(user, "tambah", "pengeluaran", doc["id"], f"{body.category} Rp {body.amount:,.0f}")
    return doc


@router.get("/expenses")
async def list_expenses(start: str = "", end: str = "", user: dict = Depends(manager)):
    query = {}
    if start or end:
        query["date"] = {}
        if start:
            query["date"]["$gte"] = start
        if end:
            query["date"]["$lte"] = end
    return await db.expenses.find(query, {"_id": 0}).sort([("date", -1), ("created_at", -1)]).to_list(2000)


@router.delete("/expenses/{eid}")
async def delete_expense(eid: str, user: dict = Depends(manager)):
    doc = await db.expenses.find_one({"id": eid}, {"_id": 0})
    if not doc:
        raise HTTPException(404, "Pengeluaran tidak ditemukan")
    if doc.get("shift_id"):
        shift = await db.cash_shifts.find_one({"id": doc["shift_id"]})
        if shift and shift["status"] == "closed":
            raise HTTPException(400, "Pengeluaran dari shift yang sudah ditutup tidak dapat dihapus")
    await db.expenses.delete_one({"id": eid})
    await audit(user, "hapus", "pengeluaran", eid, f"{doc['category']} Rp {doc['amount']:,.0f}")
    return {"ok": True}
