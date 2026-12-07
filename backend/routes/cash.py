from typing import Literal
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from core import db, new_id, now_iso, money, audit, open_shift_of, any_user

router = APIRouter()


class OpenIn(BaseModel):
    opening_cash: float = Field(ge=0)
    note: str = Field("", max_length=300)


class CashEntryIn(BaseModel):
    type: Literal["in", "out"]
    amount: float = Field(gt=0)
    note: str = Field(min_length=3, max_length=300)


class CloseIn(BaseModel):
    counted_cash: float = Field(ge=0)
    note: str = Field("", max_length=300)


async def summarize(shift: dict) -> dict:
    sid = shift["id"]
    by_method = {}
    async for p in db.payments.find({"shift_id": sid, "status": "valid"}, {"_id": 0}):
        by_method[p["method"]] = by_method.get(p["method"], 0) + p["amount"]
    refunds = sum(r["cash_refund"] for r in await db.returns.find({"shift_id": sid}, {"_id": 0}).to_list(1000))
    expenses = sum(e["amount"] for e in await db.expenses.find({"shift_id": sid}, {"_id": 0}).to_list(1000))
    entries = shift.get("entries", [])
    cash_in = sum(e["amount"] for e in entries if e["type"] == "in")
    cash_out = sum(e["amount"] for e in entries if e["type"] == "out")
    cash_sales = by_method.get("tunai", 0)
    expected = shift["opening_cash"] + cash_sales + cash_in - cash_out - refunds - expenses
    tx_count = await db.transactions.count_documents({"shift_id": sid, "status": "completed"})
    return {"by_method": by_method, "cash_sales": cash_sales, "non_cash": sum(v for k, v in by_method.items() if k != "tunai"),
            "cash_in": cash_in, "cash_out": cash_out, "refunds": refunds, "expenses": expenses,
            "expected_cash": expected, "tx_count": tx_count}


@router.get("/shifts/current")
async def current_shift(user: dict = Depends(any_user)):
    shift = await open_shift_of(user)
    if not shift:
        return None
    return {**shift, "summary": await summarize(shift)}


@router.post("/shifts/open")
async def open_shift(body: OpenIn, user: dict = Depends(any_user)):
    if await open_shift_of(user):
        raise HTTPException(400, "Anda masih memiliki shift yang terbuka")
    doc = {"id": new_id(), "user_id": user["id"], "user_name": user["name"], "opened_at": now_iso(),
           "opening_cash": money(body.opening_cash), "status": "open", "entries": [], "note": body.note}
    await db.cash_shifts.insert_one(doc)
    doc.pop("_id", None)
    await audit(user, "buka_shift", "kas", doc["id"], f"Modal awal Rp {body.opening_cash:,.0f}")
    return {**doc, "summary": await summarize(doc)}


@router.post("/shifts/cash")
async def cash_entry(body: CashEntryIn, user: dict = Depends(any_user)):
    shift = await open_shift_of(user)
    if not shift:
        raise HTTPException(400, "Tidak ada shift yang terbuka")
    entry = {"id": new_id(), "type": body.type, "amount": money(body.amount), "note": body.note, "created_at": now_iso()}
    if body.type == "out":
        s = await summarize(shift)
        if entry["amount"] > s["expected_cash"]:
            raise HTTPException(400, "Uang keluar melebihi saldo kas di laci")
    await db.cash_shifts.update_one({"id": shift["id"]}, {"$push": {"entries": entry}})
    await audit(user, f"kas_{body.type}", "kas", shift["id"],
                f"{'Uang masuk' if body.type == 'in' else 'Uang keluar'} Rp {body.amount:,.0f}: {body.note}")
    return await current_shift(user)


@router.post("/shifts/close")
async def close_shift(body: CloseIn, user: dict = Depends(any_user)):
    shift = await open_shift_of(user)
    if not shift:
        raise HTTPException(400, "Tidak ada shift yang terbuka")
    s = await summarize(shift)
    counted = money(body.counted_cash)
    upd = {"status": "closed", "closed_at": now_iso(), "counted_cash": counted, "expected_cash": s["expected_cash"],
           "difference": counted - s["expected_cash"], "summary": s, "close_note": body.note}
    await db.cash_shifts.update_one({"id": shift["id"]}, {"$set": upd})
    await audit(user, "tutup_shift", "kas", shift["id"],
                f"Diharapkan Rp {s['expected_cash']:,.0f}, dihitung Rp {counted:,.0f}, selisih Rp {upd['difference']:,.0f}")
    return await db.cash_shifts.find_one({"id": shift["id"]}, {"_id": 0})


@router.get("/shifts")
async def list_shifts(user: dict = Depends(any_user)):
    query = {} if user["role"] != "kasir" else {"user_id": user["id"]}
    return await db.cash_shifts.find(query, {"_id": 0}).sort("opened_at", -1).to_list(500)
