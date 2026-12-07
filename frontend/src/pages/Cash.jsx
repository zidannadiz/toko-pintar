import { useEffect, useState } from "react";
import { ArrowDownCircle, ArrowUpCircle, Banknote, Wallet, CreditCard, Undo2, Lock } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DataTable, Field, Loading, PageHeader, StatCard } from "@/components/common";
import { OpenShiftForm } from "@/components/OpenShiftForm";
import { api, errMsg, rp, fmtDateTime } from "@/lib/api";

function diffTone(d) {
  if (Math.abs(d) < 1) return "text-emerald-700";
  return d < 0 ? "text-red-600" : "text-amber-600";
}

function CurrentShift({ shift, setShift, reloadHistory }) {
  const [entry, setEntry] = useState({ type: "in", amount: "", note: "" });
  const [closeOpen, setCloseOpen] = useState(false);
  const [counted, setCounted] = useState("");
  const [closeNote, setCloseNote] = useState("");
  const s = shift.summary;

  const addEntry = async (e) => {
    e.preventDefault();
    try {
      const { data } = await api.post("/shifts/cash", { ...entry, amount: Number(entry.amount) });
      setShift(data);
      setEntry({ ...entry, amount: "", note: "" });
      toast.success("Catatan kas tersimpan");
    } catch (err) {
      toast.error(errMsg(err));
    }
  };
  const close = async (e) => {
    e.preventDefault();
    try {
      const { data } = await api.post("/shifts/close", { counted_cash: Number(counted), note: closeNote });
      toast.success(`Shift ditutup. Selisih kas ${rp(data.difference)}`);
      setCloseOpen(false);
      setShift(null);
      reloadHistory();
    } catch (err) {
      toast.error(errMsg(err));
    }
  };
  const diff = Number(counted || 0) - s.expected_cash;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 rounded-2xl bg-emerald-950 p-6 text-white sm:flex-row sm:items-center">
        <div>
          <p className="text-xs uppercase tracking-wider text-emerald-200">Saldo kas seharusnya di laci</p>
          <p className="mt-1 font-mono text-3xl font-black" data-testid="shift-expected-cash">{rp(s.expected_cash)}</p>
          <p className="mt-1 text-sm text-emerald-200/80">Shift dibuka {fmtDateTime(shift.opened_at)} · {s.tx_count} transaksi</p>
        </div>
        <Button onClick={() => setCloseOpen(true)} className="bg-amber-400 font-bold text-emerald-950 hover:bg-amber-300" data-testid="shift-close-btn"><Lock className="mr-2 h-4 w-4" />Tutup Shift</Button>
      </div>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Modal Awal" value={rp(shift.opening_cash)} icon={Wallet} tone="slate" testid="shift-opening" />
        <StatCard label="Penjualan Tunai" value={rp(s.cash_sales)} icon={Banknote} testid="shift-cash-sales" />
        <StatCard label="Non-Tunai" value={rp(s.non_cash)} icon={CreditCard} tone="blue" testid="shift-non-cash" hint="QRIS, transfer, kartu, e-wallet" />
        <StatCard label="Retur & Pengeluaran" value={rp(s.refunds + s.expenses)} icon={Undo2} tone="red" testid="shift-refunds" />
        <StatCard label="Uang Masuk" value={rp(s.cash_in)} icon={ArrowDownCircle} tone="green" testid="shift-cash-in" />
        <StatCard label="Uang Keluar" value={rp(s.cash_out)} icon={ArrowUpCircle} tone="amber" testid="shift-cash-out" />
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <form onSubmit={addEntry} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5" data-testid="cash-entry-form">
          <h3 className="font-bold">Catat Uang Masuk / Keluar</h3>
          <div className="grid grid-cols-2 gap-2">
            {[["in", "Uang Masuk"], ["out", "Uang Keluar"]].map(([v, l]) => (
              <button type="button" key={v} onClick={() => setEntry({ ...entry, type: v })} data-testid={`cash-entry-type-${v}`}
                className={`rounded-xl border-2 py-2 text-sm font-bold ${entry.type === v ? "border-emerald-600 bg-emerald-50 text-emerald-800" : "border-slate-200 text-slate-600"}`}>{l}</button>
            ))}
          </div>
          <Field label="Nominal (Rp)"><Input type="number" min="1" required value={entry.amount} onChange={(e) => setEntry({ ...entry, amount: e.target.value })} className="font-mono" data-testid="cash-entry-amount" /></Field>
          <Field label="Keterangan"><Input required minLength={3} value={entry.note} onChange={(e) => setEntry({ ...entry, note: e.target.value })} placeholder="Contoh: tambah uang kecil / setor ke pemilik" data-testid="cash-entry-note" /></Field>
          <Button type="submit" data-testid="cash-entry-submit">Simpan</Button>
        </form>
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <h3 className="mb-3 font-bold">Catatan Kas Shift Ini</h3>
          {shift.entries.length === 0 && <p className="text-sm text-slate-400">Belum ada catatan</p>}
          <ul className="space-y-2" data-testid="cash-entries-list">
            {shift.entries.map((en) => (
              <li key={en.id} className="flex items-center justify-between border-b border-slate-100 pb-2 text-sm">
                <span>{en.note}<span className="block text-xs text-slate-400">{fmtDateTime(en.created_at)}</span></span>
                <span className={`font-mono font-bold ${en.type === "in" ? "text-emerald-700" : "text-red-600"}`}>{en.type === "in" ? "+" : "-"}{rp(en.amount)}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
      <Dialog open={closeOpen} onOpenChange={setCloseOpen}>
        <DialogContent className="bg-white" data-testid="close-shift-dialog">
          <DialogHeader><DialogTitle>Tutup Shift</DialogTitle></DialogHeader>
          <form onSubmit={close} className="space-y-4">
            <div className="rounded-xl bg-slate-50 p-4 text-sm">
              <div className="flex justify-between"><span>Saldo kas seharusnya</span><span className="font-mono font-bold">{rp(s.expected_cash)}</span></div>
            </div>
            <Field label="Uang tunai yang dihitung di laci (Rp)"><Input type="number" min="0" required autoFocus value={counted} onChange={(e) => setCounted(e.target.value)} className="h-12 font-mono text-lg" data-testid="close-shift-counted" /></Field>
            {counted !== "" && (
              <p className={`text-sm font-bold ${diffTone(diff)}`} data-testid="close-shift-diff">
                Selisih kas: {rp(diff)} {Math.abs(diff) < 1 ? "(pas)" : diff < 0 ? "(kurang)" : "(lebih)"}
              </p>
            )}
            <Field label="Catatan"><Input value={closeNote} onChange={(e) => setCloseNote(e.target.value)} data-testid="close-shift-note" /></Field>
            <DialogFooter><Button type="submit" data-testid="close-shift-submit">Tutup Shift</Button></DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default function Cash() {
  const [shift, setShift] = useState(undefined);
  const [history, setHistory] = useState([]);
  const loadHistory = () => api.get("/shifts").then((r) => setHistory(r.data)).catch((e) => toast.error(errMsg(e)));
  useEffect(() => {
    api.get("/shifts/current").then((r) => setShift(r.data));
    loadHistory();
  }, []);
  if (shift === undefined) return <Loading />;
  return (
    <div>
      <PageHeader title="Kas & Shift" subtitle="Modal awal, uang masuk/keluar, saldo kas, tutup shift, dan selisih kas" />
      {shift ? <CurrentShift shift={shift} setShift={setShift} reloadHistory={loadHistory} /> : <OpenShiftForm onOpened={(s) => { setShift(s); loadHistory(); }} />}
      <h3 className="mb-3 mt-10 text-lg font-bold">Riwayat Shift</h3>
      <DataTable testid="shift-history-table" rows={history} columns={[
        { key: "opened_at", label: "Dibuka", render: (r) => fmtDateTime(r.opened_at) },
        { key: "closed_at", label: "Ditutup", render: (r) => (r.closed_at ? fmtDateTime(r.closed_at) : <span className="font-semibold text-emerald-700">Sedang berjalan</span>) },
        { key: "user_name", label: "Kasir" },
        { key: "opening_cash", label: "Modal", align: "right", render: (r) => rp(r.opening_cash) },
        { key: "expected_cash", label: "Seharusnya", align: "right", render: (r) => (r.expected_cash != null ? rp(r.expected_cash) : "-") },
        { key: "counted_cash", label: "Dihitung", align: "right", render: (r) => (r.counted_cash != null ? rp(r.counted_cash) : "-") },
        { key: "difference", label: "Selisih", align: "right", render: (r) => (r.difference != null ? <span className={`font-bold ${diffTone(r.difference)}`}>{rp(r.difference)}</span> : "-") },
      ]} />
    </div>
  );
}
