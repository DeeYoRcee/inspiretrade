/**
 * P181 (owner) — post-creation leverage editor. Accounts no longer pick a
 * leverage when they are created; the trader sets it afterwards from the
 * terminal (desktop account strip + mobile accounts sheet) or the prop-firm
 * dashboard. The server keeps the authority (whitelist via ALLOWED_LEVERAGES
 * / platform settings, plus the no-open-positions guard) — this chip only
 * submits /api/trading?action=set-leverage, same endpoint as the prop page.
 */
import { useState } from "react";
import { Settings2 } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { tradingApi } from "@/lib/trading-api";
import { refreshTradingAccounts } from "@/hooks/use-trading";
import { LEVERAGE_STOPS } from "@shared/wallet";

export function LeverageEditor({
  account,
  variant = "icon",
}: {
  account: { id: string; label?: string; leverage?: number | null; status?: string };
  /** icon = toolbar gear (desktop strip) · row = inline chip (mobile list rows) */
  variant?: "icon" | "row";
}) {
  const [open, setOpen] = useState(false);
  const current = Number(account.leverage) || 100;
  const [value, setValue] = useState<number>(current);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const editable = (account.status ?? "active") === "active";

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await tradingApi.setLeverage(account.id, value);
      await refreshTradingAccounts(); // the store is the single accounts source
      setOpen(false);
    } catch (e) {
      setError(String((e as Error)?.message || "Failed to change leverage"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button
        type="button"
        disabled={!editable}
        onClick={() => { setValue(current); setError(null); setOpen(true); }}
        title={editable ? "Set leverage" : "Leverage can only be changed on an active account"}
        aria-label="Set leverage"
        className={
          variant === "icon"
            ? "rounded p-1 text-slate-400 hover:text-foreground disabled:opacity-40"
            : "shrink-0 rounded border border-slate-700 px-1.5 py-0.5 text-[10px] font-semibold text-slate-400 transition-colors hover:border-sky-500/60 hover:text-sky-300 disabled:opacity-40"
        }
      >
        {variant === "icon" ? (
          <Settings2 className="h-3 w-3" />
        ) : (
          <span className="inline-flex items-center gap-1"><Settings2 className="h-3 w-3" />1:{current}</span>
        )}
      </button>
      <Dialog open={open} onOpenChange={(v) => { if (!v) setOpen(false); }}>
        <DialogContent className="max-w-sm glass-panel border-border/60">
          <DialogHeader>
            <DialogTitle className="text-base">Set leverage</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="flex items-baseline justify-between">
              <span className="min-w-0 truncate text-sm text-muted-foreground">{account.label ?? "Account"}</span>
              <span className="font-number text-2xl font-bold">1:{value}</span>
            </div>
            <input
              type="range" min={0} max={LEVERAGE_STOPS.length - 1} step={1}
              value={Math.max(0, LEVERAGE_STOPS.indexOf(value as (typeof LEVERAGE_STOPS)[number]))}
              aria-label="Leverage"
              onChange={(e) => setValue(LEVERAGE_STOPS[Number(e.target.value)])}
              className="w-full accent-primary"
            />
            <div className="flex justify-between font-number text-[10px] text-muted-foreground">
              {LEVERAGE_STOPS.map((l) => <span key={l}>{l}</span>)}
            </div>
            <p className="text-[11px] leading-snug text-muted-foreground">
              Accounts start at the platform default — change it any time. Open positions and pending orders must be closed first.
            </p>
            {error && <p className="rounded-lg border border-red-500/40 bg-red-500/10 px-2.5 py-1.5 text-[11px] text-red-400">{error}</p>}
            <Button className="w-full rounded-xl" disabled={busy || value === current} onClick={save}>
              {busy ? "…" : "Save"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
