import { useState } from "react";
import { Banknote, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/common";
import { api, errMsg } from "@/lib/api";

export function OpenShiftForm({ onOpened }) {
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const { data } = await api.post("/shifts/open", { opening_cash: Number(amount || 0), note });
      toast.success("Shift dibuka. Selamat bekerja!");
      onOpened(data);
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={submit} className="mx-auto max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm fade-up" data-testid="open-shift-form">
      <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-amber-100 text-amber-700"><Banknote className="h-6 w-6" /></span>
      <h2 className="text-xl font-bold">Buka Shift Kas</h2>
      <p className="mb-5 mt-1 text-sm text-slate-500">Hitung uang di laci kas, lalu masukkan sebagai modal awal sebelum mulai berjualan.</p>
      <div className="space-y-4">
        <Field label="Modal awal (Rp)">
          <Input type="number" min="0" required value={amount} onChange={(e) => setAmount(e.target.value)} className="h-11 font-mono text-lg" data-testid="open-shift-amount" />
        </Field>
        <Field label="Catatan (opsional)">
          <Input value={note} onChange={(e) => setNote(e.target.value)} data-testid="open-shift-note" />
        </Field>
        <Button type="submit" disabled={busy} className="h-11 w-full font-bold" data-testid="open-shift-submit">
          {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Buka Shift
        </Button>
      </div>
    </form>
  );
}
