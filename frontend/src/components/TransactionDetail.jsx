import { useState } from "react";
import { Printer, Undo2, Ban, HandCoins } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { ConfirmDialog, Field, NativeSelect, Pill } from "@/components/common";
import { ReceiptDialog } from "@/components/pos/Receipt";
import { useAuth } from "@/context/AuthContext";
import { api, errMsg, rp, num, fmtDateTime, METHOD_LABEL, METHODS } from "@/lib/api";

export const statusPill = (t) => {
  if (t.status === "void") return <Pill tone="red">Batal</Pill>;
  if (t.returned_amount > 0) return <Pill tone="amber">Retur sebagian</Pill>;
  if (t.outstanding > 0) return <Pill tone="purple">Belum lunas</Pill>;
  return <Pill tone="green">Selesai</Pill>;
};

function ReturnDialog({ tx, open, onOpenChange, onDone }) {
  const [qty, setQty] = useState({});
  const [reason, setReason] = useState("");
  const [restock, setRestock] = useState(true);
  const submit = async (e) => {
    e.preventDefault();
    const items = Object.entries(qty).filter(([, q]) => Number(q) > 0).map(([product_id, q]) => ({ product_id, qty: Number(q) }));
    if (!items.length) return toast.error("Isi jumlah barang yang diretur");
    try {
      const { data } = await api.post("/returns", { transaction_id: tx.id, items, reason, restock });
      toast.success(`Retur ${data.return_no} tersimpan. Uang dikembalikan ${rp(data.cash_refund)}`);
      setQty({});
      setReason("");
      onDone();
    } catch (err) {
      toast.error(errMsg(err));
    }
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg bg-white" data-testid="return-dialog">
        <DialogHeader><DialogTitle>Retur Barang — {tx.invoice_no}</DialogTitle></DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-2">
            {tx.items.map((it) => {
              const avail = it.qty - (it.returned_qty || 0);
              return (
                <div key={it.id} className="flex items-center justify-between gap-3 rounded-lg border p-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">{it.product_name}</p>
                    <p className="text-xs text-slate-500">Bisa diretur: {num(avail)} {it.unit}</p>
                  </div>
                  <Input type="number" min="0" max={avail} step="any" disabled={avail <= 0} value={qty[it.product_id] || ""}
                    onChange={(e) => setQty({ ...qty, [it.product_id]: e.target.value })} className="w-24 font-mono" data-testid={`return-qty-${it.product_id}`} />
                </div>
              );
            })}
          </div>
          <Field label="Alasan retur"><Textarea required minLength={3} value={reason} onChange={(e) => setReason(e.target.value)} data-testid="return-reason" /></Field>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={restock} onCheckedChange={(v) => setRestock(!!v)} data-testid="return-restock" />
            Barang masih bagus, kembalikan ke stok (hapus centang jika rusak)
          </label>
          <DialogFooter><Button type="submit" data-testid="return-submit">Simpan Retur</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function SettleDialog({ tx, open, onOpenChange, onDone }) {
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState("tunai");
  const [reference, setReference] = useState("");
  const submit = async (e) => {
    e.preventDefault();
    try {
      await api.post(`/transactions/${tx.id}/settle`, { amount: Number(amount), method, reference });
      toast.success("Pembayaran piutang tersimpan");
      setAmount("");
      onDone();
    } catch (err) {
      toast.error(errMsg(err));
    }
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="bg-white" data-testid="settle-dialog">
        <DialogHeader><DialogTitle>Bayar Piutang — sisa {rp(tx.outstanding)}</DialogTitle></DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <Field label="Jumlah dibayar (Rp)">
            <div className="flex gap-2">
              <Input type="number" min="1" max={tx.outstanding} required value={amount} onChange={(e) => setAmount(e.target.value)} className="font-mono" data-testid="settle-amount" />
              <Button type="button" variant="outline" onClick={() => setAmount(String(tx.outstanding))} data-testid="settle-full">Lunas</Button>
            </div>
          </Field>
          <Field label="Metode"><NativeSelect value={method} onChange={setMethod} testid="settle-method" options={METHODS.filter((m) => m.value !== "tempo")} /></Field>
          <Field label="No. referensi"><Input value={reference} onChange={(e) => setReference(e.target.value)} data-testid="settle-reference" /></Field>
          <DialogFooter><Button type="submit" data-testid="settle-submit">Simpan Pembayaran</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function TransactionDetail({ tx, settings, onClose, onChanged }) {
  const { isManager } = useAuth();
  const [mode, setMode] = useState(null);
  const [reason, setReason] = useState("");
  if (!tx) return null;
  const refresh = async () => {
    setMode(null);
    const { data } = await api.get(`/transactions/${tx.id}`);
    onChanged(data);
  };
  const doVoid = async () => {
    if (reason.trim().length < 3) return toast.error("Isi alasan pembatalan (min. 3 huruf)");
    try {
      await api.post(`/transactions/${tx.id}/void`, { reason });
      toast.success("Transaksi dibatalkan, stok dikembalikan");
      setReason("");
      await refresh();
    } catch (err) {
      toast.error(errMsg(err));
    }
  };
  const active = tx.status === "completed";
  return (
    <>
      <Dialog open={!!tx && !mode} onOpenChange={(o) => !o && onClose()}>
        <DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto bg-white" data-testid="tx-detail-dialog">
          <DialogHeader><DialogTitle className="flex items-center gap-3">{tx.invoice_no} {statusPill(tx)}</DialogTitle></DialogHeader>
          <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
            <div><p className="text-xs text-slate-500">Tanggal</p><p className="font-semibold">{fmtDateTime(tx.created_at)}</p></div>
            <div><p className="text-xs text-slate-500">Kasir</p><p className="font-semibold">{tx.cashier_name}</p></div>
            <div><p className="text-xs text-slate-500">Pelanggan</p><p className="font-semibold">{tx.customer_name}</p></div>
            <div><p className="text-xs text-slate-500">Metode</p><p className="font-semibold">{METHOD_LABEL[tx.payment_method]}</p></div>
          </div>
          {tx.status === "void" && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">Dibatalkan oleh {tx.void_by}: {tx.void_reason}</p>}
          <table className="w-full text-sm">
            <thead><tr className="border-b text-left text-xs uppercase text-slate-500"><th className="py-2">Barang</th><th className="text-right">Qty</th><th className="text-right">Harga</th><th className="text-right">Total</th></tr></thead>
            <tbody>
              {tx.items.map((it) => (
                <tr key={it.id} className="border-b border-slate-100">
                  <td className="py-2">{it.product_name}{it.returned_qty > 0 && <span className="ml-2 text-xs text-amber-700">(retur {num(it.returned_qty)})</span>}</td>
                  <td className="text-right font-mono">{num(it.qty)} {it.unit}</td>
                  <td className="text-right font-mono">{rp(it.price)}</td>
                  <td className="text-right font-mono">{rp(it.line_total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="ml-auto w-full max-w-xs space-y-1 text-sm">
            <div className="flex justify-between"><span>Subtotal</span><span className="font-mono">{rp(tx.subtotal)}</span></div>
            <div className="flex justify-between"><span>Diskon</span><span className="font-mono">-{rp(tx.discount)}</span></div>
            <div className="flex justify-between"><span>Pajak</span><span className="font-mono">{rp(tx.tax)}</span></div>
            <div className="flex justify-between text-base font-bold"><span>Total</span><span className="font-mono" data-testid="tx-detail-total">{rp(tx.total)}</span></div>
            {tx.returned_amount > 0 && <div className="flex justify-between text-amber-700"><span>Diretur</span><span className="font-mono">-{rp(tx.returned_amount)}</span></div>}
            {tx.outstanding > 0 && <div className="flex justify-between font-bold text-purple-700"><span>Sisa piutang</span><span className="font-mono" data-testid="tx-detail-outstanding">{rp(tx.outstanding)}</span></div>}
          </div>
          {tx.payments.length > 0 && (
            <div className="text-sm">
              <p className="mb-1 font-semibold">Riwayat pembayaran</p>
              {tx.payments.map((p) => (
                <p key={p.id} className="text-slate-600">{fmtDateTime(p.created_at)} — {METHOD_LABEL[p.method]} {rp(p.amount)} {p.reference && `(ref ${p.reference})`} {p.status === "void" && "[batal]"}</p>
              ))}
            </div>
          )}
          {tx.returns.length > 0 && (
            <div className="text-sm">
              <p className="mb-1 font-semibold">Retur</p>
              {tx.returns.map((r) => (
                <p key={r.id} className="text-slate-600">{r.return_no}: {r.items.map((i) => `${i.product_name} x${num(i.qty)}`).join(", ")} — {rp(r.refund_amount)} ({r.reason})</p>
              ))}
            </div>
          )}
          <div className="flex flex-wrap gap-2 border-t pt-4">
            <Button variant="outline" onClick={() => setMode("receipt")} data-testid="tx-print-btn"><Printer className="mr-2 h-4 w-4" />Cetak Struk</Button>
            {active && <Button variant="outline" onClick={() => setMode("return")} data-testid="tx-return-btn"><Undo2 className="mr-2 h-4 w-4" />Retur</Button>}
            {active && tx.outstanding > 0 && <Button variant="outline" onClick={() => setMode("settle")} data-testid="tx-settle-btn"><HandCoins className="mr-2 h-4 w-4" />Bayar Piutang</Button>}
            {active && isManager && tx.returns.length === 0 && (
              <Button variant="destructive" onClick={() => setMode("void")} data-testid="tx-void-btn"><Ban className="mr-2 h-4 w-4" />Batalkan</Button>
            )}
          </div>
        </DialogContent>
      </Dialog>
      <ReceiptDialog tx={tx} settings={settings} open={mode === "receipt"} onOpenChange={(o) => !o && setMode(null)} />
      <ReturnDialog tx={tx} open={mode === "return"} onOpenChange={(o) => !o && setMode(null)} onDone={refresh} />
      <SettleDialog tx={tx} open={mode === "settle"} onOpenChange={(o) => !o && setMode(null)} onDone={refresh} />
      <ConfirmDialog open={mode === "void"} onOpenChange={(o) => !o && setMode(null)} title="Batalkan transaksi?" destructive
        description="Stok barang akan dikembalikan dan pembayaran ditandai batal. Tindakan ini tercatat di riwayat aktivitas."
        confirmText="Ya, batalkan" onConfirm={doVoid} testid="void-confirm">
        <Textarea placeholder="Alasan pembatalan" value={reason} onChange={(e) => setReason(e.target.value)} data-testid="void-reason" />
      </ConfirmDialog>
    </>
  );
}
