import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DataTable, DateRangeFilter, Field, NativeSelect, PageHeader, Pill } from "@/components/common";
import { api, errMsg, num, fmtDateTime, localDate, MOVEMENT_LABEL } from "@/lib/api";

function History({ products }) {
  const [range, setRange] = useState([localDate(-29), localDate()]);
  const [pid, setPid] = useState("");
  const [type, setType] = useState("");
  const [rows, setRows] = useState([]);
  useEffect(() => {
    api.get("/stock/movements", { params: { start: range[0], end: range[1], product_id: pid, type } })
      .then((r) => setRows(r.data)).catch((e) => toast.error(errMsg(e)));
  }, [range, pid, type]);
  return (
    <>
      <div className="mb-3 flex flex-col gap-3 lg:flex-row lg:items-center">
        <DateRangeFilter start={range[0]} end={range[1]} onChange={(s, e) => setRange([s, e])} />
        <NativeSelect value={pid} onChange={setPid} placeholder="Semua produk" testid="movement-product-filter" className="lg:w-60" options={products.map((p) => ({ value: p.id, label: p.name }))} />
        <NativeSelect value={type} onChange={setType} placeholder="Semua jenis" testid="movement-type-filter" className="lg:w-44" options={Object.entries(MOVEMENT_LABEL).map(([value, label]) => ({ value, label }))} />
      </div>
      <DataTable testid="movement-table" rows={rows} columns={[
        { key: "created_at", label: "Waktu", render: (r) => fmtDateTime(r.created_at) },
        { key: "product_name", label: "Produk" },
        { key: "type", label: "Jenis", render: (r) => <Pill tone={r.qty_change > 0 ? "green" : r.qty_change < 0 ? "red" : "slate"}>{MOVEMENT_LABEL[r.type] || r.type}</Pill> },
        { key: "qty_change", label: "Perubahan", align: "right", render: (r) => `${r.qty_change > 0 ? "+" : ""}${num(r.qty_change)} ${r.unit}` },
        { key: "stock_after", label: "Stok Akhir", align: "right", render: (r) => num(r.stock_after) },
        { key: "note", label: "Keterangan" },
        { key: "user_name", label: "Oleh" },
      ]} />
    </>
  );
}

function Adjust({ products, reload }) {
  const [f, setF] = useState({ product_id: "", type: "in", qty: "", note: "" });
  const p = products.find((x) => x.id === f.product_id);
  const submit = async (e) => {
    e.preventDefault();
    try {
      const { data } = await api.post("/stock/adjust", { ...f, qty: Number(f.qty) });
      toast.success(`Stok ${data.name} sekarang ${num(data.stock)} ${data.unit}`);
      setF({ ...f, qty: "", note: "" });
      reload();
    } catch (err) {
      toast.error(errMsg(err));
    }
  };
  return (
    <form onSubmit={submit} className="max-w-xl space-y-4 rounded-2xl border border-slate-200 bg-white p-6" data-testid="adjust-form">
      <Field label="Produk"><NativeSelect value={f.product_id} onChange={(v) => setF({ ...f, product_id: v })} placeholder="Pilih produk" testid="adjust-product-select"
        options={products.map((x) => ({ value: x.id, label: `${x.name} (stok ${num(x.stock)} ${x.unit})` }))} /></Field>
      <Field label="Jenis penyesuaian">
        <div className="grid grid-cols-3 gap-2">
          {[["in", "Stok Masuk"], ["out", "Stok Keluar"], ["damaged", "Barang Rusak"]].map(([v, l]) => (
            <button type="button" key={v} onClick={() => setF({ ...f, type: v })} data-testid={`adjust-type-${v}`}
              className={`rounded-xl border-2 px-3 py-2 text-sm font-bold ${f.type === v ? "border-emerald-600 bg-emerald-50 text-emerald-800" : "border-slate-200 text-slate-600"}`}>{l}</button>
          ))}
        </div>
      </Field>
      <Field label={`Jumlah ${p ? `(${p.unit})` : ""}`}><Input type="number" min="0" step="any" required value={f.qty} onChange={(e) => setF({ ...f, qty: e.target.value })} data-testid="adjust-qty-input" /></Field>
      <Field label="Keterangan"><Input required minLength={3} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="Contoh: kiriman dari gudang / sak sobek" data-testid="adjust-note-input" /></Field>
      <Button type="submit" disabled={!f.product_id} data-testid="adjust-submit">Simpan Penyesuaian</Button>
    </form>
  );
}

function Opname({ products, reload }) {
  const [actual, setActual] = useState({});
  const [q, setQ] = useState("");
  const changed = Object.entries(actual).filter(([id, v]) => v !== "" && Number(v) !== products.find((p) => p.id === id)?.stock);
  const submit = async () => {
    try {
      await api.post("/stock/opname", { items: changed.map(([product_id, v]) => ({ product_id, actual: Number(v) })), note: "Stok opname" });
      toast.success(`Stok opname tersimpan (${changed.length} produk disesuaikan)`);
      setActual({});
      reload();
    } catch (err) {
      toast.error(errMsg(err));
    }
  };
  const rows = products.filter((p) => !q || p.name.toLowerCase().includes(q.toLowerCase()));
  return (
    <>
      <div className="mb-3 flex flex-col justify-between gap-2 sm:flex-row">
        <Input placeholder="Cari produk" value={q} onChange={(e) => setQ(e.target.value)} className="sm:w-72" data-testid="opname-search" />
        <Button onClick={submit} disabled={!changed.length} data-testid="opname-submit">Simpan Opname ({changed.length})</Button>
      </div>
      <DataTable testid="opname-table" rows={rows} columns={[
        { key: "name", label: "Produk" },
        { key: "stock", label: "Stok Sistem", align: "right", render: (p) => `${num(p.stock)} ${p.unit}` },
        { key: "actual", label: "Stok Fisik", render: (p) => (
          <Input type="number" min="0" step="any" value={actual[p.id] ?? ""} placeholder={String(p.stock)} onChange={(e) => setActual({ ...actual, [p.id]: e.target.value })} className="h-8 w-28 font-mono" data-testid={`opname-input-${p.sku}`} />) },
        { key: "diff", label: "Selisih", align: "right", render: (p) => {
          const v = actual[p.id];
          if (v === undefined || v === "") return "-";
          const d = Number(v) - p.stock;
          return <span className={d < 0 ? "text-red-600" : d > 0 ? "text-emerald-700" : ""}>{d > 0 ? "+" : ""}{num(d)}</span>;
        } },
      ]} />
    </>
  );
}

export default function Inventory() {
  const [products, setProducts] = useState([]);
  const [key, setKey] = useState(0);
  const load = () => api.get("/products").then((r) => setProducts(r.data)).catch((e) => toast.error(errMsg(e)));
  useEffect(() => { load(); }, []);
  const reload = () => { load(); setKey((k) => k + 1); };
  return (
    <div>
      <PageHeader title="Persediaan" subtitle="Stok masuk/keluar, barang rusak, stok opname, dan riwayat pergerakan barang" />
      <Tabs defaultValue="history">
        <TabsList className="mb-4">
          <TabsTrigger value="history" data-testid="tab-movements">Riwayat Pergerakan</TabsTrigger>
          <TabsTrigger value="adjust" data-testid="tab-adjust">Penyesuaian Stok</TabsTrigger>
          <TabsTrigger value="opname" data-testid="tab-opname">Stok Opname</TabsTrigger>
        </TabsList>
        <TabsContent value="history"><History key={key} products={products} /></TabsContent>
        <TabsContent value="adjust"><Adjust products={products} reload={reload} /></TabsContent>
        <TabsContent value="opname"><Opname products={products} reload={reload} /></TabsContent>
      </Tabs>
    </div>
  );
}
