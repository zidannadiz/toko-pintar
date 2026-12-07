import { useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { ConfirmDialog, DataTable, DateRangeFilter, Field, PageHeader, StatCard } from "@/components/common";
import { api, errMsg, rp, fmtDate, localDate, monthStart } from "@/lib/api";
import { Wallet } from "lucide-react";

const CATS = ["Listrik & Air", "Gaji Karyawan", "Sewa Tempat", "Transportasi / Bensin", "Bongkar Muat", "Perlengkapan Toko", "Konsumsi", "Lain-lain"];

export default function Expenses() {
  const [range, setRange] = useState([monthStart(), localDate()]);
  const [rows, setRows] = useState([]);
  const [open, setOpen] = useState(false);
  const [del, setDel] = useState(null);
  const [f, setF] = useState({ category: CATS[0], amount: "", date: localDate(), note: "", paid_from_cash: false });
  const load = () => api.get("/expenses", { params: { start: range[0], end: range[1] } }).then((r) => setRows(r.data)).catch((e) => toast.error(errMsg(e)));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [range]);

  const submit = async (e) => {
    e.preventDefault();
    try {
      await api.post("/expenses", { ...f, amount: Number(f.amount) });
      toast.success("Pengeluaran dicatat");
      setOpen(false);
      setF({ ...f, amount: "", note: "" });
      load();
    } catch (err) {
      toast.error(errMsg(err));
    }
  };

  return (
    <div>
      <PageHeader title="Pengeluaran Operasional" subtitle="Biaya listrik, gaji, sewa, transport, dan lainnya"
        actions={<Button onClick={() => setOpen(true)} data-testid="expense-add-btn"><Plus className="mr-2 h-4 w-4" />Catat Pengeluaran</Button>} />
      <div className="mb-4 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <DateRangeFilter start={range[0]} end={range[1]} onChange={(s, e) => setRange([s, e])} />
        <div className="lg:w-72"><StatCard label="Total periode ini" value={rp(rows.reduce((s, r) => s + r.amount, 0))} icon={Wallet} tone="red" testid="expense-total" /></div>
      </div>
      <DataTable testid="expense-table" rows={rows} columns={[
        { key: "date", label: "Tanggal", render: (r) => fmtDate(r.date) },
        { key: "category", label: "Kategori" },
        { key: "note", label: "Keterangan" },
        { key: "paid_from_cash", label: "Sumber", render: (r) => (r.paid_from_cash ? "Laci kas" : "Di luar kas") },
        { key: "user_name", label: "Dicatat oleh" },
        { key: "amount", label: "Nominal", align: "right", render: (r) => rp(r.amount) },
        { key: "act", label: "", render: (r) => <Button size="icon" variant="ghost" onClick={() => setDel(r)} data-testid={`expense-delete-${r.id}`}><Trash2 className="h-4 w-4 text-red-600" /></Button> },
      ]} />
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="bg-white" data-testid="expense-form-dialog">
          <DialogHeader><DialogTitle>Catat Pengeluaran</DialogTitle></DialogHeader>
          <form onSubmit={submit} className="space-y-4">
            <Field label="Kategori">
              <Input list="expense-cats" required value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} data-testid="expense-category-input" />
              <datalist id="expense-cats">{CATS.map((c) => <option key={c} value={c} />)}</datalist>
            </Field>
            <Field label="Nominal (Rp)"><Input type="number" min="1" required value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} className="font-mono" data-testid="expense-amount-input" /></Field>
            <Field label="Tanggal"><Input type="date" required value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} data-testid="expense-date-input" /></Field>
            <Field label="Keterangan"><Input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} data-testid="expense-note-input" /></Field>
            <label className="flex items-center gap-2 text-sm">
              <Checkbox checked={f.paid_from_cash} onCheckedChange={(v) => setF({ ...f, paid_from_cash: !!v })} data-testid="expense-from-cash" />
              Diambil dari laci kas shift saya (mengurangi saldo kas)
            </label>
            <DialogFooter><Button type="submit" data-testid="expense-save-btn">Simpan</Button></DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <ConfirmDialog open={!!del} onOpenChange={(o) => !o && setDel(null)} title="Hapus pengeluaran ini?" destructive confirmText="Hapus"
        onConfirm={async () => { try { await api.delete(`/expenses/${del.id}`); toast.success("Dihapus"); setDel(null); load(); } catch (e) { toast.error(errMsg(e)); } }} />
    </div>
  );
}
