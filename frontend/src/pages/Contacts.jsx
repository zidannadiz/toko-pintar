import { useEffect, useState } from "react";
import { Plus, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ConfirmDialog, DataTable, Field, PageHeader } from "@/components/common";
import { useAuth } from "@/context/AuthContext";
import { api, errMsg, rp } from "@/lib/api";

const EMPTY = { name: "", phone: "", address: "", note: "" };

function ContactTab({ coll, label, canWrite, canDelete }) {
  const [rows, setRows] = useState([]);
  const [q, setQ] = useState("");
  const [edit, setEdit] = useState(null);
  const [f, setF] = useState(EMPTY);
  const [del, setDel] = useState(null);
  const load = () => api.get(`/${coll}`, { params: { q } }).then((r) => setRows(r.data)).catch((e) => toast.error(errMsg(e)));
  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);
  const open = (c) => { setF(c ? { name: c.name, phone: c.phone, address: c.address, note: c.note } : EMPTY); setEdit(c || "new"); };
  const save = async (e) => {
    e.preventDefault();
    try {
      if (edit === "new") await api.post(`/${coll}`, f);
      else await api.put(`/${coll}/${edit.id}`, f);
      toast.success(`${label} disimpan`);
      setEdit(null);
      load();
    } catch (err) {
      toast.error(errMsg(err));
    }
  };
  const columns = [
    { key: "name", label: "Nama", render: (c) => <span className="font-semibold">{c.name}</span> },
    { key: "phone", label: "Telepon" },
    { key: "address", label: "Alamat" },
    ...(coll === "customers" ? [{ key: "debt", label: "Piutang", align: "right", render: (c) => (c.debt > 0 ? <span className="font-bold text-purple-700">{rp(c.debt)}</span> : "-") }] : []),
    { key: "note", label: "Catatan" },
    { key: "act", label: "", render: (c) => (
      <div className="flex justify-end gap-1">
        {canWrite && <Button size="icon" variant="ghost" onClick={() => open(c)} data-testid={`${coll}-edit-${c.id}`}><Pencil className="h-4 w-4" /></Button>}
        {canDelete && <Button size="icon" variant="ghost" onClick={() => setDel(c)} data-testid={`${coll}-delete-${c.id}`}><Trash2 className="h-4 w-4 text-red-600" /></Button>}
      </div>) },
  ];
  return (
    <>
      <div className="mb-3 flex flex-col justify-between gap-2 sm:flex-row">
        <Input placeholder={`Cari ${label.toLowerCase()}`} value={q} onChange={(e) => setQ(e.target.value)} className="sm:w-72" data-testid={`${coll}-search`} />
        {canWrite && <Button onClick={() => open(null)} data-testid={`${coll}-add-btn`}><Plus className="mr-2 h-4 w-4" />Tambah {label}</Button>}
      </div>
      <DataTable testid={`${coll}-table`} rows={rows} columns={columns} />
      <Dialog open={!!edit} onOpenChange={(o) => !o && setEdit(null)}>
        <DialogContent className="bg-white" data-testid={`${coll}-form-dialog`}>
          <DialogHeader><DialogTitle>{edit === "new" ? "Tambah" : "Ubah"} {label}</DialogTitle></DialogHeader>
          <form onSubmit={save} className="space-y-4">
            <Field label="Nama"><Input required minLength={2} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} data-testid={`${coll}-name-input`} /></Field>
            <Field label="Telepon"><Input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} data-testid={`${coll}-phone-input`} /></Field>
            <Field label="Alamat"><Textarea value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} data-testid={`${coll}-address-input`} /></Field>
            <Field label="Catatan"><Input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} data-testid={`${coll}-note-input`} /></Field>
            <DialogFooter><Button type="submit" data-testid={`${coll}-save-btn`}>Simpan</Button></DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <ConfirmDialog open={!!del} onOpenChange={(o) => !o && setDel(null)} title={`Hapus ${del?.name}?`} destructive confirmText="Hapus"
        onConfirm={async () => { try { await api.delete(`/${coll}/${del.id}`); toast.success("Data dihapus"); setDel(null); load(); } catch (e) { toast.error(errMsg(e)); } }} />
    </>
  );
}

export default function Contacts() {
  const { isManager } = useAuth();
  return (
    <div>
      <PageHeader title="Pelanggan & Pemasok" subtitle="Data petani, kontraktor, pelanggan tetap, dan distributor" />
      <Tabs defaultValue="customers">
        <TabsList className="mb-4">
          <TabsTrigger value="customers" data-testid="tab-customers">Pelanggan</TabsTrigger>
          {isManager && <TabsTrigger value="suppliers" data-testid="tab-suppliers">Pemasok</TabsTrigger>}
        </TabsList>
        <TabsContent value="customers"><ContactTab coll="customers" label="Pelanggan" canWrite canDelete={isManager} /></TabsContent>
        {isManager && <TabsContent value="suppliers"><ContactTab coll="suppliers" label="Pemasok" canWrite canDelete /></TabsContent>}
      </Tabs>
    </div>
  );
}
