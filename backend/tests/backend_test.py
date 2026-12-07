"""Comprehensive backend regression tests for TokoPOS."""
import os
import time
from datetime import datetime, timedelta, timezone

import pytest
import requests

BASE_URL = os.environ["REACT_APP_BACKEND_URL"].rstrip("/") if os.environ.get("REACT_APP_BACKEND_URL") else "https://toko-pintar-18.preview.emergentagent.com"

ADMIN = ("mbinrang@gmail.com", "TokoAdmin#2026")
PEMILIK = ("pemilik@tokopos.id", "Pemilik#2026")
KASIR = ("kasir@tokopos.id", "Kasir#2026")


# ---------- helpers ----------
def _login(email, password):
    r = requests.post(f"{BASE_URL}/api/auth/login", json={"email": email, "password": password}, timeout=20)
    assert r.status_code == 200, f"login failed {email}: {r.status_code} {r.text}"
    return r.json()["token"]


def _h(token):
    return {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}


@pytest.fixture(scope="session")
def admin_token():
    return _login(*ADMIN)


@pytest.fixture(scope="session")
def pemilik_token():
    return _login(*PEMILIK)


@pytest.fixture(scope="session")
def kasir_token():
    return _login(*KASIR)


@pytest.fixture(scope="session")
def unique_tag():
    return f"TEST_{int(time.time())}"


# ---------- Auth / Role-based access ----------
class TestAuth:
    def test_login_admin(self):
        t = _login(*ADMIN)
        assert isinstance(t, str) and len(t) > 20

    def test_login_wrong_password(self):
        r = requests.post(f"{BASE_URL}/api/auth/login",
                          json={"email": "wrong-does-not-exist@example.com", "password": "nope"})
        assert r.status_code == 401

    def test_me_endpoint(self, admin_token):
        r = requests.get(f"{BASE_URL}/api/auth/me", headers=_h(admin_token))
        assert r.status_code == 200
        d = r.json()
        assert d["role"] == "admin"
        assert "password_hash" not in d

    def test_no_token_401(self):
        r = requests.get(f"{BASE_URL}/api/auth/me")
        assert r.status_code == 401


class TestRoleRestrictions:
    """kasir must not reach manager endpoints"""
    def test_kasir_blocked_dashboard(self, kasir_token):
        r = requests.get(f"{BASE_URL}/api/dashboard", headers=_h(kasir_token))
        assert r.status_code == 403

    def test_kasir_blocked_products_post(self, kasir_token):
        r = requests.post(f"{BASE_URL}/api/products", headers=_h(kasir_token),
                          json={"name": "x", "sku": "x", "unit": "pcs", "buy_price": 1, "sell_price": 1})
        assert r.status_code == 403

    def test_kasir_blocked_reports(self, kasir_token):
        r = requests.get(f"{BASE_URL}/api/reports/sales", headers=_h(kasir_token))
        assert r.status_code == 403

    def test_kasir_blocked_users(self, kasir_token):
        r = requests.get(f"{BASE_URL}/api/users", headers=_h(kasir_token))
        assert r.status_code == 403

    def test_pemilik_cannot_create_admin(self, pemilik_token):
        r = requests.post(f"{BASE_URL}/api/users", headers=_h(pemilik_token),
                          json={"name": "Hacker", "email": "fakeadmin_test@x.com", "role": "admin",
                                "password": "Password#2026"})
        assert r.status_code == 403


# ---------- Catalog ----------
class TestCatalog:
    def test_list_products(self, admin_token):
        r = requests.get(f"{BASE_URL}/api/products", headers=_h(admin_token))
        assert r.status_code == 200
        data = r.json()
        assert isinstance(data, list) and len(data) >= 1

    def test_product_lookup_barcode(self, admin_token):
        r = requests.get(f"{BASE_URL}/api/products/lookup/8991001000011", headers=_h(admin_token))
        assert r.status_code == 200
        assert "Semen Tiga Roda" in r.json()["name"]

    def test_product_lookup_404(self, admin_token):
        r = requests.get(f"{BASE_URL}/api/products/lookup/UNKNOWN999", headers=_h(admin_token))
        assert r.status_code == 404

    def test_list_categories(self, admin_token):
        r = requests.get(f"{BASE_URL}/api/categories", headers=_h(admin_token))
        assert r.status_code == 200 and len(r.json()) >= 1

    def test_product_sell_lt_buy_rejected(self, admin_token, unique_tag):
        r = requests.post(f"{BASE_URL}/api/products", headers=_h(admin_token),
                          json={"name": f"{unique_tag}_bad", "sku": f"{unique_tag}B", "unit": "pcs",
                                "buy_price": 100, "sell_price": 50})
        assert r.status_code == 400

    def test_product_crud_and_duplicate(self, admin_token, unique_tag):
        payload = {"name": f"{unique_tag}_P", "sku": f"{unique_tag}SKU", "barcode": f"{unique_tag}BC",
                   "unit": "pcs", "buy_price": 1000, "sell_price": 2000, "stock": 5, "min_stock": 1}
        r = requests.post(f"{BASE_URL}/api/products", headers=_h(admin_token), json=payload)
        assert r.status_code == 200, r.text
        pid = r.json()["id"]
        # duplicate SKU
        r2 = requests.post(f"{BASE_URL}/api/products", headers=_h(admin_token),
                           json={**payload, "name": f"{unique_tag}_P2"})
        assert r2.status_code == 400
        # update
        r3 = requests.put(f"{BASE_URL}/api/products/{pid}", headers=_h(admin_token),
                          json={**payload, "sell_price": 2500})
        assert r3.status_code == 200
        assert r3.json()["sell_price"] == 2500
        # delete
        r4 = requests.delete(f"{BASE_URL}/api/products/{pid}", headers=_h(admin_token))
        assert r4.status_code == 200

    def test_category_crud_and_delete_blocked(self, admin_token, unique_tag):
        r = requests.post(f"{BASE_URL}/api/categories", headers=_h(admin_token),
                          json={"name": f"{unique_tag}_cat", "store_type": "umum"})
        assert r.status_code == 200
        cid = r.json()["id"]
        # delete empty category
        r2 = requests.delete(f"{BASE_URL}/api/categories/{cid}", headers=_h(admin_token))
        assert r2.status_code == 200
        # try delete a used category (first non-empty one)
        cats = requests.get(f"{BASE_URL}/api/categories", headers=_h(admin_token)).json()
        used = next((c for c in cats if c["product_count"] > 0), None)
        if used:
            rb = requests.delete(f"{BASE_URL}/api/categories/{used['id']}", headers=_h(admin_token))
            assert rb.status_code == 400


# ---------- Shift ----------
class TestShift:
    def test_admin_has_shift(self, admin_token):
        r = requests.get(f"{BASE_URL}/api/shifts/current", headers=_h(admin_token))
        assert r.status_code == 200
        # may be None if closed; summary must exist when present
        shift = r.json()
        if shift:
            assert "summary" in shift

    def test_open_shift_duplicate_blocked(self, admin_token):
        r = requests.get(f"{BASE_URL}/api/shifts/current", headers=_h(admin_token))
        if r.json():
            r2 = requests.post(f"{BASE_URL}/api/shifts/open", headers=_h(admin_token),
                               json={"opening_cash": 10000, "note": "dup"})
            assert r2.status_code == 400


# ---------- Dashboard & Reports ----------
class TestDashboardReports:
    def test_dashboard(self, admin_token):
        r = requests.get(f"{BASE_URL}/api/dashboard", headers=_h(admin_token))
        assert r.status_code == 200
        d = r.json()
        for k in ("today", "period", "chart", "top_products", "low_stock", "product_count"):
            assert k in d

    @pytest.mark.parametrize("rtype", ["sales", "profit", "purchases", "inventory",
                                       "top-products", "payment-methods", "expenses"])
    def test_report_types(self, admin_token, rtype):
        r = requests.get(f"{BASE_URL}/api/reports/{rtype}", headers=_h(admin_token))
        assert r.status_code == 200, f"{rtype}: {r.text}"
        d = r.json()
        assert "columns" in d and "rows" in d and "summary" in d


# ---------- Transactions / Sales flow ----------
class TestSalesFlow:
    def _ensure_shift(self, token):
        s = requests.get(f"{BASE_URL}/api/shifts/current", headers=_h(token)).json()
        if not s:
            r = requests.post(f"{BASE_URL}/api/shifts/open", headers=_h(token),
                              json={"opening_cash": 100000, "note": "test"})
            assert r.status_code == 200

    def _first_in_stock_products(self, token, n=2):
        prods = requests.get(f"{BASE_URL}/api/products", headers=_h(token)).json()
        return [p for p in prods if p["stock"] > 5 and p["active"] and not p.get("deleted")][:n]

    def test_cash_transaction_insufficient(self, admin_token):
        self._ensure_shift(admin_token)
        p = self._first_in_stock_products(admin_token, 1)[0]
        payload = {"items": [{"product_id": p["id"], "qty": 1, "discount": 0}],
                   "discount": 0, "method": "tunai", "amount_paid": 1, "reference": ""}
        r = requests.post(f"{BASE_URL}/api/transactions", headers=_h(admin_token), json=payload)
        assert r.status_code == 400

    def test_cash_transaction_success_stock_decreases(self, admin_token):
        self._ensure_shift(admin_token)
        p = self._first_in_stock_products(admin_token, 1)[0]
        before = p["stock"]
        total_est = p["sell_price"] * 2
        payload = {"items": [{"product_id": p["id"], "qty": 2, "discount": 0}],
                   "discount": 0, "method": "tunai", "amount_paid": total_est * 2, "reference": "",
                   "note": "TEST_cash"}
        r = requests.post(f"{BASE_URL}/api/transactions", headers=_h(admin_token), json=payload)
        assert r.status_code == 200, r.text
        tx = r.json()
        assert tx["change"] >= 0
        assert tx["status"] == "completed"
        # verify stock decreased
        p2 = requests.get(f"{BASE_URL}/api/products", headers=_h(admin_token)).json()
        new_stock = next(x["stock"] for x in p2 if x["id"] == p["id"])
        assert new_stock == before - 2
        # tax check
        expected_tax = round(tx["subtotal"] * tx["tax_rate"] / 100)
        assert abs(tx["tax"] - expected_tax) <= 1
        # movements
        mv = requests.get(f"{BASE_URL}/api/stock/movements?product_id={p['id']}", headers=_h(admin_token)).json()
        assert any(m["ref_id"] == tx["id"] and m["type"] == "sale" for m in mv)
        # store for later tests
        pytest.last_tx_id = tx["id"]
        pytest.last_tx_product_id = p["id"]

    def test_transfer_requires_reference(self, admin_token):
        self._ensure_shift(admin_token)
        p = self._first_in_stock_products(admin_token, 1)[0]
        payload = {"items": [{"product_id": p["id"], "qty": 1, "discount": 0}],
                   "discount": 0, "method": "transfer", "amount_paid": 0, "reference": ""}
        r = requests.post(f"{BASE_URL}/api/transactions", headers=_h(admin_token), json=payload)
        assert r.status_code == 400

    def test_stock_cannot_go_negative(self, admin_token):
        self._ensure_shift(admin_token)
        p = self._first_in_stock_products(admin_token, 1)[0]
        payload = {"items": [{"product_id": p["id"], "qty": p["stock"] + 9999, "discount": 0}],
                   "discount": 0, "method": "tunai", "amount_paid": 99999999, "reference": ""}
        r = requests.post(f"{BASE_URL}/api/transactions", headers=_h(admin_token), json=payload)
        assert r.status_code == 400

    def test_tempo_requires_customer_and_due(self, admin_token):
        self._ensure_shift(admin_token)
        p = self._first_in_stock_products(admin_token, 1)[0]
        payload = {"items": [{"product_id": p["id"], "qty": 1, "discount": 0}],
                   "discount": 0, "method": "tempo", "amount_paid": 0, "reference": ""}
        r = requests.post(f"{BASE_URL}/api/transactions", headers=_h(admin_token), json=payload)
        assert r.status_code == 400

    def test_tempo_creates_outstanding_and_settle(self, admin_token):
        self._ensure_shift(admin_token)
        customers = requests.get(f"{BASE_URL}/api/customers", headers=_h(admin_token)).json()
        assert customers, "need at least one customer"
        c = customers[0]
        p = self._first_in_stock_products(admin_token, 1)[0]
        due = (datetime.now(timezone.utc) + timedelta(days=7)).strftime("%Y-%m-%d")
        payload = {"items": [{"product_id": p["id"], "qty": 1, "discount": 0}],
                   "discount": 0, "customer_id": c["id"], "method": "tempo", "amount_paid": 0,
                   "due_date": due, "reference": ""}
        r = requests.post(f"{BASE_URL}/api/transactions", headers=_h(admin_token), json=payload)
        assert r.status_code == 200, r.text
        tx = r.json()
        assert tx["outstanding"] > 0
        tid = tx["id"]
        # settle partial
        r2 = requests.post(f"{BASE_URL}/api/transactions/{tid}/settle", headers=_h(admin_token),
                           json={"amount": tx["outstanding"], "method": "tunai", "reference": ""})
        assert r2.status_code == 200
        assert r2.json()["outstanding"] == 0

    def test_return_partial(self, admin_token):
        tid = getattr(pytest, "last_tx_id", None)
        pid = getattr(pytest, "last_tx_product_id", None)
        if not tid:
            pytest.skip("no prior tx")
        payload = {"transaction_id": tid, "items": [{"product_id": pid, "qty": 1}],
                   "reason": "TEST_return", "restock": True}
        r = requests.post(f"{BASE_URL}/api/returns", headers=_h(admin_token), json=payload)
        assert r.status_code == 200, r.text
        assert r.json()["refund_amount"] > 0

    def test_void_blocked_after_return(self, admin_token):
        tid = getattr(pytest, "last_tx_id", None)
        if not tid:
            pytest.skip()
        r = requests.post(f"{BASE_URL}/api/transactions/{tid}/void", headers=_h(admin_token),
                          json={"reason": "test void"})
        assert r.status_code == 400

    def test_void_by_kasir_forbidden(self, kasir_token, admin_token):
        # make a tx as admin, then try to void as kasir
        self._ensure_shift(admin_token)
        p = self._first_in_stock_products(admin_token, 1)[0]
        total_est = p["sell_price"] * 1
        payload = {"items": [{"product_id": p["id"], "qty": 1, "discount": 0}],
                   "discount": 0, "method": "tunai", "amount_paid": total_est * 2, "reference": ""}
        r = requests.post(f"{BASE_URL}/api/transactions", headers=_h(admin_token), json=payload)
        tid = r.json()["id"]
        rv = requests.post(f"{BASE_URL}/api/transactions/{tid}/void", headers=_h(kasir_token),
                           json={"reason": "test"})
        assert rv.status_code == 403
        # cleanup: admin voids
        requests.post(f"{BASE_URL}/api/transactions/{tid}/void", headers=_h(admin_token),
                      json={"reason": "cleanup"})


# ---------- Inventory ----------
class TestInventory:
    def test_adjust_in(self, admin_token):
        prods = requests.get(f"{BASE_URL}/api/products", headers=_h(admin_token)).json()
        p = prods[0]
        before = p["stock"]
        r = requests.post(f"{BASE_URL}/api/stock/adjust", headers=_h(admin_token),
                          json={"product_id": p["id"], "type": "in", "qty": 5, "note": "TEST_adjust"})
        assert r.status_code == 200
        assert r.json()["stock"] == before + 5
        # roll back
        requests.post(f"{BASE_URL}/api/stock/adjust", headers=_h(admin_token),
                      json={"product_id": p["id"], "type": "out", "qty": 5, "note": "TEST_rollback"})


# ---------- Partners / Customers ----------
class TestPartners:
    def test_customer_crud(self, admin_token, unique_tag):
        r = requests.post(f"{BASE_URL}/api/customers", headers=_h(admin_token),
                          json={"name": f"{unique_tag}_cust", "phone": "08"})
        assert r.status_code == 200
        cid = r.json()["id"]
        r2 = requests.delete(f"{BASE_URL}/api/customers/{cid}", headers=_h(admin_token))
        assert r2.status_code == 200


# ---------- Settings & System ----------
class TestSystem:
    def test_settings_read(self, admin_token):
        r = requests.get(f"{BASE_URL}/api/settings", headers=_h(admin_token))
        assert r.status_code == 200
        assert "tax_rate" in r.json()

    def test_audit_logs(self, admin_token):
        r = requests.get(f"{BASE_URL}/api/audit-logs", headers=_h(admin_token))
        assert r.status_code == 200 and isinstance(r.json(), list)

    def test_backup_download(self, admin_token):
        r = requests.get(f"{BASE_URL}/api/backup", headers=_h(admin_token))
        assert r.status_code == 200
        assert "application/json" in r.headers.get("content-type", "")
        assert '"app": "tokopos"' in r.text[:200]

    def test_kasir_cannot_restore(self, kasir_token):
        r = requests.post(f"{BASE_URL}/api/restore", headers={"Authorization": f"Bearer {kasir_token}"},
                          files={"file": ("x.json", b"{}", "application/json")})
        assert r.status_code == 403
