import { useEffect, useRef, useState } from "react";
import { Download, Upload, Save } from "lucide-react";
import { toast } from "sonner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { ConfirmDialog, Field, Loading, NativeSelect, PageHeader } from "@/components/common";
import { ReceiptBody } from "@/components/pos/Receipt";
import { useAuth } from "@/context/AuthContext";
import { api, errMsg } from "@/lib/api";

const SAMPLE_TX = {
  invoice_no: "INV-CONTOH-0001", created_at: new Date().toISOString(), cashier_name: "Kasir", customer_name: "Umum",
  items: [{ id: "1", product_name: "Semen Tiga Roda 40kg", qty: 2, unit: "Sak", price: 65000, discount: 0 }],
  subtotal: 130000, discount: 0, tax: 0, tax_rate: 0, total: 130000, payment_method: "tunai", amount_paid: 150000, change: 20000,
};

const Card = ({ children }) => <div className="max-w-2xl space-y-5 rounded-2xl border border-slate-200 bg-white p-6">{children}</div>;
const Toggle = ({ label, checked, onChange, testid }) => (
  <label className="flex items-center justify-between gap-4 text-sm font-semibold">{label}<Switch checked={checked} onCheckedChange={onChange} data-testid={testid} /></label>
);

function BackupTab() {
  const { user } = useAuth();
  const fileRef = useRef(null);
  const [file, setFile] = useState(null);
  const download = async () => {
    try {
      const { data } = await api.get("/backup", { responseType: "blob" });
      const url = URL.createObjectURL(data);
      const a = document.createElement("a");
      a.href = url;
      a.download = `backup-tokopos-${new Date().toLocaleDateString("en-CA")}.json`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success("Backup diunduh");
    } catch (e) {
      toast.error(errMsg(e));
    }
  };
  const restore = async () => {
    try {
      const fd = new FormData();
      fd.append("file", file);
      await api.post("/restore", fd);
      toast.success("Data berhasil dipulihkan. Halaman akan dimuat ulang.");
      setTimeout(() => window.location.reload(), 1200);
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setFile(null);
    }
  };
  return (
    <Card>
      <div>
        <h3 className="font-bold">Backup Data</h3>
        <p className="mb-3 text-sm text-slate-500">Unduh seluruh data toko (produk, transaksi, stok, kas, pengguna) dalam satu file. Simpan di tempat aman secara rutin.</p>
        <Button onClick={download} data-testid="backup-download-btn"><Download className="mr-2 h-4 w-4" />Unduh Backup</Button>
      </div>
      <div className="border-t pt-5">
        <h3 className="font-bold">Pulihkan Data</h3>
        <p className="mb-3 text-sm text-slate-500">Mengganti SEMUA data saat ini dengan isi file backup. Hanya admin yang dapat melakukan ini.</p>
        <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={(e) => { setFile(e.target.files?.[0] || null); e.target.value = ""; }} data-testid="restore-file-input" />
        <Button variant="destructive" disabled={user.role !== "admin"} onClick={() => fileRef.current?.click()} data-testid="restore-btn"><Upload className="mr-2 h-4 w-4" />Pilih File Backup</Button>
      </div>
      <ConfirmDialog open={!!file} onOpenChange={(o) => !o && setFile(null)} title="Pulihkan data dari backup?" destructive confirmText="Ya, pulihkan"
        description={`Semua data saat ini akan diganti dengan isi file ${file?.name}. Tindakan ini tidak dapat dibatalkan.`} onConfirm={restore} testid="restore-confirm" />
    </Card>
  );
}

export default function SettingsPage() {
  const [s, setS] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { api.get("/settings").then((r) => setS(r.data)).catch((e) => toast.error(errMsg(e))); }, []);
  if (!s) return <Loading />;
  const set = (k) => (v) => setS({ ...s, [k]: v?.target ? v.target.value : v });
  const save = async () => {
    setBusy(true);
    try {
      const body = { ...s, tax_rate: Number(s.tax_rate), max_discount_percent: Number(s.max_discount_percent), session_hours: Number(s.session_hours), min_password_length: Number(s.min_password_length) };
      const { data } = await api.put("/settings", body);
      setS(data);
      toast.success("Pengaturan disimpan");
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };
  const SaveBtn = () => <Button onClick={save} disabled={busy} data-testid="settings-save-btn"><Save className="mr-2 h-4 w-4" />Simpan Pengaturan</Button>;

  return (
    <div>
      <PageHeader title="Pengaturan" subtitle="Profil toko, pajak, diskon, printer, keamanan, dan backup" />
      <Tabs defaultValue="store">
        <TabsList className="mb-4 flex h-auto flex-wrap justify-start">
          <TabsTrigger value="store" data-testid="tab-settings-store">Toko</TabsTrigger>
          <TabsTrigger value="tax" data-testid="tab-settings-tax">Pajak & Diskon</TabsTrigger>
          <TabsTrigger value="printer" data-testid="tab-settings-printer">Printer & Struk</TabsTrigger>
          <TabsTrigger value="security" data-testid="tab-settings-security">Keamanan</TabsTrigger>
          <TabsTrigger value="backup" data-testid="tab-settings-backup">Backup</TabsTrigger>
        </TabsList>
        <TabsContent value="store">
          <Card>
            <Field label="Nama toko"><Input value={s.store_name} onChange={set("store_name")} data-testid="settings-store-name" /></Field>
            <Field label="Alamat"><Textarea value={s.address} onChange={set("address")} data-testid="settings-address" /></Field>
            <Field label="No. telepon"><Input value={s.phone} onChange={set("phone")} data-testid="settings-phone" /></Field>
            <SaveBtn />
          </Card>
        </TabsContent>
        <TabsContent value="tax">
          <Card>
            <Toggle label="Kenakan pajak (PPN) pada penjualan" checked={s.tax_enabled} onChange={set("tax_enabled")} testid="settings-tax-enabled" />
            <Field label="Tarif pajak (%)"><Input type="number" min="0" max="100" step="0.1" value={s.tax_rate} onChange={set("tax_rate")} data-testid="settings-tax-rate" /></Field>
            <Toggle label="Kasir boleh memberi diskon" checked={s.kasir_can_discount} onChange={set("kasir_can_discount")} testid="settings-kasir-discount" />
            <Field label="Batas diskon kasir (% dari total belanja)"><Input type="number" min="0" max="100" value={s.max_discount_percent} onChange={set("max_discount_percent")} data-testid="settings-max-discount" /></Field>
            <SaveBtn />
          </Card>
        </TabsContent>
        <TabsContent value="printer">
          <div className="flex flex-col gap-6 lg:flex-row">
            <Card>
              <Field label="Lebar kertas printer thermal"><NativeSelect value={s.paper_width} onChange={set("paper_width")} testid="settings-paper-width" options={[{ value: "58", label: "58 mm" }, { value: "80", label: "80 mm" }]} /></Field>
              <Toggle label="Cetak struk otomatis setelah transaksi" checked={s.auto_print} onChange={set("auto_print")} testid="settings-auto-print" />
              <Field label="Catatan kaki struk"><Input value={s.receipt_footer} onChange={set("receipt_footer")} data-testid="settings-footer" /></Field>
              <p className="text-xs text-slate-500">Struk dicetak lewat dialog cetak browser. Pilih printer thermal Anda dan atur margin ke "None" untuk hasil terbaik.</p>
              <SaveBtn />
            </Card>
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-4">
              <p className="mb-2 text-xs font-semibold uppercase text-slate-500">Pratinjau struk</p>
              <ReceiptBody tx={SAMPLE_TX} settings={s} />
            </div>
          </div>
        </TabsContent>
        <TabsContent value="security">
          <Card>
            <Field label="Lama sesi login (jam)" hint="Pengguna harus login ulang setelah waktu ini."><Input type="number" min="1" max="72" value={s.session_hours} onChange={set("session_hours")} data-testid="settings-session-hours" /></Field>
            <Field label="Panjang minimal kata sandi"><Input type="number" min="6" max="32" value={s.min_password_length} onChange={set("min_password_length")} data-testid="settings-min-password" /></Field>
            <ul className="list-disc space-y-1 pl-5 text-sm text-slate-600">
              <li>Kata sandi disimpan terenkripsi (bcrypt).</li>
              <li>Login dikunci 15 menit setelah 5 kali salah kata sandi.</li>
              <li>Semua aksi penting tercatat di Riwayat Aktivitas.</li>
            </ul>
            <SaveBtn />
          </Card>
        </TabsContent>
        <TabsContent value="backup"><BackupTab /></TabsContent>
      </Tabs>
    </div>
  );
}
