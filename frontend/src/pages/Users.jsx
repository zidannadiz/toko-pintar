import { useEffect, useState } from "react";
import { Plus, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { ConfirmDialog, DataTable, DateRangeFilter, Field, NativeSelect, PageHeader, Pill } from "@/components/common";
import { useAuth } from "@/context/AuthContext";
import { api, errMsg, fmtDateTime, localDate, ROLE_LABEL } from "@/lib/api";

const EMPTY = { name: "", email: "", role: "kasir", password: "", active: true };

function UsersTab() {
  const { user: me } = useAuth();
  const [rows, setRows] = useState([]);
  const [edit, setEdit] = useState(null);
  const [f, setF] = useState(EMPTY);
  const [del, setDel] = useState(null);
  const load = () => api.get("/users").then((r) => setRows(r.data)).catch((e) => toast.error(errMsg(e)));
  useEffect(() => { load(); }, []);
  const open = (u) => { setF(u ? { ...u, password: "" } : EMPTY); setEdit(u || "new"); };
  const save = async (e) => {
    e.preventDefault();
    const body = { name: f.name, email: f.email, role: f.role, active: f.active, password: f.password || null };
    try {
      if (edit === "new") await api.post("/users", body);
      else await api.put(`/users/${edit.id}`, body);
      toast.success("Pengguna disimpan");
      setEdit(null);
      load();
    } catch (err) {
      toast.error(errMsg(err));
    }
  };
  const roles = (me.role === "admin" ? ["admin", "pemilik", "kasir"] : ["pemilik", "kasir"]).map((r) => ({ value: r, label: ROLE_LABEL[r] }));
  return (
    <>
      <div className="mb-3 flex justify-end"><Button onClick={() => open(null)} data-testid="user-add-btn"><Plus className="mr-2 h-4 w-4" />Tambah Pengguna</Button></div>
      <DataTable testid="user-table" rows={rows} columns={[
        { key: "name", label: "Nama", render: (u) => <span className="font-semibold">{u.name}{u.id === me.id && " (Anda)"}</span> },
        { key: "email", label: "Email" },
        { key: "role", label: "Peran", render: (u) => <Pill tone={u.role === "admin" ? "red" : u.role === "pemilik" ? "amber" : "blue"}>{ROLE_LABEL[u.role]}</Pill> },
        { key: "active", label: "Status", render: (u) => (u.active ? <Pill tone="green">Aktif</Pill> : <Pill>Nonaktif</Pill>) },
        { key: "last_login", label: "Login Terakhir", render: (u) => fmtDateTime(u.last_login) },
        { key: "act", label: "", render: (u) => (
          <div className="flex justify-end gap-1">
            <Button size="icon" variant="ghost" onClick={() => open(u)} data-testid={`user-edit-${u.email}`}><Pencil className="h-4 w-4" /></Button>
            {u.id !== me.id && <Button size="icon" variant="ghost" onClick={() => setDel(u)} data-testid={`user-delete-${u.email}`}><Trash2 className="h-4 w-4 text-red-600" /></Button>}
          </div>) },
      ]} />
      <Dialog open={!!edit} onOpenChange={(o) => !o && setEdit(null)}>
        <DialogContent className="bg-white" data-testid="user-form-dialog">
          <DialogHeader><DialogTitle>{edit === "new" ? "Tambah" : "Ubah"} Pengguna</DialogTitle></DialogHeader>
          <form onSubmit={save} className="space-y-4">
            <Field label="Nama"><Input required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} data-testid="user-name-input" /></Field>
            <Field label="Email"><Input type="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} data-testid="user-email-input" /></Field>
            <Field label="Peran" hint="Kasir: jualan & kas. Pemilik/Admin: semua menu termasuk laporan & pengaturan.">
              <NativeSelect value={f.role} onChange={(v) => setF({ ...f, role: v })} testid="user-role-select" options={roles} />
            </Field>
            <Field label={edit === "new" ? "Kata sandi" : "Kata sandi baru (kosongkan jika tidak diubah)"}>
              <Input type="password" required={edit === "new"} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} data-testid="user-password-input" />
            </Field>
            <label className="flex items-center gap-3 text-sm font-semibold"><Switch checked={f.active} onCheckedChange={(v) => setF({ ...f, active: v })} data-testid="user-active-switch" /> Akun aktif</label>
            <DialogFooter><Button type="submit" data-testid="user-save-btn">Simpan</Button></DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <ConfirmDialog open={!!del} onOpenChange={(o) => !o && setDel(null)} title={`Hapus ${del?.name}?`} description="Jika pengguna punya riwayat transaksi, akun hanya akan dinonaktifkan." destructive confirmText="Hapus"
        onConfirm={async () => { try { const { data } = await api.delete(`/users/${del.id}`); toast.success(data.deactivated ? "Akun dinonaktifkan" : "Pengguna dihapus"); setDel(null); load(); } catch (e) { toast.error(errMsg(e)); } }} />
    </>
  );
}

function AuditTab() {
  const [range, setRange] = useState([localDate(-6), localDate()]);
  const [q, setQ] = useState("");
  const [rows, setRows] = useState([]);
  useEffect(() => {
    const t = setTimeout(() => api.get("/audit-logs", { params: { start: range[0], end: range[1], q } }).then((r) => setRows(r.data)).catch((e) => toast.error(errMsg(e))), 250);
    return () => clearTimeout(t);
  }, [range, q]);
  return (
    <>
      <div className="mb-3 flex flex-col gap-3 lg:flex-row lg:items-center">
        <DateRangeFilter start={range[0]} end={range[1]} onChange={(s, e) => setRange([s, e])} />
        <Input placeholder="Cari aktivitas / pengguna" value={q} onChange={(e) => setQ(e.target.value)} className="lg:w-64" data-testid="audit-search" />
      </div>
      <DataTable testid="audit-table" rows={rows} columns={[
        { key: "created_at", label: "Waktu", render: (r) => fmtDateTime(r.created_at) },
        { key: "user_name", label: "Pengguna" },
        { key: "role", label: "Peran", render: (r) => ROLE_LABEL[r.role] || "-" },
        { key: "action", label: "Aksi", render: (r) => <Pill tone={["batal", "hapus", "restore"].includes(r.action) ? "red" : "slate"}>{r.action}</Pill> },
        { key: "entity", label: "Modul" },
        { key: "detail", label: "Detail" },
      ]} />
    </>
  );
}

export default function Users() {
  return (
    <div>
      <PageHeader title="Pengguna & Aktivitas" subtitle="Kelola akun admin, pemilik, kasir, dan pantau riwayat aktivitas" />
      <Tabs defaultValue="users">
        <TabsList className="mb-4">
          <TabsTrigger value="users" data-testid="tab-users">Pengguna</TabsTrigger>
          <TabsTrigger value="audit" data-testid="tab-audit">Riwayat Aktivitas</TabsTrigger>
        </TabsList>
        <TabsContent value="users"><UsersTab /></TabsContent>
        <TabsContent value="audit"><AuditTab /></TabsContent>
      </Tabs>
    </div>
  );
}
