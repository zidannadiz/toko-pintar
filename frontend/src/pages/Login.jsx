import { useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { Loader2, Sprout, Hammer, Leaf } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/common";
import { useAuth } from "@/context/AuthContext";
import { errMsg } from "@/lib/api";

const BG = "https://images.unsplash.com/photo-1631856954913-c751a44490ec?crop=entropy&cs=srgb&fm=jpg&q=80&w=1400";

export default function Login() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to="/" replace />;

  const submit = async (e) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      await login(email.trim(), password);
      navigate("/");
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="relative hidden overflow-hidden bg-emerald-950 lg:block">
        <img src={BG} alt="Rak toko bangunan" className="absolute inset-0 h-full w-full object-cover opacity-40" />
        <div className="relative flex h-full flex-col justify-between p-12 text-white">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-400 text-emerald-950"><Sprout className="h-6 w-6" /></span>
            <span className="text-xl font-extrabold">TokoPOS</span>
          </div>
          <div className="max-w-md">
            <h1 className="text-4xl font-extrabold leading-tight">Kasir sederhana untuk toko bangunan & obat pertanian.</h1>
            <p className="mt-4 text-emerald-100/80">Jual, catat stok, kelola kas, dan lihat laporan dari satu tempat.</p>
            <div className="mt-8 flex gap-3">
              <span className="flex items-center gap-2 rounded-full bg-white/10 px-4 py-2 text-sm"><Hammer className="h-4 w-4" /> Bangunan</span>
              <span className="flex items-center gap-2 rounded-full bg-white/10 px-4 py-2 text-sm"><Leaf className="h-4 w-4" /> Pertanian</span>
            </div>
          </div>
          <p className="text-xs text-emerald-200/60">© {new Date().getFullYear()} TokoPOS</p>
        </div>
      </div>
      <div className="flex items-center justify-center p-6">
        <form onSubmit={submit} className="w-full max-w-sm space-y-5 fade-up" data-testid="login-form">
          <div className="mb-8 lg:hidden flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-700 text-white"><Sprout className="h-5 w-5" /></span>
            <span className="text-xl font-extrabold">TokoPOS</span>
          </div>
          <div>
            <h2 className="text-3xl font-extrabold tracking-tight">Masuk</h2>
            <p className="mt-1 text-sm text-slate-500">Gunakan akun yang diberikan oleh admin toko.</p>
          </div>
          <Field label="Email">
            <Input type="email" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} className="h-11" data-testid="login-email-input" />
          </Field>
          <Field label="Kata sandi">
            <Input type="password" required value={password} onChange={(e) => setPassword(e.target.value)} className="h-11" data-testid="login-password-input" />
          </Field>
          {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" data-testid="login-error">{error}</p>}
          <Button type="submit" disabled={busy} className="h-11 w-full text-base font-bold" data-testid="login-submit-button">
            {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Masuk
          </Button>
        </form>
      </div>
    </div>
  );
}
