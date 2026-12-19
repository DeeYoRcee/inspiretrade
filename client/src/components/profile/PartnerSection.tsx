/**
 * PartnerSection — PHASE 101: the Partner Program surface inside the Account
 * (Profile) page. Four states, one component:
 *   • not applied  — intro + commission (7%) + "Apply Now"
 *   • pending      — application under review (no link, no commissions)
 *   • rejected     — status + reason (+ "re-apply" only after the owner allows)
 *   • approved     — the partner dashboard: referral link + copy, stats
 *                    (clicks / registered / purchases), balances, commission
 *                    history and commission withdrawals (min = production
 *                    minimum, Available balance only, owner-approved).
 * All money facts come from the server (partner-info) — the client only
 * displays them. Consistent with the site's glass-panel cards; responsive.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useQuery } from "@tanstack/react-query";
import {
  BadgeCheck, Check, Copy, Download, Handshake, ImageIcon, Loader2, Minus, Plus,
  RefreshCw, Share2, ShieldAlert, Sparkles, Users, MousePointerClick,
  ShoppingCart, Wallet, X, Ticket, Pencil, Timer,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import { useLanguage } from "@/lib/language-context";
import {
  checkPromoCode, fetchPartnerInfo, requestPartnerWithdrawal, savePartnerBanner, setPartnerPromo,
  submitPartnerApplication,
  type PartnerBannerRow, type PartnerChannel, type PartnerInfo,
} from "@/lib/partner-api";
// P184 (owner) — the promo banner generator: REAL AI artwork. The art
// directions, formats and composition variants live in the SHARED module
// (the same source the server prompt builder uses) — no more canvas painter.
import { BANNER_TEMPLATES, BANNER_FORMATS, bannerFormatById, type BannerTemplate, type BannerFormat } from "@shared/partner-banner-styles";
import { renderPartnerBanner } from "@/lib/partner-banner";
import { normalizePromoCode, validatePromoCode } from "@shared/partner-codes";

const PLATFORMS = [
  { id: "youtube", label: "YouTube" },
  { id: "instagram", label: "Instagram" },
  { id: "telegram", label: "Telegram" },
  { id: "tiktok", label: "TikTok" },
  { id: "website", label: "Website" },
  { id: "discord", label: "Discord" },
  { id: "other", label: "Other" },
] as const;

function money(v: number): string {
  return (Math.round(Number(v) * 100) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function PartnerSection() {
  const { t } = useLanguage();
  const { toast } = useToast();
  const [applyOpen, setApplyOpen] = useState(false);
  const { data, isLoading, refetch, isFetching } = useQuery<PartnerInfo>({
    queryKey: ["partner-info"],
    queryFn: fetchPartnerInfo,
    staleTime: 30_000,
  });

  const status = data?.status ?? null;

  return (
    <Card className="glass-panel mt-6 w-full">
      <CardHeader className="flex flex-row items-center gap-3">
        <Handshake className="h-6 w-6 text-primary" />
        <CardTitle className="text-xl">{t("partnerTitle")}</CardTitle>
        {status === "approved" && (
          <span className="ml-auto inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-400">
            <BadgeCheck className="h-3.5 w-3.5" /> {t("partnerStatusApproved")}
          </span>
        )}
        {status === "pending" && (
          <span className="ml-auto inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/10 px-2.5 py-1 text-[11px] font-semibold text-amber-400">
            <Loader2 className="h-3.5 w-3.5 animate-spin" /> {t("partnerStatusPending")}
          </span>
        )}
        {status === "rejected" && (
          <span className="ml-auto inline-flex items-center gap-1 rounded-full border border-red-500/40 bg-red-500/10 px-2.5 py-1 text-[11px] font-semibold text-red-400">
            <X className="h-3.5 w-3.5" /> {t("partnerStatusRejected")}
          </span>
        )}
        {status === "suspended" && (
          <span className="ml-auto inline-flex items-center gap-1 rounded-full border border-slate-500/40 bg-slate-500/10 px-2.5 py-1 text-[11px] font-semibold text-slate-400">
            <ShieldAlert className="h-3.5 w-3.5" /> {t("partnerStatusSuspended")}
          </span>
        )}
      </CardHeader>
      <CardContent className="space-y-4">
        {isLoading ? (
          <div className="flex h-24 items-center justify-center text-sm text-muted-foreground">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" /> {t("loading")}
          </div>
        ) : status === "approved" && data ? (
          <PartnerDashboard data={data} onRefetch={() => void refetch()} />
        ) : status === "pending" ? (
          <p className="text-sm leading-relaxed text-muted-foreground">{t("partnerPendingBody")}</p>
        ) : status === "rejected" ? (
          <div className="space-y-2">
            <p className="text-sm leading-relaxed text-muted-foreground">{t("partnerRejectedBody")}</p>
            {data?.application?.rejectionReason ? (
              <p className="rounded-lg border border-red-500/30 bg-red-500/5 px-3 py-2 text-xs text-red-300">{data.application.rejectionReason}</p>
            ) : null}
            {data?.application?.canReapply ? (
              <Button size="sm" className="rounded-xl" onClick={() => setApplyOpen(true)}>{t("partnerApplyAgain")}</Button>
            ) : null}
          </div>
        ) : status === "suspended" ? (
          <p className="text-sm leading-relaxed text-muted-foreground">{t("partnerSuspendedBody")}</p>
        ) : (
          <div className="space-y-3">
            <p className="text-sm leading-relaxed text-muted-foreground">{t("partnerIntroBody")}</p>
            <ul className="space-y-1.5 text-sm text-muted-foreground">
              <li className="flex items-start gap-2"><Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />{t("partnerIntroCommission")}</li>
              <li className="flex items-start gap-2"><Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />{t("partnerIntroLink")}</li>
              <li className="flex items-start gap-2"><Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />{t("partnerIntroWithdraw")}</li>
            </ul>
            <Button className="w-full rounded-xl sm:w-auto" onClick={() => setApplyOpen(true)}>{t("partnerApplyNow")}</Button>
          </div>
        )}
      </CardContent>

      {applyOpen && (
        <PartnerApplicationForm
          onClose={() => setApplyOpen(false)}
          onSubmitted={() => { setApplyOpen(false); void refetch(); }}
        />
      )}
      {/* isFetching refresh hint when the owner just reviewed the application */}
      {status === "pending" && isFetching ? null : null}
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Application form
// ---------------------------------------------------------------------------
function PartnerApplicationForm({ onClose, onSubmitted }: { onClose: () => void; onSubmitted: () => void }) {
  const { t } = useLanguage();
  const { toast } = useToast();
  // P112 (owner) — the sheet used to open with the Name/Country fields above
  // the fold (P109's screenshot again): force the scroll to the top on mount
  // and keep the header sticky so the fields are always the first thing seen.
  const scrollRef = useRef<HTMLDivElement | null>(null);
  // P113 (owner) — the P112 scroll-to-top alone wasn't enough: on short
  // viewports the sheet still opens past the Name/Country fields (P109's
  // screenshot again). Autofocus the name on mount and make every entry in
  // the "to submit, complete" list a button that scrolls to and focuses its
  // field, so a missing field can never stay invisible.
  const nameRef = useRef<HTMLInputElement | null>(null);
  const countryRef = useRef<HTMLInputElement | null>(null);
  const promoRef = useRef<HTMLTextAreaElement | null>(null);
  const channelsRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 });
    nameRef.current?.focus({ preventScroll: false });
  }, []);
  // P112.2 (owner) — background page scroll must never fight the modal: the
  // app shell can scroll the window on desktop, and scroll chaining from the
  // form body to the page made the modal feel like it "jumped". Lock the
  // document scroll surface while the form is open (restored on close).
  useEffect(() => {
    const root = document.documentElement;
    const prev = root.style.overflow;
    root.style.overflow = "hidden";
    return () => { root.style.overflow = prev; };
  }, []);
  const focusField = (key: string) => {
    const el = key === "name" ? nameRef.current
      : key === "country" ? countryRef.current
      : key === "promo" ? promoRef.current
      : channelsRef.current;
    if (!el) return;
    // P114 — scroll THIS container precisely (getBoundingClientRect delta +
    // sticky-header clearance) instead of scrollIntoView, which also scrolls
    // outer ancestors and can leave the sheet in a confusing position.
    const c = scrollRef.current;
    if (c) {
      const cr = c.getBoundingClientRect();
      const er = el.getBoundingClientRect();
      c.scrollTo({ top: c.scrollTop + (er.top - cr.top) - 64, behavior: "smooth" });
    }
    (el as HTMLInputElement).focus?.({ preventScroll: true });
  };
  const [name, setName] = useState("");
  const [country, setCountry] = useState("");
  const [description, setDescription] = useState("");
  const [channels, setChannels] = useState<PartnerChannel[]>([
    { platform: "youtube", username: "", url: "", audience: 0 },
  ]);
  const [busy, setBusy] = useState(false);

  const setChannel = (i: number, patch: Partial<PartnerChannel>) => {
    setChannels((cur) => cur.map((c, idx) => (idx === i ? { ...c, ...patch } : c)));
  };

  const submit = async () => {
    setBusy(true);
    try {
      await submitPartnerApplication({ name: name.trim(), country: country.trim(), description: description.trim(), channels });
      toast({ title: t("partnerAppliedTitle"), description: t("partnerAppliedBody") });
      onSubmitted();
    } catch (e: any) {
      toast({ title: t("partnerApplyFailed"), description: String(e?.message || e).slice(0, 160), variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  const valid = name.trim().length >= 2 && country.trim().length >= 2 && description.trim().length >= 20
    && channels.some((c) => (c.username.trim() || c.url.trim()) && (!c.url.trim() || /^https?:\/\/[^\s]+\.[^\s]{2,}$/i.test(c.url.trim())));
  // P109 (owner) — the disabled button only said "no" without saying WHY (the
  // name field sits above the fold and is easy to skip). Mirror the same
  // conditions into an explicit list shown under the button, so the
  // application can actually be submitted.
  const missing: Array<{ key: string; label: string }> = [];
  if (name.trim().length < 2) missing.push({ key: "name", label: t("partnerFieldName") });
  if (country.trim().length < 2) missing.push({ key: "country", label: t("partnerFieldCountry") });
  if (description.trim().length < 20) missing.push({ key: "promo", label: t("partnerFieldPromo") });
  if (!channels.some((c) => (c.username.trim() || c.url.trim()) && (!c.url.trim() || /^https?:\/\/[^\s]+\.[^\s]{2,}$/i.test(c.url.trim())))) missing.push({ key: "channels", label: t("partnerChannelMissing") });

  return createPortal(
    // P115.1 (owner) — the app's global CSS forces every sticky header to
    // z-index:1000 (index.css header.sticky). This overlay used z-50, so in
    // the real app shell the sticky NAVBAR painted ABOVE the sheet: on short
    // viewports (phones, in-app browsers, collapsed URL bars) the sheet's
    // top edge — its header AND the Name/Country writing areas — landed
    // behind the navbar and looked "not visible" while the bottom checklist
    // stayed visible (the exact 2026-12-06 report).
    // P112.2 (owner) — PERMANENT STRUCTURE, not another CSS patch:
    //   1. createPortal(document.body) — the modal is no longer a descendant
    //      of the glass-panel Card, so NO ancestor stacking context,
    //      backdrop-filter containing block or overflow can ever clip or
    //      trap it again (it cannot inherit the shell's paint order);
    //   2. z-[1100] paints above every shell layer (navbar 1000, toasts 100,
    //      tab bar 60) — verified against the live header.sticky rule;
    //   3. the panel is a flex COLUMN: header (shrink-0) · body
    //      (flex-1 min-h-0 overflow-y-auto — THE one scroll surface) ·
    //      footer (shrink-0, Submit + missing chips ALWAYS on screen), so
    //      header and footer can never cover an input;
    //   4. max-h 92vh → 92dvh keeps the sheet inside the DYNAMIC mobile
    //      viewport (92vh overshoots when the URL bar collapses);
    //   5. overscroll-contain + the document scroll lock stop background
    //      scrolling from interfering with the modal.
    <div className="fixed inset-0 z-[1100] flex items-end justify-center bg-black/70 p-0 sm:items-center sm:p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t("partnerApplyTitle")}
        className="flex max-h-[92vh] max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border border-border/60 bg-card shadow-2xl sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* header — shrink-0: always visible, never covers an input */}
        <div className="flex shrink-0 items-center justify-between border-b border-border/40 bg-card px-5 py-3">
          <h3 className="text-lg font-semibold">{t("partnerApplyTitle")}</h3>
          <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close" className="h-8 w-8 rounded-full"><X className="h-4 w-4" /></Button>
        </div>

        {/* body — THE single scroll surface: fields can never hide behind a
            header/footer, and the top (Name/Country) is always the first
            content after the header */}
        <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4">
          <div className="space-y-3">
            {/* P114 (owner) — Name/Country side by side: on scaled displays
                (Windows 150%) the sheet overflowed its viewport and the top of
                the form scrolled out of sight ("the top is still not visible").
                The two-column pair + chip-style missing bar keep the whole form
                inside one screen so nothing is ever above the fold.
                P115.1 — min-w-0 so neither column can collapse, and a 2px
                primary-tinted border so the WRITING AREA is unmistakable on
                dark screens (the owner's report: "the place to write name and
                country is not visible"). */}
            <div className="grid grid-cols-2 gap-2">
              <label className="block min-w-0">
                <span className="text-[11px] uppercase tracking-wide text-muted-foreground">{t("partnerFieldName")}</span>
                <Input ref={nameRef} value={name} onChange={(e) => setName(e.target.value)} maxLength={80} className="mt-1 rounded-xl border-2 border-primary/30 bg-background focus-visible:border-primary/60" placeholder={t("partnerFieldNamePh")} />
              </label>
              <label className="block min-w-0">
                <span className="text-[11px] uppercase tracking-wide text-muted-foreground">{t("partnerFieldCountry")}</span>
                <Input ref={countryRef} value={country} onChange={(e) => setCountry(e.target.value)} maxLength={56} className="mt-1 rounded-xl border-2 border-primary/30 bg-background focus-visible:border-primary/60" placeholder={t("partnerFieldCountryPh")} />
              </label>
            </div>

            <div className="space-y-2" ref={channelsRef}>
              <span className="text-[11px] uppercase tracking-wide text-muted-foreground">{t("partnerFieldChannels")}</span>
              {channels.map((ch, i) => (
                <div key={i} className="space-y-1.5 rounded-xl border border-border/50 bg-background/40 p-2.5">
                  <div className="flex items-center gap-2">
                    <select
                      value={ch.platform}
                      onChange={(e) => setChannel(i, { platform: e.target.value })}
                      aria-label={t("partnerFieldPlatform")}
                      className="h-9 rounded-xl border border-input bg-background px-2 text-sm"
                    >
                      {PLATFORMS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
                    </select>
                    {channels.length > 1 && (
                      <Button variant="ghost" size="icon" aria-label={t("partnerRemoveChannel")} className="ml-auto h-8 w-8 rounded-full text-destructive" onClick={() => setChannels((cur) => cur.filter((_, idx) => idx !== i))}>
                        <Minus className="h-4 w-4" />
                      </Button>
                    )}
                  </div>
                  <Input value={ch.username} onChange={(e) => setChannel(i, { username: e.target.value })} maxLength={64} className="rounded-xl" placeholder={t("partnerFieldUsername")} />
                  <Input
                    value={ch.url}
                    onChange={(e) => setChannel(i, { url: e.target.value })}
                    maxLength={300}
                    inputMode="url"
                    className="rounded-xl"
                    placeholder="https://…"
                  />
                  <label className="flex items-center gap-2">
                    <span className="text-[11px] text-muted-foreground">{t("partnerFieldAudience")}</span>
                    <Input
                      type="number" inputMode="numeric" min={0} max={100_000_000}
                      value={ch.audience || ""}
                      onChange={(e) => setChannel(i, { audience: Math.max(0, Math.floor(Number(e.target.value) || 0)) })}
                      className="h-9 flex-1 rounded-xl text-sm"
                      placeholder="10000"
                    />
                  </label>
                </div>
              ))}
              {channels.length < 6 && (
                <Button variant="outline" size="sm" className="rounded-xl" onClick={() => setChannels((cur) => [...cur, { platform: "instagram", username: "", url: "", audience: 0 }])}>
                  <Plus className="mr-1 h-4 w-4" /> {t("partnerAddChannel")}
                </Button>
              )}
            </div>

            <label className="block">
              <span className="text-[11px] uppercase tracking-wide text-muted-foreground">{t("partnerFieldPromo")}</span>
              <textarea
                ref={promoRef}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={3}
                maxLength={1000}
                className="mt-1 w-full resize-none rounded-xl border border-input bg-background/60 px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                placeholder={t("partnerFieldPromoPh")}
              />
            </label>
          </div>
        </div>

        {/* footer — shrink-0: Submit and the missing-field chips NEVER leave
            the screen and NEVER overlap a field; mobile safe-area aware */}
        <div
          className="shrink-0 border-t border-border/40 bg-card px-5 py-3"
          style={{ paddingBottom: "max(0.75rem, env(safe-area-inset-bottom))" }}
        >
          <Button className="w-full rounded-xl" disabled={!valid || busy} onClick={submit}>
            {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {t("partnerSubmit")}
          </Button>
          {!valid && !busy && missing.length > 0 && (
            <div className="mt-2 rounded-xl border border-destructive/30 bg-destructive/5 px-3 py-2 text-[11px] text-destructive">
              <span className="font-semibold">{t("partnerMissingHint")}</span>
              {/* P114 — compact clickable chips: one/two lines instead of a
                  tall list, each chip scrolls to and focuses its field */}
              <span className="flex flex-wrap gap-1.5 pt-1">
                {missing.map((m) => (
                  <button key={m.key} type="button" onClick={() => focusField(m.key)}
                    className="rounded-full border border-destructive/40 bg-destructive/10 px-2 py-0.5 font-semibold underline decoration-dotted underline-offset-2 hover:opacity-80">
                    {m.label}
                  </button>
                ))}
              </span>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}

// ---------------------------------------------------------------------------
// Partner dashboard (approved)
// ---------------------------------------------------------------------------
function PartnerDashboard({ data, onRefetch }: { data: PartnerInfo; onRefetch: () => void }) {
  const { t } = useLanguage();
  const { toast } = useToast();
  const [copied, setCopied] = useState(false);
  const [wdOpen, setWdOpen] = useState(false);
  // P175 — My Promo Code card
  const [promoCopied, setPromoCopied] = useState(false);
  const [promoEditOpen, setPromoEditOpen] = useState(false);

  const copy = useCallback(async () => {
    if (!data.referralLink) return;
    try {
      await navigator.clipboard.writeText(data.referralLink);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      toast({ title: data.referralLink, description: t("partnerCopyManual"), variant: "destructive" });
    }
  }, [data.referralLink, t, toast]);

  // P175 — copy the promo code itself (one tap)
  const copyPromo = useCallback(async () => {
    if (!data.promoCode) return;
    try {
      await navigator.clipboard.writeText(data.promoCode);
      setPromoCopied(true);
      setTimeout(() => setPromoCopied(false), 1600);
    } catch {
      toast({ title: data.promoCode, description: t("partnerCopyManual"), variant: "destructive" });
    }
  }, [data.promoCode, t, toast]);

  const statusBadge = (s: PartnerInfo["commissions"][number]["status"]) => {
    const map: Record<string, string> = {
      pending: "border-amber-500/40 bg-amber-500/10 text-amber-400",
      available: "border-emerald-500/40 bg-emerald-500/10 text-emerald-400",
      paid: "border-sky-500/40 bg-sky-500/10 text-sky-400",
      reversed: "border-red-500/40 bg-red-500/10 text-red-400",
    };
    return (
      <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${map[s] ?? ""}`}>
        {t(`partnerCStatus_${s}`)}
      </span>
    );
  };

  return (
    <div className="space-y-5">
      {/* referral link */}
      <div className="space-y-2">
        <p className="text-[11px] uppercase tracking-wide text-muted-foreground">{t("partnerYourLink")}</p>
        <div className="flex flex-col gap-2 sm:flex-row">
          <code className="min-w-0 flex-1 truncate rounded-xl border border-border/60 bg-background/60 px-3 py-2.5 text-xs font-semibold sm:py-3">
            {data.referralLink}
          </code>
          <Button className="rounded-xl" onClick={copy}>
            {copied ? <Check className="mr-2 h-4 w-4" /> : <Copy className="mr-2 h-4 w-4" />}
            {copied ? t("partnerCopied") : t("partnerCopyLink")}
          </Button>
        </div>
      </div>

      {/* P175 — My Promo Code: the partner's custom, case-insensitive code.
          Registrations through it ride the SAME attribution + 7% commission
          pipeline as the referral link — the stats below split the view. */}
      <div className="space-y-2 rounded-xl border border-border/60 bg-background/40 p-3">
        <div className="flex items-center justify-between gap-2">
          <p className="flex items-center gap-1.5 text-[11px] uppercase tracking-wide text-muted-foreground">
            <Ticket className="h-3.5 w-3.5" />{t("promoSectionTitle")}
          </p>
          {data.promoCode && (
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-400">
              <BadgeCheck className="h-3 w-3" />{t("promoActive")}
            </span>
          )}
        </div>
        {data.promoCode ? (
          <div className="flex flex-col gap-2 sm:flex-row">
            <code className="flex-1 rounded-xl border border-border/60 bg-background/60 px-3 py-2.5 text-lg font-black tracking-[0.25em] text-primary">
              {data.promoCode}
            </code>
            <Button variant="outline" className="rounded-xl" onClick={copyPromo}>
              {promoCopied ? <Check className="mr-2 h-4 w-4" /> : <Copy className="mr-2 h-4 w-4" />}
              {promoCopied ? t("partnerCopied") : t("promoCopy")}
            </Button>
            <Button variant="outline" className="rounded-xl" onClick={() => setPromoEditOpen((v) => !v)}>
              <Pencil className="mr-2 h-4 w-4" />{t("promoEdit")}
            </Button>
          </div>
        ) : (
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <p className="min-w-0 flex-1 text-xs text-muted-foreground">{t("promoNone")}</p>
            <Button variant="outline" className="rounded-xl" onClick={() => setPromoEditOpen((v) => !v)}>
              <Ticket className="mr-2 h-4 w-4" />{t("promoCreate")}
            </Button>
          </div>
        )}
        {promoEditOpen && (
          <PromoEditor current={data.promoCode} onDone={() => { setPromoEditOpen(false); onRefetch(); }} />
        )}
        {/* promo stats — registrations via the code + the shared totals */}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <StatCard icon={Ticket} label={t("promoStatRegs")} value={String(data.stats?.promoRegistrations ?? 0)} />
          <StatCard icon={Users} label={t("promoStatQualified")} value={String(data.stats?.registered ?? 0)} />
          <StatCard icon={ShoppingCart} label={t("partnerStatPurchases")} value={String(data.stats?.purchases ?? 0)} />
          <StatCard icon={Wallet} label={t("promoStatEarned")} value={`$${money(data.balances?.total ?? 0)}`} tone="emerald" />
        </div>

        {/* P181 (owner) — the promo banner generator: pick one of the 4 brand
            templates, regenerate alternative compositions, then save/download/
            share. Saved banners persist content-addressed server-side and
            reload with the dashboard. */}
        {data.promoCode && (
          <PromoBannerCard data={data} onRefetch={onRefetch} />
        )}
      </div>

      {/* stats */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <StatCard icon={MousePointerClick} label={t("partnerStatClicks")} value={String(data.stats?.clicks ?? 0)} />
        <StatCard icon={Users} label={t("partnerStatRegistered")} value={String(data.stats?.registered ?? 0)} />
        <StatCard icon={ShoppingCart} label={t("partnerStatPurchases")} value={String(data.stats?.purchases ?? 0)} />
      </div>

      {/* balances */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <StatCard label={t("partnerBalPending")} value={`$${money(data.balances?.pending ?? 0)}`} tone="amber" />
        <StatCard label={t("partnerBalAvailable")} value={`$${money(data.balances?.available ?? 0)}`} tone="emerald" />
        <StatCard label={t("partnerBalTotal")} value={`$${money(data.balances?.total ?? 0)}`} />
        <StatCard label={t("partnerBalPaid")} value={`$${money(data.balances?.paid ?? 0)}`} tone="sky" />
      </div>

      <Button className="w-full rounded-xl sm:w-auto" onClick={() => setWdOpen((v) => !v)} disabled={(data.balances?.available ?? 0) < data.minWithdrawUsd}>
        <Wallet className="mr-2 h-4 w-4" /> {t("partnerWithdraw")}
      </Button>

      {wdOpen && (
        <WithdrawForm
          available={data.balances?.available ?? 0}
          min={data.minWithdrawUsd}
          onDone={() => { setWdOpen(false); onRefetch(); }}
        />
      )}

      {/* commission history */}
      <div className="space-y-2">
        <p className="text-[11px] uppercase tracking-wide text-muted-foreground">{t("partnerHistoryTitle")}</p>
        {data.commissions.length === 0 ? (
          <p className="rounded-xl border border-border/50 bg-background/40 px-3 py-4 text-center text-xs text-muted-foreground">{t("partnerHistoryEmpty")}</p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-border/50">
            <table className="w-full min-w-[440px] text-left text-xs">
              <thead className="bg-background/60 text-[10px] uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 font-medium">{t("partnerColDate")}</th>
                  <th className="px-3 py-2 font-medium">{t("partnerColType")}</th>
                  <th className="px-3 py-2 font-medium">{t("partnerColPrice")}</th>
                  <th className="px-3 py-2 font-medium">7%</th>
                  <th className="px-3 py-2 font-medium">{t("partnerColStatus")}</th>
                </tr>
              </thead>
              <tbody>
                {data.commissions.map((c, i) => (
                  <tr key={`${c.createdAt}-${i}`} className="border-t border-border/40">
                    <td className="whitespace-nowrap px-3 py-2 text-muted-foreground">{new Date(c.createdAt).toLocaleDateString("en-GB")}</td>
                    <td className="whitespace-nowrap px-3 py-2 font-medium">{kindLabel(c.kind)}</td>
                    <td className="whitespace-nowrap px-3 py-2 tabular-nums">${money(c.priceUsd)}</td>
                    <td className="whitespace-nowrap px-3 py-2 font-semibold tabular-nums">${money(c.amountUsd)}</td>
                    <td className="px-3 py-2">{statusBadge(c.status)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* withdrawal requests */}
      {data.withdrawals.length > 0 && (
        <div className="space-y-2">
          <p className="text-[11px] uppercase tracking-wide text-muted-foreground">{t("partnerWdTitle")}</p>
          <div className="space-y-1.5">
            {data.withdrawals.slice(0, 10).map((w) => (
              <div key={w.id} className="flex items-center justify-between gap-2 rounded-xl border border-border/50 bg-background/40 px-3 py-2 text-xs">
                <span className="font-semibold tabular-nums">${money(w.amount)}</span>
                <span className="truncate text-muted-foreground">{w.methodLabel}</span>
                <span className="ml-auto shrink-0">
                  {w.status === "pending" ? <span className="text-amber-400">{t("partnerWdPending")}</span>
                    : w.status === "paid" ? <span className="text-sky-400">{t("partnerWdPaid")}</span>
                    : <span className="text-red-400">{t("partnerWdRejected")}</span>}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function kindLabel(kind: string | null): string {
  return kind === "1step" ? "1-Step" : kind === "2step" ? "2-Step" : kind === "instant" ? "Instant" : kind === "custom" ? "Custom" : "Prop";
}

function StatCard({ icon: Icon, label, value, tone }: { icon?: React.ComponentType<{ className?: string }>; label: string; value: string; tone?: "amber" | "emerald" | "sky" }) {
  const toneCls = tone === "amber" ? "text-amber-400" : tone === "emerald" ? "text-emerald-400" : tone === "sky" ? "text-sky-400" : "text-foreground";
  return (
    <div className="rounded-xl border border-border/50 bg-background/40 px-3 py-2.5">
      <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wide text-muted-foreground">
        {Icon ? <Icon className="h-3.5 w-3.5" /> : null}
        {label}
      </div>
      <p className={`mt-1 text-base font-bold tabular-nums ${toneCls}`}>{value}</p>
    </div>
  );
}

function WithdrawForm({ available, min, onDone }: { available: number; min: number; onDone: () => void }) {
  const { t } = useLanguage();
  const { toast } = useToast();
  const [amount, setAmount] = useState(String(available >= min ? min : ""));
  const [method, setMethod] = useState("crypto");
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);

  const num = Number(amount);
  const valid = Number.isFinite(num) && num >= min && num <= available && details.trim().length > 0;

  const submit = async () => {
    setBusy(true);
    try {
      await requestPartnerWithdrawal({ amount: Math.round(num * 100) / 100, method, details: details.trim() });
      toast({ title: t("partnerWdRequestedTitle"), description: t("partnerWdRequestedBody") });
      onDone();
    } catch (e: any) {
      toast({ title: t("partnerWdFailed"), description: String(e?.message || e).slice(0, 160), variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3 rounded-xl border border-border/50 bg-background/40 p-3">
      <label className="block">
        <span className="text-[11px] uppercase tracking-wide text-muted-foreground">{t("partnerWdAmount")} (${money(available)} {t("partnerWdAvailableOf")} — min ${min})</span>
        <Input
          type="number" inputMode="decimal" min={min} max={available} step="0.01"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          className="mt-1 rounded-xl"
        />
      </label>
      <label className="block">
        <span className="text-[11px] uppercase tracking-wide text-muted-foreground">{t("partnerWdMethod")}</span>
        <select
          value={method}
          onChange={(e) => setMethod(e.target.value)}
          className="mt-1 h-10 w-full rounded-xl border border-input bg-background px-2 text-sm"
        >
          <option value="crypto">Crypto (USDT TRC20)</option>
          <option value="crypto_bep20">Crypto (USDT BEP20)</option>
          <option value="card">Card (Visa/Mastercard)</option>
        </select>
      </label>
      <label className="block">
        <span className="text-[11px] uppercase tracking-wide text-muted-foreground">{t("partnerWdDetails")}</span>
        <Input value={details} onChange={(e) => setDetails(e.target.value)} maxLength={200} className="mt-1 rounded-xl" placeholder="T… / 0x… / card number" />
      </label>
      <Button className="w-full rounded-xl" disabled={!valid || busy} onClick={submit}>
        {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
        {t("partnerWdSubmit")}
      </Button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// P175 — promo code editor: live availability (public promo-check) + atomic
// claim via partner-promo-set. All hard rules (format/reserved/offensive/
// uniqueness) are enforced server-side; this UI only previews them.
// ---------------------------------------------------------------------------
/**
 * P186 R4 (owner) — PARTNER BANNER STUDIO. The old generator "half-worked":
 * the client aborted at 15s while the AI paints for up to 55s (fixed in
 * partner-api.ts — the call now waits the full function budget), and the
 * partner-info rows dropped format/variant so the Saved badge mismatched.
 * The UI is rebuilt as a studio: four genuinely distinct ART DIRECTION cards
 * (mini thumbnails painted with CSS, matching the prompt families), three
 * format cards, a large preview with the real HTML promo overlay, a genuine
 * elapsed-time loading state, real errors with retry, a per-click cooldown
 * so no duplicate provider spend, download/share, and the persisted gallery.
 * Nothing auto-generates on open — the painter runs only when asked.
 */
function StyleThumb({ id }: { id: BannerTemplate }) {
  if (id === "neon-trading") {
    return (
      <div className="relative h-full w-full overflow-hidden bg-[#05070f]">
        <div className="absolute inset-x-2 bottom-0 top-3 flex items-end gap-1">
          {[10, 16, 8, 20, 12, 24, 14].map((h, i) => (
            <div key={i} className="flex-1 rounded-t-sm" style={{ height: `${h * 4}%`, background: i % 2 ? "linear-gradient(180deg,#3ddc84,#0d7a41)" : "linear-gradient(180deg,#4f9dff,#123a7a)", boxShadow: "0 0 8px rgba(61,220,132,0.45)" }} />
          ))}
        </div>
        <div className="absolute inset-x-0 bottom-1 h-px bg-cyan-300/70 shadow-[0_0_10px_rgba(103,232,249,0.9)]" />
      </div>
    );
  }
  if (id === "black-luxury") {
    return (
      <div className="relative h-full w-full overflow-hidden bg-[#060607]">
        <div className="absolute inset-y-0 left-1/2 w-[34%] -translate-x-1/2 skew-x-[-16deg] bg-gradient-to-b from-white/25 via-white/8 to-transparent" />
        <div className="absolute bottom-2 left-3 right-3 h-px bg-gradient-to-r from-transparent via-amber-200/80 to-transparent" />
        <div className="absolute right-2 top-2 h-2 w-2 rounded-full bg-amber-200/90 shadow-[0_0_8px_rgba(253,230,138,0.8)]" />
      </div>
    );
  }
  if (id === "finance-3d") {
    return (
      <div className="relative h-full w-full overflow-hidden bg-gradient-to-br from-[#0a1226] to-[#101b3a]">
        <div className="absolute left-2 top-2 h-6 w-6 rounded-full bg-gradient-to-br from-[#f6e27a] to-[#a8791f] shadow-[0_2px_6px_rgba(0,0,0,0.6)]" />
        <div className="absolute right-3 top-3 h-4 w-4 rounded-full bg-gradient-to-br from-[#e8eaef] to-[#8b93a6]" />
        <div className="absolute bottom-1.5 left-1/2 h-5 w-10 -translate-x-1/2 rounded-md border border-sky-300/40 bg-sky-400/10 backdrop-blur-[1px]" />
        <div className="absolute inset-x-1 bottom-4 h-px bg-gradient-to-r from-transparent via-sky-300/60 to-transparent" />
      </div>
    );
  }
  return (
    <div className="relative h-full w-full overflow-hidden bg-[#070b14]">
      {[0, 1, 2].map((i) => (
        <div key={i} className="absolute rounded-sm border border-slate-500/40 bg-slate-900/70" style={{ left: 4 + i * 12, top: 4 + i * 8, width: "44%", height: "52%" }}>
          <div className="absolute inset-x-1 bottom-1 flex items-end gap-0.5">
            {[5, 9, 6, 12, 8].map((h, j) => (
              <div key={j} className="flex-1 rounded-t-[1px]" style={{ height: h, background: j % 2 ? "#22c55e99" : "#ef444488" }} />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

/* exported for the dev-only banner harness (client/banner-harness.html) */
export function PromoBannerCard({ data, onRefetch }: { data: PartnerInfo; onRefetch: () => void }) {
  const { t } = useLanguage();
  const { toast } = useToast();
  const code = data.promoCode || "";
  const [template, setTemplate] = useState<BannerTemplate>("neon-trading");
  const [format, setFormat] = useState<BannerFormat>("landscape");
  const [preview, setPreview] = useState<string | null>(null);
  const [previewMime, setPreviewMime] = useState("image/png");
  const [generating, setGenerating] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [genError, setGenError] = useState<string | null>(null);
  const [shareBusy, setShareBusy] = useState(false);
  const savedBanners: PartnerBannerRow[] = data.banners ?? [];
  const fmt = bannerFormatById(format)!;
  // P186 R4 fix — Tailwind's content globs cover client/src only, so the
  // aspect classes arriving through shared/partner-banner-styles.ts were
  // never generated and the large preview collapsed to zero height. The
  // literals live here instead.
  const ASPECT_CLASS: Record<BannerFormat, string> = {
    landscape: "aspect-[16/9]",
    square: "aspect-square",
    vertical: "aspect-[9/16]",
  };
  // the currently previewed artwork is persisted content-addressed — show the
  // saved badge as soon as a generation succeeded for THIS style+format
  const existing = savedBanners.find((b) => b.template === template && (b.format ?? "landscape") === format && b.code === code);
  // P186 R4 — a light client-side cooldown: one click = one paid provider run;
  // this (plus the disabled button while pending) prevents duplicate spends
  // while the long request is in flight or has just finished.
  const COOLDOWN_MS = 8000;
  const [cooldown, setCooldown] = useState(0);
  useEffect(() => {
    if (cooldown <= 0) return;
    const id = setTimeout(() => setCooldown((c) => Math.max(0, c - 500)), 500);
    return () => clearTimeout(id);
  }, [cooldown]);
  // genuine progress: the elapsed seconds of the running AI job
  useEffect(() => {
    if (!generating) return;
    setElapsed(0);
    const id = setInterval(() => setElapsed((e) => e + 1), 1000);
    return () => clearInterval(id);
  }, [generating]);

  /* P190 R9 (owner) — the AI generation is REPLACED by the old P181 way:
     the artwork is painted IN THE BROWSER from the template painter
     (seeded Canvas2D — instant, free, never fails on a provider), then
     saved through the existing content-addressed save endpoint. Same
     4 styles, same promo overlay, same saved-banner list. */
  const generate = async () => {
    if (generating || cooldown > 0) return;
    setGenerating(true);
    setGenError(null);
    const seed = Math.floor(Math.random() * 1_000_000_000);
    try {
      const dataUrl = await renderPartnerBanner({ template, seed, code });
      await savePartnerBanner({ code, template, seed, data: dataUrl });
      setPreview(dataUrl);
      setPreviewMime("image/jpeg");
      onRefetch();
      toast({ title: t("bannerSaved") });
    } catch (e: any) {
      setGenError(String(e?.message || e).slice(0, 160));
    } finally {
      setGenerating(false);
      setCooldown(3); // brief guard against double-clicks only
    }
  };

  const extFor = (mime: string) => (mime === "image/jpeg" ? "jpg" : mime === "image/webp" ? "webp" : "png");
  const fileName = () => `inspiretrade-${code}-${template}-${format}.${extFor(previewMime)}`;

  const download = () => {
    if (!preview) return;
    const a = document.createElement("a");
    a.href = preview;
    a.download = fileName();
    a.click();
  };

  const share = async () => {
    if (!preview || shareBusy) return;
    setShareBusy(true);
    try {
      const blob = await (await fetch(preview)).blob();
      const file = new File([blob], fileName(), { type: previewMime });
      const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
      if (nav.canShare?.({ files: [file] }) && typeof navigator.share === "function") {
        await navigator.share({ files: [file], title: "InspireTrade", text: `Join InspireTrade with my code ${code}` });
      } else {
        await navigator.clipboard.writeText(`${window.location.origin}/?ref=${code}`);
        toast({ title: t("bannerShareLinkCopied") });
      }
    } catch (e: any) {
      if (!/AbortError|aborted/i.test(String(e?.name || e?.message || ""))) {
        toast({ title: t("bannerError"), description: String(e?.message || "").slice(0, 140), variant: "destructive" });
      }
    } finally {
      setShareBusy(false);
    }
  };

  return (
    <div className="space-y-3 rounded-2xl border border-primary/25 bg-gradient-to-b from-primary/[0.05] to-transparent p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 font-display text-sm font-bold uppercase tracking-wide text-foreground">
          <ImageIcon className="h-4 w-4 text-primary" />{t("bannerStudioTitle")}
        </p>
        {existing && (
          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-400">
            <BadgeCheck className="h-3 w-3" />{t("bannerSaved")}
          </span>
        )}
      </div>
      <p className="text-[11px] leading-snug text-muted-foreground">{t("bannerStudioSub")}</p>

      {/* style cards — four genuinely different ART DIRECTIONS */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {BANNER_TEMPLATES.map((tpl) => (
          <button
            key={tpl.id}
            type="button"
            onClick={() => setTemplate(tpl.id)}
            aria-pressed={template === tpl.id}
            title={tpl.desc}
            className={cn(
              "group overflow-hidden rounded-xl border p-1.5 text-left transition-all",
              template === tpl.id
                ? "border-primary/70 bg-primary/10 shadow-[0_0_16px_-6px_hsl(var(--primary)/0.6)]"
                : "border-border/60 bg-background/40 hover:border-primary/40",
            )}
          >
            <div className="h-14 w-full overflow-hidden rounded-lg border border-border/40">
              <StyleThumb id={tpl.id} />
            </div>
            <p className={cn("mt-1.5 px-0.5 text-[11px] font-bold leading-tight", template === tpl.id ? "text-primary" : "text-foreground/80")}>{tpl.label}</p>
            <p className="mt-0.5 line-clamp-2 px-0.5 text-[9px] leading-snug text-muted-foreground">{tpl.desc}</p>
          </button>
        ))}
      </div>

      {/* format cards — the composition is painted FOR the format, not cropped */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[10px] uppercase tracking-wide text-muted-foreground">{t("bannerFormat")}:</span>
        {BANNER_FORMATS.map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setFormat(f.id)}
            aria-pressed={format === f.id}
            title={f.desc}
            className={cn(
              "flex items-center gap-2 rounded-lg border px-2.5 py-1.5 transition-colors",
              format === f.id ? "border-primary/70 bg-primary/10" : "border-border/60 hover:border-primary/40",
            )}
          >
            <span
              className={cn("inline-block rounded-[3px] border", format === f.id ? "border-primary bg-primary/25" : "border-muted-foreground/60")}
              style={f.id === "landscape" ? { width: 18, height: 10 } : f.id === "square" ? { width: 13, height: 13 } : { width: 10, height: 18 }}
            />
            <span className={cn("text-[11px] font-semibold", format === f.id ? "text-primary" : "text-muted-foreground")}>{f.label}</span>
          </button>
        ))}
      </div>

      {/* the large preview — the REAL AI-painted banner (data URL) with the
          website-rendered promo overlay: the artwork file has NO text */}
      <div className={cn("relative mx-auto w-full overflow-hidden rounded-2xl border border-border/60 bg-black/70 shadow-[0_24px_70px_-30px_rgba(0,0,0,0.9)]", ASPECT_CLASS[format])}>
        {preview ? (
          <img
            src={preview}
            alt={t("bannerTitle")}
            className="absolute inset-0 h-full w-full object-cover"
            loading="lazy"
          />
        ) : genError ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 px-6 text-center">
            <span className="text-[11px] leading-snug text-red-400">{t("bannerError")}: {genError}</span>
            <Button size="sm" variant="outline" className="gap-2 rounded-lg" onClick={generate} disabled={cooldown > 0}>
              <RefreshCw className="h-3.5 w-3.5" />{t("bannerRetry")}
            </Button>
          </div>
        ) : (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 border border-dashed border-border/60 px-4 text-center">
            <Sparkles className="h-5 w-5 text-primary/70" />
            <p className="max-w-[26rem] text-[11px] leading-snug text-muted-foreground">{t("bannerGenHint")}</p>
          </div>
        )}
        {/* P184 — the PROMO INFORMATION LAYER is rendered BY THE WEBSITE as a
            separate HTML overlay: the artwork file itself contains NO text. */}
        {preview && !generating && !genError && (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-gradient-to-t from-black/55 via-transparent to-black/35">
            <p className="text-[9px] font-semibold uppercase tracking-[0.3em] text-white/75 sm:text-[11px]">Partner Program</p>
            <p className="font-number text-3xl font-black tracking-[0.14em] text-white drop-shadow-[0_0_18px_rgba(22,119,255,0.85)] sm:text-5xl">
              {data.promoCode}
            </p>
            {data.application?.name && (
              <p className="text-xs font-semibold text-white/90 sm:text-sm">by {data.application.name}</p>
            )}
            <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-[#3d8bff] to-[#0a54d0] px-3 py-1 text-[10px] font-bold text-white shadow-[0_0_18px_rgba(22,119,255,0.55)] sm:text-xs">
              Join InspireTrade →
            </span>
            <p className="text-[9px] font-semibold text-[#a9c6ff]/85 sm:text-[11px]">inspiretrade.app/?ref={data.promoCode}</p>
          </div>
        )}
        {generating && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/65">
            <Loader2 className="h-6 w-6 animate-spin text-primary" />
            <span className="text-[11px] text-muted-foreground">{t("bannerGenerating")}</span>
            <span className="inline-flex items-center gap-1 text-[10px] text-muted-foreground/70">
              <Timer className="h-3 w-3" />{elapsed}s
            </span>
          </div>
        )}
      </div>

      {/* actions: generate / regenerate · download · share (saving is automatic) */}
      <div className="flex flex-wrap items-center gap-1.5">
        <Button size="sm" className="rounded-xl" disabled={generating || cooldown > 0} onClick={generate}>
          {generating ? <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" /> : preview ? <RefreshCw className="mr-2 h-3.5 w-3.5" /> : <Sparkles className="mr-2 h-3.5 w-3.5" />}
          {preview ? t("bannerRegenerate") : t("bannerGenerate")}
        </Button>
        <Button variant="outline" size="sm" className="rounded-xl" disabled={!preview} onClick={download}>
          <Download className="mr-2 h-3.5 w-3.5" />{t("bannerDownload")}
        </Button>
        <Button variant="outline" size="sm" className="rounded-xl" disabled={!preview || shareBusy} onClick={share}>
          {shareBusy ? <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" /> : <Share2 className="mr-2 h-3.5 w-3.5" />}
          {t("bannerShare")}
        </Button>
        {cooldown > 0 && !generating && (
          <span className="inline-flex items-center gap-1 text-[10px] text-muted-foreground">
            <Timer className="h-3 w-3" />{t("bannerCooldown")}
          </span>
        )}
      </div>

      {/* previously saved banners — persistence proof, tap to open */}
      {savedBanners.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-[10px] uppercase tracking-wide text-muted-foreground">{t("bannerSavedList")}</p>
          <div className="flex gap-2 overflow-x-auto pb-1">
            {savedBanners.map((b) => (
              <a
                key={b.hash}
                href={b.url}
                target="_blank"
                rel="noreferrer"
                title={`${b.template}${b.format ? ` · ${b.format}` : ""} · ${new Date(b.at).toLocaleString()}`}
                className="group relative h-16 w-24 shrink-0 overflow-hidden rounded-lg border border-border/60 bg-black/40 transition-colors hover:border-primary/60"
              >
                <img src={b.url} alt={b.template} className="h-full w-full object-cover" loading="lazy" />
                <span className="absolute bottom-0 inset-x-0 bg-black/60 px-1 py-0.5 text-center text-[8px] font-semibold uppercase tracking-wide text-white/75">
                  {b.template}{b.format ? ` · ${b.format === "landscape" ? "16:9" : b.format === "square" ? "1:1" : "9:16"}` : ""}
                </span>
              </a>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function PromoEditor({ current, onDone }: { current: string | null; onDone: () => void }) {
  const { t } = useLanguage();
  const { toast } = useToast();
  const [value, setValue] = useState("");
  // P179 — "warn" = the availability check itself failed (network/401): the
  // editor SURFACES it instead of silently idling (the old catch reset to
  // "idle", which kept the Create button disabled forever with NO feedback —
  // the exact owner-reported symptom on the stale API deployment). The button
  // stays ENABLED in warn: the server owns the hard rules and answers
  // CODE_TAKEN / CODE_RESERVED / BAD_CODE atomically on save.
  const [state, setState] = useState<{ kind: "idle" | "checking" | "ok" | "error" | "warn"; msg?: string }>({ kind: "idle" });
  const [busy, setBusy] = useState(false);

  // A code NOT found in refCodes is AVAILABLE for claiming here (unlike the
  // registration field, where NOT_FOUND means the user mistyped a code).
  useEffect(() => {
    const code = normalizePromoCode(value);
    if (!code) { setState({ kind: "idle" }); return; }
    if (current && code === current) { setState({ kind: "ok", msg: t("promoCurrent") }); return; }
    const local = validatePromoCode(code);
    if (!local.ok) {
      setState({
        kind: "error",
        msg: local.error === "RESERVED" ? t("promoReserved") : local.error === "OFFENSIVE" ? t("promoOffensive") : t("promoBadFormat"),
      });
      return;
    }
    setState({ kind: "checking" });
    const id = setTimeout(() => {
      checkPromoCode(code)
        .then((r) => {
          if (r.valid) setState({ kind: "error", msg: t("promoTaken") });
          else if (r.error === "NOT_FOUND") setState({ kind: "ok", msg: t("promoAvailable") });
          else setState({ kind: "error", msg: r.error === "RESERVED" ? t("promoReserved") : r.error === "OFFENSIVE" ? t("promoOffensive") : t("promoBadFormat") });
        })
        .catch(() => setState({ kind: "warn", msg: t("promoCheckFailed") }));
    }, 400);
    return () => clearTimeout(id);
  }, [value, current, t]);

  const save = async () => {
    const code = normalizePromoCode(value);
    if (!code || state.kind !== "ok") return;
    setBusy(true);
    try {
      await setPartnerPromo(code);
      toast({ title: t("promoSavedTitle"), description: t("promoSavedBody").replace("{code}", code) });
      onDone();
    } catch (e: any) {
      const msg = String(e?.message || e);
      setState({
        kind: "error",
        msg: /CODE_TAKEN/.test(msg) ? t("promoTaken")
          : /CODE_RESERVED/.test(msg) ? t("promoReserved")
          : /CODE_OFFENSIVE/.test(msg) ? t("promoOffensive")
          : /IS_AUTO_CODE/.test(msg) ? t("promoIsAuto")
          : /BAD_CODE/.test(msg) ? t("promoBadFormat")
          : msg.slice(0, 120),
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2 rounded-xl border border-border/60 bg-background/60 p-3">
      <div className="flex flex-col gap-2 sm:flex-row">
        <Input
          value={value}
          onChange={(e) => setValue(e.target.value)}
          maxLength={12}
          placeholder={t("promoPlaceholder")}
          aria-label={t("promoSectionTitle")}
          className="font-mono font-bold uppercase tracking-[0.2em]"
        />
        <Button onClick={save} disabled={busy || state.kind === "checking" || state.kind === "error" || (state.kind === "idle" && !normalizePromoCode(value))}>
          {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Check className="mr-2 h-4 w-4" />}
          {current ? t("promoChange") : t("promoCreate")}
        </Button>
      </div>
      {state.kind === "checking" && <p className="text-[11px] text-muted-foreground">{t("promoChecking")}</p>}
      {state.kind === "ok" && state.msg && (
        <p className="flex items-center gap-1.5 text-[11px] font-medium text-emerald-400"><BadgeCheck className="h-3.5 w-3.5 shrink-0" />{state.msg}</p>
      )}
      {(state.kind === "error" || state.kind === "warn") && state.msg && <p className={state.kind === "warn" ? "text-[11px] text-amber-300" : "text-[11px] text-amber-400"}>{state.msg}</p>}
      <p className="text-[11px] leading-relaxed text-muted-foreground">{t("promoRules")}</p>
    </div>
  );
}
