import { useEffect, useState } from "react";
import { Html5Qrcode } from "html5-qrcode";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

export function ScannerDialog({ open, onOpenChange, onDetected }) {
  const [error, setError] = useState("");
  const [manual, setManual] = useState("");

  useEffect(() => {
    if (!open) return undefined;
    setError("");
    let scanner;
    let done = false;
    const timer = setTimeout(async () => {
      try {
        scanner = new Html5Qrcode("pos-scanner-region");
        await scanner.start(
          { facingMode: "environment" },
          { fps: 10, qrbox: { width: 260, height: 140 } },
          (text) => {
            if (done) return;
            done = true;
            onDetected(text);
            onOpenChange(false);
          },
          () => {}
        );
      } catch (e) {
        setError("Kamera tidak dapat diakses. Izinkan akses kamera atau ketik kode barcode di bawah.");
      }
    }, 300);
    return () => {
      clearTimeout(timer);
      if (scanner?.isScanning) scanner.stop().catch(() => {});
    };
  }, [open, onDetected, onOpenChange]);

  const submitManual = (e) => {
    e.preventDefault();
    if (!manual.trim()) return;
    onDetected(manual.trim());
    setManual("");
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md bg-white" data-testid="scanner-dialog">
        <DialogHeader>
          <DialogTitle>Pindai Barcode</DialogTitle>
          <DialogDescription>Arahkan kamera ke barcode produk. Scanner USB juga bisa langsung dipakai di kolom pencarian.</DialogDescription>
        </DialogHeader>
        <div id="pos-scanner-region" className="min-h-[220px] overflow-hidden rounded-xl bg-slate-900" />
        {error && <p className="text-sm text-amber-700" data-testid="scanner-error">{error}</p>}
        <form onSubmit={submitManual} className="flex gap-2">
          <Input placeholder="Ketik kode barcode / SKU" value={manual} onChange={(e) => setManual(e.target.value)} data-testid="scanner-manual-input" />
          <Button type="submit" data-testid="scanner-manual-submit">Tambah</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
