import { useEffect, useState } from "react";
import { Banknote, QrCode, Landmark, CreditCard, Smartphone, CalendarClock, Loader2 } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/common";
import { rp, localDate } from "@/lib/api";

const METHOD_UI = [
  { value: "tunai", label: "Tunai", icon: Banknote },
  { value: "qris", label: "QRIS", icon: QrCode },
  { value: "transfer", label: "Transfer", icon: Landmark },
  { value: "kartu", label: "Debit/Kredit", icon: CreditCard },
  { value: "ewallet", label: "E-Wallet", icon: Smartphone },
  { value: "tempo", label: "Tempo", icon: CalendarClock },
];

function quickAmounts(total) {
  const set = new Set([total]);
  [10000, 50000, 100000].forEach((step) => set.add(Math.ceil(total / step) * step));
  [50000, 100000, 200000].forEach((v) => v > total && set.add(v));
  return [...set].sort((a, b) => a - b).slice(0, 5);
}

export function PaymentDialog({ open, onOpenChange, total, customer, onSubmit }) {
  const [method, setMethod] = useState("tunai");
  const [paid, setPaid] = useState("");
  const [reference, setReference] = useState("");
  const [due, setDue] = useState(localDate(30));
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setMethod("tunai");
      setPaid("");
      setReference("");
      setDue(localDate(30));
    }
  }, [open]);

  const paidNum = Number(paid || 0);
  const change = paidNum - total;
  const cashShort = method === "tunai" && paidNum < total;
  const tempoInvalid = method === "tempo" && (!customer || paidNum > total || !due);
  const refInvalid = ["transfer", "kartu"].includes(method) && !reference.trim();

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await onSubmit({
        method,
        amount_paid: ["tunai", "tempo"].includes(method) ? paidNum : total,
        reference,
        due_date: method === "tempo" ? due : null,
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] max-w-lg overflow-y-auto bg-white" data-testid="payment-modal">
        <DialogHeader><DialogTitle>Pembayaran</DialogTitle></DialogHeader>
        <div className="rounded-2xl bg-emerald-950 p-5 text-white">
          <p className="text-xs uppercase tracking-wider text-emerald-200">Total yang harus dibayar</p>
          <p className="mt-1 font-mono text-3xl font-black" data-testid="payment-total">{rp(total)}</p>
        </div>
        <form onSubmit={submit} className="space-y-4">
          <div className="grid grid-cols-3 gap-2">
            {METHOD_UI.map((m) => (
              <button type="button" key={m.value} onClick={() => setMethod(m.value)} data-testid={`payment-method-${m.value}`}
                className={`flex flex-col items-center gap-1 rounded-xl border-2 px-2 py-3 text-xs font-bold transition-colors ${
                  method === m.value ? "border-emerald-600 bg-emerald-50 text-emerald-800" : "border-slate-200 text-slate-600 hover:border-slate-300"}`}>
                <m.icon className="h-5 w-5" />{m.label}
              </button>
            ))}
          </div>

          {method === "tunai" && (
            <>
              <Field label="Uang diterima (Rp)">
                <Input type="number" min="0" autoFocus value={paid} onChange={(e) => setPaid(e.target.value)} className="h-12 font-mono text-xl" data-testid="payment-cash-input" />
              </Field>
              <div className="flex flex-wrap gap-2">
                {quickAmounts(total).map((v, i) => (
                  <button type="button" key={v} onClick={() => setPaid(String(v))} data-testid={`payment-quick-${i}`}
                    className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 font-mono text-sm font-semibold hover:border-emerald-600">
                    {i === 0 ? "Uang Pas" : rp(v)}
                  </button>
                ))}
              </div>
              <div className={`flex items-center justify-between rounded-xl px-4 py-3 ${cashShort ? "bg-red-50 text-red-700" : "bg-emerald-50 text-emerald-800"}`}>
                <span className="text-sm font-semibold">{cashShort ? "Kurang" : "Kembalian"}</span>
                <span className="font-mono text-2xl font-black" data-testid="payment-change-display">{rp(Math.abs(change))}</span>
              </div>
            </>
          )}

          {["qris", "transfer", "kartu", "ewallet"].includes(method) && (
            <Field label={`Nomor referensi ${["transfer", "kartu"].includes(method) ? "(wajib)" : "(opsional)"}`}
              hint="Pastikan pembayaran sudah diterima sebelum menyelesaikan transaksi.">
              <Input value={reference} onChange={(e) => setReference(e.target.value)} placeholder="Contoh: no. approval / ID transaksi" data-testid="payment-reference-input" />
            </Field>
          )}

          {method === "tempo" && (
            <div className="space-y-3">
              {!customer && <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800" data-testid="payment-tempo-warning">Pilih pelanggan terlebih dahulu di keranjang untuk pembayaran tempo.</p>}
              {customer && <p className="text-sm">Pelanggan: <b>{customer.name}</b></p>}
              <Field label="Uang muka tunai (Rp, opsional)">
                <Input type="number" min="0" value={paid} onChange={(e) => setPaid(e.target.value)} className="font-mono" data-testid="payment-dp-input" />
              </Field>
              <Field label="Jatuh tempo">
                <Input type="date" value={due} onChange={(e) => setDue(e.target.value)} data-testid="payment-due-date" />
              </Field>
              <p className="text-sm">Sisa utang: <b className="font-mono">{rp(Math.max(total - paidNum, 0))}</b></p>
            </div>
          )}

          <Button type="submit" disabled={busy || cashShort || tempoInvalid || refInvalid} className="h-12 w-full text-base font-extrabold" data-testid="payment-submit-btn">
            {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Selesaikan Transaksi
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
