/**
 * PHASE 99.4 — compact rename modal for challenge / prop accounts.
 * Reused by the Terminal account strip, the mobile accounts list and the
 * Prop Firm "My Challenges" rows. Shows the CURRENT custom name (or the
 * original label), validates live via the shared sanitizer, and toasts the
 * server's real success/error. The dialog never touches anything but the
 * name — balances, statuses and rules are out of its reach by design.
 */
import { useEffect, useState } from "react";
import { useTrading } from "@/hooks/use-trading";
import { accountDisplayName } from "@shared/account-name";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { Loader2 } from "lucide-react";
import type { ServerAccount } from "@/lib/trading-api";

/** the dialog touches exactly three fields — any account view satisfies it */
export type RenameAccountLike = Pick<ServerAccount, "id" | "label"> & { customName?: string | null };

export function AccountRenameDialog({ account, open, onOpenChange }: {
  account: RenameAccountLike | null;
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  const { renameAccount } = useTrading();
  const { toast } = useToast();
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const original = account?.label ?? "";
  const current = account ? accountDisplayName(account) : "";

  // every open starts from the CURRENT name (custom name if set, else label)
  useEffect(() => {
    if (open && account) setDraft(account.customName ?? account.label);
  }, [open, account]);

  const save = async (nameOverride?: string | null) => {
    if (!account || busy) return;
    setBusy(true);
    try {
      const out = await renameAccount(account.id, nameOverride !== undefined ? nameOverride : draft);
      if (!out) throw new Error("The rename was not applied — check the sync status and try again.");
      const shown = out.customName ?? account.label;
      toast({ title: nameOverride === null ? "Account name reset" : "Account renamed", description: `“${shown}” saved — it syncs everywhere after refresh.` });
      onOpenChange(false);
    } catch (e: any) {
      toast({ title: "Rename failed", description: String(e?.message || e).slice(0, 160), variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open && !!account} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm border-slate-800 bg-[#0d1526] text-slate-200">
        <DialogHeader>
          <DialogTitle className="text-sm">Rename account</DialogTitle>
          <DialogDescription className="text-xs">
            A custom name for <span className="text-slate-100">{current}</span>. Original type, size and status stay visible — the name is display-only.
          </DialogDescription>
        </DialogHeader>
        <Input
          value={draft}
          maxLength={30}
          autoFocus
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && draft.trim()) void save(); }}
          placeholder={original}
          className="border-slate-700 bg-slate-950/60"
          aria-label="Account name"
        />
        <div className="flex items-center justify-between text-[10px] text-slate-500">
          <span>{draft.trim().length}/30</span>
          {account?.customName && draft.trim() && draft.trim() !== account.customName && (
            <span>was “{account.customName}”</span>
          )}
        </div>
        <DialogFooter className="gap-2">
          <Button variant="outline" size="sm" onClick={() => void save(null)} disabled={busy} title="Clear the custom name — the original label comes back">
            Reset
          </Button>
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)} disabled={busy}>Cancel</Button>
          <Button size="sm" onClick={() => void save()} disabled={busy || !draft.trim()}>
            {busy && <Loader2 className="mr-1 h-3 w-3 animate-spin" />}Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
