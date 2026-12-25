/**
 * NewAccountDialog — create a DEMO account (plain virtual balance) or a
 * CHALLENGE account with configurable prop-firm rules. The rules are
 * re-validated and clamped server-side; this form only collects them.
 */
import { useState } from "react";
import { useToast } from "@/hooks/use-toast";
import { useTrading } from "@/hooks/use-trading";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

/* P181 (owner) — leverage is no longer picked at creation: accounts start at
   the platform default and the trader changes it afterwards from the account
   settings (set-leverage). */
const BALANCES = [5000, 10000, 25000, 50000, 100000, 200000];

export function NewAccountDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { toast } = useToast();
  const { createAccount, busy, accounts } = useTrading();
  // P248b (owner) — the PROP CHALLENGE option is GONE from this dialog: prop
  // accounts are purchased / claimed / admin-gifted only (the API already
  // rejects client challenge creation with 403 CHALLENGE_ORDER_REQUIRED).
  // This dialog now creates DEMO accounts exclusively.
  const [balance, setBalance] = useState(100000);

  const submit = async () => {
    const acc = await createAccount({
      label: `DEMO ${accounts.length + 1}`,
      startingBalance: balance,
      rules: null,
    });
    if (acc) {
      toast({
        title: "DEMO account created",
        description: `$${balance.toLocaleString()} · set the leverage in account settings`,
      });
      onClose();
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>New trading account</DialogTitle>
          <DialogDescription>
            Creates a DEMO account with a virtual balance — free trading, no prop
            rules. Prop challenges are purchased on the Prop Firm page or claimed
            as rewards.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2.5 text-xs">
          <div>
            <span className="mb-1 block text-[10px] font-medium text-muted-foreground">Starting balance</span>
            <div className="flex flex-wrap gap-1">
              {BALANCES.map((b) => (
                <button key={b} onClick={() => setBalance(b)}
                  className={cn("rounded-md border px-2 py-1 font-number text-[11px]", balance === b ? "border-emerald-500/60 text-emerald-400" : "border-border/60 text-muted-foreground hover:text-foreground")}>
                  ${b.toLocaleString()}
                </button>
              ))}
            </div>
          </div>
          {/* P181 (owner) — leverage picker removed; set it after creation in
              the account settings. */}
        </div>

        <DialogFooter>
          <button onClick={onClose} className="rounded-lg border border-border/60 px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground">Cancel</button>
          <button onClick={submit} disabled={busy} className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-bold text-black disabled:opacity-40">
            {busy ? "Creating…" : "Create account"}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
