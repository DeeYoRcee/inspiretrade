#!/usr/bin/env python3
"""P134 — PART 3A: client — P2pDepositDialog (new), WalletPage (rampex out,
p2p in), PropPurchaseDialog (rampex out), PremiumPage comments, platform-api
settings shape, PlatformAdmin P2P config card, language keys."""
import io, os

BASE = "/home/z/my-project/"
def rd(p): return io.open(BASE + p, encoding="utf-8").read()
def wr(p, s): io.open(BASE + p, "w", encoding="utf-8").write(s); print(f"OK  {p}")
def rep(s, old, new, what):
    if old not in s:
        assert new in s, f"{what}: neither old nor new present"
        return s
    n = s.count(old)
    assert n == 1, f"{what}: expected 1, found {n}"
    return s.replace(old, new)

# ================= NEW: P2pDepositDialog =================
DIALOG = r"""/**
 * P134 — P2P / Bank Card Transfer deposit dialog.
 *
 * Opened from the wallet's deposit method picker. Shows the owner-configured
 * card details (Visa — international, Uzcard — Uzbekistan) fetched from the
 * AUTHED p2p-config endpoint (never from the bundle), lets the user enter
 * the transferred amount, upload a payment receipt screenshot (magic-byte
 * validated server-side, stored PRIVATELY) and add an optional note.
 *
 * Submitting creates a PENDING deposit request in depositRequests/{uid} and
 * posts it into the EXISTING support thread — it NEVER credits the balance.
 * Only the owner's approval credits it, exactly once.
 */
import { useEffect, useRef, useState } from "react";
import { CheckCircle2, ImageUp, Landmark, ShieldCheck, X } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { useLanguage } from "@/lib/language-context";
import { authedFetch } from "@/lib/api";
import { cn } from "@/lib/utils";

type Plan = "visa" | "uzcard";

interface P2pConfig {
  configured?: boolean;
  visa?: { card: string; holder: string } | null;
  uzcard?: { card: string; holder: string } | null;
  instructions?: string;
}

const MIN_DEPOSIT = 10;
const MAX_FILE_BYTES = 5 * 1024 * 1024; // before optional client-side downscale
const RECEIPT_MIMES = ["image/jpeg", "image/png", "image/webp"];

/** group a card number in 4s for display (never alters the stored value) */
function formatCard(v: string): string {
  const digits = v.replace(/[^\w]/g, "");
  return digits.replace(/(.{4})/g, "$1 ").trim();
}

/** read + (if needed) downscale a receipt image to a data URL ≤ ~3 MB */
async function readReceipt(file: File): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result));
    fr.onerror = () => reject(new Error("read failed"));
    fr.readAsDataURL(file);
  });
  const approxBytes = Math.floor((dataUrl.length - dataUrl.indexOf(",")) * 0.75);
  if (approxBytes <= 3 * 1024 * 1024) return dataUrl;
  // downscale through canvas (phone screenshots are the usual offender)
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const im = new Image();
    im.onload = () => resolve(im);
    im.onerror = () => reject(new Error("decode failed"));
    im.src = dataUrl;
  });
  const scale = Math.min(1, 1600 / Math.max(img.width, img.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(img.width * scale);
  canvas.height = Math.round(img.height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas unavailable");
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.85);
}

export function P2pDepositDialog({ open, onOpenChange, onSubmitted }: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onSubmitted?: () => void;
}) {
  const { t } = useLanguage();
  const { toast } = useToast();
  const [cfg, setCfg] = useState<P2pConfig | null>(null);
  const [cfgError, setCfgError] = useState(false);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [receiptId, setReceiptId] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState<{ reference: string; amount: number } | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setCfgError(false);
    authedFetch<P2pConfig>("/api/wallet?action=p2p-config", {})
      .then((r) => setCfg(r ?? {}))
      .catch(() => setCfgError(true));
  }, [open]);

  const reset = () => {
    setPlan(null); setAmount(""); setNote(""); setFile(null); setPreview(null);
    setReceiptId(null); setDone(null); setUploading(false); setSubmitting(false);
  };

  const pickFile = async (f: File | null) => {
    setReceiptId(null);
    if (!f) { setFile(null); setPreview(null); return; }
    if (!RECEIPT_MIMES.includes(f.type)) {
      toast({ title: t("error"), description: t("p2pReceiptType"), variant: "destructive" });
      return;
    }
    if (f.size > MAX_FILE_BYTES) {
      toast({ title: t("error"), description: t("p2pReceiptTooLarge"), variant: "destructive" });
      return;
    }
    setFile(f);
    try { setPreview(await readReceipt(f)); } catch { setPreview(null); }
  };

  const uploadReceipt = async (): Promise<string | null> => {
    if (receiptId) return receiptId;
    if (!file || !preview) return null;
    setUploading(true);
    try {
      const r = await authedFetch<{ ok?: boolean; id?: string }>("/api/wallet?action=p2p-upload", { data: preview });
      if (!r?.id) throw new Error("upload failed");
      setReceiptId(r.id);
      return r.id;
    } catch (e: any) {
      toast({ title: t("serverError"), description: String(e?.message || ""), variant: "destructive" });
      return null;
    } finally {
      setUploading(false);
    }
  };

  const submit = async () => {
    if (!plan || !cfg) return;
    const amt = Math.floor(Number(amount) || 0);
    if (!Number.isFinite(amt) || amt < MIN_DEPOSIT) {
      toast({ title: t("error"), description: t("depositAmountTooSmall") || `Minimum deposit is $${MIN_DEPOSIT}`, variant: "destructive" });
      return;
    }
    setSubmitting(true);
    try {
      const rid = await uploadReceipt();
      if (!rid) { setSubmitting(false); return; }
      const r = await authedFetch<{ ok?: boolean; request?: { reference?: string; amount?: number } }>(
        "/api/wallet?action=deposit",
        { amount: amt, method: "p2p", plan, receiptId: rid, note: note.trim() },
      );
      setDone({ reference: String(r?.request?.reference || ""), amount: amt });
      onSubmitted?.();
    } catch (e: any) {
      toast({ title: t("serverError"), description: String(e?.message || ""), variant: "destructive" });
    } finally {
      setSubmitting(false);
    }
  };

  const card = plan === "visa" ? cfg?.visa ?? null : plan === "uzcard" ? cfg?.uzcard ?? null : null;
  const amountNum = Math.floor(Number(amount) || 0);
  const canSubmit = !!plan && !!card && amountNum >= MIN_DEPOSIT && (!!receiptId || (!!file && !!preview)) && !uploading && !submitting;

  return (
    <Dialog open={open} onOpenChange={(v) => { onOpenChange(v); if (!v) reset(); }}>
      <DialogContent className="max-h-[92vh] max-w-lg overflow-y-auto rounded-2xl border-border/60 bg-card/95 sm:max-w-lg">
        <DialogHeader className="pb-1">
          <DialogTitle className="flex items-center gap-2 text-lg">
            <Landmark className="h-5 w-5 text-sky-400" />
            {t("p2pTitle")}
          </DialogTitle>
        </DialogHeader>

        {done ? (
          <div className="space-y-3 py-4 text-center">
            <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-400" />
            <p className="text-base font-bold text-foreground">{t("p2pSubmittedTitle")}</p>
            <p className="text-sm leading-relaxed text-muted-foreground">{t("p2pSubmittedBody")}</p>
            {done.reference && (
              <p className="font-number text-xs text-muted-foreground">
                {t("p2pRequestRef")}: <span className="font-bold text-foreground">{done.reference}</span>
              </p>
            )}
            <p className="rounded-xl border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-[11px] leading-relaxed text-sky-300">
              {t("p2pTrackChat")}
            </p>
            <Button className="w-full rounded-xl bg-sky-600 font-semibold text-white hover:bg-sky-500" onClick={() => onOpenChange(false)}>
              {t("close")}
            </Button>
          </div>
        ) : (
          <div className="space-y-3.5">
            <p className="text-[11px] leading-relaxed text-muted-foreground">{t("p2pSubtitle")}</p>

            {cfgError ? (
              <p className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2.5 text-[11px] font-medium text-amber-300">{t("p2pNotConfigured")}</p>
            ) : !cfg ? (
              <p className="py-6 text-center text-xs text-muted-foreground">…</p>
            ) : !cfg.configured ? (
              <p className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2.5 text-[11px] font-medium text-amber-300">{t("p2pNotConfigured")}</p>
            ) : (
              <>
                <p className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">{t("p2pSelectPlan")}</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {cfg.visa && (
                    <button
                      type="button"
                      onClick={() => setPlan("visa")}
                      className={cn(
                        "flex flex-col items-start gap-1 rounded-xl border px-3 py-2.5 text-start transition-colors",
                        plan === "visa" ? "border-sky-400/60 bg-sky-500/15 text-sky-100" : "border-border/60 bg-card/50 text-muted-foreground hover:border-sky-400/40",
                      )}
                    >
                      <span className="flex items-center gap-1.5 text-xs font-bold"><Landmark className="h-4 w-4 text-sky-300" />Visa</span>
                      <span className="text-[11px] text-muted-foreground">{t("p2pVisaRegion")}</span>
                    </button>
                  )}
                  {cfg.uzcard && (
                    <button
                      type="button"
                      onClick={() => setPlan("uzcard")}
                      className={cn(
                        "flex flex-col items-start gap-1 rounded-xl border px-3 py-2.5 text-start transition-colors",
                        plan === "uzcard" ? "border-emerald-400/60 bg-emerald-500/15 text-emerald-100" : "border-border/60 bg-card/50 text-muted-foreground hover:border-emerald-400/40",
                      )}
                    >
                      <span className="flex items-center gap-1.5 text-xs font-bold"><Landmark className="h-4 w-4 text-emerald-300" />Uzcard</span>
                      <span className="text-[11px] text-muted-foreground">{t("p2pUzcardRegion")}</span>
                    </button>
                  )}
                </div>

                {card && (
                  <div className="space-y-2 rounded-xl border border-border/50 bg-background/50 p-3">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-bold uppercase tracking-wide text-muted-foreground">{plan === "visa" ? t("p2pVisaRegion") : t("p2pUzcardRegion")}</span>
                      <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                    </div>
                    <div>
                      <p className="text-[10px] uppercase tracking-wider text-muted-foreground">{t("p2pCardNumber")}</p>
                      <p className="font-number text-lg font-black tracking-wider text-foreground">{formatCard(card.card)}</p>
                    </div>
                    <div>
                      <p className="text-[10px] uppercase tracking-wider text-muted-foreground">{t("p2pCardHolder")}</p>
                      <p className="text-sm font-bold text-foreground">{card.holder}</p>
                    </div>
                    {cfg.instructions && (
                      <p className="rounded-lg bg-card/60 px-2.5 py-2 text-[11px] leading-relaxed text-muted-foreground">
                        <span className="font-bold text-foreground">{t("p2pInstructions")}: </span>{cfg.instructions}
                      </p>
                    )}
                  </div>
                )}

                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-muted-foreground">{t("p2pAmount")}</label>
                  <Input
                    type="number"
                    min={MIN_DEPOSIT}
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder={`${MIN_DEPOSIT}`}
                    className="h-11 rounded-xl"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] font-medium text-muted-foreground">{t("p2pReceiptLabel")}</label>
                  <input
                    ref={fileRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
                    className="hidden"
                    onChange={(e) => { const f = e.target.files?.[0] ?? null; e.target.value = ""; void pickFile(f); }}
                  />
                  {preview ? (
                    <div className="flex items-center gap-2.5 rounded-xl border border-border/50 bg-card/50 p-2">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={preview} alt={t("p2pReceiptLabel")} className="h-14 w-14 rounded-lg border border-border/50 object-cover" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[11px] font-semibold text-foreground">{file?.name}</p>
                        <p className="text-[10px] text-muted-foreground">{file ? `${Math.max(1, Math.round(file.size / 1024))} KB` : ""}</p>
                      </div>
                      <button type="button" onClick={() => void pickFile(null)} className="rounded-full p-1 text-muted-foreground hover:bg-muted" aria-label="remove">
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => fileRef.current?.click()}
                      className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-border/60 bg-card/40 px-3 py-3 text-xs font-semibold text-muted-foreground transition-colors hover:border-sky-400/50 hover:text-sky-300"
                    >
                      <ImageUp className="h-4 w-4" />
                      {t("p2pChooseFile")}
                    </button>
                  )}
                  <p className="text-[10px] text-muted-foreground">{t("p2pReceiptHint")}</p>
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-muted-foreground">{t("p2pNoteLabel")}</label>
                  <Textarea value={note} onChange={(e) => setNote(e.target.value.slice(0, 300))} placeholder={t("p2pNotePlaceholder")} rows={2} className="rounded-xl" />
                </div>

                <Button
                  className="h-11 w-full rounded-xl bg-emerald-600 text-sm font-black tracking-wide text-white hover:bg-emerald-500"
                  disabled={!canSubmit}
                  onClick={() => void submit()}
                >
                  {uploading ? t("p2pUploading") : submitting ? t("depositing") : t("p2pSubmit")}
                </Button>
              </>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
"""
wr("client/src/components/wallet/P2pDepositDialog.tsx", DIALOG)

# ================= WalletPage =================
p = "client/src/pages/WalletPage.tsx"
s = rd(p)
s = rep(s, '''  Wallet, DollarSign, ArrowDownToLine, ArrowUpFromLine, ShieldCheck, Clock, TriangleAlert, Award, FileDown, AlertTriangle } from "lucide-react";''',
'''  Wallet, DollarSign, ArrowDownToLine, ArrowUpFromLine, ShieldCheck, Clock, TriangleAlert, Award, FileDown, AlertTriangle, Landmark } from "lucide-react";''', "wallet icons")
s = rep(s, 'import { isValidRampexEmail } from "@/lib/rampex-email";\n', '', "wallet rampex-email import")
s = rep(s, 'import { ReferralMilestones } from "@/components/wallet/ReferralMilestones";',
'import { ReferralMilestones } from "@/components/wallet/ReferralMilestones";\nimport { P2pDepositDialog } from "@/components/wallet/P2pDepositDialog";', "wallet dialog import")
s = rep(s, '''          const res = await authedFetch<{ ok?: boolean; payments?: DepositPayment[]; cardRouteOk?: CardRouteOk; providers?: { pay402?: boolean; rampex?: boolean } }>("/api/wallet?action=pay-status", {});
          if (typeof res?.cardRouteOk === "boolean") setCardRouteOk(res.cardRouteOk);
          if (res?.providers) setRampexOn(res.providers.rampex !== false);''',
'''          const res = await authedFetch<{ ok?: boolean; payments?: DepositPayment[]; cardRouteOk?: CardRouteOk; providers?: { pay402?: boolean } }>("/api/wallet?action=pay-status", {});
          if (typeof res?.cardRouteOk === "boolean") setCardRouteOk(res.cardRouteOk);''', "wallet poll providers")
s = rep(s, '''  // P113.3 — Rampex ships ON: the rail is hidden only while the admin
  // EMERGENCY OFF switch is set (pay-status reports providers.rampex=false);
  // a failed status lookup must never hide the default-enabled provider
  const [rampexOn, setRampexOn] = useState(true);
  const [payProvider, setPayProvider] = useState<"pay402" | "rampex">("pay402");
  // P113.4 — the Rampex checkout REQUIRES a receipt email: the field is shown
  // whenever Rampex is the selected provider, prefilled from the authenticated
  // account's verified email when one exists (kept across retries — the value
  // only ever changes when the user edits it)
  const [depEmail, setDepEmail] = useState("");
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => { if (u?.email) setDepEmail((e) => e || u.email!); });
    return () => unsub();
  }, []);
  const rampexEmailOk = isValidRampexEmail(depEmail);
  // P115 — Rampex's own live provider availability (informational only, see
  // the render site): active method count + the lowest per-provider minimum
  const [rampexProviders, setRampexProviders] = useState<{ n: number; min: number } | null>(null);
  useEffect(() => {
    if (payProvider !== "rampex" || !rampexOn) return;
    let alive = true;
    authedFetch<{ ok?: boolean; enabled?: boolean; providers?: Array<{ status?: string; minimum_amount?: number }> }>("/api/wallet?action=rampex-provider-status", {})
      .then((r) => {
        if (!alive) return;
        const list = Array.isArray(r?.providers) ? r.providers : [];
        const active = list.filter((p) => p?.status === "active");
        const mins = active.map((p) => Number(p?.minimum_amount)).filter((v) => Number.isFinite(v) && v > 0);
        if (active.length) setRampexProviders({ n: active.length, min: mins.length ? Math.min(...mins) : 0 });
      })
      .catch(() => { /* informational only — never a gate */ });
    return () => { alive = false; };
  }, [payProvider, rampexOn]);''',
'''  const [payProvider, setPayProvider] = useState<"pay402" | "p2p">("pay402");
  // P134 — P2P / Bank Card Transfer: choosing the rail opens the dedicated
  // deposit dialog (owner-configured Visa/Uzcard details, PRIVATE receipt
  // upload, submit-for-review). Submitting NEVER credits the balance.
  const [p2pOpen, setP2pOpen] = useState(false);''', "wallet state")
s = rep(s, '''  // load the deposit request history once on mount. P113.3 — the deposit
  // surface also learns the emergency-switch Rampex state on first load
  // (skipped when the return-from-checkout poll is about to run, so the
  // endpoint is not queried twice); a failed lookup keeps the default-ON
  // posture instead of permanently hiding the rail.
  useEffect(() => {
    openDepositHistory();
    openPurchaseHistory();
    const returningFromCheckout = new URLSearchParams(window.location.search).get("payment") === "success";
    if (!returningFromCheckout) {
      authedFetch<{ providers?: { rampex?: boolean } }>("/api/wallet?action=pay-status", {})
        .then((res) => {
          if (res?.providers) setRampexOn(res.providers.rampex !== false);
        })
        .catch(() => { /* keep the default-ON posture for Rampex */ });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);''',
'''  // load the deposit request history once on mount
  useEffect(() => {
    openDepositHistory();
    openPurchaseHistory();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);''', "wallet mount effect")
s = rep(s, '''  // P75 — instant deposit via the hosted checkout (server-created, unique
  // reference; settlement happens exclusively through the verified webhook).
  // P113 — the provider (402pay card / Rampex) is a user choice; the server
  // re-checks every gate and never trusts a client price.
  const checkoutMutation = useMutation({
    mutationFn: async () =>
      payProvider === "rampex"
        ? authedFetch("/api/wallet?action=rampex-checkout", { amount: Number(depAmount), customerEmail: depEmail.trim() }) as Promise<{ ok?: boolean; checkoutUrl?: string; reference?: string; cardRouteOk?: CardRouteOk }>
        : authedFetch("/api/wallet?action=checkout", { amount: Number(depAmount) }) as Promise<{ ok?: boolean; checkoutUrl?: string; reference?: string; cardRouteOk?: CardRouteOk }>,''',
'''  // P75 — instant deposit via the hosted checkout (server-created, unique
  // reference; settlement happens exclusively through the verified webhook).
  const checkoutMutation = useMutation({
    mutationFn: async () =>
      authedFetch("/api/wallet?action=checkout", { amount: Number(depAmount) }) as Promise<{ ok?: boolean; checkoutUrl?: string; reference?: string; cardRouteOk?: CardRouteOk }>,''', "wallet mutation")
s = rep(s, '''                <div className={cn("grid gap-2", rampexOn ? "grid-cols-2" : "grid-cols-1")}>''',
'''                <div className="grid gap-2 grid-cols-2">''', "wallet grid")
if 'onClick={() => setPayProvider("rampex")}' in s:
    i = s.index('                  {rampexOn && (\n                    <button\n                      type="button"\n                      onClick={() => setPayProvider("rampex")}')
    j = s.index('                  )}\n                </div>', i) + len('                  )}\n                </div>')
    s = s[:i] + '''                  <button
                    type="button"
                    onClick={() => setPayProvider("p2p")}
                    className={cn(
                      "flex items-center gap-2 rounded-xl border px-3 py-2.5 text-start transition-colors",
                      payProvider === "p2p"
                        ? "border-sky-400/60 bg-sky-500/15 text-sky-100 shadow-[0_0_18px_-6px] shadow-sky-500/50"
                        : "border-border/60 bg-card/50 text-muted-foreground hover:border-sky-400/40",
                    )}
                  >
                    <Landmark className={cn("h-4 w-4 shrink-0", payProvider === "p2p" && "text-sky-300")} />
                    <span className="flex-1 text-xs font-bold">{t("payWithP2p")}</span>
                    {payProvider === "p2p" && <CheckCircle2 className="h-4 w-4 shrink-0 text-sky-300" />}
                  </button>
                </div>''' + s[j:]
# the rampex email field block
if 'P113.4 — Rampex requires a receipt email' in s:
    i = s.index('                {/* P113.4 — Rampex requires a receipt email: shown ONLY while')
    j = s.index('                <div className="flex gap-2">', i)
    s = s[:i] + s[j:]
s = rep(s, '''                    disabled={checkoutMutation.isPending || !Number(depAmount) || Number(depAmount) < MIN_DEPOSIT || (payProvider === "rampex" && !rampexEmailOk)}
                    onClick={() => checkoutMutation.mutate()}
                  >
                    {checkoutMutation.isPending ? t("depositing") : payProvider === "rampex" ? t("payWithRampexBtn") : t("depositPayCard")}''',
'''                    disabled={checkoutMutation.isPending || !Number(depAmount) || Number(depAmount) < MIN_DEPOSIT}
                    onClick={() => (payProvider === "p2p" ? setP2pOpen(true) : checkoutMutation.mutate())}
                  >
                    {payProvider === "p2p" ? t("payWithP2pBtn") : checkoutMutation.isPending ? t("depositing") : t("depositPayCard")}''', "wallet CTA")
if '{payProvider === "rampex" && (' in s:
    i = s.index('                {payProvider === "rampex" && (\n                  <>\n                    <p className="text-[11px] leading-relaxed text-muted-foreground">{t("rampexNote")}</p>')
    j = s.index('                {payProvider === "pay402" && (', i)
    s = s[:i] + s[j:]
s = rep(s, '''        </motion.div>

        {/* Withdraw — request flow with THREE payout rails''',
'''        </motion.div>

        {/* P134 — the P2P / Bank Card Transfer deposit dialog (owner-managed
            Visa/Uzcard details, private receipt upload, submit-for-review;
            never auto-credits — the owner approves from the admin panel) */}
        <P2pDepositDialog
          open={p2pOpen}
          onOpenChange={setP2pOpen}
          onSubmitted={() => openDepositHistory()}
        />

        {/* Withdraw — request flow with THREE payout rails''', "wallet dialog render")
if s.count("onAuthStateChanged") == 1:
    s = s.replace('import { onAuthStateChanged } from "firebase/auth";\n', "")
wr(p, s)
print("   wallet onAuthStateCount:", s.count("onAuthStateChanged"), "| rampex refs:", len([l for l in s.splitlines() if "rampex" in l.lower()]))

# ================= PropPurchaseDialog — rampex out =================
p = "client/src/components/prop/PropPurchaseDialog.tsx"
s = rd(p)
s = rep(s, 'import { onAuthStateChanged } from "firebase/auth";\nimport { isValidRampexEmail } from "@/lib/rampex-email";\n', "", "prop rampex imports")
s = rep(s, '''  const [payWith, setPayWith] = useState<"wallet" | "card" | "rampex">("wallet");
  // P113.3 — Rampex ships ON; the offer hides only while the admin EMERGENCY
  // OFF switch is set (pay-status providers.rampex=false). A failed status
  // lookup keeps the default-ON posture instead of hiding the rail.
  const [rampexOn, setRampexOn] = useState(true);
  // P113.4 — Rampex checkouts require a receipt email: prefilled from the
  // authenticated account's verified email, validated before the request,
  // kept across retries
  const [rampexEmail, setRampexEmail] = useState("");
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => { if (u?.email) setRampexEmail((e) => e || u.email!); });
    return () => unsub();
  }, []);
  useEffect(() => {
    if (!spec) return;
    let alive = true;
    authedFetch<{ providers?: { rampex?: boolean } }>("/api/wallet?action=pay-status", {})
      .then((res) => { if (alive) setRampexOn(res?.providers?.rampex !== false); })
      .catch(() => { /* keep the default-ON posture */ });
    return () => { alive = false; };
  }, [spec]);''',
'''  const [payWith, setPayWith] = useState<"wallet" | "card">("wallet");''', "prop state")
s = rep(s, '''      if (payWith === "rampex") {
        return authedFetch("/api/wallet?action=rampex-order", { ...body, customerEmail: rampexEmail.trim() }) as Promise<{ ok?: boolean; checkoutUrl?: string }>;
      }
''', "", "prop mutation branch")
s = rep(s, '      if ((payWith === "card" || payWith === "rampex") && data?.checkoutUrl) {',
          '      if (payWith === "card" && data?.checkoutUrl) {', "prop onSuccess redirect")
s = rep(s, '            <div className={cn("grid gap-2", rampexOn ? "grid-cols-2 sm:grid-cols-3" : "grid-cols-2")}>',
          '            <div className="grid gap-2 grid-cols-2">', "prop grid")
if 'onClick={() => setPayWith("rampex")}' in s:
    i = s.index('              {rampexOn && (\n                <button\n                  onClick={() => setPayWith("rampex")}')
    k = s.index('            {insufficient && (', i)
    s = s[:i] + s[k:]
s = rep(s, '              disabled={orderMutation.isPending || (payWith === "wallet" && insufficient) || (payWith === "rampex" && !isValidRampexEmail(rampexEmail))}',
          '              disabled={orderMutation.isPending || (payWith === "wallet" && insufficient)}', "prop CTA")
wr(p, s)
print("   prop rampex refs:", len([l for l in s.splitlines() if "rampex" in l.lower()]))

# ================= PremiumPage — comment cleanup =================
p = "client/src/pages/PremiumPage.tsx"
s = rd(p)
s = rep(s, '''  // P119 (owner) — the Rampex one-time VIP rail is REMOVED: premium/VIP is
  // purchased through the Whop checkout only (the pre-P113.3 flow). The
  // backend VIP action now refuses as well, so the rail is closed end-to-end.
  // Prop purchases and wallet deposits still offer Rampex — this removal
  // covers the VIP rail only.''',
'''  // P119 (owner) + P134 — premium/VIP is purchased through the Whop checkout
  // only. The retired Rampex rail (VIP, props, deposits) was removed entirely
  // in P134; deposits now ride 402pay and the manual P2P bank-card transfer.''', "premium comment 1")
s = rep(s, "                {/* P119 (owner) — the Rampex VIP block is removed; Whop only */}",
          "                {/* P119 (owner) + P134 — the Rampex VIP block is removed; Whop only */}", "premium comment 2")
wr(p, s)

# ================= platform-api.ts — settings shape =================
p = "client/src/lib/platform-api.ts"
s = rd(p)
s = rep(s, '''  /** P113.3 — payment switches (Rampex ON by default; the flag is the
   *  admin-only EMERGENCY OFF switch). */
  payments: { rampexEmergencyOff: boolean };
}''', '''  /** P134 — owner-managed P2P card display config (Visa/Uzcard). Stored
   *  server-side only (Firestore platformSettings/global, denied to clients
   *  by rules) and served to the deposit page via the authed p2p-config
   *  endpoint. The owner enters the real card values in the Owner Panel. */
  p2pDeposit: { visaCard: string; visaHolder: string; uzcardCard: string; uzcardHolder: string; instructions: string };
}''', "platform-api shape")
wr(p, s)

# ================= PlatformAdmin — checkbox → P2P config card =================
p = "client/src/components/admin/PlatformAdmin.tsx"
s = rd(p)
s = rep(s, '''                {/* P113.3 — payment provider control: Rampex ships ON; this
                    checkbox is the admin-only EMERGENCY OFF switch. 402pay has
                    no switch here (env fail-closed) and is unaffected */}
                <label className="flex items-center gap-2 text-xs">
                  <input type="checkbox" checked={s.payments?.rampexEmergencyOff === true} onChange={(e) => setForm({ ...s, payments: { ...s.payments, rampexEmergencyOff: e.target.checked } })} className="h-4 w-4" />
                  <span className={s.payments?.rampexEmergencyOff ? "font-semibold text-amber-400" : "text-muted-foreground"}>{t("adminRampexEmergencyOff")}</span>
                </label>
              </div>
              <p className="text-[10px] leading-relaxed text-muted-foreground">{t("adminRampexHint")}</p>''',
'''              </div>
              {/* P134 — owner-managed P2P card details (Visa / Uzcard). Saved
                  with the platform settings into the SERVER-ONLY Firestore
                  doc; the deposit page reads the display fields through the
                  authed p2p-config endpoint only. Nothing here ships in the
                  public bundle, and clients can never read the doc. */}
              <div className="space-y-2.5 rounded-xl border border-sky-500/30 bg-sky-500/5 p-3">
                <p className="text-xs font-bold uppercase tracking-wide text-sky-300">P2P / Bank Card Transfer — customer card details</p>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-muted-foreground">Visa card number (International customers)</label>
                    <Input value={s.p2pDeposit?.visaCard ?? ""} onChange={(e) => setForm({ ...s, p2pDeposit: { ...s.p2pDeposit, visaCard: e.target.value } })} placeholder="8600 1234 5678 9012" className="h-9 rounded-lg" />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-muted-foreground">Visa cardholder name</label>
                    <Input value={s.p2pDeposit?.visaHolder ?? ""} onChange={(e) => setForm({ ...s, p2pDeposit: { ...s.p2pDeposit, visaHolder: e.target.value } })} placeholder="JOHN DOE" className="h-9 rounded-lg" />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-muted-foreground">Uzcard card number (Uzbekistan customers)</label>
                    <Input value={s.p2pDeposit?.uzcardCard ?? ""} onChange={(e) => setForm({ ...s, p2pDeposit: { ...s.p2pDeposit, uzcardCard: e.target.value } })} placeholder="8600 9876 5432 1098" className="h-9 rounded-lg" />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-muted-foreground">Uzcard cardholder name</label>
                    <Input value={s.p2pDeposit?.uzcardHolder ?? ""} onChange={(e) => setForm({ ...s, p2pDeposit: { ...s.p2pDeposit, uzcardHolder: e.target.value } })} placeholder="JOHN DOE" className="h-9 rounded-lg" />
                  </div>
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-muted-foreground">Payment instructions (optional)</label>
                  <textarea
                    value={s.p2pDeposit?.instructions ?? ""}
                    onChange={(e) => setForm({ ...s, p2pDeposit: { ...s.p2pDeposit, instructions: e.target.value } })}
                    rows={2}
                    placeholder="Transfer to the card above in the cardholder's name, then upload the receipt screenshot here."
                    className="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-sm"
                  />
                </div>
                <p className="text-[10px] leading-relaxed text-muted-foreground">
                  Saved with the platform settings (server-side only). The P2P deposit page receives these display fields through the authed p2p-config endpoint — card details are never hardcoded or bundled.
                </p>
              </div>''', "platform admin p2p card")
wr(p, s)

# ================= language-context — swap rampex keys for p2p keys =================
p = "client/src/lib/language-context.tsx"
s = rd(p)
EN_OLD = '''  payWithRampex: "Rampex",
  payWithRampexBtn: "Continue to payment",
  rampexNote: "Secure payment via card and supported payment methods.",
  rampexEmailLabel: "Email for the payment receipt (required)",
  rampexEmailInvalid: "Enter a valid email address",
  rampexProviderHint: "Payment methods available: {n} · minimum from ${min}",
  vipRampexCta: "Rampex (one-time)",
  vipRampexNote: "Same price, one-time payment: Monthly = 30 days, Yearly = 365 days. Activated automatically after the payment is confirmed.",
  adminRampexEmergencyOff: "Rampex EMERGENCY OFF (default: ON)",
  adminRampexHint: "Rampex ships ON automatically. Tick this box only as an emergency stop: no Rampex checkout can be created and the method is hidden while it is set. Untick to restore Rampex. The 402pay rail is unaffected by this switch.",'''
EN_NEW = '''  payWithP2p: "P2P / Bank Card Transfer",
  payWithP2pBtn: "Open P2P transfer",
  p2pTitle: "P2P / Bank Card Transfer",
  p2pSubtitle: "Transfer to our card, upload your payment receipt, and the owner will verify your deposit.",
  p2pVisaRegion: "International customers",
  p2pUzcardRegion: "Uzbekistan customers",
  p2pCardNumber: "Card number",
  p2pCardHolder: "Cardholder",
  p2pAmount: "Amount you transferred (USD)",
  p2pReceiptLabel: "Payment receipt screenshot",
  p2pReceiptHint: "JPG, JPEG, PNG or WEBP · up to 5 MB",
  p2pNoteLabel: "Note (optional)",
  p2pNotePlaceholder: "e.g. transferred from card ending 1234",
  p2pSubmit: "I HAVE PAID — SUBMIT REQUEST",
  p2pUploading: "Uploading receipt…",
  p2pSubmittedTitle: "Request submitted",
  p2pSubmittedBody: "Your deposit request has been submitted. Please wait for owner verification.",
  p2pRequestRef: "Request",
  p2pTrackChat: "Track it in the Support Chat — we will reply to you there.",
  p2pNotConfigured: "Card details are being configured — please check back soon or contact support.",
  p2pSelectPlan: "Choose a payment card",
  p2pReceiptTooLarge: "Image too large — please use a smaller screenshot (max 5 MB)",
  p2pReceiptType: "Only JPG, JPEG, PNG and WEBP images are accepted",
  p2pChooseFile: "Choose receipt image…",
  p2pInstructions: "Payment instructions",'''
s = rep(s, EN_OLD, EN_NEW, "lang EN")
RU_OLD = '''  payWithRampex: "Rampex",
  payWithRampexBtn: "Перейти к оплате",
  rampexNote: "Безопасная оплата картой и доступными способами платежа.",
  rampexEmailLabel: "Email для квитанции об оплате (обязательно)",
  rampexEmailInvalid: "Введите корректный email",
  rampexProviderHint: "Доступные способы оплаты: {n} · минимум от ${min}",
  vipRampexCta: "Rampex (разовый)",
  vipRampexNote: "Та же цена, разовый платёж: Monthly = 30 дней, Yearly = 365 дней. Активируется автоматически после подтверждения оплаты.",
  adminRampexEmergencyOff: "Rampex — АВАРИЙНОЕ ОТКЛЮЧЕНИЕ (по умолчанию: ВКЛ)",
  adminRampexHint: "Rampex включается автоматически. Отмечайте этот пункт только для аварийной остановки: пока он установлен, создать Rampex-кассу нельзя и метод скрыт. Снимите галочку, чтобы вернуть Rampex. Рельс 402pay от этого переключателя не зависит.",'''
RU_NEW = '''  payWithP2p: "P2P / Банковский перевод",
  payWithP2pBtn: "Открыть P2P перевод",
  p2pTitle: "P2P / Банковский перевод",
  p2pSubtitle: "Переведите на нашу карту, загрузите скриншот квитанции — владелец подтвердит ваш депозит.",
  p2pVisaRegion: "Международные клиенты",
  p2pUzcardRegion: "Клиенты из Узбекистана",
  p2pCardNumber: "Номер карты",
  p2pCardHolder: "Держатель карты",
  p2pAmount: "Сумма перевода (USD)",
  p2pReceiptLabel: "Скриншот квитанции",
  p2pReceiptHint: "JPG, JPEG, PNG или WEBP · до 5 МБ",
  p2pNoteLabel: "Примечание (необязательно)",
  p2pNotePlaceholder: "напр. перевод с карты, оканчивающейся на 1234",
  p2pSubmit: "Я ОПЛАТИЛ — ОТПРАВИТЬ ЗАЯВКУ",
  p2pUploading: "Загрузка квитанции…",
  p2pSubmittedTitle: "Заявка отправлена",
  p2pSubmittedBody: "Ваша заявка на депозит отправлена. Пожалуйста, дождитесь подтверждения владельца.",
  p2pRequestRef: "Заявка",
  p2pTrackChat: "Следите за статусом в чате поддержки — мы ответим вам там.",
  p2pNotConfigured: "Данные карты настраиваются — зайдите позже или напишите в поддержку.",
  p2pSelectPlan: "Выберите карту для оплаты",
  p2pReceiptTooLarge: "Изображение слишком большое — используйте скриншот меньше (до 5 МБ)",
  p2pReceiptType: "Принимаются только изображения JPG, JPEG, PNG и WEBP",
  p2pChooseFile: "Выбрать изображение квитанции…",
  p2pInstructions: "Инструкция по оплате",'''
s = rep(s, RU_OLD, RU_NEW, "lang RU")
UZ_OLD = '''  payWithRampex: "Rampex",
  payWithRampexBtn: "To‘lovga o‘tish",
  rampexNote: "Karta va mavjud to‘lov usullari orqali xavfsiz to‘lov.",
  rampexEmailLabel: "To‘lov kvitansiyasi uchun email (majburiy)",
  rampexEmailInvalid: "To‘g‘ri email manzil kiriting",
  rampexProviderHint: "Mavjud to‘lov usullari: {n} · minimal ${min}dan",
  vipRampexCta: "Rampex (bir martalik)",
  vipRampexNote: "Xuddi shu narx, bir martalik to‘lov: Monthly = 30 kun, Yearly = 365 kun. To‘lov tasdiqlangach avtomatik faollashadi.",
  adminRampexEmergencyOff: "Rampex — SHOSHILICH O‘CHIRISH (standart: YONIQ)",
  adminRampexHint: "Rampex avtomatik yoqiladi. Bu belgini faqat shoshilinch to‘xtatish uchun qo‘ying: belgi qo‘yilganda Rampex kassasini yaratish mumkin emas va usul yashiriladi. Belgini olib tashlang — Rampex qayta ishlaydi. 402pay relsi bu tugmadan ta’sir ko‘rmaydi.",'''
UZ_NEW = '''  payWithP2p: "P2P / Bank kartaga o‘tkazma",
  payWithP2pBtn: "P2P o‘tkazmani ochish",
  p2pTitle: "P2P / Bank kartaga o‘tkazma",
  p2pSubtitle: "Kartamizga o‘tkazib, to‘lov kvitansiyasini yuklang — egasi depozitingizni tasdiqlaydi.",
  p2pVisaRegion: "Xalqaro mijozlar uchun",
  p2pUzcardRegion: "O‘zbekiston mijozlari uchun",
  p2pCardNumber: "Karta raqami",
  p2pCardHolder: "Karta egasi",
  p2pAmount: "O‘tkazilgan summa (USD)",
  p2pReceiptLabel: "To‘lov kvitansiyasi skrinshoti",
  p2pReceiptHint: "JPG, JPEG, PNG yoki WEBP · 5 MB gacha",
  p2pNoteLabel: "Izoh (ixtiyoriy)",
  p2pNotePlaceholder: "masalan, 1234 bilan tugagan kartadan o‘tkazildi",
  p2pSubmit: "TO‘LADIM — ARIZANI YUBORISH",
  p2pUploading: "Kvitansiya yuklanmoqda…",
  p2pSubmittedTitle: "Ariza yuborildi",
  p2pSubmittedBody: "Depozit arizangiz yuborildi. Iltimos, egasi tasdiqlashini kutib turing.",
  p2pRequestRef: "Ariza",
  p2pTrackChat: "Holatni Qo‘llab-quvvatlash chatida kuzatib boring — u yerda javob beramiz.",
  p2pNotConfigured: "Karta ma’lumotlari sozlanmoqda — keyinroq urinib ko‘ring yoki qo‘llab-quvvatlash xizmatiga yozing.",
  p2pSelectPlan: "To‘lov kartasini tanlang",
  p2pReceiptTooLarge: "Rasm juda katta — kichikroq skrinshot ishlating (5 MB gacha)",
  p2pReceiptType: "Faqat JPG, JPEG, PNG va WEBP rasmlar qabul qilinadi",
  p2pChooseFile: "Kvitansiya rasmini tanlash…",
  p2pInstructions: "To‘lov yo‘riqnomasi",'''
s = rep(s, UZ_OLD, UZ_NEW, "lang UZ")
wr(p, s)
import subprocess
out = subprocess.run(["grep", "-rn", "-i", "rampex", "client/src"], capture_output=True, text=True).stdout.strip()
print("CLIENT RESIDUAL rampex:", len([x for x in out.split("\n") if x]))
for ln in out.split("\n")[:6]:
    if ln: print("  ", ln[:150])
