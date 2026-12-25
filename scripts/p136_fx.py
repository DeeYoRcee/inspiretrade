#!/usr/bin/env python3
"""P136 — live USD→UZS conversion for Uzbek users in the P2P flow.

DISPLAY-ONLY layer: USD stays the platform currency end to end. Nothing in
pricing, balances, transaction records, the deposit body, the approval flow
or the credited amounts changes. No fees, no markups — the raw mid-market
rate multiplies the USD amount and is rounded to whole UZS for display.

Server (api/_src/lib/fx.ts):
  - fetches USD/UZS from VERIFIED public sources (open.er-api.com →
    fawazahmed0/currency-api), cached in RTDB fxCache/usdUzs for 1 h;
  - on total fetch failure returns the LAST SUCCESSFULLY RETRIEVED rate
    flagged stale=true; with no cache ever, returns null (nothing displayed
    — a rate is never fabricated);
  - p2p-config additionally reports x-vercel-ip-country so the client can
    gate the UZS view to Uzbekistan (client also checks Asia/Tashkent|
    Asia/Samarkand timezone as a second signal).

Client (P2pDepositDialog): an UZS equivalent line ($10.00 ≈ 120,000 UZS)
under the transfer amount (deposit mode), under the fixed challenge price
(prop mode) and in the confirmation view, with a discreet "Exchange rate
updated" timestamp + source, and an explicit warning when the rate is
outdated. Users outside Uzbekistan see the existing USD-only interface.
"""
import io

BASE = "/home/z/my-project/"
def rd(p): return io.open(BASE + p, encoding="utf-8").read()
def wr(p, s): io.open(BASE + p, "w", encoding="utf-8").write(s); print(f"OK  {p}")
def rep(s, old, new, what):
    if old not in s:
        assert new in s, f"{what}: neither old nor new present"
        return s
    assert s.count(old) == 1, f"{what}: multiple"
    return s.replace(old, new)

# ================= 1. server FX module =================
FX = r'''/**
 * P136 — live USD→UZS exchange rate for the P2P Credit Card Transfer flow.
 *
 * DISPLAY-ONLY: nothing financial multiplies by this rate — balances,
 * deposits, pricing and credits stay in USD exactly as before. The rate is
 * fetched from public, key-less, VERIFIED sources (in order):
 *   1. open.er-api.com            (exchangerate-api open endpoint)
 *   2. @fawazahmed0/currency-api  (jsDelivr CDN mirror)
 * and cached in RTDB at `fxCache/usdUzs` for one hour. If every source
 * fails, the LAST SUCCESSFULLY RETRIEVED rate is served flagged `stale`
 * (the UI warns loudly); if there is no cache at all this returns null and
 * the UI shows nothing — a rate is NEVER fabricated.
 */
import { rtdb } from "./firebase";

/** re-fetch at most hourly (both sources update at most daily) */
const FX_RATE_TTL = 60 * 60 * 1000;
/** older than this (> one missed daily update) → always flagged stale */
export const FX_STALE_AFTER = 26 * 60 * 60 * 1000;
/** sanity bounds — a source returning garbage never poisons the cache */
const FX_RATE_MIN = 1000;
const FX_RATE_MAX = 1000000;
const FX_TIMEOUT_MS = 2500;

interface RateSource {
  name: string;
  url: string;
  parse: (j: any) => number;
}

const FX_SOURCES: RateSource[] = [
  {
    name: "open.er-api.com",
    url: "https://open.er-api.com/v6/latest/USD",
    parse: (j) => Number(j?.rates?.UZS),
  },
  {
    name: "fawazahmed0/currency-api",
    url: "https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/usd.json",
    parse: (j) => Number(j?.usd?.uzs),
  },
];

export interface UsdUzsRate {
  rate: number;
  /** when THIS rate was retrieved (displayed as "Exchange rate updated …") */
  at: number;
  source: string;
  /** true → the rate is old (refresh failed); UI must warn */
  stale: boolean;
}

/** per-source fetch with a hard timeout + sanity bounds */
async function fetchFromSource(src: RateSource): Promise<number | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FX_TIMEOUT_MS);
  try {
    const res = await fetch(src.url, { signal: controller.signal });
    if (!res.ok) return null;
    const j: any = await res.json();
    const rate = src.parse(j);
    if (!Number.isFinite(rate) || rate < FX_RATE_MIN || rate > FX_RATE_MAX) return null;
    return rate;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

let memo: UsdUzsRate | null = null;

/** the (only) entry point — never throws; null means "show no UZS line" */
export async function getUsdUzsRate(): Promise<UsdUzsRate | null> {
  const now = Date.now();
  if (memo && now - memo.at < FX_RATE_TTL && !memo.stale) return memo;

  // 1) fresh-enough cached rate wins (RTDB survives cold starts)
  let cached: any = null;
  try {
    cached = (await rtdb().ref("fxCache/usdUzs").get()).val();
  } catch { /* cache is best-effort */ }
  if (cached?.rate && now - Number(cached.at) < FX_RATE_TTL) {
    memo = { rate: Number(cached.rate), at: Number(cached.at), source: String(cached.source || ""), stale: now - Number(cached.at) > FX_STALE_AFTER };
    return memo;
  }

  // 2) refresh from the source chain (first success wins)
  for (const src of FX_SOURCES) {
    const rate = await fetchFromSource(src);
    if (rate === null) continue;
    const fresh: UsdUzsRate = { rate, at: now, source: src.name, stale: false };
    memo = fresh;
    try {
      await rtdb().ref("fxCache/usdUzs").set({ rate, at: now, source: src.name });
    } catch { /* cache write is best-effort */ }
    return fresh;
  }

  // 3) every source failed — serve the last retrieved rate, clearly stale
  if (cached?.rate) {
    memo = { rate: Number(cached.rate), at: Number(cached.at), source: String(cached.source || ""), stale: true };
    return memo;
  }
  // no cache ever → no display value (NEVER a fabricated rate)
  return null;
}
'''
wr("api/_src/lib/fx.ts", FX)

# ================= 2. p2p-config gains fx + country =================
p = "api/_src/wallet/p2p.ts"
s = rd(p)
s = rep(s, 'import { computePropPriceUsd } from "../../../shared/wallet";',
'''import { computePropPriceUsd } from "../../../shared/wallet";
import { getUsdUzsRate } from "../lib/fx";''', "p2p fx import")
s = rep(s, '''export async function p2pConfigAction(_uid: string, _body: any) {
  const cfg = await readP2pConfig();
  return {
    ok: true,
    configured: !!(cfg.visa || cfg.uzcard),
    visa: cfg.visa,
    uzcard: cfg.uzcard,
    instructions: cfg.instructions,
  };
}''',
'''export async function p2pConfigAction(_uid: string, _body: any, country?: string) {
  const cfg = await readP2pConfig();
  // P136 — display-only USD→UZS rate for Uzbekistan users (+ the geo hint
  // from Vercel's edge header). NEVER touches any USD amount.
  const fx = await getUsdUzsRate().catch(() => null);
  return {
    ok: true,
    configured: !!(cfg.visa || cfg.uzcard),
    visa: cfg.visa,
    uzcard: cfg.uzcard,
    instructions: cfg.instructions,
    fx,
    country: country || null,
  };
}''', "p2pConfigAction fx")
wr(p, s)

# ================= 3. dispatcher passes the geo header =================
p = "api/_src/wallet/index.ts"
s = rd(p)
s = rep(s, '''      case "p2p-config":
        return await guardUser(req, res, p2pConfigAction);''',
'''      case "p2p-config":
        // P136 — forward Vercel's edge geo header so the client can show the
        // UZS equivalent to Uzbekistan visitors (display-only, USD untouched)
        return await guardUser(req, res, (uid: string, body: any) =>
          p2pConfigAction(uid, body, String((req.headers as any)["x-vercel-ip-country"] || "")));''', "dispatcher country")
s = rep(s, '''      // P134 — P2P Credit Card Transfer: public display config (owner-managed,
      // served authed-only), private receipt upload, owner-only receipt read''',
'''      // P134 — P2P Credit Card Transfer: public display config (owner-managed,
      // served authed-only; P136 adds the display-only USD→UZS rate + geo),
      // private receipt upload, owner-only receipt read''', "dispatcher comment")
wr(p, s)

# ================= 4. P2pDepositDialog — the UZS layer =================
p = "client/src/components/wallet/P2pDepositDialog.tsx"
s = rd(p)
s = rep(s, '''interface P2pConfig {
  configured?: boolean;
  visa?: { card: string; holder: string } | null;
  uzcard?: { card: string; holder: string } | null;
  instructions?: string;
}''',
'''interface P2pConfig {
  configured?: boolean;
  visa?: { card: string; holder: string } | null;
  uzcard?: { card: string; holder: string } | null;
  instructions?: string;
  /** P136 — display-only live USD→UZS rate (server-fetched, RTDB-cached);
      null when no rate could ever be retrieved — the UI then shows nothing */
  fx?: { rate: number; at: number; source: string; stale: boolean } | null;
  /** P136 — Vercel edge geo hint (x-vercel-ip-country), "UZ" for Uzbekistan */
  country?: string | null;
}''', "P2pConfig fx")
s = rep(s, '''/** read + (if needed) downscale a receipt image to a data URL ≤ ~3 MB */''',
'''/**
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

/** read + (if needed) downscale a receipt image to a data URL ≤ ~3 MB */''', "helpers")
s = rep(s, '''export function P2pDepositDialog({ open, onOpenChange, onSubmitted, mode = "deposit", propSpec = null, propPriceUsd = 0, propLabel }: {''',
'''/** P136 — the UZS equivalent line: "$10.00 ≈ 120,000 UZS" + rate provenance */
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

export function P2pDepositDialog({ open, onOpenChange, onSubmitted, mode = "deposit", propSpec = null, propPriceUsd = 0, propLabel }: {''', "UzsLine component")
s = rep(s, '''  const card = plan === "visa" ? cfg?.visa ?? null : plan === "uzcard" ? cfg?.uzcard ?? null : null;
  const amountNum = Math.floor(Number(amount) || 0);''',
'''  const card = plan === "visa" ? cfg?.visa ?? null : plan === "uzcard" ? cfg?.uzcard ?? null : null;
  const amountNum = Math.floor(Number(amount) || 0);
  // P136 — UZS equivalent for Uzbekistan visitors only (display-only)
  const showUzs = isUzbekistanVisitor(cfg?.country);
  const uzsLine = (usd: number) => <UzsLine usd={usd} fx={cfg?.fx} show={showUzs} />;''', "showUzs")
# spot 1 — deposit mode amount input
s = rep(s, '''                  <div className="space-y-1">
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
                )}''',
'''                  <div className="space-y-1">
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
                )}''', "uzs deposit input")
# spot 2 — prop fixed price row
s = rep(s, '''                {mode === "prop" ? (
                  <div className="flex items-center justify-between rounded-xl border border-border/50 bg-background/50 px-3 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold">{propLabel || t("buyChallengeTitle")}</p>
                      <p className="text-[11px] text-muted-foreground">{t("p2pPropAmountLabel")}</p>
                    </div>
                    <p className="font-number shrink-0 text-lg font-black text-amber-400">${propPriceUsd}</p>
                  </div>
                ) : (''',
'''                {mode === "prop" ? (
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
                ) : (''', "uzs prop price")
# spot 3 — confirmation view
s = rep(s, '''            {done.reference && (
              <p className="font-number text-xs text-muted-foreground">
                {t("p2pRequestRef")}: <span className="font-bold text-foreground">{done.reference}</span>
              </p>
            )}''',
'''            {done.reference && (
              <p className="font-number text-xs text-muted-foreground">
                {t("p2pRequestRef")}: <span className="font-bold text-foreground">{done.reference}</span>
              </p>
            )}
            {uzsLine(done.amount)}''', "uzs confirmation")
wr(p, s)

# ================= 5. translations =================
p = "client/src/lib/language-context.tsx"
s = rd(p)
s = rep(s, '  p2pPropBadge: "Prop purchase",',
'''  p2pPropBadge: "Prop purchase",
  fxUpdated: "Exchange rate updated",
  fxStale: "may be outdated — check the latest rate before transferring",''', "lang EN fx")
s = rep(s, '  p2pPropBadge: "Покупка челленджа",',
'''  p2pPropBadge: "Покупка челленджа",
  fxUpdated: "Курс обновлён",
  fxStale: "курс может быть устаревшим — проверьте актуальный курс перед переводом",''', "lang RU fx")
s = rep(s, '  p2pPropBadge: "Challenge xaridi",',
'''  p2pPropBadge: "Challenge xaridi",
  fxUpdated: "Valyuta kursi yangilandi",
  fxStale: "kurs eskirgan bo‘lishi mumkin — o‘tkazishdan oldin dolzarb kursni tekshiring",''', "lang UZ fx")
wr(p, s)
print("ALL SECTIONS APPLIED")
