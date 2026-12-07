from datetime import datetime, timedelta
from fastapi import APIRouter, Depends, HTTPException
from core import db, WIB, date_range, wib_day, get_settings, manager

router = APIRouter()
METHOD_LABEL = {"tunai": "Tunai", "qris": "QRIS", "transfer": "Transfer Bank", "kartu": "Kartu Debit/Kredit",
                "ewallet": "E-Wallet", "tempo": "Tempo (Piutang)"}


async def completed_tx(start, end):
    q = {"status": "completed"}
    rng = date_range(start, end)
    if rng:
        q["created_at"] = rng
    return await db.transactions.find(q, {"_id": 0}).to_list(20000)


async def returns_in(start, end):
    q = {}
    rng = date_range(start, end)
    if rng:
        q["created_at"] = rng
    return await db.returns.find(q, {"_id": 0}).to_list(20000)


async def top_products(tx_ids, limit=10):
    pipeline = [{"$match": {"transaction_id": {"$in": tx_ids}}},
                {"$group": {"_id": "$product_id", "name": {"$first": "$product_name"}, "unit": {"$first": "$unit"},
                            "qty": {"$sum": {"$subtract": ["$qty", {"$ifNull": ["$returned_qty", 0]}]}},
                            "revenue": {"$sum": "$line_total"},
                            "cost": {"$sum": {"$multiply": ["$cost_price", "$qty"]}}}},
                {"$sort": {"qty": -1}}, {"$limit": limit}]
    rows = await db.transaction_items.aggregate(pipeline).to_list(limit)
    return [{"product_id": r["_id"], "name": r["name"], "unit": r["unit"], "qty": r["qty"],
             "revenue": r["revenue"], "profit": r["revenue"] - r["cost"]} for r in rows]


def profit_of(txs, rets):
    revenue = sum(t["total"] - t["tax"] for t in txs) - sum(r["revenue_net"] for r in rets)
    cost = sum(t["cost_total"] for t in txs) - sum(r["cost_total"] for r in rets)
    return revenue, cost, revenue - cost


@router.get("/dashboard")
async def dashboard(days: int = 7, user: dict = Depends(manager)):
    days = max(1, min(days, 90))
    today = datetime.now(WIB).strftime("%Y-%m-%d")
    start = (datetime.now(WIB) - timedelta(days=days - 1)).strftime("%Y-%m-%d")
    txs = await completed_tx(start, today)
    rets = await returns_in(start, today)
    t_today = [t for t in txs if wib_day(t["created_at"]) == today]
    r_today = [r for r in rets if wib_day(r["created_at"]) == today]
    _, _, profit_today = profit_of(t_today, r_today)
    _, _, profit_period = profit_of(txs, rets)
    chart = {}
    for i in range(days):
        d = (datetime.now(WIB) - timedelta(days=days - 1 - i)).strftime("%Y-%m-%d")
        chart[d] = {"date": d, "sales": 0, "count": 0}
    for t in txs:
        d = wib_day(t["created_at"])
        if d in chart:
            chart[d]["sales"] += t["total"]
            chart[d]["count"] += 1
    for r in rets:
        d = wib_day(r["created_at"])
        if d in chart:
            chart[d]["sales"] -= r["refund_amount"]
    low = await db.products.find({"deleted": {"$ne": True}, "$expr": {"$lte": ["$stock", "$min_stock"]}},
                                 {"_id": 0}).sort("stock", 1).to_list(50)
    warn_days = int((await get_settings())["expiry_warning_days"])
    limit = (datetime.now(WIB) + timedelta(days=warn_days)).strftime("%Y-%m-%d")
    expiring = await db.products.find(
        {"deleted": {"$ne": True}, "stock": {"$gt": 0}, "expiry_date": {"$ne": None, "$lte": limit}},
        {"_id": 0}).sort("expiry_date", 1).to_list(50)
    for p in expiring:
        p["days_left"] = (datetime.strptime(p["expiry_date"], "%Y-%m-%d") - datetime.strptime(today, "%Y-%m-%d")).days
    receivable = sum(c.get("debt", 0) for c in await db.customers.find({"debt": {"$gt": 0}}, {"_id": 0}).to_list(5000))
    return {
        "today": {"sales": sum(t["total"] for t in t_today) - sum(r["refund_amount"] for r in r_today),
                  "count": len(t_today), "profit": profit_today},
        "period": {"sales": sum(t["total"] for t in txs) - sum(r["refund_amount"] for r in rets),
                   "count": len(txs), "profit": profit_period, "days": days},
        "receivable": receivable, "chart": list(chart.values()),
        "top_products": await top_products([t["id"] for t in txs], 5), "low_stock": low,
        "expiring": expiring, "expiry_warning_days": warn_days,
        "product_count": await db.products.count_documents({"deleted": {"$ne": True}}),
    }


def col(key, label, type_="text"):
    return {"key": key, "label": label, "type": type_}


@router.get("/reports/{rtype}")
async def report(rtype: str, start: str = "", end: str = "", user: dict = Depends(manager)):
    s, e = start or None, end or None
    if rtype == "sales":
        q = {}
        rng = date_range(s, e)
        if rng:
            q["created_at"] = rng
        txs = await db.transactions.find(q, {"_id": 0}).sort("created_at", 1).to_list(20000)
        ok = [t for t in txs if t["status"] == "completed"]
        rets = await returns_in(s, e)
        rows = [{"date": t["created_at"], "invoice_no": t["invoice_no"], "customer_name": t["customer_name"],
                 "cashier_name": t["cashier_name"], "method": METHOD_LABEL.get(t["payment_method"]),
                 "subtotal": t["subtotal"], "discount": t["discount"] + t.get("item_discount", 0), "tax": t["tax"],
                 "total": t["total"], "returned": t.get("returned_amount", 0),
                 "status": "Batal" if t["status"] == "void" else "Selesai"} for t in txs]
        return {"columns": [col("date", "Tanggal", "datetime"), col("invoice_no", "No. Nota"),
                            col("customer_name", "Pelanggan"), col("cashier_name", "Kasir"), col("method", "Metode"),
                            col("subtotal", "Subtotal", "money"), col("discount", "Diskon", "money"),
                            col("tax", "Pajak", "money"), col("total", "Total", "money"),
                            col("returned", "Retur", "money"), col("status", "Status")],
                "rows": rows,
                "summary": [{"label": "Penjualan Bersih", "value": sum(t["total"] for t in ok) - sum(r["refund_amount"] for r in rets), "type": "money"},
                            {"label": "Jumlah Transaksi", "value": len(ok), "type": "number"},
                            {"label": "Total Retur", "value": sum(r["refund_amount"] for r in rets), "type": "money"},
                            {"label": "Transaksi Batal", "value": len(txs) - len(ok), "type": "number"}]}
    if rtype == "profit":
        txs = await completed_tx(s, e)
        rets = await returns_in(s, e)
        days = {}
        for t in txs:
            d = days.setdefault(wib_day(t["created_at"]), {"revenue": 0, "cost": 0, "count": 0})
            d["revenue"] += t["total"] - t["tax"]
            d["cost"] += t["cost_total"]
            d["count"] += 1
        for r in rets:
            d = days.setdefault(wib_day(r["created_at"]), {"revenue": 0, "cost": 0, "count": 0})
            d["revenue"] -= r["revenue_net"]
            d["cost"] -= r["cost_total"]
        rows = [{"date": k, "count": v["count"], "revenue": v["revenue"], "cost": v["cost"],
                 "profit": v["revenue"] - v["cost"],
                 "margin": round((v["revenue"] - v["cost"]) / v["revenue"] * 100, 1) if v["revenue"] else 0}
                for k, v in sorted(days.items())]
        rev, cost, prof = profit_of(txs, rets)
        exp = await expenses_sum(s, e)
        return {"columns": [col("date", "Tanggal", "date"), col("count", "Transaksi", "number"),
                            col("revenue", "Pendapatan (excl. pajak)", "money"), col("cost", "HPP", "money"),
                            col("profit", "Laba Kotor", "money"), col("margin", "Margin %", "number")],
                "rows": rows,
                "summary": [{"label": "Pendapatan", "value": rev, "type": "money"},
                            {"label": "HPP (Modal Barang)", "value": cost, "type": "money"},
                            {"label": "Laba Kotor", "value": prof, "type": "money"},
                            {"label": "Laba Bersih (- pengeluaran)", "value": prof - exp, "type": "money"}]}
    if rtype == "purchases":
        q = {}
        rng = date_range(s, e)
        if rng:
            q["created_at"] = rng
        rows = await db.purchases.find(q, {"_id": 0}).sort("created_at", 1).to_list(20000)
        return {"columns": [col("created_at", "Tanggal", "datetime"), col("purchase_no", "No. Pembelian"),
                            col("supplier_name", "Pemasok"), col("supplier_invoice", "No. Faktur"),
                            col("item_count", "Jml Item", "number"), col("payment_status", "Status"),
                            col("total", "Total", "money")],
                "rows": rows,
                "summary": [{"label": "Total Pembelian", "value": sum(r["total"] for r in rows), "type": "money"},
                            {"label": "Jumlah Pembelian", "value": len(rows), "type": "number"},
                            {"label": "Belum Lunas", "value": sum(r["total"] for r in rows if r["payment_status"] == "tempo"), "type": "money"}]}
    if rtype == "inventory":
        prods = await db.products.find({"deleted": {"$ne": True}}, {"_id": 0}).sort("name", 1).to_list(20000)
        today = datetime.now(WIB).strftime("%Y-%m-%d")
        rows = [{"sku": p["sku"], "name": p["name"], "category_name": p.get("category_name", ""), "unit": p["unit"],
                 "stock": p["stock"], "min_stock": p["min_stock"], "buy_price": p["buy_price"],
                 "sell_price": p["sell_price"], "value": p["stock"] * p["buy_price"],
                 "expiry_date": p.get("expiry_date") or "",
                 "status": "Kedaluwarsa" if p.get("expiry_date") and p["expiry_date"] < today
                 else "Menipis" if p["stock"] <= p["min_stock"] else "Aman"} for p in prods]
        return {"columns": [col("sku", "SKU"), col("name", "Produk"), col("category_name", "Kategori"),
                            col("unit", "Satuan"), col("stock", "Stok", "number"), col("min_stock", "Min", "number"),
                            col("buy_price", "Harga Beli", "money"), col("sell_price", "Harga Jual", "money"),
                            col("value", "Nilai Stok", "money"), col("expiry_date", "Kedaluwarsa", "date"),
                            col("status", "Status")],
                "rows": rows,
                "summary": [{"label": "Jumlah Produk", "value": len(rows), "type": "number"},
                            {"label": "Nilai Persediaan", "value": sum(r["value"] for r in rows), "type": "money"},
                            {"label": "Stok Menipis", "value": sum(1 for r in rows if r["status"] == "Menipis"), "type": "number"}]}
    if rtype == "top-products":
        txs = await completed_tx(s, e)
        rows = await top_products([t["id"] for t in txs], 50)
        return {"columns": [col("name", "Produk"), col("unit", "Satuan"), col("qty", "Terjual", "number"),
                            col("revenue", "Omzet", "money"), col("profit", "Laba Kotor", "money")],
                "rows": rows,
                "summary": [{"label": "Produk Terjual", "value": len(rows), "type": "number"},
                            {"label": "Total Omzet", "value": sum(r["revenue"] for r in rows), "type": "money"}]}
    if rtype == "payment-methods":
        q = {"status": "valid"}
        rng = date_range(s, e)
        if rng:
            q["created_at"] = rng
        agg = {}
        async for p in db.payments.find(q, {"_id": 0}):
            a = agg.setdefault(p["method"], {"count": 0, "amount": 0})
            a["count"] += 1
            a["amount"] += p["amount"]
        txs = await completed_tx(s, e)
        outstanding = sum(t["outstanding"] for t in txs if t["payment_method"] == "tempo")
        rows = [{"method": METHOD_LABEL.get(k, k), "count": v["count"], "amount": v["amount"]} for k, v in agg.items()]
        rows.append({"method": "Piutang Belum Dibayar", "count": sum(1 for t in txs if t["outstanding"] > 0), "amount": outstanding})
        return {"columns": [col("method", "Metode"), col("count", "Jumlah Pembayaran", "number"),
                            col("amount", "Nominal", "money")],
                "rows": rows,
                "summary": [{"label": "Total Diterima", "value": sum(v["amount"] for v in agg.values()), "type": "money"},
                            {"label": "Piutang Berjalan", "value": outstanding, "type": "money"}]}
    if rtype == "expenses":
        q = {}
        if s or e:
            q["date"] = {**({"$gte": s} if s else {}), **({"$lte": e} if e else {})}
        rows = await db.expenses.find(q, {"_id": 0}).sort("date", 1).to_list(20000)
        cats = {}
        for r in rows:
            cats[r["category"]] = cats.get(r["category"], 0) + r["amount"]
        return {"columns": [col("date", "Tanggal", "date"), col("category", "Kategori"), col("note", "Keterangan"),
                            col("user_name", "Dicatat oleh"), col("amount", "Nominal", "money")],
                "rows": rows,
                "summary": [{"label": "Total Pengeluaran", "value": sum(r["amount"] for r in rows), "type": "money"}] +
                           [{"label": k, "value": v, "type": "money"} for k, v in sorted(cats.items(), key=lambda x: -x[1])[:3]]}
    raise HTTPException(404, "Jenis laporan tidak dikenal")


async def expenses_sum(s, e):
    q = {}
    if s or e:
        q["date"] = {**({"$gte": s} if s else {}), **({"$lte": e} if e else {})}
    return sum(x["amount"] for x in await db.expenses.find(q, {"_id": 0}).to_list(20000))
