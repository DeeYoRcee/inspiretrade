/**
 * PHASE 64 — reliable server-side position monitoring (24/7 chain model).
 *
 * Vercel Hobby cannot schedule sub-daily crons, so this cron runs as a
 * SELF-CONTINUING CHAIN of bounded invocations:
 *   1. `runTradingCron` acquires a LEASE on platformMonitoring/tradingCron
 *      (Firestore transaction — concurrent invocations never overlap);
 *   2. it sweeps every trading account that needs evaluation — open positions,
 *      pending orders and active challenge accounts — with a PERSISTED CURSOR
 *      so an interrupted or budget-exhausted pass resumes exactly where it
 *      stopped (re-running a partially processed page is safe: store.evaluate
 *      is idempotent);
 *   3. it writes full diagnostics (lastRunAt, processed/failed/remaining,
 *      cursors, lastError, provider-health counters) into the monitoring doc;
 *   4. it re-invokes ITSELF (authenticated self-fetch) so the chain continues
 *      indefinitely — no browser, no client heartbeat, no external scheduler.
 * A dropped hop is re-seeded by the daily alerts-cron floor AND by any
 * authenticated `evaluate` request (kickCronChainIfStale — e.g. the client
 * heartbeat of an online user). Financial execution itself is ALWAYS the
 * shared transactional engine (store.evaluate → applyEvaluationTx) — the
 * chain is only the scheduler.
 */
import { firestore, indexReadyError } from "../lib/firebase";
import { writeAdminAlert } from "../lib/platform";
import * as store from "./store";
import { getQuotes } from "./prices";
import { sltpTriggered, type WatchSpec, type Quote } from "../../../shared/trading-engine";

export interface TradingCronResult {
  ok: boolean;
  targets: number;
  processed: number;
  failed: number;
  remaining: number;
  runMs: number;
  errors: string[];
  /** P246 — captured open-position triggers for the in-process watch tail */
  watch?: { groups: { uid: string; aid: string; specs: WatchSpec[] }[]; symbols: string[] };
  /** PHASE 64 — set when the lease said another pass is already running */
  skipped?: string;
}

/** Work budget per invocation — trading.js runs with maxDuration 60. */
export const CHAIN_BUDGET_MS = 45_000;
/** Lease window — a hung run blocks the chain for at most this long. */
export const LEASE_MS = 90_000;
/** A chain hop is kicked when the monitoring doc has not advanced this long. */
export const KICK_STALE_MS = 90_000;
/** Page sizes for the resumable collection-group sweeps. */
const PAGE_POSITIONS = 300;
const PAGE_ORDERS = 300;
const PAGE_ACCOUNTS = 400;

/** P222 (owner PART 2) — the hop TRANSPORT must survive edge protection.
 *
 * Vercel's Attack Challenge Mode (and any WAF challenge) cannot be satisfied
 * by an automation fetch — there is no browser to run the challenge JS — so
 * a challenged self-fetch kills the 24/7 chain and SL/TP monitoring degrades
 * to client sessions only (the owner's delayed-close report). Two hardening
 * measures:
 *  1. when a Protection Bypass secret is configured (Vercel → Settings →
 *     Deployment Protection → "Protection Bypass for Automation"), the
 *     documented `x-vercel-protection-bypass` header exempts this
 *     server-to-server call. Vercel injects the secret automatically as the
 *     SYSTEM variable VERCEL_AUTOMATION_BYPASS_SECRET; a custom
 *     VERCEL_PROTECTION_BYPASS env is honoured as a fallback. The value is
 *     never logged or echoed.
 *  2. a non-OK hop is no longer SILENT — a throttled admin alert surfaces the
 *     transport block so a dead chain is visible instead of invisible. */
let lastHopAlertAt = 0;
async function fireChainHop(baseUrl: string, secret: string | undefined): Promise<boolean> {
  // P225 — an UNCONFIGURED CRON_SECRET used to kill every kick SILENTLY
  // (the alert below only fired on non-OK HTTP responses), so the chain
  // could never restart and the dead state was invisible for 15+ days.
  // Surface it loudly instead.
  if (!secret) {
    const now = Date.now();
    if (now - lastHopAlertAt > 6 * 60 * 60_000) {
      lastHopAlertAt = now;
      void writeAdminAlert({
        type: "engine_error", severity: "critical",
        text: "Trading cron chain CANNOT restart: CRON_SECRET is not configured in the production environment — every chain hop and the cron-evaluate guard hard-fail. Set CRON_SECRET (Vercel → Settings → Environment Variables → Production) and redeploy; any online dashboard then re-seeds the chain automatically.",
        details: { status: 0, reason: "CRON_SECRET_NOT_CONFIGURED" },
      }, "chain_hop_blocked", 6 * 60 * 60_000);
    }
    return false;
  }
  try {
    const headers: Record<string, string> = {
      authorization: `Bearer ${secret}`,
      "content-type": "application/json",
    };
    // P223 — Vercel injects the automation bypass secret as the SYSTEM
    // variable VERCEL_AUTOMATION_BYPASS_SECRET the moment "Protection Bypass
    // for Automation" is enabled (P222 read only a CUSTOM env name, so the
    // header was never sent and the chain stayed dead for 15 days — see the
    // production ageSec evidence). Prefer the system variable, keep the
    // custom name as a fallback; never log the value.
    const bypass = String(process.env.VERCEL_AUTOMATION_BYPASS_SECRET || process.env.VERCEL_PROTECTION_BYPASS || "");
    if (bypass) headers["x-vercel-protection-bypass"] = bypass;
    // P229 — record the DISPATCH the moment the request is issued, BEFORE
    // awaiting the response: a dispatch whose parent freezes mid-flight
    // (see the continuation below) would otherwise be completely invisible
    // — dispatch recorded + ageSec not resetting = delivery failure.
    const fetching = fetch(`${baseUrl}/api/trading?action=cron-evaluate`, {
      method: "POST",
      headers,
      body: JSON.stringify({}),
    }).catch(() => null);
    try {
      const dbd = firestore();
      await dbd.collection("platformMonitoring").doc("tradingCron").set({
        lastHopAt: Date.now(), lastHopDispatched: true,
      }, { merge: true });
    } catch { /* diagnostics only */ }
    const res = await fetching;
    if (!res || !res.ok) {
      const now = Date.now();
      if (now - lastHopAlertAt > 6 * 60 * 60_000) {
        lastHopAlertAt = now;
        void writeAdminAlert({
          type: "engine_error", severity: "warning",
          text: `Trading cron chain hop BLOCKED (HTTP ${res ? res.status : "network"}) — the 24/7 SL/TP sweep degrades to client sessions. If Vercel Attack Challenge Mode is on, enable Deployment Protection → "Protection Bypass for Automation" (the VERCEL_AUTOMATION_BYPASS_SECRET system variable is then injected automatically) or exempt /api/trading in the WAF.`,
          details: { status: res ? res.status : 0 },
        }, "chain_hop_blocked", 6 * 60 * 60_000);
      }
    }
    // keep the lambda alive until the request actually leaves the runtime
    await new Promise((r) => setTimeout(r, 400));
    const ok = !!res && res.ok;
    // P227 — record EVERY hop's TRANSPORT outcome on the monitoring doc so an
    // outside observer can always separate "hop request failed" from "the
    // pass itself failed/skipped": the pass truth lives in lastOkRunAt /
    // processed / failed, the kick transport in lastKickOk / lastKickError.
    // Secret values are never written or logged.
    try {
      const dbx = firestore();
      await dbx.collection("platformMonitoring").doc("tradingCron").set({
        lastHopAt: Date.now(),
        lastHopOk: ok,
        lastHopError: ok ? null : (res ? `HTTP ${res.status}` : "network-error"),
      }, { merge: true });
    } catch { /* diagnostics only */ }
    return ok;
  } catch {
    return false;
  }
}

/** PHASE 64 §3 — kick the chain when it has gone quiet. Called from the
 *  authenticated `evaluate` route (client heartbeat / any mutation): the
 *  browser is a SEED, never the authority. Module-throttled so concurrent
 *  user requests do not stampede the monitoring doc. */
let lastKickCheck = 0;
export async function kickCronChainIfStale(baseUrl: string): Promise<void> {
  const now = Date.now();
  if (now - lastKickCheck < 30_000) return;
  lastKickCheck = now;
  try {
    const dbx = firestore();
    const monRef = dbx.collection("platformMonitoring").doc("tradingCron");
    const cur = (await monRef.get()).data() as
      { runningUntil?: number; lastRunAt?: number } | undefined;
    if (cur?.runningUntil && cur.runningUntil > now) return; // chain alive
    if (cur?.lastRunAt && now - cur.lastRunAt < KICK_STALE_MS) return;
    // P225 — record WHY a kick failed (secret missing vs HTTP status) in the
    // monitoring doc so the public platform-status probe can show a dead
    // chain's cause instead of a bare age. One merge per throttled kick only.
    const secret = process.env.CRON_SECRET;
    const ok = await fireChainHop(baseUrl, secret);
    void monRef.set({
      lastKickAt: now,
      lastKickOk: ok,
      lastKickError: ok ? null : (secret ? `hop HTTP non-OK/network` : "CRON_SECRET_NOT_CONFIGURED"),
    }, { merge: true }).catch(() => { /* diagnostics only */ });
  } catch { /* diagnostics only — never break the trading request */ }
}

interface MonDoc {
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
  /** P239 — last time the ALL-ACCOUNTS page ran (10-min stagger gate). The
   *  minute cron multiplied the prio-1 sweep (PAGE_ACCOUNTS=400) by 1440
   *  passes/day and ground through the daily free Firestore quota overnight
   *  (the exact P111 failure mode: monitoring + every other Firestore
   *  consumer starved until the midnight-PT reset). SL/TP correctness only
   *  needs the positions/orders sweep every pass; the all-accounts sweep
   *  (challenge breaches, day-level checks) moves at risk granularity. */
  lastAccountsSweepAt?: number;
}

export async function runTradingCron(budgetMs = CHAIN_BUDGET_MS): Promise<TradingCronResult> {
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

  // ---- §3 lease: exactly one evaluation pass platform-wide -----------------
  const leased = await dbx.runTransaction(async (tx: any) => {
    const cur = (await tx.get(monRef)).data() as MonDoc | undefined;
    if (cur?.runningUntil && cur.runningUntil > started) return false;
    tx.set(monRef, { runningUntil: started + LEASE_MS, leaseAt: started }, { merge: true });
    return true;
  });
  if (!leased) {
    // another pass holds the lease — it will continue the chain itself
    return { ok: true, skipped: "busy", targets: 0, processed: 0, failed: 0, remaining: 0, runMs: Date.now() - started, errors: [] };
  }

  let processed = 0;
  let failed = 0;
  // P246 — this pass's captured SL/TP triggers (open positions only)
  const watchCapture: WatchSpec[] = [];
  const errors: string[] = [];
  let quotaFatal = false;
  let prev: MonDoc | undefined;
  let staleSkipped = 0;
  let delayedExec = 0;
  const lagSamples: number[] = [];
  let fatal: string | null = null;
  const ordered: { uid: string; aid: string; prio: number }[] = [];
  // cursor state: where THIS pass starts vs where the NEXT pass continues
  let startCursors: NonNullable<MonDoc["cursors"]> = { positions: null, orders: null, accounts: null };
  let nextCursors: NonNullable<MonDoc["cursors"]> = { ...startCursors };

  try {
    prev = (await monRef.get()).data() as MonDoc | undefined;
    startCursors = {
      positions: prev?.cursors?.positions ?? null,
      orders: prev?.cursors?.orders ?? null,
      accounts: prev?.cursors?.accounts ?? null,
    };
    nextCursors = { ...startCursors };

    const targets = new Map<string, { uid: string; aid: string; prio: number }>();
    const addTargets = (snap: any, prio: number) => {
      for (const d of snap.docs) {
        const accRef = d.ref.parent.parent; // users/{uid}/accounts/{aid}
        if (!accRef) continue;
        const uid = accRef.parent.parent?.id ?? "";
        const aid = accRef.id;
        if (!uid || !aid) continue;
        const key = `${uid}:${aid}`;
        const p = targets.get(key);
        if (!p || p.prio > prio) targets.set(key, { uid, aid, prio });
      }
    };
    // NOTE: a where("status","==",…) filter on a collectionGroup needs a
    // Firestore composite index the project does not have — plain enumeration
    // + in-memory filtering keeps this filter-free.
    // P98.6: orderBy(documentId()) on a collectionGroup does NOT use the
    // automatic index — Firestore needs a manual __name__ COLLECTION_GROUP
    // exemption per collection (positions/orders/accounts — now in
    // firestore.indexes.json). Until it exists, the failure is a clean,
    // actionable 503-style message, not a raw FAILED_PRECONDITION.
    const { FieldPath } = await import("firebase-admin/firestore");
    const page = async (col: "positions" | "orders" | "accounts", limit: number) => {
      let q: any = dbx.collectionGroup(col).orderBy(FieldPath.documentId()).limit(limit);
      if (startCursors[col]) q = q.startAfter(dbx.doc(startCursors[col]!));
      const snap = await q.get().catch((e: any) => {
        throw indexReadyError(e);
      });
      if (snap.empty) { nextCursors[col] = null; return; }
      addTargets(snap, 0);
      // P246 — capture open-position SL/TP triggers from the SAME snapshot
      // (no extra reads) so the watch tail can pre-detect crossings.
      if (col === "positions") {
        for (const d of snap.docs) {
          const sl = Number(d.get("sl")), tp = Number(d.get("tp"));
          if (!(sl > 0) && !(tp > 0)) continue;
          const accRef = d.ref.parent.parent;
          if (!accRef) continue;
          const uid = accRef.parent.parent?.id ?? "";
          if (!uid) continue;
          watchCapture.push({ uid, aid: accRef.id, symbol: String(d.get("symbol") || ""), side: String(d.get("side") || "buy"), sl: sl > 0 ? sl : null, tp: tp > 0 ? tp : null });
        }
      }
      // a full page means more documents may exist → continue there next pass
      nextCursors[col] = snap.docs.length === limit ? snap.docs[snap.docs.length - 1].ref.path : null;
      return snap;
    };

    const accountsFilter = (snap: any | undefined) => {
      for (const d of snap?.docs ?? []) {
        if ((d.get("status") || "active") !== "active") continue;
        const accRef = d.ref.parent.parent;
        if (!accRef) continue;
        const uid = accRef.parent.parent?.id ?? "";
        if (!uid) continue;
        const key = `${uid}:${accRef.id}`;
        if (!targets.has(key)) targets.set(key, { uid, aid: accRef.id, prio: 1 });
      }
    };

    // priority 0: accounts with real exposure (positions/orders pages —
    // swept EVERY pass: SL/TP and risk-breach closes depend on them).
    // P239 — the all-accounts page runs on a 10-MINUTE STAGGER (quota guard
    // above); a mid-sweep cursor resumes immediately so a sweep always
    // finishes before the rest starts.
    const accountsDue = !!startCursors.accounts ||
      (prev?.lastAccountsSweepAt || 0) <= Date.now() - 600_000;
    let accountsSwept = false;
    if (!startCursors.accounts) {
      const p1 = await page("positions", PAGE_POSITIONS);
      const o1 = await page("orders", PAGE_ORDERS);
      const accountsReady = !nextCursors.positions && !nextCursors.orders;
      if (accountsReady && accountsDue) {
        accountsFilter(await page("accounts", PAGE_ACCOUNTS));
        accountsSwept = true;
      }
      void p1; void o1;
    } else if (accountsDue) {
      // mid-accounts: resume the accounts sweep (positions/orders were swept)
      accountsFilter(await page("accounts", PAGE_ACCOUNTS));
      accountsSwept = true;
    }

    ordered.push(...[...targets.values()].sort((a, b) => a.prio - b.prio));
    for (const t of ordered) {
      if (Date.now() - started > budgetMs) break;
      try {
        const r = await store.evaluate(t.uid, t.aid) as { diag?: { skipped?: number; delayed?: number; lagSamples?: number[] } };
        processed++;
        staleSkipped += r?.diag?.skipped ?? 0;
        delayedExec += r?.diag?.delayed ?? 0;
        if (r?.diag?.lagSamples?.length) lagSamples.push(...r.diag.lagSamples);
      } catch (e) {
        failed++;
        const msg = e instanceof Error ? e.message : String(e);
        if (errors.length < 5) errors.push(`${t.aid}: ${msg}`);
        // P111.2 — quota exhausted: every further read/write fails too. Abort
        // the whole pass immediately instead of grinding the budget in a
        // guaranteed-failing loop (the retry storm is what turned cron runs
        // into 300s timeouts and consumed the daily free quota). The outer
        // catch releases the lease and records the fatal.
        if (/RESOURCE_EXHAUSTED|Quota exceeded/i.test(msg)) {
          quotaFatal = true;
          throw new Error(`firestore quota exhausted — trading sweep aborted (${t.aid})`);
        }
      }
    }
    // advance cursors ONLY when this pass fully consumed its target set —
    // a budget-exhausted pass persists its START cursors, so the next pass
    // re-sweeps the same window (evaluate is idempotent; nothing is skipped)
    const complete = processed + failed >= ordered.length;
    const finalCursors = complete ? nextCursors : startCursors;
    // P141 — pace the chain: an idle pass (nothing found) or any quota
    // failure pushes the next hop out exponentially; real work resets it.
    const idleStreak = quotaFatal || processed + failed === 0
      ? Math.min((prev?.idleStreak || 0) + 1, 6)
      : 0;
    const nextHopAt = idleStreak > 0 ? Date.now() + Math.min(600_000, 60_000 * 2 ** idleStreak) : 0;

    // ---- §12 monitoring — full diagnostics, released lease ----------------
    const prevRun = prev?.lastRunAt || 0;
    const runMs = Date.now() - started;
    const remaining = Math.max(0, ordered.length - processed - failed);
    await monRef.set({
      lastRunAt: started,
      ...(failed === 0 ? { lastOkRunAt: started } : {}),
      lastError: errors.length ? errors.slice(0, 3).join(" | ") : null,
      runMs, processed, failed, remaining,
      staleSkipped, delayedExec,
      // P222 — trigger-to-settlement visibility: mean/max detection lag of
      // this pass's automated closes (ms past the last trusted quote)
      lagMeanMs: lagSamples.length ? Math.round(lagSamples.reduce((a, b) => a + b, 0) / lagSamples.length) : null,
      lagMaxMs: lagSamples.length ? Math.max(...lagSamples) : null,
      lagCount: lagSamples.length,
      cursors: finalCursors,
      lastAccountsSweepAt: accountsSwept ? started : (prev?.lastAccountsSweepAt ?? 0),
      runningUntil: 0, // lease released — the next hop may start immediately
      idleStreak,
      nextHopAt,
      updatedAt: started,
    }, { merge: true });
    if (prevRun && started - prevRun > 15 * 60_000) {
      void writeAdminAlert({
        type: "engine_error", severity: "warning",
        text: `Trading cron gap detected: previous evaluation ran ${Math.round((started - prevRun) / 60000)} min late`,
        details: { processed, failed },
      }, "cron_gap", 60 * 60_000);
    }
  } catch (e) {
    fatal = e instanceof Error ? e.message : String(e);
    if (/RESOURCE_EXHAUSTED|Quota exceeded/i.test(fatal)) quotaFatal = true;
    // monitoring MUST reflect a failed cycle (§12) — release the lease too
    try {
      // P141 — a quota fatal backs the chain off NOW instead of hopping
      // into the same wall every ~60s; other errors keep normal pacing.
      const idleStreak = quotaFatal ? Math.min((prev?.idleStreak || 0) + 1, 6) : (prev?.idleStreak || 0);
      await monRef.set({
        lastError: `fatal: ${fatal}`, lastRunAt: started,
        cursors: startCursors, runningUntil: 0, updatedAt: started,
        idleStreak,
        nextHopAt: quotaFatal ? Date.now() + Math.min(600_000, 120_000 * 2 ** idleStreak) : 0,
      }, { merge: true });
    } catch { /* Firestore itself unreachable — nothing more to do here */ }
  }

  // ---- §3 chain continuation: re-invoke ourselves after the release --------
  // PHASE 67 — the spot recorder rides this chain: one gold-api sample per
  // hop (transaction-throttled to ≥15s per code) keeps the shared spotTicks
  // store accumulating server-side, independent of any open browser. The
  // step is fire-and-forget: its own claim transaction collapses concurrent
  // hops, a failure is diagnosed in diag/spotRecorder and NEVER breaks the
  // trading chain. The fire-and-forget lambda is held alive briefly by the
  // module-level timer inside recorderStep's fetch — a dropped sample is
  // simply retried on the next hop seconds later.
  void import("../lib/spot-recorder").then((m) => m.recorderStep()).catch(() => { /* diagnosed in RTDB */ });
  const runMs = Date.now() - started;
  // P229 — NO HTTP SELF-HOP HERE. Three production-proven failure modes
  // (P227 stack timeout, P229 mid-flight freeze, P229.2 disconnect-cancel)
  // killed every variant of HTTP self-chaining on this platform; the chain
  // is now the in-process runTradingChain runner (see its comment), used by
  // the cron-evaluate route and the daily floor. runTradingCron is strictly
  // ONE pass; nothing in this file re-invokes itself over HTTP any more.
  const watchGroups = new Map<string, { uid: string; aid: string; specs: WatchSpec[] }>();
  for (const w of watchCapture) {
    const k = `${w.uid}:${w.aid}`;
    const g = watchGroups.get(k) || { uid: w.uid, aid: w.aid, specs: [] };
    g.specs.push(w);
    watchGroups.set(k, g);
  }
  const watch = watchGroups.size
    ? { groups: [...watchGroups.values()], symbols: [...new Set(watchCapture.map((w) => w.symbol))] }
    : undefined;
  return { ok: !fatal && failed === 0, targets: ordered.length, processed, failed, remaining: Math.max(0, ordered.length - processed - failed), runMs, errors, watch, skipped: fatal ? `error: ${fatal}` : undefined };
}

/** P229 (owner forensic audit) — THE IN-PROCESS CHAIN RUNNER.
 *
 * Three production-proven failure modes killed every HTTP self-chaining
 * variant of the 24/7 monitoring chain on this platform (maxDuration 60s,
 * serverless):
 *   · P227 — awaiting the hop nested the next full pass inside the caller's
 *     budget; the stack hit 60s and the whole chain unwound every ~60s.
 *   · P229 — a `void` (detached) continuation fetch was abandoned mid-flight
 *     when the invocation completed (kick 12:34:21 → pass 12:34:24 → 200 OK
 *     12:34:25 → then NOTHING: the runtime stops pending I/O at response
 *     time).
 *   · P229.2 — a capped-race hold (2.5s) DID deliver the request (dispatch
 *     recorded), but the child invocation was CANCELED when the parent's
 *     socket closed mid-pass — its monitor write never landed.
 * The only pattern that ever worked is the one the daily floor always used:
 * runTradingCron called IN-PROCESS (its own invocation, alive the whole
 * time). The runner extends that proven pattern from ONE pass to a bounded
 * SEQUENCE of passes inside a single invocation — no HTTP self-hops, no
 * freeze risk, no disconnect cancellation. The loop stops on: the pass
 * budget, the pass count, an idle-backoff gate skip (P141 rest — the next
 * pass would gate anyway), a busy skip (another chain holds the lease), or
 * a pass that found nothing to do (the gate would close next). Each pass
 * still goes through the full gate + lease + exactly-once settlement path;
 * the risk engine, cadence budgets and rules are untouched. */
export async function runTradingChain(budgetMs = 50_000, maxPasses = 4): Promise<{ ok: boolean; passes: number; last: TradingCronResult | null }> {
  const t0 = Date.now();
  let passes = 0;
  let last: TradingCronResult | null = null;
  let ok = true;
  while (passes < maxPasses) {
    const left = budgetMs - (Date.now() - t0);
    if (left < 5_000) break;
    last = await runTradingCron(Math.min(45_000, left));
    passes++;
    ok = ok && last.ok;
    if (last.skipped) break; // idle-backoff gate or busy lease — do not spin
    if (last.processed + last.failed === 0) break; // nothing found — the gate closes next
  }

  // P246 — SL/TP WATCH TAIL (owner latency report). Root cause of the
  // delayed-close feeling: on a quiet platform a pass finds nothing to do,
  // the chain exits, and the next detection waits for the 2-minute cron kick —
  // up to ~2 minutes. The tail keeps monitoring INSIDE the remaining
  // invocation budget (maxDuration 60s): every ~1.5s it fetches fresh quotes
  // for the captured open-position symbols (cached sources — no Firestore
  // reads) and pre-detects SL/TP crossings with a SUPERSET of the engine's
  // conditions; a hit fires one authoritative store.evaluate (the
  // transactional engine alone settles — exactly-once, stale-quote and risk
  // rules all stay intact). Evaluated groups drop off the list; the next
  // cron pass re-captures everything fresh.
  const watch = last?.watch;
  if (watch && watch.groups.length) {
    const deadline = t0 + budgetMs - 3_000;
    let ticks = 0;
    /* P299 (owner, "SL/TPni tezlashtir") — the tail previously stopped after
       12 ticks (~18s) even when the invocation still had budget left, so a
       quiet platform's per-invocation coverage was a fraction of the window
       it already pays for. The tick CAP rises to 26 (~39s) while the SAME
       deadline guard stays authoritative — the loop still exits at
       t0+budget-3s no matter what, and getQuotes is cache-served (upstream
       TTLs 3-5s), so the extra ticks cost only cached reads, not provider
       calls. Detection coverage per invocation roughly doubles. */
    while (Date.now() < deadline && ticks < 26 && watch.groups.length) {
      await new Promise((r) => setTimeout(r, 1_500));
      ticks++;
      const quotes = await getQuotes(watch.symbols).catch(() => ({} as Record<string, Quote>));
      const due = watch.groups.filter((g) => sltpTriggered(g.specs, quotes));
      for (const g of due) {
        try { await store.evaluate(g.uid, g.aid); } catch { /* the next tick or the next pass retries */ }
        watch.groups.splice(watch.groups.indexOf(g), 1);
      }
    }
  }
  return { ok, passes, last };
}
