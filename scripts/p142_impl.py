#!/usr/bin/env python3
"""P142 — payouts + admin-audit Firestore quota repair + wallpaper scope.

FORENSIC TRACE (§1/§2):
- GET /api/admin?action=payouts: 2 collectionGroup("payouts") where-status
  queries (limit 100 each) + ≤100 users/{uid} profile reads per call. The
  frontend fired it on EVERY AdminPage mount (useEffect []), regardless of
  the active tab — ~102+ reads per panel open, retried once by authedFetch
  on 503 (2x under quota exhaustion).
- GET /api/trading?action=admin-audit: 1 bounded query (limit ≤300, default
  100) over propAudit, sorted in memory. Frontend: react-query with DEFAULTS
  — refetchOnWindowFocus + 3 automatic retries on failure (8 requests per
  mount worst case during quota exhaustion) + the 30s accounts poll nearby.
- Nobody polls after the Owner Panel closes (no intervals on these), but
  focus-refetches + retries + mount loads made each visit expensive.

FIXES (§3): server TTL caches (45s payouts w/ ?fresh=1 bypass + POST
invalidation; 30s audit w/ writeAudit invalidation), frontend lazy-load on
first Payouts-tab open, in-flight dedup, 120s quota backoff for AUTO loads,
no retry against QUOTA_EXHAUSTED anywhere, react-query discipline on the
admin panels. Financial paths untouched (§5).

WALLPAPER SCOPE: the three scenic wallpapers no longer render behind the
Dashboard ("/") or the Terminal ("/terminal"); Profile and all other pages
keep them.

Usage: python3 p142_impl.py <base-dir>"""
import sys, io
BASE = sys.argv[1].rstrip("/") + "/"
def rd(p): return io.open(BASE + p, encoding="utf-8").read()
def wr(p, s): io.open(BASE + p, "w", encoding="utf-8").write(s); print(f"OK  {BASE}{p}")
def rep(s, old, new, what, min_count=1):
    c = s.count(old)
    assert c >= min_count, f"{what}: count={c} < {min_count}"
    return s.replace(old, new)

# ---------- 1. payouts.ts — TTL cache + fresh bypass + POST invalidate ----------
p = "api/_src/admin/payouts.ts"; s = rd(p)
s = rep(s, """const kindLabel = (k: string | null | undefined) =>""",
"""// P142 — payouts GET TTL cache: the owner panel used to re-run BOTH
// collection-group queries (≤200 docs) plus ≤100 profile reads on EVERY
// panel mount — a large slice of the daily Firestore quota. A 45s cache
// collapses repeat loads; ?fresh=1 (manual refresh) bypasses it; every
// POST action invalidates it, so the operator always sees the true queue.
const PAYOUTS_TTL_MS = 45_000;
let payoutsCache: { at: number; payload: any } | null = null;

const kindLabel = (k: string | null | undefined) =>""", "cache consts")

s = rep(s, """  if (req.method === "GET") {
    // two automatic single-field indexes — no composite index needed""",
"""  if (req.method === "GET") {
    const fresh = new URL(req.url || "/", "http://localhost").searchParams.get("fresh") === "1";
    if (!fresh && payoutsCache && Date.now() - payoutsCache.at < PAYOUTS_TTL_MS) {
      return res.status(200).json(payoutsCache.payload);
    }
    // two automatic single-field indexes — no composite index needed""", "get cache read")

s = rep(s, """    return res.status(200).json({ ok: true, payouts: rows.slice(0, 100).map((r) => ({ ...r, trader: profiles[r.uid] || null })) });""",
"""    const payload = { ok: true, asOf: Date.now(), payouts: rows.slice(0, 100).map((r) => ({ ...r, trader: profiles[r.uid] || null })) };
    payoutsCache = { at: Date.now(), payload };
    return res.status(200).json(payload);""", "get cache write")

s = rep(s, """  res.status(200).json({ ok: true, status: next.status, amountUsd });""",
"""  payoutsCache = null; // P142 — the queue just changed; next GET recomputes
  res.status(200).json({ ok: true, status: next.status, amountUsd });""", "post invalidate")
wr(p, s)

# ---------- 2. trading/admin.ts — audit read cache ----------
p = "api/_src/trading/admin.ts"; s = rd(p)
s = rep(s, """const auditCol = () => firestore().collection("propAudit");""",
"""const auditCol = () => firestore().collection("propAudit");

// P142 — audit-read TTL cache (30s): the audit VIEWER is read-only display
// data; one bounded query (≤300, default 100) per window instead of one per
// mount / window-focus / retry storm. writeAudit invalidates on append, so
// the log stays truthful after every audited action.
const AUDIT_TTL_MS = 30_000;
let auditCache: { key: string; at: number; rows: any[] } | null = null;""", "audit consts")

s = rep(s, """      action,
      ...details,
    });
  } catch (e) {""",
"""      action,
      ...details,
    });
    auditCache = null; // P142 — appended rows are visible on the next read
  } catch (e) {""", "writeAudit invalidate")

s = rep(s, """export async function listAudit(filter: { uid?: string; aid?: string } = {}, limit = 100) {
  let q: any = auditCol();""",
"""export async function listAudit(filter: { uid?: string; aid?: string } = {}, limit = 100) {
  const cacheKey = JSON.stringify(filter) + "|" + limit;
  if (auditCache && auditCache.key === cacheKey && Date.now() - auditCache.at < AUDIT_TTL_MS) {
    return auditCache.rows;
  }
  let q: any = auditCol();""", "list cache read")

s = rep(s, """  const rows = snap.docs.map((d: any) => ({ id: d.id, ...d.data() }));
  rows.sort((a: any, b: any) => (b.at || 0) - (a.at || 0));
  return rows.slice(0, limit);
}""",
"""  const rows = snap.docs.map((d: any) => ({ id: d.id, ...d.data() }));
  rows.sort((a: any, b: any) => (b.at || 0) - (a.at || 0));
  const page = rows.slice(0, limit);
  auditCache = { key: cacheKey, at: Date.now(), rows: page };
  return page;
}""", "list cache write", min_count=1)
wr(p, s)

# ---------- 3. api.ts — never retry against an exhausted quota ----------
p = "client/src/lib/api.ts"; s = rd(p)
s = rep(s, """        error.status = res.status;
        lastErr = error;
        // 4xx = the server decided — never retried; 5xx may be a transient
        // instance recycle, one bounded retry is safe for idempotent GETs
        if (!shouldRetryFetch(attempt, maxRetries, res.status, false)) throw error;
        continue;""",
"""        error.status = res.status;
        lastErr = error;
        // P142 — an exhausted Firebase quota is NOT transient: retrying
        // (even the single bounded GET retry) doubles the burn on a
        // guaranteed-failing call. Fail fast; callers back off instead.
        if (res.status === 503 && error.code === "QUOTA_EXHAUSTED") throw error;
        // 4xx = the server decided — never retried; 5xx may be a transient
        // instance recycle, one bounded retry is safe for idempotent GETs
        if (!shouldRetryFetch(attempt, maxRetries, res.status, false)) throw error;
        continue;""", "quota no-retry")
wr(p, s)

# ---------- 4. AdminPage — lazy load + dedup + quota backoff ----------
p = "client/src/pages/AdminPage.tsx"; s = rd(p)
s = rep(s, """  // PHASE 96 — owner payout queue (pending payout requests across all users)
  const [payouts, setPayouts] = useState<any[]>([]);
  const [loadingPayouts, setLoadingPayouts] = useState(false);
  const loadPayouts = async () => {
    setLoadingPayouts(true);
    try {
      const res = await authedFetch("/api/admin?action=payouts");
      setPayouts(res.payouts || []);
    } catch (error: any) {
      toast({ title: t("serverError"), description: String(error?.message || ""), variant: "destructive" });
    } finally {
      setLoadingPayouts(false);
    }
  };

  useEffect(() => {
    loadPayouts();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);""",
"""  // PHASE 96 — owner payout queue (pending payout requests across all users)
  // P142 — quota discipline: the queue used to load on EVERY panel mount
  // (~102 Firestore reads even with the Payouts tab never opened). Now:
  // lazy-load on first Payouts-tab open, 45s client freshness, in-flight
  // dedup, a 120s quota backoff that skips AUTO loads (manual refresh is
  // always allowed and forces ?fresh=1) — never a retry storm.
  const [payouts, setPayouts] = useState<any[]>([]);
  const [loadingPayouts, setLoadingPayouts] = useState(false);
  const payoutsCacheRef = useRef<{ at: number; data: any[] } | null>(null);
  const payoutsInflightRef = useRef<Promise<void> | null>(null);
  const payoutsQuotaUntilRef = useRef(0);
  const loadPayouts = async (force = false) => {
    const now = Date.now();
    const cached = payoutsCacheRef.current;
    if (!force && cached && now - cached.at < 45_000) {
      setPayouts(cached.data);
      return;
    }
    if (!force && now < payoutsQuotaUntilRef.current) {
      if (cached) setPayouts(cached.data);
      return;
    }
    if (payoutsInflightRef.current) return payoutsInflightRef.current;
    const run = (async () => {
      setLoadingPayouts(true);
      try {
        const res = await authedFetch(`/api/admin?action=payouts${force ? "&fresh=1" : ""}`);
        const data = res.payouts || [];
        payoutsCacheRef.current = { at: Date.now(), data };
        setPayouts(data);
      } catch (error: any) {
        if (error?.code === "QUOTA_EXHAUSTED") payoutsQuotaUntilRef.current = Date.now() + 120_000;
        ownerErrorToast(error);
      } finally {
        setLoadingPayouts(false);
        payoutsInflightRef.current = null;
      }
    })();
    payoutsInflightRef.current = run;
    return run;
  };

  useEffect(() => {
    if (adminTab === "payouts") void loadPayouts();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adminTab]);""", "lazy payouts")

s = rep(s, """      loadPayouts();
    },
    onError: ownerErrorToast,
  });""",
"""      loadPayouts(true); // P142 — after an action, bypass the cache
    },
    onError: ownerErrorToast,
  });""", "mutation fresh")

s = rep(s, """onClick={loadPayouts} disabled={loadingPayouts}""",
"""onClick={() => loadPayouts(true)} disabled={loadingPayouts}""", "button fresh")
wr(p, s)

# ---------- 5. PropFirmAdmin — react-query discipline ----------
p = "client/src/components/admin/PropFirmAdmin.tsx"; s = rd(p)
s = rep(s, """  const typesQ = useQuery({ queryKey: ["admin-pf-types"], queryFn: propApi.adminListChallengeTypes });""",
"""  // P142 — quota discipline for the admin Firestore reads: no focus
  // refetches, no automatic retries against an exhausted quota, bounded
  // staleness (challenge types are quasi-static).
  const typesQ = useQuery({ queryKey: ["admin-pf-types"], queryFn: propApi.adminListChallengeTypes, staleTime: 300_000, refetchOnWindowFocus: false, retry: false });""", "typesQ")

s = rep(s, """    queryFn: () => propApi.adminListAccounts(statusFilter),
    refetchInterval: 30_000,
  });""",
"""    queryFn: () => propApi.adminListAccounts(statusFilter),
    refetchInterval: 30_000,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
    retry: false,
  });""", "accountsQ")

s = rep(s, """  const auditQ = useQuery({ queryKey: ["admin-pf-audit"], queryFn: () => propApi.adminAudit() });""",
"""  const auditQ = useQuery({ queryKey: ["admin-pf-audit"], queryFn: () => propApi.adminAudit(), staleTime: 60_000, refetchOnWindowFocus: false, retry: false });""", "auditQ")

s = rep(s, """      const res = await propApi.getLeaderboard("all");
      return res.enabled;
    },""",
"""      const res = await propApi.getLeaderboard("all");
      return res.enabled;
    },
    staleTime: 60_000,
    refetchOnWindowFocus: false,
    retry: false,""", "settingsQ")
wr(p, s)

# ---------- 6. ThemeBackdrop — scenic wallpapers scoped out of dashboard+terminal ----------
p = "client/src/components/layout/ThemeBackdrop.tsx"; s = rd(p)
s = rep(s, """import { useTerminalSettings } from "@/lib/terminal-settings";""",
"""import { useTerminalSettings } from "@/lib/terminal-settings";
import { useLocation } from "wouter";""", "wouter import")

s = rep(s, """export function ThemeBackdrop() {
  const { theme } = useTheme();
  const { themeBackdrop } = useTerminalSettings().appearance;""",
"""export function ThemeBackdrop() {
  const { theme } = useTheme();
  const [loc] = useLocation();
  const { themeBackdrop } = useTerminalSettings().appearance;""", "hook")

s = rep(s, """  if ((!conf && !imgConf) || !themeBackdrop) return null;
  if (imgConf) {""",
"""  if ((!conf && !imgConf) || !themeBackdrop) return null;
  // P142 — the owner scoped the three scenic wallpapers: they no longer sit
  // behind the Dashboard ("/") or the Terminal ("/terminal") — those panes
  // stay on the plain panel background. Profile and every other page keep
  // them. Video/canvas themes are untouched.
  const scenicHidden = loc === "/" || loc.startsWith("/terminal");
  if (imgConf && scenicHidden) return null;
  if (imgConf) {""", "scope")
wr(p, s)

print("P142 APPLIED TO", BASE)
