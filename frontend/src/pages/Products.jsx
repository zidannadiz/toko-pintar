import { useEffect, useRef, useState } from "react";
import { Plus, Pencil, Trash2, Upload, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { ConfirmDialog, DataTable, Field, NativeSelect, PageHeader, Pill, ProductImage } from "@/components/common";
import { api, errMsg, rp, num } from "@/lib/api";

const UNITS = ["Pcs", "Sak", "Kg", "Batang", "Meter", "Liter", "Botol", "Bungkus", "Sachet", "Kaleng", "Pail", "Dus", "Karung", "Unit", "Roll", "Lembar"];
const EMPTY = { name: "", sku: "", barcode: "", category_id: "", unit: "Pcs", buy_price: "", sell_price: "", stock: "", min_stock: "", image_path: "", active: true };

function ProductForm({ open, onOpenChange, initial, categories, onSaved }) {
  const [f, setF] = useState(EMPTY);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef(null);
  useEffect(() => {
    if (open) setF(initial ? { ...EMPTY, ...initial, category_id: initial.category_id || "" } : EMPTY);
  }, [open, initial]);
  const set = (k) => (e) => setF({ ...f, [k]: e?.target ? e.target.value : e });

  const upload = async (file) => {
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const { data } = await api.post("/upload", fd);
      setF((prev) => ({ ...prev, image_path: data.path }));
      toast.success("Foto diunggah");
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setUploading(false);
    }
  };

  const submit = async (e) => {
    e.preventDefault();
    const body = { ...f, category_id: f.category_id || null, buy_price: Number(f.buy_price), sell_price: Number(f.sell_price), stock: Number(f.stock || 0), min_stock: Number(f.min_stock || 0) };
    try {
      if (initial) await api.put(`/products/${initial.id}`, body);
      else await api.post("/products", body);
      toast.success("Produk disimpan");
      onSaved();
    } catch (err) {
      toast.error(errMsg(err));
    }
  };

  const margin = Number(f.sell_price) - Number(f.buy_price);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto bg-white" data-testid="product-form-dialog">
        <DialogHeader><DialogTitle>{initial ? "Ubah Produk" : "Tambah Produk"}</DialogTitle></DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <div className="flex items-center gap-4">
            <ProductImage path={f.image_path} className="h-20 w-20" />
            <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => upload(e.target.files?.[0])} data-testid="product-image-input" />
            <Button type="button" variant="outline" onClick={() => fileRef.current?.click()} disabled={uploading} data-testid="product-image-upload-btn">
              {uploading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Upload className="mr-2 h-4 w-4" />} Unggah Foto
            </Button>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Nama produk" className="sm:col-span-2"><Input required value={f.name} onChange={set("name")} data-testid="product-name-input" /></Field>
            <Field label="SKU / Kode"><Input required value={f.sku} onChange={set("sku")} data-testid="product-sku-input" /></Field>
            <Field label="Barcode"><Input value={f.barcode} onChange={set("barcode")} data-testid="product-barcode-input" /></Field>
            <Field label="Kategori"><NativeSelect value={f.category_id} onChange={set("category_id")} placeholder="Tanpa kategori" testid="product-category-select" options={categories.map((c) => ({ value: c.id, label: c.name }))} /></Field>
            <Field label="Satuan"><NativeSelect value={f.unit} onChange={set("unit")} testid="product-unit-select" options={UNITS.map((u) => ({ value: u, label: u }))} /></Field>
            <Field label="Harga beli (Rp)"><Input type="number" min="0" required value={f.buy_price} onChange={set("buy_price")} data-testid="product-buy-price-input" /></Field>
            <Field label="Harga jual (Rp)" hint={f.sell_price !== "" ? `Untung per ${f.unit}: ${rp(margin)}` : ""}><Input type="number" min="0" required value={f.sell_price} onChange={set("sell_price")} data-testid="product-sell-price-input" /></Field>
            <Field label="Stok awal" hint={initial ? "Ubah stok lewat menu Persediaan" : ""}><Input type="number" min="0" step="any" disabled={!!initial} value={f.stock} onChange={set("stock")} data-testid="product-stock-input" /></Field>
            <Field label="Stok minimum (peringatan)"><Input type="number" min="0" step="any" value={f.min_stock} onChange={set("min_stock")} data-testid="product-min-stock-input" /></Field>
          </div>
          <label className="flex items-center gap-3 text-sm font-semibold"><Switch checked={f.active} onCheckedChange={set("active")} data-testid="product-active-switch" /> Aktif dijual di kasir</label>
          <DialogFooter><Button type="submit" data-testid="product-save-btn">Simpan</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function CategoryTab({ categories, reload }) {
  const [edit, setEdit] = useState(null);
  const [f, setF] = useState({ name: "", store_type: "umum" });
  const [del, setDel] = useState(null);
  const openForm = (c) => { setF(c ? { name: c.name, store_type: c.store_type } : { name: "", store_type: "umum" }); setEdit(c || "new"); };
  const save = async (e) => {
    e.preventDefault();
    try {
      if (edit === "new") await api.post("/categories", f);
      else await api.put(`/categories/${edit.id}`, f);
      toast.success("Kategori disimpan");
      setEdit(null);
      reload();
    } catch (err) {
      toast.error(errMsg(err));
    }
  };
  return (
    <>
      <div className="mb-3 flex justify-end"><Button onClick={() => openForm(null)} data-testid="category-add-btn"><Plus className="mr-2 h-4 w-4" />Tambah Kategori</Button></div>
      <DataTable testid="category-table" rows={categories} columns={[
        { key: "name", label: "Nama" },
        { key: "store_type", label: "Jenis Toko", render: (c) => <Pill tone={c.store_type === "bangunan" ? "amber" : c.store_type === "pertanian" ? "green" : "slate"}>{c.store_type}</Pill> },
        { key: "product_count", label: "Jumlah Produk", align: "right" },
        { key: "act", label: "", render: (c) => (
          <div className="flex justify-end gap-1">
            <Button size="icon" variant="ghost" onClick={() => openForm(c)} data-testid={`category-edit-${c.id}`}><Pencil className="h-4 w-4" /></Button>
            <Button size="icon" variant="ghost" onClick={() => setDel(c)} data-testid={`category-delete-${c.id}`}><Trash2 className="h-4 w-4 text-red-600" /></Button>
          </div>) },
      ]} />
      <Dialog open={!!edit} onOpenChange={(o) => !o && setEdit(null)}>
        <DialogContent className="bg-white" data-testid="category-form-dialog">
          <DialogHeader><DialogTitle>{edit === "new" ? "Tambah" : "Ubah"} Kategori</DialogTitle></DialogHeader>
          <form onSubmit={save} className="space-y-4">
            <Field label="Nama kategori"><Input required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} data-testid="category-name-input" /></Field>
            <Field label="Jenis toko"><NativeSelect value={f.store_type} onChange={(v) => setF({ ...f, store_type: v })} testid="category-type-select"
              options={[{ value: "bangunan", label: "Toko Bangunan" }, { value: "pertanian", label: "Obat Pertanian" }, { value: "umum", label: "Umum" }]} /></Field>
            <DialogFooter><Button type="submit" data-testid="category-save-btn">Simpan</Button></DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <ConfirmDialog open={!!del} onOpenChange={(o) => !o && setDel(null)} title={`Hapus kategori ${del?.name}?`} destructive confirmText="Hapus"
        onConfirm={async () => { try { await api.delete(`/categories/${del.id}`); toast.success("Kategori dihapus"); setDel(null); reload(); } catch (e) { toast.error(errMsg(e)); } }} />
    </>
  );
}

export default function Products() {
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("");
  const [form, setForm] = useState(null);
  const [del, setDel] = useState(null);

  const load = () => {
    api.get("/products").then((r) => setProducts(r.data)).catch((e) => toast.error(errMsg(e)));
    api.get("/categories").then((r) => setCategories(r.data));
  };
  useEffect(() => { load(); }, []);

  const s = q.toLowerCase();
  const rows = products.filter((p) => (!cat || p.category_id === cat) && (!s || `${p.name} ${p.sku} ${p.barcode}`.toLowerCase().includes(s)));

  return (
    <div>
      <PageHeader title="Produk & Kategori" subtitle={`${products.length} produk terdaftar`}
        actions={<Button onClick={() => setForm({})} data-testid="product-add-btn"><Plus className="mr-2 h-4 w-4" />Tambah Produk</Button>} />
      <Tabs defaultValue="products">
        <TabsList className="mb-4">
          <TabsTrigger value="products" data-testid="tab-products">Produk</TabsTrigger>
          <TabsTrigger value="categories" data-testid="tab-categories">Kategori</TabsTrigger>
        </TabsList>
        <TabsContent value="products">
          <div className="mb-3 flex flex-col gap-2 sm:flex-row">
            <Input placeholder="Cari nama, SKU, barcode" value={q} onChange={(e) => setQ(e.target.value)} className="sm:w-72" data-testid="product-search-input" />
            <NativeSelect value={cat} onChange={setCat} placeholder="Semua kategori" testid="product-category-filter" className="sm:w-56" options={categories.map((c) => ({ value: c.id, label: c.name }))} />
          </div>
          <DataTable testid="product-table" rows={rows} columns={[
            { key: "name", label: "Produk", render: (p) => (
              <div className="flex items-center gap-3"><ProductImage path={p.image_path} /><div><p className="font-semibold">{p.name}</p><p className="text-xs text-slate-500">{p.sku} {p.barcode && `· ${p.barcode}`}</p></div></div>) },
            { key: "category_name", label: "Kategori" },
            { key: "unit", label: "Satuan" },
            { key: "buy_price", label: "Harga Beli", align: "right", render: (p) => rp(p.buy_price) },
            { key: "sell_price", label: "Harga Jual", align: "right", render: (p) => rp(p.sell_price) },
            { key: "stock", label: "Stok", align: "right", render: (p) => <Pill tone={p.stock <= p.min_stock ? "red" : "green"}>{num(p.stock)}</Pill> },
            { key: "active", label: "Status", render: (p) => (p.active ? "Aktif" : <span className="text-slate-400">Nonaktif</span>) },
            { key: "act", label: "", render: (p) => (
              <div className="flex justify-end gap-1">
                <Button size="icon" variant="ghost" onClick={() => setForm(p)} data-testid={`product-edit-${p.sku}`}><Pencil className="h-4 w-4" /></Button>
                <Button size="icon" variant="ghost" onClick={() => setDel(p)} data-testid={`product-delete-${p.sku}`}><Trash2 className="h-4 w-4 text-red-600" /></Button>
              </div>) },
          ]} />
        </TabsContent>
        <TabsContent value="categories"><CategoryTab categories={categories} reload={load} /></TabsContent>
      </Tabs>
      <ProductForm open={!!form} onOpenChange={(o) => !o && setForm(null)} initial={form?.id ? form : null} categories={categories} onSaved={() => { setForm(null); load(); }} />
      <ConfirmDialog open={!!del} onOpenChange={(o) => !o && setDel(null)} title={`Hapus ${del?.name}?`} description="Produk tidak akan tampil lagi di kasir. Riwayat transaksi tetap tersimpan." destructive confirmText="Hapus"
        onConfirm={async () => { try { await api.delete(`/products/${del.id}`); toast.success("Produk dihapus"); setDel(null); load(); } catch (e) { toast.error(errMsg(e)); } }} />
    </div>
  );
}
