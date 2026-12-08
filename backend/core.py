"""Supabase-backed document adapter for the existing FastAPI routes.

The application originally used a Mongo-style API. Documents are stored in a
single indexed PostgreSQL table and filtered by SQL RPCs, so route behavior can
be retained while Supabase remains the source of truth.
"""
import asyncio
import contextvars
import hashlib
import hmac
import json
import os
import re
import secrets
import uuid
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
try:
    from pyodide.ffi import to_js
    from js import Object, Uint8Array, crypto, fetch
    _WORKERS_RUNTIME = True
except ImportError:  # Keep the existing local/Render runtime usable during migration.
    import httpx
    to_js = Object = Uint8Array = crypto = fetch = None
    _WORKERS_RUNTIME = False

_request_env = contextvars.ContextVar("worker_env", default=None)


def set_request_env(env):
    return _request_env.set(env)


def reset_request_env(token):
    _request_env.reset(token)


def get_env(name, default=""):
    env = _request_env.get()
    if env is not None:
        try:
            value = getattr(env, name)
            if value is not None:
                return str(value)
        except Exception:
            pass
    return os.getenv(name, default)


class FetchResponse:
    def __init__(self, status_code, body):
        self.status_code = status_code
        self.text = body
        self.is_error = status_code >= 400

    def json(self):
        return json.loads(self.text) if self.text else None


class SupabaseFetchClient:
    """Supabase REST client using the Workers Fetch API (no Python sockets)."""
    async def post(self, path, json=None, headers=None):
        return await self.request("POST", path, json=json, headers=headers)

    async def request(self, method, path, json=None, headers=None):
        url = get_env("SUPABASE_URL").rstrip("/")
        key = get_env("SUPABASE_SECRET_KEY")
        if not url or not key:
            raise RuntimeError("SUPABASE_URL dan SUPABASE_SECRET_KEY belum diatur")
        request_headers = {"apikey": key, "Content-Type": "application/json", **(headers or {})}
        if not key.startswith("sb_secret_"):
            request_headers["Authorization"] = f"Bearer {key}"
        if not _WORKERS_RUNTIME:
            response = await self._httpx().request(method, f"{url}/rest/v1{path}", json=json,
                                                   headers=request_headers, timeout=30)
            return FetchResponse(response.status_code, response.text)
        init = {"method": method, "headers": to_js(request_headers, dict_converter=Object.fromEntries)}
        if json is not None:
            init["body"] = __import__("json").dumps(json, separators=(",", ":"))
        response = await fetch(f"{url}/rest/v1{path}", to_js(init, dict_converter=Object.fromEntries))
        body = await response.text()
        return FetchResponse(int(response.status), str(body))

    def _httpx(self):
        client = getattr(self, "_local_client", None)
        if client is None:
            client = self._local_client = httpx.AsyncClient()
        return client

    async def aclose(self):
        if not _WORKERS_RUNTIME and getattr(self, "_local_client", None):
            await self._local_client.aclose()


client = SupabaseFetchClient()
WIB = ZoneInfo("Asia/Jakarta")
bearer = HTTPBearer(auto_error=False)


def _require_config():
    if not get_env("SUPABASE_URL") or not get_env("SUPABASE_SECRET_KEY"):
        raise RuntimeError("SUPABASE_URL dan SUPABASE_SECRET_KEY harus diatur pada environment backend")


async def _rpc(name, payload):
    _require_config()
    response = await client.post(f"/rpc/{name}", json=payload)
    if response.is_error:
        raise RuntimeError(f"Supabase {name}: {response.status_code} {response.text[:500]}")
    return response.json()


class Result:
    def __init__(self, matched=0, modified=0, deleted=0):
        self.matched_count, self.modified_count, self.deleted_count = matched, modified, deleted


class Cursor:
    def __init__(self, collection, query=None, projection=None):
        self.collection, self.query, self.projection = collection, query or {}, projection or {}
        self.order = []

    def sort(self, key, direction=None):
        if isinstance(key, list):
            self.order = key
        else:
            self.order = [(key, direction or 1)]
        return self

    async def to_list(self, length=None):
        rows = await _rpc("app_find_docs", {"p_collection": self.collection.name, "p_filter": self.query,
                                              "p_sort": self.order, "p_limit": length or 50000})
        return [_project(row, self.projection) for row in rows]

    def __aiter__(self):
        self._iter_task = asyncio.create_task(self.to_list())
        self._iter_rows = None
        self._iter_index = 0
        return self

    async def __anext__(self):
        if self._iter_rows is None:
            self._iter_rows = await self._iter_task
        if self._iter_index >= len(self._iter_rows):
            raise StopAsyncIteration
        row = self._iter_rows[self._iter_index]
        self._iter_index += 1
        return row


def _project(doc, projection):
    if not projection:
        return dict(doc)
    excluded = {k for k, v in projection.items() if not v}
    included = {k for k, v in projection.items() if v and k != "_id"}
    if included:
        return {k: doc[k] for k in included if k in doc}
    return {k: v for k, v in doc.items() if k not in excluded and k != "_id"}


class Collection:
    def __init__(self, name):
        self.name = name

    def find(self, query=None, projection=None):
        return Cursor(self, query, projection)

    async def find_one(self, query=None, projection=None):
        rows = await _rpc("app_find_docs", {"p_collection": self.name, "p_filter": query or {}, "p_sort": [], "p_limit": 1})
        return _project(rows[0], projection or {}) if rows else None

    async def count_documents(self, query=None):
        return int(await _rpc("app_count_docs", {"p_collection": self.name, "p_filter": query or {}}))

    async def insert_one(self, doc):
        _require_config()
        row = {"collection": self.name, "doc_id": str(doc.get("id") or uuid.uuid4()), "data": doc}
        response = await client.post("/app_documents", json=row, headers={"Prefer": "return=minimal"})
        if response.is_error:
            raise RuntimeError(f"Supabase insert: {response.status_code} {response.text[:500]}")
        return Result(matched=1, modified=1)

    async def insert_many(self, docs):
        if not docs:
            return Result()
        _require_config()
        rows = [{"collection": self.name, "doc_id": str(d.get("id") or uuid.uuid4()), "data": d} for d in docs]
        response = await client.post("/app_documents", json=rows, headers={"Prefer": "return=minimal"})
        if response.is_error:
            raise RuntimeError(f"Supabase insert: {response.status_code} {response.text[:500]}")
        return Result(matched=len(rows), modified=len(rows))

    async def update_one(self, query, update, upsert=False):
        return await self._update(query, update, upsert, False)

    async def update_many(self, query, update):
        return await self._update(query, update, False, True)

    async def _update(self, query, update, upsert, many):
        result = await _rpc("app_update_docs", {"p_collection": self.name, "p_filter": query,
                                                "p_update": update, "p_upsert": upsert, "p_many": many})
        return Result(result.get("matched", 0), result.get("modified", 0))

    async def delete_one(self, query):
        return await self._delete(query, False)

    async def delete_many(self, query):
        return await self._delete(query, True)

    async def _delete(self, query, many):
        result = await _rpc("app_delete_docs", {"p_collection": self.name, "p_filter": query or {}, "p_many": many})
        return Result(deleted=int(result or 0))

    def aggregate(self, pipeline):
        return AggregateCursor(self, pipeline)


class Database:
    def __getattr__(self, name):
        return Collection(name)

    def __getitem__(self, name):
        return Collection(name)


class AggregateCursor:
    def __init__(self, collection, pipeline):
        self.collection, self.pipeline = collection, pipeline

    async def to_list(self, length=None):
        rows = await self.collection.find(next((x["$match"] for x in self.pipeline if "$match" in x), {})).to_list(None)
        for stage in self.pipeline:
            if "$group" in stage:
                spec = stage["$group"]
                groups = {}
                for row in rows:
                    key = _expr(spec["_id"], row)
                    bucket = groups.setdefault(str(key), {"_id": key})
                    for name, op in spec.items():
                        if name == "_id":
                            continue
                        operator, expr = next(iter(op.items()))
                        value = _expr(expr, row)
                        if operator == "$first": bucket.setdefault(name, value)
                        elif operator == "$sum": bucket[name] = bucket.get(name, 0) + (value or 0)
                rows = list(groups.values())
            elif "$sort" in stage:
                for key, direction in reversed(list(stage["$sort"].items())):
                    rows.sort(key=lambda r: r.get(key), reverse=direction < 0)
            elif "$limit" in stage:
                rows = rows[:stage["$limit"]]
        return rows[:length] if length else rows


def _expr(expr, doc):
    if isinstance(expr, str) and expr.startswith("$"): return doc.get(expr[1:])
    if isinstance(expr, dict):
        if "$ifNull" in expr:
            value = _expr(expr["$ifNull"][0], doc)
            return value if value is not None else _expr(expr["$ifNull"][1], doc)
        if "$subtract" in expr: return _expr(expr["$subtract"][0], doc) - _expr(expr["$subtract"][1], doc)
        if "$multiply" in expr: return _expr(expr["$multiply"][0], doc) * _expr(expr["$multiply"][1], doc)
    return expr


db = Database()


def new_id(): return str(uuid.uuid4())
def now_iso(): return datetime.now(timezone.utc).isoformat()
def money(value): return round(float(value or 0) + 1e-9, 2)
def unit_price(product, qty):
    return min([product["sell_price"]] + [t["price"] for t in product.get("wholesale_tiers", []) if qty >= t["min_qty"]])


def date_range(start, end):
    result = {}
    if start: result["$gte"] = start
    if end: result["$lte"] = end + "T23:59:59.999999+00:00"
    return result or None


def wib_day(value):
    if isinstance(value, str): value = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if value.tzinfo is None: value = value.replace(tzinfo=timezone.utc)
    return value.astimezone(WIB).strftime("%Y-%m-%d")


async def _password_digest(password, salt, rounds):
    if not _WORKERS_RUNTIME:
        return hashlib.pbkdf2_hmac("sha256", password, salt, rounds)

    password_bytes = Uint8Array.new(len(password))
    password_bytes.assign(password)
    salt_bytes = Uint8Array.new(len(salt))
    salt_bytes.assign(salt)
    key_usages = to_js(["deriveBits"])
    key = await crypto.subtle.importKey(
        "raw", password_bytes, to_js({"name": "PBKDF2"}, dict_converter=Object.fromEntries),
        False, key_usages,
    )
    params = to_js(
        {"name": "PBKDF2", "salt": salt_bytes, "iterations": rounds, "hash": "SHA-256"},
        dict_converter=Object.fromEntries,
    )
    result = await crypto.subtle.deriveBits(params, key, 256)
    return bytes(Uint8Array.new(result).to_py())


async def hash_password(password):
    salt = secrets.token_bytes(16)
    digest = await _password_digest(password.encode(), salt, 310000)
    return "pbkdf2_sha256$310000$" + salt.hex() + "$" + digest.hex()


async def verify_password(password, encoded):
    try:
        _, rounds, salt, digest = encoded.split("$")
        actual = (await _password_digest(password.encode(), bytes.fromhex(salt), int(rounds))).hex()
        return hmac.compare_digest(actual, digest)
    except Exception: return False


def create_token(user, hours=12):
    import base64
    payload = json.dumps({"sub": user["id"], "exp": int((datetime.now(timezone.utc) + timedelta(hours=hours)).timestamp())}, separators=(",", ":")).encode()
    body = base64.urlsafe_b64encode(payload).rstrip(b"=").decode()
    sig = hmac.new(get_env("JWT_SECRET").encode(), body.encode(), hashlib.sha256).digest()
    return body + "." + base64.urlsafe_b64encode(sig).rstrip(b"=").decode()


def _decode_token(token):
    import base64
    try:
        body, signature = token.split(".", 1)
        expected = base64.urlsafe_b64encode(hmac.new(get_env("JWT_SECRET").encode(), body.encode(), hashlib.sha256).digest()).rstrip(b"=").decode()
        if not hmac.compare_digest(signature, expected): return None
        data = json.loads(base64.urlsafe_b64decode(body + "=" * (-len(body) % 4)))
        return data if data.get("exp", 0) > datetime.now(timezone.utc).timestamp() else None
    except Exception: return None


async def any_user(credentials: HTTPAuthorizationCredentials = Depends(bearer)):
    data = _decode_token(credentials.credentials) if credentials else None
    user = await db.users.find_one({"id": data["sub"], "active": {"$ne": False}}, {"_id": 0, "password_hash": 0}) if data else None
    if not user: raise HTTPException(401, "Sesi tidak valid. Silakan masuk kembali.")
    return user


async def manager(user=Depends(any_user)):
    if user["role"] not in ("admin", "pemilik"): raise HTTPException(403, "Akses khusus pengelola")
    return user


async def admin_only(user=Depends(any_user)):
    if user["role"] != "admin": raise HTTPException(403, "Akses khusus admin")
    return user


async def audit(user, action, entity, entity_id="", detail=""):
    await db.audit_logs.insert_one({"id": new_id(), "created_at": now_iso(), "user_id": user.get("id"),
                                    "user_name": user.get("name"), "action": action, "entity": entity,
                                    "entity_id": entity_id, "detail": detail})


async def add_movement(product, kind, qty, stock_after, user, reference_type="", reference_id="", note=""):
    await db.stock_movements.insert_one({"id": new_id(), "product_id": product["id"], "product_name": product["name"],
        "sku": product.get("sku", ""), "type": kind, "qty": qty, "stock_after": stock_after,
        "reference_type": reference_type, "reference_id": reference_id, "note": note,
        "user_id": user.get("id"), "user_name": user.get("name"), "created_at": now_iso()})


async def change_stock(pid, delta, require_stock=True):
    return await _rpc("app_adjust_stock", {"p_id": pid, "p_delta": delta, "p_require_stock": require_stock})


DEFAULT_SETTINGS = {"key": "store", "store_name": "Toko Pintar", "address": "", "phone": "", "receipt_footer": "",
    "tax_enabled": False, "tax_rate": 0, "kasir_can_discount": False, "max_discount_percent": 0, "paper_width": "58",
    "auto_print": False, "session_hours": 12, "min_password_length": 8, "expiry_warning_days": 30}


async def get_settings():
    saved = await db.settings.find_one({"key": "store"})
    return {**DEFAULT_SETTINGS, **(saved or {})}


async def next_number(prefix):
    today = datetime.now(WIB).strftime("%Y%m%d")
    key = f"{prefix}-{today}"
    count = await _rpc("app_next_counter", {"p_key": key})
    return f"{prefix}-{today}-{int(count):04d}"


async def open_shift_of(user):
    return await db.cash_shifts.find_one({"user_id": user["id"], "status": "open"})
