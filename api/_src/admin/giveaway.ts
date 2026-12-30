/**
 * P258 — CHRISTMAS GIVEAWAY 2026 (server-side core)
 *
 * Reuses the EXISTING architecture: api/_src/lib/firebase guards
 * (requireUser / requireAdmin), Firestore persistence and the existing prop
 * account provisioning path (trading/store.createAccount — the SAME function
 * every purchased challenge and the Level-30 reward uses, so challenge
 * validation / risk logic is never bypassed).
 *
 * Data model (Firestore):
 *   giveaway/main        — config: deadlineMs, tzLabel, closed, drawn,
 *                          approved, granted, entries (aggregate count)
 *   giveawayEntries/{uid}— one entry per authenticated user (created
 *                          server-side only, idempotent)
 *   giveawayDraw/main    — immutable draw record: proposed → approved →
 *                          granted + full audit trail
 *
 * Deadline: single authoritative timestamp (ms). Default = Jan 25 2027
 * 23:59:59 UTC; admins can configure the exact cutoff + timezone label from
 * the admin panel. The client only ever renders the server-provided absolute
 * timestamp — no hardcoded countdown, no refresh reset.
 */
import crypto from "crypto";
import { requireUser, requireAdmin, firestore, rtdb, json, type AuthedUser } from "../lib/firebase";
import { createAccount } from "../trading/store";

export const GIVEAWAY_POOL_USD = 725_000;
/** Exactly 50 winners: 25 × $5K, 10 × $10K, 10 × $25K, 5 × $50K (2-Step). */
export const PRIZE_PLAN: { size: number; count: number; label: string }[] = [
  { size: 5_000, count: 25, label: "$5,000 · 2-Step" },
  { size: 10_000, count: 10, label: "$10,000 · 2-Step" },
  { size: 25_000, count: 10, label: "$25,000 · 2-Step" },
  { size: 50_000, count: 5, label: "$50,000 · 2-Step" },
];
export const WINNER_COUNT = 50;
/** Documented default cutoff: January 25, 2027 23:59:59 UTC. */
export const DEFAULT_DEADLINE_MS = Date.UTC(2027, 0, 25, 23, 59, 59);
export const DEFAULT_TZ_LABEL = "UTC";

const CONFIG_ID = "main";
const DRAW_ID = "main";

function configRef(): any {
  return firestore().collection("giveaway").doc(CONFIG_ID);
}
function drawRef(): any {
  return firestore().collection("giveawayDraw").doc(DRAW_ID);
}
function entriesCol(): any {
  return firestore().collection("giveawayEntries");
}

/* P271 — the free-tier Firestore quota went RESOURCE_EXHAUSTED because the
   giveaway status was read on EVERY page view (gate + landing + retry).
   The status endpoint is now served from MEMORY: config cached 60s per
   instance, the per-user entered flag cached 10 min. Concurrent config
   reads share one request. Expired/unreadable config must fail explicitly;
   default active-event data is not evidence of a successful database read. */
const CFG_TTL_MS = 60_000;
const ENTRY_TTL_MS = 10 * 60_000;
let cfgCache: { at: number; cfg: any } | null = null;
const entryCache = new Map<string, { at: number; entered: boolean; username: string }>();

function defaultConfig(): any {
  return { deadlineMs: DEFAULT_DEADLINE_MS, tzLabel: DEFAULT_TZ_LABEL, closed: false, drawn: false, approved: false, granted: false, entries: 0 };
}

let configRead: Promise<any> | null = null;
async function readConfig(): Promise<any> {
  if (cfgCache && Date.now() - cfgCache.at < CFG_TTL_MS) return cfgCache.cfg;
  if (configRead) return configRead;
  configRead = loadConfig();
  try { return await configRead; } finally { configRead = null; }
}

async function loadConfig(): Promise<any> {
  try {
    const snap = await configRef().get();
    /* P293 FIX — production bug: the stored giveaway/main doc had NO deadlineMs
       field (the first entry transaction created it via merge with only
       entries+updatedAt), so every client received deadlineMs:null → JSON NaN
       → the countdown froze at 00:00:00:00 and every days-left/counter surface
       went dead. The DEFAULTS are now merged under the stored doc and the
       deadline is coerced to a finite value, healing the config in memory on
       every read (and the doc itself is healed on the next entry write). */
    const stored = snap.exists ? snap.data() : null;
    const cfg = { ...defaultConfig(), ...(stored || {}) };
    const ms = Number(cfg.deadlineMs);
    if (!Number.isFinite(ms) || ms <= 0) cfg.deadlineMs = DEFAULT_DEADLINE_MS;
    cfg.entries = Number(cfg.entries) || 0;
    cfg.closed = cfg.closed === true;
    cfg.drawn = cfg.drawn === true;
    cfgCache = { at: Date.now(), cfg };
    return cfg;
  } catch (e: any) {
    console.error("[giveaway] config read failed:", e?.code || e?.message);
    throw e;
  }
}

/* ────────────────────────── public status (GET) ────────────────────────── */
export async function giveawayStatus(req: any, res: any) {
  try {
    const cfg = await readConfig();
    const now = Date.now();
    const ended = now >= Number(cfg.deadlineMs);
    // the entered flag rides the OPTIONAL bearer token (signed-out visitors
    // still get the countdown for the Instagram landing)
    let entered: boolean | null = null;
    let username: string | null = null;
    const header: string = req.headers?.authorization || "";
    if (header.startsWith("Bearer ")) {
      try {
        const u = await requireUser(req);
        const hit = entryCache.get(u.uid);
        if (hit?.entered === true && Date.now() - hit.at < ENTRY_TTL_MS) {
          entered = hit.entered;
          username = hit.username || null;
        } else {
          const e = await entriesCol().doc(u.uid).get();
          entered = e.exists === true;
          username = (entered ? await profileUsername(u.uid) : "") || null;
          entryCache.set(u.uid, { at: Date.now(), entered: entered === true, username: username || "" });
        }
      } catch {
        entered = null;
      }
    }
    return json(res, 200, {
      ok: true,
      event: "Christmas Giveaway 2026",
      poolUsd: GIVEAWAY_POOL_USD,
      winners: WINNER_COUNT,
      distribution: PRIZE_PLAN.map((p) => ({ size: p.size, count: p.count, label: p.label })),
      deadlineMs: Number(cfg.deadlineMs),
      tzLabel: String(cfg.tzLabel || DEFAULT_TZ_LABEL),
      closed: cfg.closed === true || ended,
      drawn: cfg.drawn === true,
      ended,
      entrantCount: Number(cfg.entries) || 0,
      entered,
      username,
      usernameRequired: entered === false && !username,
    });
  } catch (e: any) {
    const quota = e?.code === 8 || /RESOURCE_EXHAUSTED|Quota exceeded/i.test(String(e?.message || e));
    return json(res, quota ? 503 : 500, { ok: false, error: quota ? "QUOTA_EXHAUSTED" : "INTERNAL", message: quota ? "Giveaway data is temporarily unavailable because database quota is exhausted. Please try again later." : "Giveaway data could not be verified. Please retry." });
  }
}

/* ────────────────────────── user entry (POST) ──────────────────────────── */
const USERNAME_RE = /^[a-zA-Z0-9_]{3,20}$/;

/** P263 — the profile's ACTUAL username (never client-supplied) decides
 *  eligibility: registered + logged in + a valid username set. */
async function profileUsername(uid: string): Promise<string> {
  try {
    const snap = await rtdb().ref(`users/${uid}/profile`).get();
    const v = snap?.val?.() || {};
    const u = typeof v.username === "string" ? v.username.trim() : "";
    return u;
  } catch {
    return "";
  }
}

export async function giveawayEnter(req: any, res: any, user: AuthedUser) {
  try {
    const cfg = await readConfig();
    const now = Date.now();
    if (now >= Number(cfg.deadlineMs)) return json(res, 409, { ok: false, error: "EVENT_ENDED", message: "The giveaway has ended." });
    if (cfg.closed === true) return json(res, 409, { ok: false, error: "ENTRIES_CLOSED", message: "Entries are closed." });
    // P263 — registration alone is NOT enough: a valid username is mandatory.
    // Read straight from the authenticated user's profile (client values are
    // never trusted, so direct API requests cannot bypass this).
    const uname = await profileUsername(user.uid);
    if (!uname || !USERNAME_RE.test(uname)) {
      return json(res, 403, { ok: false, error: "USERNAME_REQUIRED", message: "Set your InspireTrade username to participate in the Christmas Giveaway." });
    }

    const entryRef = entriesCol().doc(user.uid);
    const result = await firestore().runTransaction(async (tx: any) => {
      /* P287 FIX — "Firestore transactions require all reads to be executed
         before all writes": the old flow did get(entry) → set(entry) →
         get(config) → set(config), and the SECOND read after the first write
         threw on every join. BOTH documents are now read up front (in
         parallel), then both writes run — the reads stay before the writes. */
      const cfgRef = configRef();
      const [cur, cfgSnap] = await Promise.all([tx.get(entryRef), tx.get(cfgRef)]);
      if (cur.exists) {
        entryCache.set(user.uid, { at: Date.now(), entered: true, username: uname });
        return { firstTime: false, count: Number(cur.data()?.entrantCountAfter) || undefined };
      }
      tx.set(entryRef, {
        uid: user.uid,
        username: uname,
        emailVerified: true, // Firebase ID tokens only verify after email verification on this app's flows
        enteredAt: now,
        source: "app",
      });
      // aggregate counter rides the same transaction (atomic, no double count)
      const next = Number((cfgSnap?.data ? cfgSnap.data() : null)?.entries || 0) + 1;
      /* P293 — the config write now carries a finite deadlineMs so the merged
         doc can never regress to the missing-deadline state that froze the
         countdown at 00:00:00:00 (reads stay before writes — unchanged). */
      const storedDeadline = Number((cfgSnap?.data ? cfgSnap.data() : null)?.deadlineMs);
      tx.set(cfgRef, {
        entries: next,
        updatedAt: now,
        deadlineMs: Number.isFinite(storedDeadline) && storedDeadline > 0 ? storedDeadline : DEFAULT_DEADLINE_MS,
      }, { merge: true });
      return { firstTime: true, count: next };
    });
    entryCache.set(user.uid, { at: Date.now(), entered: true, username: uname });
    return json(res, 200, { ok: true, entered: true, firstTime: result.firstTime, entrantCount: result.count ?? undefined });
  } catch (e: any) {
    const quota = e?.code === 8 || /RESOURCE_EXHAUSTED|Quota exceeded/i.test(String(e?.message || e));
    return json(res, quota ? 503 : 500, { ok: false, error: quota ? "QUOTA_EXHAUSTED" : "INTERNAL", message: quota ? "Giveaway data is temporarily unavailable because database quota is exhausted. Please try again later." : "Giveaway data could not be verified. Please retry." });
  }
}

/* ───────────────────────── user entrants (GET) ─────────────────────────── */
/** P287 — the participant roster for the Giveaway modal: the live entrant
 *  count + the latest 50 handles (usernames only — never uids/emails; the
 *  same public handles the leaderboard shows). Signed-in users only. */
export async function giveawayEntrants(req: any, res: any, user: AuthedUser) {
  try {
    const cfg = await readConfig();
    const snap = await entriesCol().orderBy("enteredAt", "desc").limit(50).get();
    const entrants: { username: string | null; enteredAt: number }[] = [];
    snap.forEach((d: any) => {
      const v = d.data() || {};
      entrants.push({ username: typeof v.username === "string" ? v.username : null, enteredAt: Number(v.enteredAt) || 0 });
    });
    void user;
    return json(res, 200, {
      ok: true,
      count: Number(cfg.entries) || entrants.length,
      entrants,
    });
  } catch (e: any) {
    const quota = e?.code === 8 || /RESOURCE_EXHAUSTED|Quota exceeded/i.test(String(e?.message || e));
    return json(res, quota ? 503 : 500, { ok: false, error: quota ? "QUOTA_EXHAUSTED" : "INTERNAL", message: quota ? "Giveaway data is temporarily unavailable because database quota is exhausted. Please try again later." : "Giveaway data could not be verified. Please retry." });
  }
}

/* ───────────────────────────── admin surface ───────────────────────────── */
function prizePool(): { size: number; label: string }[] {
  const out: { size: number; label: string }[] = [];
  for (const p of PRIZE_PLAN) for (let i = 0; i < p.count; i++) out.push({ size: p.size, label: p.label });
  return out;
}

/** Cryptographically secure shuffle (node:crypto randomInt Fisher-Yates). */
function secureShuffle<T>(arr: T[]): void {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
}

export async function giveawayAdmin(req: any, res: any, _admin: AuthedUser, body: any) {
  const op = String(body?.op || "");
  const now = Date.now();
  const cfgRef = configRef();

  if (op === "status") {
    const cfg = await readConfig();
    const drawSnap = await drawRef().get();
    const draw = drawSnap.exists ? drawSnap.data() : null;
    const entrantsSnap = await entriesCol().orderBy("enteredAt", "desc").limit(100).get();
    const entrants = entrantsSnap.docs.map((d: any) => {
      const v = d.data() || {};
      return { uid: d.id, username: v.username || null, emailVerified: v.emailVerified === true, enteredAt: Number(v.enteredAt) || 0 };
    });
    const total = Number(cfg.entries) || 0;
    const eligibleEstimate = entrants.filter((x: any) => x.emailVerified).length;
    return json(res, 200, {
      ok: true,
      config: cfg,
      entrantCount: total,
      eligibleCount: total <= entrants.length ? eligibleEstimate : null, // exact only when ≤ page size; the draw computes the real one
      entrants,
      draw: draw
        ? { ...draw, winners: draw.winners?.map((w: any) => ({ ...w })) }
        : null,
    });
  }

  if (op === "config") {
    const patch: any = { updatedAt: now };
    if (body?.deadlineMs != null) {
      const ms = Number(body.deadlineMs);
      if (!Number.isFinite(ms) || ms < now) return json(res, 400, { ok: false, error: "BAD_DEADLINE", message: "deadline must be in the future" });
      patch.deadlineMs = Math.floor(ms);
    }
    if (body?.tzLabel != null) patch.tzLabel = String(body.tzLabel).slice(0, 40);
    if (body?.closed != null) patch.closed = body.closed === true;
    await cfgRef.set(patch, { merge: true });
    return json(res, 200, { ok: true, config: await readConfig() });
  }

  if (op === "draw") {
    const cfg = await readConfig();
    if (cfg.drawn === true) return json(res, 409, { ok: false, error: "ALREADY_DRAWN", message: "The draw already ran." });
    if (now < Number(cfg.deadlineMs) && body?.force !== true) {
      return json(res, 409, { ok: false, error: "STILL_ACTIVE", message: "The campaign is still running — close entries or wait for the deadline." });
    }
    const snap = await entriesCol().get();
    const eligible: { uid: string; username: string | null; enteredAt: number }[] = [];
    snap.forEach((d: any) => {
      const v = d.data() || {};
      if (v.emailVerified === true) eligible.push({ uid: d.id, username: v.username || null, enteredAt: Number(v.enteredAt) || 0 });
    });
    // NEVER fabricate winners: fewer than 50 eligible entrants → admin must resolve.
    if (eligible.length < WINNER_COUNT) {
      return json(res, 200, { ok: false, needResolution: true, eligibleCount: eligible.length, required: WINNER_COUNT, message: `Only ${eligible.length} eligible entrants — resolve manually (extend the campaign or adjust eligibility) before drawing.` });
    }
    secureShuffle(eligible);
    const prizes = prizePool();
    secureShuffle(prizes);
    const winners = prizes.map((p, i) => ({
      uid: eligible[i].uid,
      username: eligible[i].username,
      prizeSize: p.size,
      prizeLabel: p.label,
      kind: "2step" as const,
    }));
    const seed = crypto.randomBytes(32).toString("hex");
    const seedHash = crypto.createHash("sha256").update(seed + "|" + now + "|" + eligible.length).digest("hex");
    const draw = {
      status: "proposed",
      createdAt: now,
      seedHash,
      eligibleCount: eligible.length,
      entrantCount: Number(cfg.entries) || eligible.length,
      distribution: PRIZE_PLAN,
      winners,
      audit: [{ at: now, op: "draw", by: _admin.uid, eligibleCount: eligible.length }],
    };
    await drawRef().set(draw);
    await cfgRef.set({ drawn: true, updatedAt: now }, { merge: true });
    return json(res, 200, { ok: true, draw });
  }

  if (op === "approve") {
    const drawSnap = await drawRef().get();
    const draw = drawSnap.exists ? drawSnap.data() : null;
    if (!draw) return json(res, 404, { ok: false, error: "NO_DRAW" });
    if (draw.status !== "proposed") return json(res, 409, { ok: false, error: "BAD_STATE", message: `Draw is ${draw.status}.` });
    const winners = (body?.winners || draw.winners) as any[];
    // the reviewed table must map 1:1 to the proposed winners (no unaudited swaps)
    if (body?.winners) {
      const proposed = [...draw.winners].sort((a: any, b: any) => a.uid.localeCompare(b.uid));
      const reviewed = [...winners].sort((a: any, b: any) => a.uid.localeCompare(b.uid));
      if (JSON.stringify(proposed) !== JSON.stringify(reviewed)) {
        return json(res, 409, { ok: false, error: "WINNERS_MUTATED", message: "The reviewed winner table does not match the drawn record." });
      }
    }
    const audit = [...(draw.audit || []), { at: now, op: "approve", by: _admin.uid }];
    await drawRef().set({ status: "approved", approvedAt: now, approvedBy: _admin.uid, winners: draw.winners, audit }, { merge: true });
    return json(res, 200, { ok: true, status: "approved" });
  }

  if (op === "grant") {
    const drawSnap = await drawRef().get();
    const draw = drawSnap.exists ? drawSnap.data() : null;
    if (!draw) return json(res, 404, { ok: false, error: "NO_DRAW" });
    if (draw.status !== "approved") return json(res, 409, { ok: false, error: "NOT_APPROVED", message: "Approve the draw before granting accounts." });
    const granted = (draw.grants || []) as { uid: string; accountId: string; prizeSize?: number }[];
    const grantedUids = new Set(granted.map((g) => g.uid));
    const failures: { uid: string; error: string }[] = [];
    for (const w of draw.winners as any[]) {
      if (grantedUids.has(w.uid)) continue;
      try {
        // the EXISTING provisioning path — default 2-Step rules, no bypasses
        const account = await createAccount(w.uid, String(w.prizeLabel || "Giveaway").replace(/[^\w$ ]/g, "").slice(0, 32) || "Giveaway", Number(w.prizeSize), {
          kind: "2step",
          challengeName: `Christmas Giveaway — ${w.prizeLabel}`,
          rules: { profitTargetPct: 10, maxDrawdownPct: 6, dailyLossLimitPct: 3, minTradingDays: null, maxLotsTotal: null, maxLotsPerOrder: null, maxOpenPositions: null, maxTradingDays: null } as any,
          profitSplitPct: 80,
        });
        granted.push({ uid: w.uid, prizeSize: w.prizeSize, accountId: account.id });
      } catch (e: any) {
        failures.push({ uid: w.uid, error: String(e?.message || e) });
      }
    }
    const audit = [...(draw.audit || []), { at: now, op: "grant", by: _admin.uid, grantedNow: granted.length, failures }];
    await drawRef().set({ status: "granted", grantedAt: now, grantedBy: _admin.uid, grants: granted, audit }, { merge: true });
    await cfgRef.set({ granted: true, updatedAt: now }, { merge: true });
    return json(res, 200, { ok: failures.length === 0, granted: granted.length, failures });
  }

  return json(res, 400, { ok: false, error: "BAD_OP", message: `Unknown giveaway op: ${op}` });
}
