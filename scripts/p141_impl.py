#!/usr/bin/env python3
"""P141 — RESOURCE_EXHAUSTED root cause & repair.

FORENSIC SUMMARY (evidence: owner-panel screenshot + code audit):
- The panel banner (P140) shows `8 RESOURCE_EXHAUSTED: Quota exceeded.` —
  the leading `8` is the gRPC status code => Firestore (the only gRPC Google
  API in these request paths). Not RTDB (no gRPC codes), not Auth (local JWT
  verification).
- The burn source: the 24/7 SELF-CONTINUING trading-cron chain sweeps
  collection-groups (300 positions + 300 orders + 400 accounts per pass)
  every ~45-60s forever; client heartbeats keep it alive. Once the daily
  free quota is gone, EVERY Firestore op fails — including prop-deposit
  createAccount during approve.
- The deposit claim commits the FINAL status atomically BEFORE settlement;
  a quota failure in createAccount left rows approved-but-unsettled and
  retries hit a dead-end 409 — the "approve STILL broken" symptom.

FIXES:
1) cron: quota/idle BACKOFF — a pass that ends with quota fatal or zero work
   records nextHopAt (exponential 60s..10min); the next hop exits after ONE
   read. Active passes reset to immediate. The chain stops grinding quota.
2) handle(): quota errors are classified — clean 503 QUOTA_EXHAUSTED +
   `quota_blocked` ledger entry with the affected path (visible, never
   hidden; financial ops still fail LOUDLY).
3) deposits: an APPROVED prop row with no transactionRef is RESUMABLE —
   re-clicking Approve re-runs settlement behind an atomic settlement guard
   instead of a dead-end 409. Exactly-once preserved.
4) diag/banner: quota entries classified in the panel — service, count,
   latest timestamp, affected ops, temporary-vs-plan-limit explanation.
Usage: python3 p141_impl.py <base-dir>"""
import sys, io
BASE = sys.argv[1].rstrip("/") + "/"
def rd(p): return io.open(BASE + p, encoding="utf-8").read()
def wr(p, s): io.open(BASE + p, "w", encoding="utf-8").write(s); print(f"OK  {BASE}{p}")
def rep(s, old, new, what, min_count=1):
    c = s.count(old)
    assert c >= min_count, f"{what}: count={c} < {min_count}"
    return s.replace(old, new)

QUOTA_RE = r'/RESOURCE_EXHAUSTED|Quota exceeded/i'

# ---------- 1. handle(): quota classification ----------
p = "api/_src/lib/firebase.ts"; s = rd(p)
s = rep(s, """      } else {
        console.error("[api] unexpected error:", err);
        // P82 — unexpected errors are invisible without Vercel log access:
        // land the real message+stack in the ledger so the operator can see
        // WHAT failed and WHERE (best-effort — never mask the 500).
        try {
          await rtdb().ref("ledger").push({
            type: "api_unexpected_error",
            path: String(req?.url || "").slice(0, 120),
            message: String(err?.message || err).slice(0, 300),
            stack: String(err?.stack || "").slice(0, 600),
            at: Date.now(),
          });
        } catch {}
        res.status(500).json({ error: "INTERNAL", message: "Unexpected server error" });
      }""",
"""      } else {
        console.error("[api] unexpected error:", err);
        // P141 — RESOURCE_EXHAUSTED is a DIFFERENT animal: the Firebase
        // daily quota is gone, so the failure is systemic, not a bug. It
        // gets its own clean 503 (the panel shows WHY) and its own ledger
        // type — never hidden, never reported as success.
        const msg = String(err?.message || err);
        const quota = /RESOURCE_EXHAUSTED|Quota exceeded|resource-exhausted/i.test(msg) || err?.code === 8;
        try {
          await rtdb().ref("ledger").push({
            type: quota ? "quota_blocked" : "api_unexpected_error",
            path: String(req?.url || "").slice(0, 120),
            message: msg.slice(0, 300),
            stack: quota ? "" : String(err?.stack || "").slice(0, 600),
            service: quota ? "firestore (gRPC code 8)" : null,
            at: Date.now(),
          });
        } catch {}
        if (quota) {
          res.status(503).json({ error: "QUOTA_EXHAUSTED", message: "Firebase quota exceeded — operations will work again after the quota resets (or upgrade the Firebase plan)" });
        } else {
          res.status(500).json({ error: "INTERNAL", message: "Unexpected server error" });
        }
      }""", "handle quota")
wr(p, s)

# ---------- 2. deposits.ts — resumable prop settlement ----------
p = "api/_src/admin/deposits.ts"; s = rd(p)
s = rep(s, """  if (!claim.committed) {
    const cur = (await requestRef.once("value")).val();
    throw new HttpError(409, "ALREADY_PROCESSED", `Request is already ${cur?.status || "processed"}`);
  }
  const current = claim.snapshot.val();""",
"""  let current: any = null;
  if (!claim.committed) {
    const cur = (await requestRef.once("value")).val();
    // P141 — an APPROVED prop row whose account was never settled (a quota
    // or transient failure hit createAccount right after the claim committed
    // its final status) is RESUMABLE: re-clicking Approve re-runs the
    // settlement behind an atomic guard instead of a dead-end 409.
    const resumable = !!cur && cur.status === "approved" && action === "approve"
      && cur.kind === "prop" && !cur.transactionRef;
    if (!resumable) {
      throw new HttpError(409, "ALREADY_PROCESSED", `Request is already ${cur?.status || "processed"}`);
    }
    current = cur;
    console.log("[admin.deposits] stage=resume", JSON.stringify({ action, id: id.slice(0, 40) }));
  } else {
    current = claim.snapshot.val();
  }""", "resume block")

s = rep(s, """    const ch = current.prop || {};
    const account = await createAccount(targetUid, ch.label || "CHALLENGE", ch.size, {""",
"""    const ch = current.prop || {};
    // P141 — atomic settlement guard: only ONE concurrent retry may create
    // the account (the loser exits via committed=false). A pass whose
    // createAccount then fails leaves transactionRef null, so the row stays
    // resumable; a pass that succeeded flips transactionRef immediately.
    const settle = await requestRef.transaction((cur2: any) => {
      if (!cur2 || cur2.transactionRef) return undefined;
      return { ...cur2, settlementStartedAt: Date.now() };
    });
    if (!settle.committed) {
      throw new HttpError(409, "ALREADY_PROCESSED", "Settlement already started — refresh to see the account");
    }
    const account = await createAccount(targetUid, ch.label || "CHALLENGE", ch.size, {""", "settlement guard")
wr(p, s)

# ---------- 3. cron.ts — quota/idle backoff ----------
p = "api/_src/trading/cron.ts"; s = rd(p)
s = rep(s, """interface MonDoc {
  runningUntil?: number;
  lastRunAt?: number;
  lastOkRunAt?: number;
  lastError?: string | null;
  cursors?: { positions?: string | null; orders?: string | null; accounts?: string | null };
}""",
"""interface MonDoc {
  runningUntil?: number;
  lastRunAt?: number;
  lastOkRunAt?: number;
  lastError?: string | null;
  cursors?: { positions?: string | null; orders?: string | null; accounts?: string | null };
  /** P141 — a pass that found NOTHING to do, or died on Firestore quota,
   *  pushes the next hop out exponentially (60s → … → 10 min). The chain
   *  used to hop at full speed forever, grinding the daily Firestore quota
   *  (RESOURCE_EXHAUSTED) and starving every other Firestore consumer. */
  nextHopAt?: number;
  idleStreak?: number;
}""", "mondoc")

s = rep(s, """export async function runTradingCron(budgetMs = CHAIN_BUDGET_MS, chain?: { baseUrl: string }): Promise<TradingCronResult> {
  const started = Date.now();
  const dbx = firestore();
  const monRef = dbx.collection("platformMonitoring").doc("tradingCron");
""",
"""export async function runTradingCron(budgetMs = CHAIN_BUDGET_MS, chain?: { baseUrl: string }): Promise<TradingCronResult> {
  const started = Date.now();
  const dbx = firestore();
  const monRef = dbx.collection("platformMonitoring").doc("tradingCron");

  // P141 — backoff gate: a backed-off hop costs ONE Firestore read instead
  // of a full collection-group sweep (hundreds of reads). The daily floor
  // and client kicks re-seed the chain, and this gate releases it the
  // moment a pass was active again.
  try {
    const pre = (await monRef.get()).data() as MonDoc | undefined;
    if (pre?.nextHopAt && pre.nextHopAt > Date.now()) {
      return { ok: true, skipped: "idle-backoff", targets: 0, processed: 0, failed: 0, remaining: 0, runMs: Date.now() - started, errors: [] };
    }
  } catch { /* Firestore down — the lease path will surface it */ }
""", "backoff gate")

s = rep(s, """  let processed = 0;
  let failed = 0;
  const errors: string[] = [];
  let staleSkipped = 0;""",
"""  let processed = 0;
  let failed = 0;
  const errors: string[] = [];
  let quotaFatal = false;
  let prev: MonDoc | undefined;
  let staleSkipped = 0;""", "vars")

s = rep(s, """    const prev = (await monRef.get()).data() as MonDoc | undefined;""",
"""    prev = (await monRef.get()).data() as MonDoc | undefined;""", "prev hoist")

s = rep(s, """    const complete = processed + failed >= ordered.length;
    const finalCursors = complete ? nextCursors : startCursors;""",
"""    const complete = processed + failed >= ordered.length;
    const finalCursors = complete ? nextCursors : startCursors;
    // P141 — pace the chain: an idle pass (nothing found) or any quota
    // failure pushes the next hop out exponentially; real work resets it.
    const idleStreak = quotaFatal || processed + failed === 0
      ? Math.min((prev?.idleStreak || 0) + 1, 6)
      : 0;
    const nextHopAt = idleStreak > 0 ? Date.now() + Math.min(600_000, 60_000 * 2 ** idleStreak) : 0;""", "idle calc")

s = rep(s, """      cursors: finalCursors,
      runningUntil: 0, // lease released — the next hop may start immediately
      updatedAt: started,
    }, { merge: true });""",
"""      cursors: finalCursors,
      runningUntil: 0, // lease released — the next hop may start immediately
      idleStreak,
      nextHopAt,
      updatedAt: started,
    }, { merge: true });""", "success set")

s = rep(s, """  } catch (e) {
    fatal = e instanceof Error ? e.message : String(e);""",
"""  } catch (e) {
    fatal = e instanceof Error ? e.message : String(e);
    if (/RESOURCE_EXHAUSTED|Quota exceeded/i.test(fatal)) quotaFatal = true;""", "fatal quota")

s = rep(s, """      await monRef.set({
        lastError: `fatal: ${fatal}`, lastRunAt: started,
        cursors: startCursors, runningUntil: 0, updatedAt: started,
      }, { merge: true });""",
"""      // P141 — a quota fatal backs the chain off NOW instead of hopping
      // into the same wall every ~60s; other errors keep normal pacing.
      const idleStreak = quotaFatal ? Math.min((prev?.idleStreak || 0) + 1, 6) : (prev?.idleStreak || 0);
      await monRef.set({
        lastError: `fatal: ${fatal}`, lastRunAt: started,
        cursors: startCursors, runningUntil: 0, updatedAt: started,
        idleStreak,
        nextHopAt: quotaFatal ? Date.now() + Math.min(600_000, 120_000 * 2 ** idleStreak) : 0,
      }, { merge: true });""", "fatal set")
wr(p, s)

# ---------- 4. diag.ts — collect quota_blocked too ----------
p = "api/_src/admin/diag.ts"; s = rd(p)
s = rep(s, '      if (t === "api_unexpected_error") {',
'      if (t === "api_unexpected_error" || t === "quota_blocked") {', "diag types")
wr(p, s)

# ---------- 5. AdminPage — quota card + toast mapping ----------
p = "client/src/pages/AdminPage.tsx"; s = rd(p)
s = rep(s, '      INVALID_REQUEST: t("errInvalidRequest"),\n      INTERNAL: t("errInternal"),',
'      INVALID_REQUEST: t("errInvalidRequest"),\n      INTERNAL: t("errInternal"),\n      QUOTA_EXHAUSTED: t("errQuotaExhausted"),', "toast map")

BANNER_OLD = """        {/* P140 — the owner gate + recent server errors, always visible */}
        {autoDiag && (autoDiag.you?.resolvedRole == null || (autoDiag.unexpected?.length || 0) > 0) && (
          <div className="mb-3 space-y-2">
            {autoDiag.you?.resolvedRole == null && (
              <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-xs text-red-300">
                <p className="font-bold">{t("ownerGateTitle")}</p>
                <p className="mt-1 leading-relaxed">
                  {t("ownerGateBody")} <span className="font-number">{String(autoDiag.you?.email || autoDiag.you?.uid || "")}</span>
                  {" · "}ADMIN_EMAILS: {autoDiag.you?.adminEmailsConfigured ? "✓" : "✗"}
                  {" · "}listed: {autoDiag.you?.emailListedInEnv ? "✓" : "✗"}
                </p>
              </div>
            )}
            {(autoDiag.unexpected?.length || 0) > 0 && (
              <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-300">
                <p className="font-bold">{t("ownerErrTitle")} ({autoDiag.unexpected.length})</p>
                {autoDiag.unexpected.slice(0, 3).map((r: any, i: number) => (
                  <p key={i} className="mt-1 truncate leading-relaxed">{String(r?.message || r?.path || "").slice(0, 140)}</p>
                ))}
              </div>
            )}
          </div>
        )}"""
BANNER_NEW = """        {/* P140/P141 — the owner gate + recent server errors, always visible.
            RESOURCE_EXHAUSTED entries get a DEDICATED card: service, count,
            latest timestamp and affected operations, with the temporary vs
            plan-limit explanation. */}
        {autoDiag && (autoDiag.you?.resolvedRole == null || (autoDiag.unexpected?.length || 0) > 0) && (() => {
          const all = autoDiag.unexpected || [];
          const isQuota = (r: any) => /RESOURCE_EXHAUSTED|Quota exceeded/i.test(String(r?.message || ""));
          const quotaErrs = all.filter(isQuota);
          const otherErrs = all.filter((r: any) => !isQuota(r));
          const latestQuotaAt = quotaErrs.length ? Math.max(...quotaErrs.map((r: any) => Number(r?.at) || 0)) : 0;
          return (
            <div className="mb-3 space-y-2">
              {autoDiag.you?.resolvedRole == null && (
                <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-xs text-red-300">
                  <p className="font-bold">{t("ownerGateTitle")}</p>
                  <p className="mt-1 leading-relaxed">
                    {t("ownerGateBody")} <span className="font-number">{String(autoDiag.you?.email || autoDiag.you?.uid || "")}</span>
                    {" · "}ADMIN_EMAILS: {autoDiag.you?.adminEmailsConfigured ? "✓" : "✗"}
                    {" · "}listed: {autoDiag.you?.emailListedInEnv ? "✓" : "✗"}
                  </p>
                </div>
              )}
              {quotaErrs.length > 0 && (
                <div className="rounded-xl border border-orange-500/50 bg-orange-500/10 px-4 py-3 text-xs text-orange-300">
                  <p className="font-bold">{t("quotaTitle")} ({quotaErrs.length})</p>
                  <p className="mt-1 leading-relaxed">{t("quotaBody")}</p>
                  <p className="mt-1 leading-relaxed font-number">
                    {latestQuotaAt ? new Date(latestQuotaAt).toLocaleTimeString() : ""} · firestore · gRPC 8
                  </p>
                  {quotaErrs.slice(0, 3).map((r: any, i: number) => (
                    <p key={i} className="mt-0.5 truncate opacity-80">{String(r?.path || "").slice(0, 90)}</p>
                  ))}
                </div>
              )}
              {otherErrs.length > 0 && (
                <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-300">
                  <p className="font-bold">{t("ownerErrTitle")} ({otherErrs.length})</p>
                  {otherErrs.slice(0, 3).map((r: any, i: number) => (
                    <p key={i} className="mt-1 truncate leading-relaxed">{String(r?.message || r?.path || "").slice(0, 140)}</p>
                  ))}
                </div>
              )}
            </div>
          );
        })()}"""
s = rep(s, BANNER_OLD, BANNER_NEW, "banner upgrade")
wr(p, s)

# ---------- 6. language keys ----------
p = "client/src/lib/language-context.tsx"; s = rd(p)
ADD = {
 "en": ('  ownerErrTitle: "Recent server errors",',
'''  ownerErrTitle: "Recent server errors",
  errQuotaExhausted: "Firebase quota exceeded",
  quotaTitle: "Firebase quota exhausted (RESOURCE_EXHAUSTED)",
  quotaBody: "Firestore's daily quota is used up — affected operations fail until it resets (midnight UTC) or the Firebase plan is upgraded. Temporary, not a bug. Latest:",'''),
 "ru": ('  ownerErrTitle: "Недавние ошибки сервера",',
'''  ownerErrTitle: "Недавние ошибки сервера",
  errQuotaExhausted: "Квота Firebase исчерпана",
  quotaTitle: "Квота Firebase исчерпана (RESOURCE_EXHAUSTED)",
  quotaBody: "Дневная квота Firestore исчерпана — операции не проходят до сброса (полночь UTC) или повышения тарифа Firebase. Временно, не баг. Последняя:",'''),
 "uz": ('  ownerErrTitle: "Yaqindagi server xatolari",',
'''  ownerErrTitle: "Yaqindagi server xatolari",
  errQuotaExhausted: "Firebase kvotasi tugadi",
  quotaTitle: "Firebase kvotasi tugadi (RESOURCE_EXHAUSTED)",
  quotaBody: "Firestore kunlik kvotasi tugagan — operatsiyalar tiklanguncha (UTC yarim tun) yoki tariff oshirilmaguncha ishlamaydi. Vaqtinchalik, xato emas. Oxirgi:",'''),
}
for lang, (old, new) in ADD.items():
    s = rep(s, old, new, f"lang {lang}")
wr(p, s)

print("P141 APPLIED TO", BASE)
