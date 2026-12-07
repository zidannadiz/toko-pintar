from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from core import db, new_id, now_iso, audit, any_user, manager

router = APIRouter()


class ContactIn(BaseModel):
    name: str = Field(min_length=2, max_length=100)
    phone: str = Field("", max_length=30)
    address: str = Field("", max_length=300)
    note: str = Field("", max_length=300)


def register(coll: str, label: str, write_dep):
    @router.get(f"/{coll}", name=f"list_{coll}")
    async def list_items(q: str = "", user: dict = Depends(any_user)):
        query = {}
        if q:
            query["$or"] = [{"name": {"$regex": q, "$options": "i"}}, {"phone": {"$regex": q, "$options": "i"}}]
        return await db[coll].find(query, {"_id": 0}).sort("name", 1).to_list(2000)

    @router.post(f"/{coll}", name=f"create_{coll}")
    async def create_item(body: ContactIn, user: dict = Depends(write_dep)):
        doc = {"id": new_id(), **body.model_dump(), "name": body.name.strip(), "created_at": now_iso()}
        if coll == "customers":
            doc["debt"] = 0.0
        await db[coll].insert_one(doc)
        doc.pop("_id", None)
        await audit(user, "tambah", label, doc["id"], doc["name"])
        return doc

    @router.put(f"/{coll}/{{cid}}", name=f"update_{coll}")
    async def update_item(cid: str, body: ContactIn, user: dict = Depends(write_dep)):
        res = await db[coll].update_one({"id": cid}, {"$set": {**body.model_dump(), "name": body.name.strip()}})
        if not res.matched_count:
            raise HTTPException(404, f"{label.title()} tidak ditemukan")
        await audit(user, "ubah", label, cid, body.name)
        return await db[coll].find_one({"id": cid}, {"_id": 0})

    @router.delete(f"/{coll}/{{cid}}", name=f"delete_{coll}")
    async def delete_item(cid: str, user: dict = Depends(manager)):
        doc = await db[coll].find_one({"id": cid}, {"_id": 0})
        if not doc:
            raise HTTPException(404, f"{label.title()} tidak ditemukan")
        if coll == "customers" and doc.get("debt", 0) > 0:
            raise HTTPException(400, "Pelanggan masih memiliki piutang")
        await db[coll].delete_one({"id": cid})
        await audit(user, "hapus", label, cid, doc["name"])
        return {"ok": True}


register("customers", "pelanggan", any_user)
register("suppliers", "pemasok", manager)
