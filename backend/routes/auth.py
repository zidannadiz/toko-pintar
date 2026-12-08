from datetime import datetime, timezone, timedelta
from typing import Literal, Optional
from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, EmailStr, Field
from core import (db, new_id, now_iso, hash_password, verify_password, create_token, audit,
                  get_settings, any_user, manager)

router = APIRouter()
MAX_ATTEMPTS = 5
LOCK_MINUTES = 15


class LoginIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1)


class UserIn(BaseModel):
    name: str = Field(min_length=2, max_length=80)
    email: EmailStr
    role: Literal["admin", "pemilik", "kasir"]
    password: Optional[str] = None
    active: bool = True


class PasswordIn(BaseModel):
    old_password: str
    new_password: str


def public_user(u: dict) -> dict:
    return {k: v for k, v in u.items() if k not in ("_id", "password_hash")}


@router.post("/auth/login")
async def login(body: LoginIn, request: Request):
    email = body.email.lower()
    ident = f"{request.client.host if request.client else 'x'}:{email}"
    att = await db.login_attempts.find_one({"identifier": ident})
    if att and att.get("count", 0) >= MAX_ATTEMPTS:
        locked_at = datetime.fromisoformat(att["last"])
        if datetime.now(timezone.utc) - locked_at < timedelta(minutes=LOCK_MINUTES):
            raise HTTPException(429, f"Terlalu banyak percobaan gagal. Coba lagi dalam {LOCK_MINUTES} menit.")
        await db.login_attempts.delete_one({"identifier": ident})
    user = await db.users.find_one({"email": email})
    valid_password = await verify_password(body.password, user["password_hash"]) if user else False
    if not valid_password:
        await db.login_attempts.update_one({"identifier": ident},
                                           {"$inc": {"count": 1}, "$set": {"last": now_iso()}}, upsert=True)
        raise HTTPException(401, "Email atau kata sandi salah")
    if not user.get("active", True):
        raise HTTPException(403, "Akun Anda dinonaktifkan. Hubungi admin.")
    await db.login_attempts.delete_one({"identifier": ident})
    settings = await get_settings()
    await db.users.update_one({"id": user["id"]}, {"$set": {"last_login": now_iso()}})
    pu = public_user(user)
    await audit(pu, "login", "auth", user["id"], "Login berhasil")
    return {"token": create_token(user, int(settings["session_hours"])), "user": pu}


@router.get("/auth/me")
async def me(user: dict = Depends(any_user)):
    return user


@router.post("/auth/logout")
async def logout(user: dict = Depends(any_user)):
    await audit(user, "logout", "auth", user["id"], "Logout")
    return {"ok": True}


@router.post("/auth/change-password")
async def change_password(body: PasswordIn, user: dict = Depends(any_user)):
    settings = await get_settings()
    if len(body.new_password) < int(settings["min_password_length"]):
        raise HTTPException(400, f"Kata sandi minimal {settings['min_password_length']} karakter")
    full = await db.users.find_one({"id": user["id"]})
    valid_password = await verify_password(body.old_password, full["password_hash"]) if full else False
    if not valid_password:
        raise HTTPException(400, "Kata sandi lama salah")
    password_hash = await hash_password(body.new_password)
    await db.users.update_one({"id": user["id"]}, {"$set": {"password_hash": password_hash}})
    await audit(user, "ubah_password", "user", user["id"], "Mengubah kata sandi sendiri")
    return {"ok": True}


@router.get("/users")
async def list_users(user: dict = Depends(manager)):
    return await db.users.find({}, {"_id": 0, "password_hash": 0}).sort("created_at", 1).to_list(500)


def guard_admin_edit(actor: dict, role: str, target: Optional[dict] = None):
    if actor["role"] != "admin" and (role == "admin" or (target and target["role"] == "admin")):
        raise HTTPException(403, "Hanya admin yang dapat mengelola akun admin")


@router.post("/users")
async def create_user(body: UserIn, user: dict = Depends(manager)):
    guard_admin_edit(user, body.role)
    settings = await get_settings()
    if not body.password or len(body.password) < int(settings["min_password_length"]):
        raise HTTPException(400, f"Kata sandi minimal {settings['min_password_length']} karakter")
    email = body.email.lower()
    if await db.users.find_one({"email": email}):
        raise HTTPException(400, "Email sudah terdaftar")
    password_hash = await hash_password(body.password)
    doc = {"id": new_id(), "name": body.name.strip(), "email": email, "role": body.role,
           "active": body.active, "password_hash": password_hash, "created_at": now_iso()}
    await db.users.insert_one(doc)
    await audit(user, "tambah", "user", doc["id"], f"Menambah pengguna {email} ({body.role})")
    return public_user(doc)


@router.put("/users/{uid}")
async def update_user(uid: str, body: UserIn, user: dict = Depends(manager)):
    target = await db.users.find_one({"id": uid}, {"_id": 0})
    if not target:
        raise HTTPException(404, "Pengguna tidak ditemukan")
    guard_admin_edit(user, body.role, target)
    if uid == user["id"] and (not body.active or body.role != user["role"]):
        raise HTTPException(400, "Anda tidak dapat menonaktifkan atau mengubah peran akun sendiri")
    email = body.email.lower()
    if await db.users.find_one({"email": email, "id": {"$ne": uid}}):
        raise HTTPException(400, "Email sudah dipakai pengguna lain")
    upd = {"name": body.name.strip(), "email": email, "role": body.role, "active": body.active}
    if body.password:
        settings = await get_settings()
        if len(body.password) < int(settings["min_password_length"]):
            raise HTTPException(400, f"Kata sandi minimal {settings['min_password_length']} karakter")
        upd["password_hash"] = await hash_password(body.password)
    await db.users.update_one({"id": uid}, {"$set": upd})
    await audit(user, "ubah", "user", uid, f"Mengubah pengguna {email}" + (" + reset sandi" if body.password else ""))
    return await db.users.find_one({"id": uid}, {"_id": 0, "password_hash": 0})


@router.delete("/users/{uid}")
async def delete_user(uid: str, user: dict = Depends(manager)):
    target = await db.users.find_one({"id": uid}, {"_id": 0})
    if not target:
        raise HTTPException(404, "Pengguna tidak ditemukan")
    if uid == user["id"]:
        raise HTTPException(400, "Tidak dapat menghapus akun sendiri")
    guard_admin_edit(user, target["role"], target)
    if await db.transactions.count_documents({"cashier_id": uid}):
        await db.users.update_one({"id": uid}, {"$set": {"active": False}})
        await audit(user, "nonaktif", "user", uid, f"Menonaktifkan {target['email']} (punya riwayat transaksi)")
        return {"ok": True, "deactivated": True}
    await db.users.delete_one({"id": uid})
    await audit(user, "hapus", "user", uid, f"Menghapus pengguna {target['email']}")
    return {"ok": True}
