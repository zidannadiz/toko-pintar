import { Minus, Plus, Trash2, UserRound, CreditCard } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { rp, num } from "@/lib/api";

export function Cart({ cart, totals, customers, customerId, setCustomerId, discountInput, setDiscountInput,
  discMode, setDiscMode, updateQty, updateDiscount, removeLine, clear, onPay, onAddCustomer, canDiscount, taxRate }) {
  return (
    <div className="flex h-full min-h-0 flex-col" data-testid="pos-cart">
      <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
        <h2 className="font-bold text-slate-900">Keranjang</h2>
        <Button variant="ghost" size="sm" disabled={!cart.length} onClick={clear} aria-label="Kosongkan keranjang">
          <Trash2 className="mr-1 h-4 w-4" /> Kosongkan
        </Button>
      </div>
      <div className="space-y-3 overflow-y-auto p-4">
        {!cart.length && <p className="py-10 text-center text-sm text-slate-400">Belum ada produk</p>}
        {cart.map(({ product, qty, discount }) => (
          <div key={product.id} className="rounded-xl border border-slate-200 p-3" data-testid={`cart-item-${product.id}`}>
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0"><p className="truncate text-sm font-semibold">{product.name}</p><p className="text-xs text-slate-500">{rp(product.sell_price)} / {product.unit}</p></div>
              <button onClick={() => removeLine(product.id)} aria-label={`Hapus ${product.name}`} className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"><Trash2 className="h-4 w-4" /></button>
            </div>
            <div className="mt-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Button variant="outline" size="icon" className="h-8 w-8" onClick={() => updateQty(product.id, qty - 1)} aria-label="Kurangi jumlah"><Minus className="h-3.5 w-3.5" /></Button>
                <Input className="h-8 w-14 px-1 text-center" type="number" min="1" max={product.stock} value={qty} onChange={(e) => updateQty(product.id, Number(e.target.value))} aria-label={`Jumlah ${product.name}`} />
                <Button variant="outline" size="icon" className="h-8 w-8" onClick={() => updateQty(product.id, qty + 1)} aria-label="Tambah jumlah"><Plus className="h-3.5 w-3.5" /></Button>
              </div>
              <strong className="text-sm">{rp(Math.round(product.sell_price * qty) - Math.round(discount || 0))}</strong>
            </div>
            {canDiscount && <Input className="mt-2 h-8" type="number" min="0" value={discount || ""} onChange={(e) => updateDiscount(product.id, Number(e.target.value))} placeholder="Diskon item (Rp)" aria-label={`Diskon ${product.name}`} />}
          </div>
        ))}
      </div>
      <div className="mt-auto space-y-3 border-t border-slate-200 p-4">
        <div className="flex gap-2">
          <select className="h-10 min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 text-sm" value={customerId} onChange={(e) => setCustomerId(e.target.value)} aria-label="Pelanggan">
            <option value="">Pelanggan umum</option>{customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <Button variant="outline" size="icon" onClick={onAddCustomer} aria-label="Tambah pelanggan"><UserRound className="h-4 w-4" /></Button>
        </div>
        {canDiscount && <div className="flex gap-2">
          <select className="h-9 rounded-lg border border-slate-300 bg-white px-2 text-sm" value={discMode} onChange={(e) => setDiscMode(e.target.value)} aria-label="Jenis diskon"><option value="rp">Rp</option><option value="pct">%</option></select>
          <Input className="h-9" type="number" min="0" value={discountInput} onChange={(e) => setDiscountInput(e.target.value)} placeholder="Diskon transaksi" />
        </div>}
        <div className="space-y-1 text-sm">
          <div className="flex justify-between text-slate-500"><span>Subtotal</span><span>{rp(totals.subtotal)}</span></div>
          {!!totals.discount && <div className="flex justify-between text-slate-500"><span>Diskon</span><span>− {rp(totals.discount)}</span></div>}
          {!!taxRate && <div className="flex justify-between text-slate-500"><span>Pajak ({taxRate}%)</span><span>{rp(totals.tax)}</span></div>}
          <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-bold"><span>Total</span><span>{rp(totals.total)}</span></div>
        </div>
        <Button className="h-11 w-full bg-emerald-700 hover:bg-emerald-800" disabled={!cart.length} onClick={onPay} data-testid="cart-pay-btn"><CreditCard className="mr-2 h-4 w-4" /> Bayar · {num(cart.length)} item</Button>
      </div>
    </div>
  );
}
