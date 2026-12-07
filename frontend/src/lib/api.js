import axios from "axios";

export const API = `${process.env.REACT_APP_BACKEND_URL}/api`;
export const TOKEN_KEY = "tokopos_token";
export const api = axios.create({ baseURL: API });

api.interceptors.request.use((cfg) => {
  const t = localStorage.getItem(TOKEN_KEY);
  if (t) cfg.headers.Authorization = `Bearer ${t}`;
  return cfg;
});

api.interceptors.response.use(
  (r) => r,
  (err) => {
    if (err.response?.status === 401 && !String(err.config?.url).includes("/auth/login")) {
      localStorage.removeItem(TOKEN_KEY);
      if (window.location.pathname !== "/login") window.location.href = "/login";
    }
    return Promise.reject(err);
  }
);

export function errMsg(e) {
  const d = e?.response?.data?.detail;
  if (d == null) return e?.message || "Terjadi kesalahan, coba lagi.";
  if (typeof d === "string") return d;
  if (Array.isArray(d)) return d.map((x) => (x && typeof x.msg === "string" ? x.msg : JSON.stringify(x))).join(" ");
  if (typeof d.msg === "string") return d.msg;
  return String(d);
}

export const rp = (n) => `Rp ${Math.round(Number(n) || 0).toLocaleString("id-ID")}`;
export const num = (n) => Number(n || 0).toLocaleString("id-ID", { maximumFractionDigits: 2 });
export const fmtDateTime = (iso) =>
  iso ? new Date(iso).toLocaleString("id-ID", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "-";
export const fmtDate = (d) =>
  d ? new Date(d.length === 10 ? `${d}T00:00:00` : d).toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" }) : "-";
export const localDate = (offsetDays = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return d.toLocaleDateString("en-CA");
};
export const monthStart = () => {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), 1).toLocaleDateString("en-CA");
};
export const fileUrl = (path) => (path ? `${API}/files/${path}?auth=${localStorage.getItem(TOKEN_KEY)}` : "");

export const METHODS = [
  { value: "tunai", label: "Tunai" },
  { value: "qris", label: "QRIS" },
  { value: "transfer", label: "Transfer Bank" },
  { value: "kartu", label: "Kartu Debit/Kredit" },
  { value: "ewallet", label: "E-Wallet" },
  { value: "tempo", label: "Tempo / Utang" },
];
export const METHOD_LABEL = Object.fromEntries(METHODS.map((m) => [m.value, m.label]));

export const MOVEMENT_LABEL = {
  initial: "Stok Awal", sale: "Penjualan", purchase: "Pembelian", in: "Stok Masuk", out: "Stok Keluar",
  damaged: "Barang Rusak", opname: "Stok Opname", return: "Retur Masuk", return_damaged: "Retur Rusak", void: "Pembatalan",
};
export const unitPrice = (p, qty) =>
  (p.wholesale_tiers || []).reduce((best, t) => (qty >= t.min_qty && t.price < best ? t.price : best), p.sell_price);

export const daysUntil = (date) => (date ? Math.round((new Date(`${date}T00:00:00`) - new Date(`${localDate()}T00:00:00`)) / 86400000) : null);

export const expiryStatus = (date, warnDays = 30) => {
  const d = daysUntil(date);
  if (d === null) return null;
  if (d < 0) return "expired";
  return d <= warnDays ? "soon" : null;
};

export const ROLE_LABEL = { admin: "Admin", pemilik: "Pemilik", kasir: "Kasir" };
