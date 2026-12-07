import { useEffect, useState } from "react";
import { FileDown, FileSpreadsheet } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DataTable, DateRangeFilter, Loading, PageHeader, StatCard } from "@/components/common";
import { api, errMsg, rp, num, fmtDate, fmtDateTime, localDate, monthStart } from "@/lib/api";
import { exportExcel, exportPDF } from "@/lib/exporter";

const TYPES = [
  { id: "sales", label: "Penjualan" },
  { id: "profit", label: "Laba Kotor" },
  { id: "purchases", label: "Pembelian" },
  { id: "inventory", label: "Persediaan" },
  { id: "top-products", label: "Produk Terlaris" },
  { id: "payment-methods", label: "Metode Pembayaran" },
  { id: "expenses", label: "Pengeluaran" },
];

const fmt = (v, t) => (t === "money" ? rp(v) : t === "number" ? num(v) : t === "datetime" ? fmtDateTime(v) : t === "date" ? fmtDate(v) : v);

export default function Reports() {
  const [type, setType] = useState("sales");
  const [range, setRange] = useState([monthStart(), localDate()]);
  const [data, setData] = useState(null);
  const [store, setStore] = useState("");

  useEffect(() => { api.get("/settings").then((r) => setStore(r.data.store_name)); }, []);
  useEffect(() => {
    setData(null);
    api.get(`/reports/${type}`, { params: { start: range[0], end: range[1] } }).then((r) => setData(r.data)).catch((e) => toast.error(errMsg(e)));
  }, [type, range]);

  const label = TYPES.find((t) => t.id === type).label;
  const period = type === "inventory" ? "Posisi saat ini" : `${fmtDate(range[0])} - ${fmtDate(range[1])}`;
  const payload = data && { title: `Laporan ${label}`, period, columns: data.columns, rows: data.rows, summary: data.summary, store };

  return (
    <div>
      <PageHeader title="Laporan" subtitle="Pilih jenis laporan dan periode, lalu ekspor ke PDF atau Excel"
        actions={<>
          <Button variant="outline" disabled={!data} onClick={() => exportPDF(payload)} data-testid="report-export-pdf"><FileDown className="mr-2 h-4 w-4" />PDF</Button>
          <Button variant="outline" disabled={!data} onClick={() => exportExcel(payload)} data-testid="report-export-excel"><FileSpreadsheet className="mr-2 h-4 w-4" />Excel</Button>
        </>} />
      <div className="mb-4 flex gap-2 overflow-x-auto pb-1" data-testid="report-type-tabs">
        {TYPES.map((t) => (
          <button key={t.id} onClick={() => setType(t.id)} data-testid={`report-type-${t.id}`}
            className={`shrink-0 rounded-full border px-4 py-2 text-sm font-semibold transition-colors ${type === t.id ? "border-emerald-700 bg-emerald-700 text-white" : "border-slate-300 bg-white text-slate-700 hover:border-emerald-600"}`}>
            {t.label}
          </button>
        ))}
      </div>
      {type !== "inventory" && <div className="mb-4"><DateRangeFilter start={range[0]} end={range[1]} onChange={(s, e) => setRange([s, e])} /></div>}
      {!data ? <Loading /> : (
        <>
          <div className="mb-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {data.summary.map((s, i) => <StatCard key={s.label} label={s.label} value={fmt(s.value, s.type)} tone={["green", "blue", "amber", "purple"][i % 4]} testid={`report-summary-${i}`} />)}
          </div>
          <DataTable testid="report-table" rows={data.rows} rowKey="__none"
            columns={data.columns.map((c) => ({ key: c.key, label: c.label, align: ["money", "number"].includes(c.type) ? "right" : undefined, render: (r) => fmt(r[c.key], c.type) }))} />
        </>
      )}
    </div>
  );
}
