import { useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DataTable, DateRangeFilter, Field, NativeSelect, PageHeader, Pill } from "@/components/common";
import { api, errMsg, rp, num, fmtDateTime, localDate } from "@/lib/api";

function PurchaseForm({ open, onOpenChange, products, suppliers, onSaved }) {
  const [f, setF] = useState({ supplier_id: "", supplier_invoice: "", payment_status: "lunas", note: "" });
  const [items, setItems] = useState([]);
  useEffect(() => {
    if (open) { setF({ supplier_id: "", supplier_invoice: "", payment_status: "lunas", note: "" }); setItems([]); }
  }, [open]);
  const addItem = (pid) => {
    const p = products.find((x) => x.id === pid);
    if (!p || items.some((i) => i.product_id === pid)) return;
    setItems([...items, { product_id: pid, name: p.name, unit: p.unit, qty: "1", cost: String(p.buy_price) }]);
  };
  const upd = (i, k, v) => setItems(items.map((it, idx) => (idx === i ? { ...it, [k]: v } : it)));
  const total = items.reduce((s, i) => s + Number(i.qty || 0) * Number(i.cost || 0), 0);
  const submit = async (e) => {
    e.preventDefault();
    try {
      const { data } = await api.post("/purchases", { ...f, items: items.map((i) => ({ product_id: i.product_id, qty: Number(i.qty), cost: Number(i.cost) })) });
      toast.success(`Pembelian ${data.purchase_no} tersimpan, stok bertambah`);
      onSaved();
    } catch (err) {
      toast.error(errMsg(err));
    }
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] max-w-3xl overflow-y-auto bg-white" data-testid="purchase-form-dialog">
        <DialogHeader><DialogTitle>Catat Pembelian Barang</DialogTitle></DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Pemasok"><NativeSelect value={f.supplier_id} onChange={(v) => setF({ ...f, supplier_id: v })} placeholder="Pilih pemasok" testid="purchase-supplier-select" options={suppliers.map((s) => ({ value: s.id, label: s.name }))} /></Field>
            <Field label="No. faktur pemasok"><Input value={f.supplier_invoice} onChange={(e) => setF({ ...f, supplier_invoice: e.target.value })} data-testid="purchase-invoice-input" /></Field>
            <Field label="Status bayar"><NativeSelect value={f.payment_status} onChange={(v) => setF({ ...f, payment_status: v })} testid="purchase-status-select" options={[{ value: "lunas", label: "Lunas" }, { value: "tempo", label: "Tempo (belum lunas)" }]} /></Field>
          </div>
          <Field label="Tambah barang"><NativeSelect value="" onChange={addItem} placeholder="Pilih produk untuk ditambahkan" testid="purchase-add-product" options={products.map((p) => ({ value: p.id, label: `${p.name} (${p.sku})` }))} /></Field>
          <div className="space-y-2">
            {items.map((it, i) => (
              <div key={it.product_id} className="grid grid-cols-12 items-center gap-2 rounded-lg border p-2" data-testid={`purchase-item-${i}`}>
                <p className="col-span-12 text-sm font-semibold sm:col-span-5">{it.name}</p>
                <Input type="number" min="0" step="any" className="col-span-4 font-mono sm:col-span-2" value={it.qty} onChange={(e) => upd(i, "qty", e.target.value)} placeholder="Qty" data-testid={`purchase-item-qty-${i}`} />
                <Input type="number" min="0" className="col-span-5 font-mono sm:col-span-3" value={it.cost} onChange={(e) => upd(i, "cost", e.target.value)} placeholder="Harga beli" data-testid={`purchase-item-cost-${i}`} />
                <Button type="button" size="icon" variant="ghost" className="col-span-3 sm:col-span-2" onClick={() => setItems(items.filter((_, idx) => idx !== i))}><Trash2 className="h-4 w-4 text-red-600" /></Button>
              </div>
            ))}
            {!items.length && <p className="py-4 text-center text-sm text-slate-400">Belum ada barang</p>}
          </div>
          <p className="text-right text-lg font-bold">Total: <span className="font-mono" data-testid="purchase-total">{rp(total)}</span></p>
          <DialogFooter><Button type="submit" disabled={!f.supplier_id || !items.length} data-testid="purchase-save-btn">Simpan Pembelian</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export default function Purchases() {
  const [range, setRange] = useState([localDate(-29), localDate()]);
  const [rows, setRows] = useState([]);
  const [products, setProducts] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [formOpen, setFormOpen] = useState(false);
  const [detail, setDetail] = useState(null);
  const load = () => api.get("/purchases", { params: { start: range[0], end: range[1] } }).then((r) => setRows(r.data)).catch((e) => toast.error(errMsg(e)));
  useEffect(() => {
    api.get("/products").then((r) => setProducts(r.data));
    api.get("/suppliers").then((r) => setSuppliers(r.data));
  }, []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [range]);

  const markPaid = async () => {
    try {
      await api.post(`/purchases/${detail.id}/mark-paid`);
      toast.success("Ditandai lunas");
      setDetail({ ...detail, payment_status: "lunas" });
      load();
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  return (
    <div>
      <PageHeader title="Pembelian Barang" subtitle="Catat barang masuk dari pemasok — stok dan harga beli otomatis diperbarui"
        actions={<Button onClick={() => setFormOpen(true)} data-testid="purchase-add-btn"><Plus className="mr-2 h-4 w-4" />Catat Pembelian</Button>} />
      <div className="mb-4"><DateRangeFilter start={range[0]} end={range[1]} onChange={(s, e) => setRange([s, e])} /></div>
      <DataTable testid="purchase-table" rows={rows} onRowClick={async (r) => setDetail((await api.get(`/purchases/${r.id}`)).data)} columns={[
        { key: "purchase_no", label: "No.", render: (r) => <span className="font-mono font-semibold">{r.purchase_no}</span> },
        { key: "created_at", label: "Tanggal", render: (r) => fmtDateTime(r.created_at) },
        { key: "supplier_name", label: "Pemasok" },
        { key: "supplier_invoice", label: "No. Faktur" },
        { key: "item_count", label: "Item", align: "right" },
        { key: "total", label: "Total", align: "right", render: (r) => rp(r.total) },
        { key: "payment_status", label: "Status", render: (r) => <Pill tone={r.payment_status === "lunas" ? "green" : "purple"}>{r.payment_status === "lunas" ? "Lunas" : "Tempo"}</Pill> },
      ]} />
      <PurchaseForm open={formOpen} onOpenChange={setFormOpen} products={products} suppliers={suppliers} onSaved={() => { setFormOpen(false); load(); api.get("/products").then((r) => setProducts(r.data)); }} />
      <Dialog open={!!detail} onOpenChange={(o) => !o && setDetail(null)}>
        <DialogContent className="max-w-xl bg-white" data-testid="purchase-detail-dialog">
          <DialogHeader><DialogTitle>{detail?.purchase_no} — {detail?.supplier_name}</DialogTitle></DialogHeader>
          {detail && (
            <>
              <table className="w-full text-sm">
                <thead><tr className="border-b text-left text-xs uppercase text-slate-500"><th className="py-2">Barang</th><th className="text-right">Qty</th><th className="text-right">Harga</th><th className="text-right">Total</th></tr></thead>
                <tbody>{detail.items.map((i) => (
                  <tr key={i.id} className="border-b border-slate-100"><td className="py-2">{i.product_name}</td><td className="text-right font-mono">{num(i.qty)} {i.unit}</td><td className="text-right font-mono">{rp(i.cost)}</td><td className="text-right font-mono">{rp(i.line_total)}</td></tr>
                ))}</tbody>
              </table>
              <p className="text-right font-bold">Total {rp(detail.total)}</p>
              {detail.payment_status === "tempo" && <Button onClick={markPaid} data-testid="purchase-mark-paid">Tandai Lunas</Button>}
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
