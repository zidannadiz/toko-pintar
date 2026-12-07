import { cn } from "@/lib/utils";

export function Switch({ checked = false, onCheckedChange, className, disabled = false, ...props }) {
  return (
    <button type="button" role="switch" aria-checked={checked} disabled={disabled}
      onClick={() => onCheckedChange?.(!checked)}
      className={cn("relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50", checked ? "bg-emerald-700" : "bg-slate-300", className)}
      {...props}>
      <span className={cn("pointer-events-none block h-5 w-5 rounded-full bg-white shadow-sm ring-0 transition-transform", checked ? "translate-x-5" : "translate-x-0")} />
    </button>
  );
}
