import { Printer, Plus } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { PrintPortal } from "@/components/common";
import { rp, num, fmtDateTime, METHOD_LABEL } from "@/lib/api";

const Row = ({ l, r, bold }) => (
  <div className={`flex justify-between gap-2 ${bold ? "font-bold" : ""}`}><span>{l}</span><span>{r}</span></div>
);
const Hr = () => <div className="my-1.5 border-t border-dashed border-slate-400" />;

export function ReceiptBody({ tx, settings }) {
  const s = settings || {};
  return (
    <div className={`receipt receipt-${s.paper_width || "58"} mx-auto bg-white`}>
      <div className="text-center">
        <p className="text-sm font-bold">{s.store_name}</p>
        {s.address && <p>{s.address}</p>}
        {s.phone && <p>Telp: {s.phone}</p>}
      </div>
      <Hr />
      <Row l="No" r={tx.invoice_no} />
      <Row l="Tgl" r={fmtDateTime(tx.created_at)} />
      <Row l="Kasir" r={tx.cashier_name} />
      <Row l="Plg" r={tx.customer_name} />
      {tx.status === "void" && <p className="text-center font-bold">*** DIBATALKAN ***</p>}
      <Hr />
      {tx.items?.map((it) => (
        <div key={it.id}>
          <p>{it.product_name}</p>
          <Row l={`  ${num(it.qty)} ${it.unit} x ${num(it.price)}`} r={num(it.qty * it.price)} />
          {it.discount > 0 && <Row l="  Diskon" r={`-${num(it.discount)}`} />}
        </div>
      ))}
      <Hr />
      <Row l="Subtotal" r={num(tx.subtotal)} />
      {tx.discount > 0 && <Row l="Diskon" r={`-${num(tx.discount)}`} />}
      {tx.tax > 0 && <Row l={`Pajak ${num(tx.tax_rate)}%`} r={num(tx.tax)} />}
      <Row l="TOTAL" r={rp(tx.total)} bold />
      <Row l={METHOD_LABEL[tx.payment_method]} r={num(tx.payment_method === "tempo" ? tx.paid_amount : tx.amount_paid)} />
      {tx.change > 0 && <Row l="Kembali" r={num(tx.change)} />}
      {tx.outstanding > 0 && <Row l="Sisa utang" r={num(tx.outstanding)} bold />}
      {tx.due_date && tx.outstanding > 0 && <Row l="Jatuh tempo" r={tx.due_date} />}
      {tx.reference && <Row l="Ref" r={tx.reference} />}
      <Hr />
      <p className="text-center">{s.receipt_footer}</p>
      <p className="mt-1 text-center tracking-[0.2em]">|||| {tx.invoice_no?.slice(-8)} ||||</p>
    </div>
  );
}

export function ReceiptDialog({ tx, settings, open, onOpenChange, onNew }) {
  if (!tx) return null;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] max-w-sm overflow-y-auto bg-white" data-testid="receipt-modal">
        <DialogHeader><DialogTitle>Struk {tx.invoice_no}</DialogTitle></DialogHeader>
        <div className="rounded-lg border bg-slate-50 p-3"><ReceiptBody tx={tx} settings={settings} /></div>
        <div className="flex gap-2">
          <Button className="flex-1" onClick={() => window.print()} data-testid="receipt-print-btn"><Printer className="mr-2 h-4 w-4" />Cetak Struk</Button>
          {onNew && <Button variant="outline" className="flex-1" onClick={onNew} data-testid="receipt-new-tx-btn"><Plus className="mr-2 h-4 w-4" />Transaksi Baru</Button>}
        </div>
        {open && <PrintPortal><ReceiptBody tx={tx} settings={settings} /></PrintPortal>}
      </DialogContent>
    </Dialog>
  );
}
