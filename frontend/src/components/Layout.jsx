import { useState } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import {
  LayoutDashboard, ShoppingCart, Receipt, Package, Boxes, Users, Truck, Wallet, Banknote,
  BarChart3, UserCog, Settings, LogOut, Menu, KeyRound, Sprout,
} from "lucide-react";
import { toast } from "sonner";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/common";
import { useAuth } from "@/context/AuthContext";
import { api, errMsg, ROLE_LABEL } from "@/lib/api";

export const NAV = [
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard, id: "dashboard", manager: true },
  { to: "/kasir", label: "Kasir", icon: ShoppingCart, id: "kasir" },
  { to: "/transaksi", label: "Transaksi & Retur", icon: Receipt, id: "transaksi" },
  { to: "/produk", label: "Produk & Kategori", icon: Package, id: "produk", manager: true },
  { to: "/stok", label: "Persediaan", icon: Boxes, id: "stok", manager: true },
  { to: "/pelanggan", label: "Pelanggan & Pemasok", icon: Users, id: "pelanggan" },
  { to: "/pembelian", label: "Pembelian", icon: Truck, id: "pembelian", manager: true },
  { to: "/pengeluaran", label: "Pengeluaran", icon: Wallet, id: "pengeluaran", manager: true },
  { to: "/kas", label: "Kas & Shift", icon: Banknote, id: "kas" },
  { to: "/laporan", label: "Laporan", icon: BarChart3, id: "laporan", manager: true },
  { to: "/pengguna", label: "Pengguna & Aktivitas", icon: UserCog, id: "pengguna", manager: true },
  { to: "/pengaturan", label: "Pengaturan", icon: Settings, id: "pengaturan", manager: true },
];

function NavList({ onNavigate }) {
  const { isManager } = useAuth();
  return (
    <nav className="flex flex-col gap-1 px-3">
      {NAV.filter((n) => !n.manager || isManager).map((n) => (
        <NavLink
          key={n.to}
          to={n.to}
          onClick={onNavigate}
          data-testid={`nav-item-${n.id}`}
          className={({ isActive }) =>
            `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition-colors ${
              isActive ? "bg-amber-400 text-emerald-950 shadow-sm" : "text-emerald-50/80 hover:bg-white/10 hover:text-white"
            }`
          }
        >
          <n.icon className="h-[18px] w-[18px]" />
          {n.label}
        </NavLink>
      ))}
    </nav>
  );
}

function Brand() {
  return (
    <div className="flex items-center gap-3 px-6 py-6">
      <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-400 text-emerald-950">
        <Sprout className="h-6 w-6" />
      </span>
      <div>
        <p className="text-lg font-extrabold leading-tight text-white">TokoPOS</p>
        <p className="text-[11px] font-medium text-emerald-200/70">Bangunan & Pertanian</p>
      </div>
    </div>
  );
}

function ChangePasswordDialog({ open, onOpenChange }) {
  const [form, setForm] = useState({ old_password: "", new_password: "", confirm: "" });
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    if (form.new_password !== form.confirm) return toast.error("Konfirmasi kata sandi tidak sama");
    setBusy(true);
    try {
      await api.post("/auth/change-password", { old_password: form.old_password, new_password: form.new_password });
      toast.success("Kata sandi berhasil diubah");
      setForm({ old_password: "", new_password: "", confirm: "" });
      onOpenChange(false);
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent data-testid="change-password-dialog">
        <DialogHeader><DialogTitle>Ubah Kata Sandi</DialogTitle></DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          {[["old_password", "Kata sandi lama"], ["new_password", "Kata sandi baru"], ["confirm", "Ulangi kata sandi baru"]].map(([k, l]) => (
            <Field key={k} label={l}>
              <Input type="password" required value={form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.value })} data-testid={`change-password-${k}`} />
            </Field>
          ))}
          <DialogFooter>
            <Button type="submit" disabled={busy} data-testid="change-password-submit">Simpan</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export default function Layout({ children }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [pwOpen, setPwOpen] = useState(false);

  const doLogout = async () => {
    await logout();
    navigate("/login");
  };

  return (
    <div className="min-h-screen">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col overflow-y-auto bg-emerald-950 pb-6 lg:flex">
        <Brand />
        <NavList />
      </aside>
      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="left" className="w-72 overflow-y-auto border-0 bg-emerald-950 p-0 pb-6">
          <SheetTitle className="sr-only">Menu</SheetTitle>
          <Brand />
          <NavList onNavigate={() => setMobileOpen(false)} />
        </SheetContent>
      </Sheet>
      <div className="lg:pl-64">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-slate-200 bg-white px-4 sm:px-6">
          <button className="rounded-lg p-2 hover:bg-slate-100 lg:hidden" onClick={() => setMobileOpen(true)} data-testid="mobile-menu-btn">
            <Menu className="h-5 w-5" />
          </button>
          <div className="hidden text-sm font-medium text-slate-500 lg:block">
            {new Date().toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
          </div>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button className="flex items-center gap-3 rounded-xl px-2 py-1.5 hover:bg-slate-100" data-testid="user-menu-btn">
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-emerald-700 text-sm font-bold text-white">
                  {user?.name?.[0]?.toUpperCase()}
                </span>
                <span className="text-left">
                  <span className="block text-sm font-bold leading-tight text-slate-900" data-testid="user-name">{user?.name}</span>
                  <span className="block text-xs text-slate-500" data-testid="user-role">{ROLE_LABEL[user?.role]}</span>
                </span>
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56 bg-white">
              <DropdownMenuLabel className="text-xs font-normal text-slate-500">{user?.email}</DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => setPwOpen(true)} data-testid="menu-change-password">
                <KeyRound className="mr-2 h-4 w-4" /> Ubah kata sandi
              </DropdownMenuItem>
              <DropdownMenuItem onClick={doLogout} className="text-red-600" data-testid="logout-btn">
                <LogOut className="mr-2 h-4 w-4" /> Keluar
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </header>
        <main className="p-4 sm:p-6 lg:p-8">{children}</main>
      </div>
      <ChangePasswordDialog open={pwOpen} onOpenChange={setPwOpen} />
    </div>
  );
}
