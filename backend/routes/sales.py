from typing import List, Literal, Optional
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from core import (db, new_id, now_iso, money, unit_price, audit, add_movement, change_stock, get_settings, next_number,
                  open_shift_of, date_range, any_user, manager)

router = APIRouter()
METHODS = ("tunai", "qris", "transfer", "kartu", "ewallet", "tempo")
REF_REQUIRED = ("transfer", "kartu")


class SaleItemIn(BaseModel):
    product_id: str
    qty: float = Field(gt=0)
    discount: float = Field(0, ge=0)


class SaleIn(BaseModel):
    items: List[SaleItemIn] = Field(min_length=1)
    discount: float = Field(0, ge=0)
    customer_id: Optional[str] = None
    method: Literal["tunai", "qris", "transfer", "kartu", "ewallet", "tempo"]
    amount_paid: float = Field(0, ge=0)
    reference: str = ""
    due_date: Optional[str] = None
    note: str = Field("", max_length=300)


class VoidIn(BaseModel):
    reason: str = Field(min_length=3, max_length=300)


class SettleIn(BaseModel):
    amount: float = Field(gt=0)
    method: Literal["tunai", "qris", "transfer", "kartu", "ewallet"]
    reference: str = ""


class ReturnItemIn(BaseModel):
    product_id: str
    qty: float = Field(gt=0)


class ReturnIn(BaseModel):
    transaction_id: str
    items: List[ReturnItemIn] = Field(min_length=1)
    reason: str = Field(min_length=3, max_length=300)
    restock: bool = True


async def tx_detail(tid: str) -> dict:
    tx = await db.transactions.find_one({"id": tid}, {"_id": 0})
    if not tx:
        raise HTTPException(404, "Transaksi tidak ditemukan")
    tx["items"] = await db.transaction_items.find({"transaction_id": tid}, {"_id": 0}).to_list(500)
    tx["payments"] = await db.payments.find({"transaction_id": tid}, {"_id": 0}).sort("created_at", 1).to_list(100)
    tx["returns"] = await db.returns.find({"transaction_id": tid}, {"_id": 0}).sort("created_at", 1).to_list(100)
    return tx


def check_reference(method: str, ref: str):
    if method in REF_REQUIRED and not ref.strip():
        raise HTTPException(400, "Nomor referensi wajib diisi untuk pembayaran transfer/kartu")


@router.post("/transactions")
async def create_transaction(body: SaleIn, user: dict = Depends(any_user)):
    shift = await open_shift_of(user)
    if not shift:
        raise HTTPException(400, "Buka shift kas terlebih dahulu sebelum bertransaksi")
    settings = await get_settings()

    merged = {}
    for it in body.items:
        m = merged.setdefault(it.product_id, {"qty": 0.0, "discount": 0.0})
        m["qty"] += it.qty
        m["discount"] += it.discount
    products = {p["id"]: p for p in await db.products.find(
        {"id": {"$in": list(merged)}, "deleted": {"$ne": True}, "active": True}, {"_id": 0}).to_list(500)}

    lines, gross_total, item_disc, subtotal, cost_total = [], 0.0, 0.0, 0.0, 0.0
    for pid, m in merged.items():
        p = products.get(pid)
        if not p:
            raise HTTPException(400, "Ada produk yang tidak ditemukan atau tidak aktif")
        if p["stock"] < m["qty"]:
            raise HTTPException(400, f"Stok {p['name']} tidak cukup (tersisa {p['stock']:g} {p['unit']})")
        price = unit_price(p, m["qty"])
        gross = money(price * m["qty"])
        if m["discount"] > gross:
            raise HTTPException(400, f"Diskon {p['name']} melebihi harga barang")
        line_total = money(gross - m["discount"])
        lines.append({"product": p, "qty": m["qty"], "price": price, "gross": gross, "discount": money(m["discount"]),
                      "line_total": line_total})
        gross_total += gross
        item_disc += money(m["discount"])
        subtotal += line_total
        cost_total += money(p["buy_price"] * m["qty"])

    discount = money(body.discount)
    if discount > subtotal:
        raise HTTPException(400, "Diskon melebihi subtotal")
    total_disc = item_disc + discount
    if user["role"] == "kasir" and total_disc > 0:
        if not settings["kasir_can_discount"]:
            raise HTTPException(403, "Kasir tidak diizinkan memberi diskon")
        if gross_total and total_disc / gross_total * 100 > float(settings["max_discount_percent"]) + 1e-9:
            raise HTTPException(400, f"Diskon melebihi batas {settings['max_discount_percent']:g}% untuk kasir")

    taxable = subtotal - discount
    tax_rate = float(settings["tax_rate"]) if settings["tax_enabled"] else 0.0
    tax = money(taxable * tax_rate / 100)
    total = taxable + tax

    customer = None
    if body.customer_id:
        customer = await db.customers.find_one({"id": body.customer_id}, {"_id": 0})
        if not customer:
            raise HTTPException(400, "Pelanggan tidak ditemukan")

    method, amount_paid, change, paid, outstanding = body.method, money(body.amount_paid), 0.0, total, 0.0
    if method == "tunai":
        if amount_paid < total:
            raise HTTPException(400, f"Uang tunai kurang Rp {total - amount_paid:,.0f}".replace(",", "."))
        change = amount_paid - total
    elif method == "tempo":
        if not customer:
            raise HTTPException(400, "Pembayaran tempo wajib memilih pelanggan")
        if not body.due_date:
            raise HTTPException(400, "Tanggal jatuh tempo wajib diisi")
        if amount_paid > total:
            raise HTTPException(400, "Uang muka tidak boleh melebihi total")
        paid, outstanding = amount_paid, total - amount_paid
    else:
        check_reference(method, body.reference)
        amount_paid = total

    # atomic stock decrement with rollback
    done = []
    for ln in lines:
        updated = await change_stock(ln["product"]["id"], -ln["qty"])
        if not updated:
            for pid, q in done:
                await change_stock(pid, q, False)
            raise HTTPException(409, f"Stok {ln['product']['name']} berubah dan tidak cukup. Coba lagi.")
        ln["stock_after"] = updated["stock"]
        done.append((ln["product"]["id"], ln["qty"]))

    tid, ts = new_id(), now_iso()
    invoice = await next_number("INV")
    tx = {"id": tid, "invoice_no": invoice, "created_at": ts, "cashier_id": user["id"], "cashier_name": user["name"],
          "shift_id": shift["id"], "customer_id": customer["id"] if customer else None,
          "customer_name": customer["name"] if customer else "Umum", "gross_total": gross_total,
          "item_discount": item_disc, "subtotal": subtotal, "discount": discount, "tax_rate": tax_rate, "tax": tax,
          "total": total, "cost_total": cost_total, "payment_method": method, "amount_paid": amount_paid,
          "change": change, "paid_amount": paid, "outstanding": outstanding, "due_date": body.due_date,
          "reference": body.reference.strip(), "status": "completed", "returned_amount": 0.0, "note": body.note,
          "item_count": len(lines)}
    await db.transactions.insert_one(tx)
    await db.transaction_items.insert_many([{
        "id": new_id(), "transaction_id": tid, "product_id": ln["product"]["id"], "product_name": ln["product"]["name"],
        "sku": ln["product"]["sku"], "unit": ln["product"]["unit"], "qty": ln["qty"],
        "price": ln["price"], "normal_price": ln["product"]["sell_price"], "cost_price": ln["product"]["buy_price"], "discount": ln["discount"],
        "line_total": ln["line_total"], "returned_qty": 0.0} for ln in lines])
    if paid > 0:
        await db.payments.insert_one({
            "id": new_id(), "transaction_id": tid, "invoice_no": invoice, "kind": "sale",
            "method": "tunai" if method == "tempo" else method, "amount": paid, "reference": body.reference.strip(),
            "shift_id": shift["id"], "user_id": user["id"], "status": "valid", "created_at": ts})
    for ln in lines:
        await add_movement(ln["product"], "sale", -ln["qty"], ln["stock_after"], user, "transaction", tid, invoice)
    if outstanding > 0:
        await db.customers.update_one({"id": customer["id"]}, {"$inc": {"debt": outstanding}})
    await audit(user, "transaksi", "transaksi", tid, f"{invoice} total Rp {total:,.0f} ({method})")
    return await tx_detail(tid)


@router.get("/transactions")
async def list_transactions(start: str = "", end: str = "", q: str = "", status: str = "", method: str = "",
                            outstanding_only: bool = False, user: dict = Depends(any_user)):
    query = {}
    rng = date_range(start or None, end or None)
    if rng:
        query["created_at"] = rng
    if q:
        query["$or"] = [{"invoice_no": {"$regex": q, "$options": "i"}},
                        {"customer_name": {"$regex": q, "$options": "i"}}]
    if status:
        query["status"] = status
    if method:
        query["payment_method"] = method
    if outstanding_only:
        query["outstanding"] = {"$gt": 0}
        query["status"] = "completed"
    if user["role"] == "kasir":
        query["cashier_id"] = user["id"]
    return await db.transactions.find(query, {"_id": 0, "cost_total": 0}).sort("created_at", -1).to_list(1000)


@router.get("/transactions/{tid}")
async def get_transaction(tid: str, user: dict = Depends(any_user)):
    tx = await tx_detail(tid)
    if user["role"] == "kasir" and tx["cashier_id"] != user["id"]:
        raise HTTPException(403, "Anda hanya dapat melihat transaksi sendiri")
    return tx


@router.post("/transactions/{tid}/void")
async def void_transaction(tid: str, body: VoidIn, user: dict = Depends(manager)):
    tx = await db.transactions.find_one({"id": tid}, {"_id": 0})
    if not tx:
        raise HTTPException(404, "Transaksi tidak ditemukan")
    if tx["status"] != "completed":
        raise HTTPException(400, "Transaksi sudah dibatalkan")
    if await db.returns.count_documents({"transaction_id": tid}):
        raise HTTPException(400, "Transaksi yang sudah memiliki retur tidak dapat dibatalkan")
    res = await db.transactions.update_one({"id": tid, "status": "completed"}, {"$set": {
        "status": "void", "void_reason": body.reason, "void_by": user["name"], "void_at": now_iso()}})
    if not res.modified_count:
        raise HTTPException(409, "Transaksi sedang diproses")
    items = await db.transaction_items.find({"transaction_id": tid}, {"_id": 0}).to_list(500)
    for it in items:
        p = await change_stock(it["product_id"], it["qty"], False)
        if p:
            await add_movement(p, "void", it["qty"], p["stock"], user, "transaction", tid,
                               f"Batal {tx['invoice_no']}: {body.reason}")
    await db.payments.update_many({"transaction_id": tid}, {"$set": {"status": "void"}})
    if tx["outstanding"] > 0 and tx.get("customer_id"):
        await db.customers.update_one({"id": tx["customer_id"]}, {"$inc": {"debt": -tx["outstanding"]}})
    await audit(user, "batal", "transaksi", tid, f"{tx['invoice_no']} dibatalkan: {body.reason}")
    return await tx_detail(tid)


@router.post("/transactions/{tid}/settle")
async def settle_transaction(tid: str, body: SettleIn, user: dict = Depends(any_user)):
    tx = await db.transactions.find_one({"id": tid}, {"_id": 0})
    if not tx or tx["status"] != "completed":
        raise HTTPException(404, "Transaksi tidak ditemukan atau sudah dibatalkan")
    amount = money(body.amount)
    if amount > tx["outstanding"]:
        raise HTTPException(400, "Jumlah pembayaran melebihi sisa piutang")
    check_reference(body.method, body.reference)
    shift = await open_shift_of(user)
    if body.method == "tunai" and not shift:
        raise HTTPException(400, "Buka shift kas terlebih dahulu untuk menerima uang tunai")
    res = await db.transactions.update_one({"id": tid, "outstanding": {"$gte": amount}},
                                           {"$inc": {"outstanding": -amount, "paid_amount": amount}})
    if not res.modified_count:
        raise HTTPException(409, "Sisa piutang berubah, muat ulang data")
    await db.payments.insert_one({
        "id": new_id(), "transaction_id": tid, "invoice_no": tx["invoice_no"], "kind": "settlement",
        "method": body.method, "amount": amount, "reference": body.reference.strip(),
        "shift_id": shift["id"] if shift else None, "user_id": user["id"], "status": "valid", "created_at": now_iso()})
    await db.customers.update_one({"id": tx["customer_id"]}, {"$inc": {"debt": -amount}})
    await audit(user, "pelunasan", "transaksi", tid, f"{tx['invoice_no']} bayar Rp {amount:,.0f} ({body.method})")
    return await tx_detail(tid)


@router.post("/returns")
async def create_return(body: ReturnIn, user: dict = Depends(any_user)):
    tx = await db.transactions.find_one({"id": body.transaction_id}, {"_id": 0})
    if not tx or tx["status"] != "completed":
        raise HTTPException(400, "Transaksi tidak ditemukan atau sudah dibatalkan")
    items = {i["product_id"]: i for i in await db.transaction_items.find(
        {"transaction_id": tx["id"]}, {"_id": 0}).to_list(500)}
    ratio = tx["total"] / tx["subtotal"] if tx["subtotal"] else 0
    ret_lines, refund, cost = [], 0.0, 0.0
    for r in body.items:
        line = items.get(r.product_id)
        if not line:
            raise HTTPException(400, "Produk tidak ada di transaksi ini")
        avail = line["qty"] - line.get("returned_qty", 0)
        if r.qty > avail + 1e-9:
            raise HTTPException(400, f"Jumlah retur {line['product_name']} melebihi sisa ({avail:g})")
        amt = money(line["line_total"] / line["qty"] * r.qty * ratio)
        ret_lines.append({"product_id": r.product_id, "product_name": line["product_name"], "unit": line["unit"],
                          "qty": r.qty, "amount": amt, "cost": money(line["cost_price"] * r.qty)})
        refund += amt
        cost += money(line["cost_price"] * r.qty)
    debt_cut = min(tx["outstanding"], refund)
    cash_refund = refund - debt_cut
    shift = await open_shift_of(user)
    if cash_refund > 0 and not shift:
        raise HTTPException(400, "Buka shift kas terlebih dahulu untuk mengembalikan uang tunai")
    rid, ts = new_id(), now_iso()
    ret_no = await next_number("RTR")
    revenue_net = money(refund * (tx["total"] - tx["tax"]) / tx["total"]) if tx["total"] else 0
    for rl in ret_lines:
        await db.transaction_items.update_one({"transaction_id": tx["id"], "product_id": rl["product_id"]},
                                              {"$inc": {"returned_qty": rl["qty"]}})
        if body.restock:
            p = await change_stock(rl["product_id"], rl["qty"], False)
            await add_movement(p, "return", rl["qty"], p["stock"], user, "return", rid, f"{ret_no} ({tx['invoice_no']})")
        else:
            p = await db.products.find_one({"id": rl["product_id"]}, {"_id": 0})
            await add_movement(p, "return_damaged", 0, p["stock"], user, "return", rid,
                               f"{ret_no}: barang rusak, tidak masuk stok")
    doc = {"id": rid, "return_no": ret_no, "transaction_id": tx["id"], "invoice_no": tx["invoice_no"],
           "created_at": ts, "user_id": user["id"], "user_name": user["name"], "items": ret_lines,
           "reason": body.reason, "restock": body.restock, "refund_amount": refund, "debt_reduction": debt_cut,
           "cash_refund": cash_refund, "revenue_net": revenue_net, "cost_total": cost,
           "shift_id": shift["id"] if shift else None, "customer_name": tx["customer_name"]}
    await db.returns.insert_one(doc)
    await db.transactions.update_one({"id": tx["id"]},
                                     {"$inc": {"returned_amount": refund, "outstanding": -debt_cut}})
    if debt_cut > 0 and tx.get("customer_id"):
        await db.customers.update_one({"id": tx["customer_id"]}, {"$inc": {"debt": -debt_cut}})
    await audit(user, "retur", "transaksi", tx["id"], f"{ret_no} untuk {tx['invoice_no']} Rp {refund:,.0f}: {body.reason}")
    doc.pop("_id", None)
    return doc


@router.get("/returns")
async def list_returns(start: str = "", end: str = "", user: dict = Depends(any_user)):
    query = {}
    rng = date_range(start or None, end or None)
    if rng:
        query["created_at"] = rng
    if user["role"] == "kasir":
        query["user_id"] = user["id"]
    return await db.returns.find(query, {"_id": 0}).sort("created_at", -1).to_list(1000)
