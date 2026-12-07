import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Search, ScanBarcode, ShoppingBasket } from "lucide-react";
import { toast } from "sonner";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, Loading, ProductImage } from "@/components/common";
import { OpenShiftForm } from "@/components/OpenShiftForm";
import { Cart } from "@/components/pos/Cart";
import { PaymentDialog } from "@/components/pos/PaymentDialog";
import { ReceiptDialog } from "@/components/pos/Receipt";
import { ScannerDialog } from "@/components/pos/ScannerDialog";
import { useAuth } from "@/context/AuthContext";
import { api, errMsg, rp, num } from "@/lib/api";

function ProductCard({ p, onAdd }) {
  const out = p.stock <= 0;
  return (
    <button onClick={() => onAdd(p)} disabled={out} data-testid={`pos-product-card-${p.id}`}
      className="group flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white text-left shadow-sm transition-all hover:-translate-y-0.5 hover:border-emerald-500 hover:shadow-md disabled:opacity-50">
      <ProductImage path={p.image_path} className="h-24 w-full rounded-none" />
      <div className="flex flex-1 flex-col p-3">
        <p className="line-clamp-2 text-sm font-semibold leading-snug">{p.name}</p>
        <p className="mt-0.5 text-[11px] text-slate-400">{p.sku}</p>
        <div className="mt-auto flex items-end justify-between pt-2">
          <span className="font-mono text-sm font-bold text-emerald-800">{rp(p.sell_price)}</span>
          <span className={`text-[11px] font-semibold ${p.stock <= p.min_stock ? "text-red-600" : "text-slate-500"}`}>{num(p.stock)} {p.unit}</span>
        </div>
      </div>
    </button>
  );
}

function QuickCustomer({ open, onOpenChange, onCreated }) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const submit = async (e) => {
    e.preventDefault();
    try {
      const { data } = await api.post("/customers", { name, phone });
      toast.success("Pelanggan ditambahkan");
      setName("");
      setPhone("");
      onCreated(data);
    } catch (err) {
      toast.error(errMsg(err));
    }
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="bg-white" data-testid="quick-customer-dialog">
        <DialogHeader><DialogTitle>Pelanggan Baru</DialogTitle></DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <Field label="Nama"><Input required value={name} onChange={(e) => setName(e.target.value)} data-testid="quick-customer-name" /></Field>
          <Field label="No. HP"><Input value={phone} onChange={(e) => setPhone(e.target.value)} data-testid="quick-customer-phone" /></Field>
          <DialogFooter><Button type="submit" data-testid="quick-customer-submit">Simpan</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export default function Kasir() {
  const { user } = useAuth();
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [settings, setSettings] = useState(null);
  const [shift, setShift] = useState(undefined);
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("");
  const [cart, setCart] = useState([]);
  const [customerId, setCustomerId] = useState("");
  const [discountInput, setDiscountInput] = useState("");
  const [discMode, setDiscMode] = useState("rp");
  const [payOpen, setPayOpen] = useState(false);
  const [receipt, setReceipt] = useState(null);
  const [scanOpen, setScanOpen] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const [custOpen, setCustOpen] = useState(false);
  const searchRef = useRef(null);

  const loadProducts = () => api.get("/products", { params: { active_only: true } }).then((r) => setProducts(r.data));
  useEffect(() => {
    Promise.all([
      loadProducts(),
      api.get("/categories").then((r) => setCategories(r.data)),
      api.get("/customers").then((r) => setCustomers(r.data)),
      api.get("/settings").then((r) => setSettings(r.data)),
      api.get("/shifts/current").then((r) => setShift(r.data)),
    ]).catch((e) => toast.error(errMsg(e)));
  }, []);

  const addToCart = useCallback((p) => {
    setCart((prev) => {
      const ex = prev.find((l) => l.product.id === p.id);
      if ((ex?.qty || 0) + 1 > p.stock) {
        toast.error(`Stok ${p.name} tidak cukup`);
        return prev;
      }
      toast.success(`${p.name} ditambahkan`, { duration: 900 });
      return ex ? prev.map((l) => (l.product.id === p.id ? { ...l, qty: l.qty + 1 } : l)) : [...prev, { product: p, qty: 1, discount: 0 }];
    });
  }, []);

  const addByCode = useCallback((code) => {
    const p = products.find((x) => x.barcode === code || x.sku.toLowerCase() === code.toLowerCase());
    if (p) addToCart(p);
    else toast.error(`Produk dengan kode ${code} tidak ditemukan`);
  }, [products, addToCart]);

  const updateQty = (id, qty) => {
    setCart((prev) => prev.flatMap((l) => {
      if (l.product.id !== id) return [l];
      if (!qty || qty <= 0) return [];
      if (qty > l.product.stock) {
        toast.error(`Stok tersisa ${num(l.product.stock)} ${l.product.unit}`);
        return [{ ...l, qty: l.product.stock }];
      }
      return [{ ...l, qty }];
    }));
  };
  const updateDiscount = (id, d) => setCart((prev) => prev.map((l) => (l.product.id === id ? { ...l, discount: Math.max(0, d || 0) } : l)));

  const totals = useMemo(() => {
    const subtotal = cart.reduce((s, l) => s + Math.round(l.product.sell_price * l.qty) - Math.round(l.discount), 0);
    const raw = Number(discountInput || 0);
    const discount = Math.min(subtotal, Math.round(discMode === "pct" ? (subtotal * raw) / 100 : raw));
    const rate = settings?.tax_enabled ? Number(settings.tax_rate) : 0;
    const tax = Math.round(((subtotal - discount) * rate) / 100);
    return { subtotal, discount, tax, total: subtotal - discount + tax, rate };
  }, [cart, discountInput, discMode, settings]);

  const filtered = useMemo(() => {
    const s = q.toLowerCase();
    return products.filter((p) => (!cat || p.category_id === cat) && (!s || p.name.toLowerCase().includes(s) || p.sku.toLowerCase().includes(s) || p.barcode.includes(s)));
  }, [products, q, cat]);

  const onSearchKey = (e) => {
    if (e.key !== "Enter" || !q.trim()) return;
    const code = q.trim();
    const exact = products.find((x) => x.barcode === code || x.sku.toLowerCase() === code.toLowerCase());
    if (exact) addToCart(exact);
    else if (filtered.length === 1) addToCart(filtered[0]);
    else return toast.error("Produk tidak ditemukan / lebih dari satu hasil");
    setQ("");
  };

  const pay = async (payment) => {
    try {
      const { data } = await api.post("/transactions", {
        items: cart.map((l) => ({ product_id: l.product.id, qty: l.qty, discount: Math.round(l.discount) })),
        discount: totals.discount,
        customer_id: customerId || null,
        ...payment,
      });
      toast.success(`Transaksi ${data.invoice_no} berhasil`);
      setPayOpen(false);
      setCartOpen(false);
      setCart([]);
      setDiscountInput("");
      setCustomerId("");
      setReceipt(data);
      loadProducts();
      if (payment.method === "tempo") api.get("/customers").then((r) => setCustomers(r.data));
      if (settings?.auto_print) setTimeout(() => window.print(), 500);
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  if (shift === undefined || !settings) return <Loading />;
  if (!shift) return <OpenShiftForm onOpened={setShift} />;

  const canDiscount = user.role !== "kasir" || settings.kasir_can_discount;
  const customer = customers.find((c) => c.id === customerId);
  const cartProps = {
    cart, totals, customers, customerId, setCustomerId, discountInput, setDiscountInput, discMode, setDiscMode,
    updateQty, updateDiscount, removeLine: (id) => setCart((p) => p.filter((l) => l.product.id !== id)),
    clear: () => setCart([]), onPay: () => setPayOpen(true), onAddCustomer: () => setCustOpen(true), canDiscount, taxRate: totals.rate,
  };

  return (
    <div className="grid gap-6 lg:grid-cols-12" data-testid="pos-page">
      <section className="lg:col-span-7 xl:col-span-8">
        <div className="mb-4 flex gap-2">
          <div className="relative flex-1">
            <Search className="absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
            <input ref={searchRef} autoFocus value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onSearchKey}
              placeholder="Cari nama / SKU, atau scan barcode lalu Enter" data-testid="pos-search-input"
              className="h-12 w-full rounded-xl border-2 border-slate-300 bg-white pl-11 pr-3 text-base font-medium outline-none transition-colors focus:border-emerald-600" />
          </div>
          <Button onClick={() => setScanOpen(true)} className="h-12 bg-amber-600 px-4 hover:bg-amber-700" data-testid="pos-barcode-scan-btn">
            <ScanBarcode className="h-5 w-5 sm:mr-2" /><span className="hidden sm:inline">Scan</span>
          </Button>
        </div>
        <div className="mb-4 flex gap-2 overflow-x-auto pb-1" data-testid="pos-category-filter">
          {[{ id: "", name: "Semua" }, ...categories].map((c) => (
            <button key={c.id || "all"} onClick={() => setCat(c.id)} data-testid={`pos-category-${c.id || "all"}`}
              className={`shrink-0 rounded-full border px-4 py-1.5 text-sm font-semibold transition-colors ${cat === c.id ? "border-emerald-700 bg-emerald-700 text-white" : "border-slate-300 bg-white text-slate-700 hover:border-emerald-600"}`}>
              {c.name}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-3 pb-24 sm:grid-cols-3 xl:grid-cols-4 lg:pb-0" data-testid="pos-product-grid">
          {filtered.map((p) => <ProductCard key={p.id} p={p} onAdd={addToCart} />)}
          {filtered.length === 0 && <p className="col-span-full py-12 text-center text-slate-400">Produk tidak ditemukan</p>}
        </div>
      </section>
      <aside className="hidden lg:col-span-5 lg:block xl:col-span-4">
        <div className="sticky top-24 h-[calc(100vh-8rem)] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <Cart {...cartProps} />
        </div>
      </aside>
      <button onClick={() => setCartOpen(true)} data-testid="pos-mobile-cart-btn"
        className="fixed inset-x-4 bottom-4 z-20 flex items-center justify-between rounded-2xl bg-emerald-700 px-5 py-4 text-white shadow-xl lg:hidden">
        <span className="flex items-center gap-2 font-bold"><ShoppingBasket className="h-5 w-5" /> {cart.length} item</span>
        <span className="font-mono text-lg font-black">{rp(totals.total)}</span>
      </button>
      <Sheet open={cartOpen} onOpenChange={setCartOpen}>
        <SheetContent side="bottom" className="h-[88vh] bg-white p-0">
          <SheetTitle className="sr-only">Keranjang</SheetTitle>
          <Cart {...cartProps} />
        </SheetContent>
      </Sheet>
      <PaymentDialog open={payOpen} onOpenChange={setPayOpen} total={totals.total} customer={customer} onSubmit={pay} />
      <ReceiptDialog tx={receipt} settings={settings} open={!!receipt} onOpenChange={(o) => !o && setReceipt(null)}
        onNew={() => { setReceipt(null); searchRef.current?.focus(); }} />
      <ScannerDialog open={scanOpen} onOpenChange={setScanOpen} onDetected={addByCode} />
      <QuickCustomer open={custOpen} onOpenChange={setCustOpen} onCreated={(c) => { setCustomers((p) => [...p, c]); setCustomerId(c.id); setCustOpen(false); }} />
    </div>
  );
}
