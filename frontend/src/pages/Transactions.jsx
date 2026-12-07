import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Input } from "@/components/ui/input";
import { DataTable, DateRangeFilter, NativeSelect, PageHeader } from "@/components/common";
import { TransactionDetail, statusPill } from "@/components/TransactionDetail";
import { api, errMsg, rp, num, fmtDateTime, localDate, METHOD_LABEL, METHODS } from "@/lib/api";

export default function Transactions() {
  const [range, setRange] = useState([localDate(-6), localDate()]);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [method, setMethod] = useState("");
  const [rows, setRows] = useState([]);
  const [returns, setReturns] = useState([]);
  const [detail, setDetail] = useState(null);
  const [settings, setSettings] = useState(null);

  const load = () => {
    const params = { start: range[0], end: range[1], q, status, method };
    api.get("/transactions", { params }).then((r) => setRows(r.data)).catch((e) => toast.error(errMsg(e)));
    api.get("/returns", { params: { start: range[0], end: range[1] } }).then((r) => setReturns(r.data));
  };
  useEffect(() => {
    api.get("/settings").then((r) => setSettings(r.data));
  }, []);
  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [range, q, status, method]);

  const open = async (r) => {
    try {
      const { data } = await api.get(`/transactions/${r.id}`);
      setDetail(data);
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  return (
    <div>
      <PageHeader title="Transaksi & Retur" subtitle="Riwayat penjualan, pembatalan, retur, dan pelunasan piutang" />
      <div className="mb-4 flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 lg:flex-row lg:items-center lg:justify-between">
        <DateRangeFilter start={range[0]} end={range[1]} onChange={(s, e) => setRange([s, e])} />
        <div className="flex flex-col gap-2 sm:flex-row">
          <Input placeholder="Cari no. nota / pelanggan" value={q} onChange={(e) => setQ(e.target.value)} className="sm:w-56" data-testid="tx-search-input" />
          <NativeSelect value={status} onChange={setStatus} placeholder="Semua status" testid="tx-status-filter" className="sm:w-36"
            options={[{ value: "completed", label: "Selesai" }, { value: "void", label: "Batal" }]} />
          <NativeSelect value={method} onChange={setMethod} placeholder="Semua metode" testid="tx-method-filter" className="sm:w-44" options={METHODS} />
        </div>
      </div>
      <Tabs defaultValue="tx">
        <TabsList className="mb-4">
          <TabsTrigger value="tx" data-testid="tab-transactions">Transaksi ({rows.length})</TabsTrigger>
          <TabsTrigger value="ret" data-testid="tab-returns">Retur ({returns.length})</TabsTrigger>
        </TabsList>
        <TabsContent value="tx">
          <DataTable testid="tx-table" rows={rows} onRowClick={open} columns={[
            { key: "invoice_no", label: "No. Nota", render: (r) => <span className="font-mono font-semibold">{r.invoice_no}</span> },
            { key: "created_at", label: "Waktu", render: (r) => fmtDateTime(r.created_at) },
            { key: "customer_name", label: "Pelanggan" },
            { key: "cashier_name", label: "Kasir" },
            { key: "payment_method", label: "Metode", render: (r) => METHOD_LABEL[r.payment_method] },
            { key: "item_count", label: "Item", align: "right", render: (r) => num(r.item_count) },
            { key: "total", label: "Total", align: "right", render: (r) => rp(r.total) },
            { key: "outstanding", label: "Sisa Utang", align: "right", render: (r) => (r.outstanding > 0 ? rp(r.outstanding) : "-") },
            { key: "status", label: "Status", render: statusPill },
          ]} />
        </TabsContent>
        <TabsContent value="ret">
          <DataTable testid="returns-table" rows={returns} columns={[
            { key: "return_no", label: "No. Retur", render: (r) => <span className="font-mono font-semibold">{r.return_no}</span> },
            { key: "created_at", label: "Waktu", render: (r) => fmtDateTime(r.created_at) },
            { key: "invoice_no", label: "Nota Asal" },
            { key: "items", label: "Barang", render: (r) => r.items.map((i) => `${i.product_name} x${num(i.qty)}`).join(", ") },
            { key: "reason", label: "Alasan" },
            { key: "restock", label: "Kondisi", render: (r) => (r.restock ? "Masuk stok" : "Rusak") },
            { key: "refund_amount", label: "Nilai", align: "right", render: (r) => rp(r.refund_amount) },
            { key: "cash_refund", label: "Uang Kembali", align: "right", render: (r) => rp(r.cash_refund) },
          ]} />
        </TabsContent>
      </Tabs>
      <TransactionDetail tx={detail} settings={settings} onClose={() => setDetail(null)} onChanged={(d) => { setDetail(d); load(); }} />
    </div>
  );
}
