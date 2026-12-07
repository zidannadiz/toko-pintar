import { useState } from "react";
import { createPortal } from "react-dom";
import { Package, Inbox, Loader2 } from "lucide-react";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Label } from "@/components/ui/label";
import { fileUrl, localDate, monthStart } from "@/lib/api";

export function PageHeader({ title, subtitle, actions }) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between fade-up">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl" data-testid="page-title">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-slate-500">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

const TONES = {
  green: "bg-emerald-50 text-emerald-700",
  amber: "bg-amber-50 text-amber-700",
  red: "bg-red-50 text-red-600",
  blue: "bg-sky-50 text-sky-700",
  purple: "bg-purple-50 text-purple-700",
  slate: "bg-slate-100 text-slate-700",
};

export function StatCard({ label, value, icon: Icon, tone = "green", hint, testid }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition-shadow hover:shadow-md fade-up" data-testid={testid}>
      <div className="flex items-start justify-between gap-3">
        <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">{label}</p>
        {Icon && (
          <span className={`flex h-9 w-9 items-center justify-center rounded-xl ${TONES[tone]}`}>
            <Icon className="h-5 w-5" />
          </span>
        )}
      </div>
      <p className="mt-3 font-mono text-xl font-bold tracking-tight text-slate-900 sm:text-2xl" data-testid={testid && `${testid}-value`}>{value}</p>
      {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    </div>
  );
}

export function DataTable({ columns, rows, testid, empty = "Belum ada data", onRowClick, rowKey = "id" }) {
  return (
    <div className="w-full overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm" data-testid={testid}>
      <table className="w-full text-sm">
        <thead className="border-b border-slate-200 bg-slate-50">
          <tr>
            {columns.map((c) => (
              <th key={c.key} className={`whitespace-nowrap px-4 py-3 text-xs font-semibold uppercase tracking-wider text-slate-600 ${c.align === "right" ? "text-right" : "text-left"}`}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td colSpan={columns.length} className="px-4 py-12 text-center text-slate-400">
                <Inbox className="mx-auto mb-2 h-8 w-8" />
                {empty}
              </td>
            </tr>
          ) : (
            rows.map((r, i) => (
              <tr
                key={r[rowKey] ?? i}
                onClick={onRowClick ? () => onRowClick(r) : undefined}
                className={`border-t border-slate-100 transition-colors hover:bg-emerald-50/40 ${onRowClick ? "cursor-pointer" : ""}`}
                data-testid={`${testid}-row-${i}`}
              >
                {columns.map((c) => (
                  <td key={c.key} className={`whitespace-nowrap px-4 py-3 text-slate-800 ${c.align === "right" ? "text-right font-mono" : ""}`}>
                    {c.render ? c.render(r) : r[c.key]}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

export function ConfirmDialog({ open, onOpenChange, title, description, onConfirm, confirmText = "Ya, lanjutkan", destructive, children, testid = "confirm-dialog" }) {
  const [busy, setBusy] = useState(false);
  const run = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await onConfirm();
    } finally {
      setBusy(false);
    }
  };
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent data-testid={testid}>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          {description && <AlertDialogDescription>{description}</AlertDialogDescription>}
        </AlertDialogHeader>
        {children}
        <AlertDialogFooter>
          <AlertDialogCancel data-testid={`${testid}-cancel`}>Batal</AlertDialogCancel>
          <AlertDialogAction
            onClick={run}
            disabled={busy}
            className={destructive ? "bg-red-600 hover:bg-red-700" : ""}
            data-testid={`${testid}-confirm`}
          >
            {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {confirmText}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function Field({ label, children, hint, className = "" }) {
  return (
    <div className={`space-y-1.5 ${className}`}>
      <Label className="text-sm font-semibold text-slate-700">{label}</Label>
      {children}
      {hint && <p className="text-xs text-slate-500">{hint}</p>}
    </div>
  );
}

export function NativeSelect({ value, onChange, options, placeholder, testid, className = "" }) {
  return (
    <select
      value={value ?? ""}
      onChange={(e) => onChange(e.target.value)}
      data-testid={testid}
      className={`h-10 w-full rounded-md border border-input bg-white px-3 text-sm focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 ${className}`}
    >
      {placeholder !== undefined && <option value="">{placeholder}</option>}
      {options.map((o) => (
        <option key={o.value} value={o.value}>{o.label}</option>
      ))}
    </select>
  );
}

const PRESETS = [
  { label: "Hari ini", get: () => [localDate(), localDate()] },
  { label: "7 hari", get: () => [localDate(-6), localDate()] },
  { label: "Bulan ini", get: () => [monthStart(), localDate()] },
  { label: "30 hari", get: () => [localDate(-29), localDate()] },
];

export function DateRangeFilter({ start, end, onChange, testid = "date-filter" }) {
  return (
    <div className="flex flex-wrap items-center gap-2" data-testid={testid}>
      {PRESETS.map((p) => (
        <button
          key={p.label}
          type="button"
          onClick={() => onChange(...p.get())}
          className="rounded-full border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:border-emerald-600 hover:text-emerald-700"
          data-testid={`${testid}-preset-${p.label.replace(/\s/g, "-").toLowerCase()}`}
        >
          {p.label}
        </button>
      ))}
      <input type="date" value={start} onChange={(e) => onChange(e.target.value, end)} className="h-9 rounded-md border border-input bg-white px-2 text-sm" data-testid={`${testid}-start`} />
      <span className="text-slate-400">–</span>
      <input type="date" value={end} onChange={(e) => onChange(start, e.target.value)} className="h-9 rounded-md border border-input bg-white px-2 text-sm" data-testid={`${testid}-end`} />
    </div>
  );
}

export function ProductImage({ path, className = "h-10 w-10" }) {
  const [failed, setFailed] = useState(false);
  if (!path || failed) {
    return (
      <div className={`flex items-center justify-center rounded-lg bg-gradient-to-br from-emerald-50 to-amber-50 text-emerald-700 ${className}`}>
        <Package className="h-1/2 w-1/2" />
      </div>
    );
  }
  return <img src={fileUrl(path)} alt="" onError={() => setFailed(true)} className={`rounded-lg object-cover ${className}`} />;
}

export function Loading() {
  return (
    <div className="flex items-center justify-center py-16 text-slate-500" data-testid="loading">
      <Loader2 className="mr-2 h-5 w-5 animate-spin" /> Memuat...
    </div>
  );
}

export function PrintPortal({ children }) {
  return createPortal(<div className="print-root">{children}</div>, document.body);
}

export function Pill({ children, tone = "slate" }) {
  return <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${TONES[tone]}`}>{children}</span>;
}
