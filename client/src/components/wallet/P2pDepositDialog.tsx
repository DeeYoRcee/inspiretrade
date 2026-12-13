/**
 * P134 — P2P Credit Card Transfer deposit dialog.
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
  /** P136 — display-only live USD→UZS rate (server-fetched, RTDB-cached);
      null when no rate could ever be retrieved — the UI then shows nothing */
  fx?: { rate: number; at: number; source: string; stale: boolean } | null;
  /** P136 — Vercel edge geo hint (x-vercel-ip-country), "UZ" for Uzbekistan */
  country?: string | null;
}

const MIN_DEPOSIT = 10;
const MAX_FILE_BYTES = 5 * 1024 * 1024; // before optional client-side downscale
const RECEIPT_MIMES = ["image/jpeg", "image/png", "image/webp"];

/** group a card number in 4s for display (never alters the stored value) */
function formatCard(v: string): string {
  const digits = v.replace(/[^\w]/g, "");
  return digits.replace(/(.{4})/g, "$1 ").trim();
}

/**
 * P136 — Uzbekistan visitors see the UZS equivalent next to USD amounts.
 * Two independent signals (either is enough): Vercel's edge geo header
 * reported by the server, or the device timezone — display-only, USD stays
 * the currency of record for everyone.
 */
function isUzbekistanVisitor(country?: string | null): boolean {
  if (String(country || "").toUpperCase() === "UZ") return true;
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return tz === "Asia/Tashkent" || tz === "Asia/Samarkand";
  } catch {
    return false;
  }
}

/** whole-UZS display: rounded, grouped (120,000) — never a fractional so'm */
function formatUzs(usd: number, rate: number): string {
  return Math.round(usd * rate).toLocaleString("en-US");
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

/** P136 — the UZS equivalent line: "$10.00 ≈ 120,000 UZS" + rate provenance */
function UzsLine({ usd, fx, show }: { usd: number; fx: P2pConfig["fx"]; show: boolean }) {
  const { t } = useLanguage();
  if (!show || !fx || !(fx.rate > 0) || !(usd > 0)) return null;
  return (
    <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 px-3 py-2">
      <p className="font-number text-sm font-black text-emerald-300">
        ${usd.toFixed(2)} <span className="font-medium text-muted-foreground">≈</span> {formatUzs(usd, fx.rate)} UZS
      </p>
      <p className="mt-0.5 text-[10px] leading-4 text-muted-foreground">
        {t("fxUpdated")}{" "}
        {new Date(fx.at).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })} · {fx.source}
        {fx.stale && <span className="font-semibold text-amber-400"> · {t("fxStale")}</span>}
      </p>
    </div>
  );
}

export function P2pDepositDialog({ open, onOpenChange, onSubmitted, mode = "deposit", propSpec = null, propPriceUsd = 0, propLabel }: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onSubmitted?: () => void;
  /** P135 — "prop" turns the dialog into the challenge-purchase flow */
  mode?: "deposit" | "prop";
  /** the validated spec sent to p2p-prop (built by PropPurchaseDialog) */
  propSpec?: Record<string, unknown> | null;
  /** display-only: the SERVER price (PropPurchaseDialog's computed value) */
  propPriceUsd?: number;
  propLabel?: string;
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
    if (mode === "deposit" && (!Number.isFinite(amt) || amt < MIN_DEPOSIT)) {
      toast({ title: t("error"), description: t("depositAmountTooSmall") || `Minimum deposit is $${MIN_DEPOSIT}`, variant: "destructive" });
      return;
    }
    if (mode === "prop" && !propSpec) return;
    setSubmitting(true);
    try {
      const rid = await uploadReceipt();
      if (!rid) { setSubmitting(false); return; }
      const r = mode === "prop"
        ? await authedFetch<{ ok?: boolean; request?: { reference?: string; amount?: number } }>(
            "/api/wallet?action=p2p-prop",
            { spec: propSpec, plan, receiptId: rid, note: note.trim() },
          )
        : await authedFetch<{ ok?: boolean; request?: { reference?: string; amount?: number } }>(
            "/api/wallet?action=deposit",
            { amount: amt, method: "p2p", plan, receiptId: rid, note: note.trim() },
          );
      setDone({ reference: String(r?.request?.reference || ""), amount: mode === "prop" ? Math.round(propPriceUsd * 100) / 100 : amt });
      // P138 — the support chat auto-opens on the request thread (the request
      // and the receipt reference are already there), so the user lands right
      // where the owner replies.
      setTimeout(() => window.dispatchEvent(new CustomEvent("inspire:open-support")), 500);
      onSubmitted?.();
    } catch (e: any) {
      toast({ title: t("serverError"), description: String(e?.message || ""), variant: "destructive" });
    } finally {
      setSubmitting(false);
    }
  };

  const card = plan === "visa" ? cfg?.visa ?? null : plan === "uzcard" ? cfg?.uzcard ?? null : null;
  const amountNum = Math.floor(Number(amount) || 0);
  // P136/P137 — UZS equivalent ONLY while the Uzbekistan rail (Uzcard) is the
  // selected plan, and only for Uzbekistan visitors; Visa stays USD-only and
  // nothing shows before a plan is picked (display-only, USD untouched)
  const showUzs = isUzbekistanVisitor(cfg?.country) && plan === "uzcard";
  const uzsLine = (usd: number) => <UzsLine usd={usd} fx={cfg?.fx} show={showUzs} />;
  const canSubmit = !!plan && !!card && (mode === "prop" || amountNum >= MIN_DEPOSIT) && (!!receiptId || (!!file && !!preview)) && !uploading && !submitting;

  return (
    <Dialog open={open} onOpenChange={(v) => { onOpenChange(v); if (!v) reset(); }}>
      <DialogContent className="max-h-[92vh] max-w-lg overflow-y-auto rounded-2xl border-border/60 bg-card/95 sm:max-w-lg">
        <DialogHeader className="pb-1">
          <DialogTitle className="flex items-center gap-2 text-lg">
            <Landmark className="h-5 w-5 text-sky-400" />
            {mode === "prop" ? t("p2pPropTitle") : t("p2pTitle")}
          </DialogTitle>
        </DialogHeader>

        {done ? (
          <div className="space-y-3 py-4 text-center">
            <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-400" />
            <p className="text-base font-bold text-foreground">{t("p2pSubmittedTitle")}</p>
            <p className="text-sm leading-relaxed text-muted-foreground">
              {mode === "prop" ? t("p2pPropSubmittedBody") : t("p2pSubmittedBody")}
            </p>
            {done.reference && (
              <p className="font-number text-xs text-muted-foreground">
                {t("p2pRequestRef")}: <span className="font-bold text-foreground">{done.reference}</span>
              </p>
            )}
            {uzsLine(done.amount)}
            <p className="rounded-xl border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-[11px] leading-relaxed text-sky-300">
              {t("p2pTrackChat")}
            </p>
            <div className="grid grid-cols-2 gap-2">
              <Button
                variant="outline"
                className="rounded-xl font-semibold"
                onClick={() => { window.dispatchEvent(new CustomEvent("inspire:open-support")); onOpenChange(false); }}
              >
                {t("p2pOpenSupport")}
              </Button>
              <Button className="rounded-xl bg-sky-600 font-semibold text-white hover:bg-sky-500" onClick={() => onOpenChange(false)}>
                {t("close")}
              </Button>
            </div>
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

                {mode === "prop" ? (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between rounded-xl border border-border/50 bg-background/50 px-3 py-2.5">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold">{propLabel || t("buyChallengeTitle")}</p>
                        <p className="text-[11px] text-muted-foreground">{t("p2pPropAmountLabel")}</p>
                      </div>
                      <p className="font-number shrink-0 text-lg font-black text-amber-400">${propPriceUsd}</p>
                    </div>
                    {uzsLine(propPriceUsd)}
                  </div>
                ) : (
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
                    {uzsLine(amountNum)}
                  </div>
                )}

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
                  {uploading ? t("p2pUploading") : submitting ? t("depositing") : mode === "prop" ? t("p2pPropSubmit") : t("p2pSubmit")}
                </Button>
              </>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
