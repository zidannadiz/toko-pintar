import os

from core import db, hash_password, new_id, now_iso, DEFAULT_SETTINGS


async def seed_all():
    """Initialize store settings and, when configured, the first admin account."""
    if not await db.settings.find_one({"key": "store"}):
        await db.settings.insert_one(DEFAULT_SETTINGS)

    email = os.getenv("INITIAL_ADMIN_EMAIL", "").strip().lower()
    password = os.getenv("INITIAL_ADMIN_PASSWORD", "")
    if bool(email) != bool(password):
        raise RuntimeError("INITIAL_ADMIN_EMAIL dan INITIAL_ADMIN_PASSWORD harus diisi bersama")
    if password and len(password) < DEFAULT_SETTINGS["min_password_length"]:
        raise RuntimeError("INITIAL_ADMIN_PASSWORD harus minimal 8 karakter")
    if email and password and not await db.users.find_one({"email": email}):
        await db.users.insert_one({
            "id": new_id(), "name": os.getenv("INITIAL_ADMIN_NAME", "Admin"), "email": email,
            "role": "admin", "active": True, "password_hash": hash_password(password), "created_at": now_iso(),
        })
