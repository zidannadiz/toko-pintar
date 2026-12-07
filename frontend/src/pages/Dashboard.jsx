import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { TrendingUp, Receipt, Coins, HandCoins, AlertTriangle, ShoppingCart } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader, StatCard, Loading, Pill } from "@/components/common";
import { api, errMsg, rp, num } from "@/lib/api";
import { toast } from "sonner";

function SalesChart({ data }) {
  return (
    <ResponsiveContainer width="100%" height={260}>
      <AreaChart data={data} margin={{ left: 0, right: 8, top: 8 }}>
        <defs>
          <linearGradient id="g" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#15803D" stopOpacity={0.35} />
            <stop offset="100%" stopColor="#15803D" stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
        <XAxis dataKey="date" tickFormatter={(d) => d.slice(8) + "/" + d.slice(5, 7)} fontSize={11} stroke="#94a3b8" />
        <YAxis tickFormatter={(v) => (v >= 1e6 ? `${(v / 1e6).toFixed(1)}jt` : `${Math.round(v / 1000)}rb`)} fontSize={11} stroke="#94a3b8" width={48} />
        <Tooltip formatter={(v) => rp(v)} labelFormatter={(d) => d} />
        <Area type="monotone" dataKey="sales" name="Penjualan" stroke="#15803D" strokeWidth={2.5} fill="url(#g)" />
      </AreaChart>
    </ResponsiveContainer>
  );
}

export default function Dashboard() {
  const [days, setDays] = useState(7);
  const [data, setData] = useState(null);

  useEffect(() => {
    api.get("/dashboard", { params: { days } }).then((r) => setData(r.data)).catch((e) => toast.error(errMsg(e)));
  }, [days]);

  if (!data) return <Loading />;
  return (
    <div>
      <PageHeader
        title="Dashboard"
        subtitle="Ringkasan penjualan dan stok toko Anda"
        actions={<Button asChild data-testid="dashboard-go-kasir"><Link to="/kasir"><ShoppingCart className="mr-2 h-4 w-4" />Buka Kasir</Link></Button>}
      />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Penjualan Hari Ini" value={rp(data.today.sales)} icon={TrendingUp} testid="stat-sales-today" hint={`${days} hari: ${rp(data.period.sales)}`} />
        <StatCard label="Transaksi Hari Ini" value={num(data.today.count)} icon={Receipt} tone="blue" testid="stat-tx-today" hint={`${days} hari: ${num(data.period.count)} transaksi`} />
        <StatCard label="Laba Kotor Hari Ini" value={rp(data.today.profit)} icon={Coins} tone="amber" testid="stat-profit-today" hint={`${days} hari: ${rp(data.period.profit)}`} />
        <StatCard label="Piutang Pelanggan" value={rp(data.receivable)} icon={HandCoins} tone="purple" testid="stat-receivable" hint="Total pembayaran tempo belum lunas" />
      </div>
      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-2" data-testid="sales-chart">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="font-bold">Grafik Penjualan</h3>
            <div className="flex gap-1 rounded-lg bg-slate-100 p-1">
              {[7, 30].map((d) => (
                <button key={d} onClick={() => setDays(d)} data-testid={`chart-range-${d}`}
                  className={`rounded-md px-3 py-1 text-xs font-semibold ${days === d ? "bg-white shadow-sm text-emerald-700" : "text-slate-500"}`}>
                  {d} hari
                </button>
              ))}
            </div>
          </div>
          <SalesChart data={data.chart} />
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" data-testid="top-products">
          <h3 className="mb-4 font-bold">Produk Terlaris ({days} hari)</h3>
          {data.top_products.length === 0 && <p className="py-8 text-center text-sm text-slate-400">Belum ada penjualan</p>}
          <ol className="space-y-3">
            {data.top_products.map((p, i) => (
              <li key={p.product_id} className="flex items-center gap-3">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-xs font-bold text-emerald-700">{i + 1}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{p.name}</p>
                  <p className="text-xs text-slate-500">{num(p.qty)} {p.unit} terjual</p>
                </div>
                <span className="font-mono text-sm font-semibold">{rp(p.revenue)}</span>
              </li>
            ))}
          </ol>
        </div>
      </div>
      <div className="mt-6 rounded-2xl border border-amber-200 bg-amber-50/50 p-5" data-testid="low-stock-alert">
        <div className="mb-3 flex items-center gap-2">
          <AlertTriangle className="h-5 w-5 text-amber-600" />
          <h3 className="font-bold text-amber-900">Peringatan Stok Menipis ({data.low_stock.length})</h3>
        </div>
        {data.low_stock.length === 0 ? (
          <p className="text-sm text-slate-500">Semua stok aman.</p>
        ) : (
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {data.low_stock.map((p) => (
              <div key={p.id} className="flex items-center justify-between rounded-xl border border-amber-200 bg-white px-4 py-3" data-testid={`low-stock-${p.sku}`}>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">{p.name}</p>
                  <p className="text-xs text-slate-500">Minimal {num(p.min_stock)} {p.unit}</p>
                </div>
                <Pill tone={p.stock <= 0 ? "red" : "amber"}>{num(p.stock)} {p.unit}</Pill>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
