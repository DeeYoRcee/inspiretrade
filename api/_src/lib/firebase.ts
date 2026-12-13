/**
 * Shared helper for all economy/market API functions.
 * Verifies the caller's Firebase ID token and provides an Admin SDK handle
 * so the server can write to paths that are locked for clients in
 * database.rules.json (economy, inventory, market, ledger, claims).
 */
// Use namespace import + default fallback for max compatibility across
// Node ESM/CJS runtimes (Vercel runs Node 26 with strict ESM interop).
import * as adminNamespace from "firebase-admin";
import { timingSafeEqual } from "node:crypto";
import { resolveRoleFrom, parseAdminEmails, type RoleInputs } from "../../../shared/owner.ts";
import type { AdminRole } from "../../../shared/roles.ts";
const admin: any = (adminNamespace as any).default ?? adminNamespace;

/** P179 (audit P3) — constant-time Bearer-secret comparison for the CRON
 * guards. The payment webhooks already compare via timingSafeEqual; the cron
 * paths used the plain `!==`, letting an attacker time-probe CRON_SECRET.
 * Length-guarded so timingSafeEqual (which throws on length mismatch) stays
 * safe. */
export function safeSecretCompare(got: string, secret: string): boolean {
  try {
    const a = Buffer.from(got);
    const b = Buffer.from(secret);
    return a.length === b.length && timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

export class HttpError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message?: string) {
    super(message || code);
    this.status = status;
    this.code = code;
  }
}

let app: any = null;

function getServiceAccount():
  | { projectId: string; clientEmail: string; privateKey: string }
  | null {
  // Preferred: one JSON string with the whole service-account key.
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed.project_id && parsed.client_email && parsed.private_key) {
        return {
          projectId: parsed.project_id,
          clientEmail: parsed.client_email,
          privateKey: String(parsed.private_key).replace(/\\n/g, "\n"),
        };
      }
    } catch {
      throw new Error("FIREBASE_SERVICE_ACCOUNT is set but is not valid JSON");
    }
  }
  // Fallback: individual variables.
  const projectId = process.env.FIREBASE_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_PRIVATE_KEY;
  if (projectId && clientEmail && privateKey) {
    return {
      projectId,
      clientEmail,
      privateKey: privateKey.replace(/\\n/g, "\n"),
    };
  }
  return null;
}

function ensureApp(): any {
  if (app) return app;
  const account = getServiceAccount();
  if (!account) {
    throw new HttpError(
      500,
      "SERVER_NOT_CONFIGURED",
      "Missing FIREBASE_SERVICE_ACCOUNT (or FIREBASE_PROJECT_ID / FIREBASE_CLIENT_EMAIL / FIREBASE_PRIVATE_KEY) environment variables on the server.",
    );
  }
  app = admin.initializeApp({
    credential: admin.credential.cert({
      projectId: account.projectId,
      clientEmail: account.clientEmail,
      privateKey: account.privateKey,
    }),
    databaseURL:
      process.env.FIREBASE_DATABASE_URL ||
      `https://${account.projectId}-default-rtdb.firebaseio.com`,
  });
  return app;
}

export interface AuthedUser {
  uid: string;
  email?: string;
  name?: string;
}

export async function requireUser(req: any): Promise<AuthedUser> {
  const header: string = req.headers?.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : null;
  if (!token) throw new HttpError(401, "MISSING_TOKEN", "Missing Authorization bearer token");
  ensureApp();
  let decoded: any;
  try {
    decoded = await admin.auth().verifyIdToken(token);
  } catch {
    throw new HttpError(401, "INVALID_TOKEN", "Invalid or expired token");
  }
  if (!decoded?.uid) throw new HttpError(401, "INVALID_TOKEN", "Invalid token payload");
  return { uid: decoded.uid, email: decoded.email, name: decoded.name };
}

/**
 * Owner / admin guard — PHASE 98.6 unified. Every admin surface resolves
 * through resolveAdminRole (ONE precedence chain: RTDB adminRoles → owner
 * bootstrap → legacy admins flag → ADMIN_EMAILS; see shared/owner.ts). A
 * caller is an admin when that chain yields ANY role.
 */
export async function resolveAdminRole(user: AuthedUser): Promise<AdminRole | null> {
  let rtdbRole: string | null = null;
  let adminsFlag: boolean | null = null;
  try {
    rtdbRole = (await rtdb().ref(`adminRoles/${user.uid}`).once("value")).val() ?? null;
  } catch { /* fall through — RTDB hiccups never break the gate */ }
  try {
    adminsFlag = (await rtdb().ref(`admins/${user.uid}`).once("value")).val() === true;
  } catch { /* fall through */ }
  return resolveRoleFrom(user.uid, String(user.email || ""), {
    rtdbRole,
    adminsFlag,
    adminEmails: process.env.ADMIN_EMAILS || "",
  });
}

export async function requireAdmin(req: any): Promise<AuthedUser> {
  const user = await requireUser(req);
  const role = await resolveAdminRole(user);
  if (!role) {
    // P98.2 — a 403 here is invisible to the operator (it is a clean JSON
    // response, never an api_unexpected_error), yet it is exactly the
    // "every owner-panel action shows Something went wrong" failure mode.
    // Land it in the ledger so the Diag surface can show WHY the gate said
    // no (env lost, admins flag absent…). Best-effort, never blocks.
    try {
      await logLedger({
        type: "admin_forbidden",
        target: user.uid,
        email: String(user.email || "").slice(0, 120),
        adminEmailsConfigured: parseAdminEmails(process.env.ADMIN_EMAILS).length > 0,
        adminsFlag: false,
      });
    } catch {}
    throw new HttpError(403, "FORBIDDEN", "Owner access required");
  }
  return user;
}

export function rtdb(): any {
  ensureApp();
  return admin.database();
}

export function json(res: any, status: number, data: unknown) {
  res.status(status).json(data);
}

/** Wraps a handler so thrown HttpErrors become clean JSON responses. */
export function handle(fn: (req: any, res: any) => Promise<void>) {
  return async (req: any, res: any) => {
    try {
      await fn(req, res);
    } catch (err: any) {
      if (err instanceof HttpError) {
        res.status(err.status).json({ error: err.code, message: err.message });
      } else {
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
      }
    }
  };
}

export function assertPost(req: any) {
  if (req.method !== "POST") throw new HttpError(405, "METHOD_NOT_ALLOWED", "POST only");
}

/**
 * PHASE 98.6 — Firestore's missing collection-group index error (grpc 9,
 * FAILED_PRECONDITION) used to escape as an unhandled exception → the P82
 * wrapper ledgered it as api_unexpected_error and the panel showed a
 * meaningless 500. Convert it into a clean, honest 503 so the panel says
 * exactly what is wrong and the deploy of firestore.indexes.json fixes it.
 * Re-throws any other error unchanged.
 */
export function indexReadyError(e: any): Error {
  const msg = String(e?.message || e || "");
  if (e?.code === 9 || /FAILED_PRECONDITION|requires (a|an) .*index/i.test(msg)) {
    // the operator sees this text in the panel toast — it must carry the
    // EXACT place to fix it (console Single-field exemptions) not just "no"
    const pid = (adminNamespace.apps?.[0]?.options as any)?.projectId || "inspiretrade";
    return new HttpError(503, "INDEX_BUILDING",
      `Firestore single-field COLLECTION_GROUP index missing — create it: Firebase console → Firestore → Indexes → Single-field → Add exemption → https://console.firebase.google.com/project/${pid}/firestore/indexes (or deploy firestore.indexes.json). Retries are fine while it builds.`);
  }
  return e;
}

/**
 * Atomically decrements a numeric counter by 1, or fails with `insufficientError`.
 *
 * IMPORTANT (firebase-admin 12 gotcha, proven in production): a transaction
 * whose update function returns `undefined` aborts INSTANTLY on a fresh
 * function instance — the first speculative run sees a locally-null cache and
 * `applyLocally: false` does NOT force a server fetch (verified via probes:
 * value-returning transactions commit fine, undefined-aborting ones never do,
 * even when the server value is sufficient). Therefore the update fn below
 * NEVER returns undefined: it no-ops (returns the current value) when the
 * balance is insufficient, and success is detected by comparing the
 * post-transaction snapshot against the pre-read value.
 */
export async function decrementCounter(
  ref: any,
  insufficientError: HttpError,
): Promise<number> {
  const before = (await ref.get()).val() || 0;
  const tx = await ref.transaction((c: any) => {
    const v = c || 0;
    return v >= 1 ? v - 1 : v; // never undefined
  });
  const after = tx?.snapshot?.val?.() ?? 0;
  if (!tx?.committed || after >= before) {
    // Our decrement never applied — the counter hit 0 before we got it.
    throw insufficientError;
  }
  return after;
}

/**
 * Atomically decrements a numeric counter by an EXACT amount, or fails with
 * `insufficientError`. Same never-undefined pattern as decrementCounter.
 * Phase 26 §S1 (CRITICAL): a withdrawal must reserve the REQUESTED amount —
 * the old by-1 reserve let any user request 100,000 INSP with 5 coins and
 * receive the full amount back through the owner's reject-refund path.
 */
export async function decrementAmount(
  ref: any,
  amount: number,
  insufficientError: HttpError,
): Promise<number> {
  if (!Number.isFinite(amount) || amount <= 0) throw insufficientError;
  const before = (await ref.get()).val() || 0;
  const tx = await ref.transaction((c: any) => {
    const v = c || 0;
    return v >= amount ? v - amount : v; // never undefined
  });
  const after = tx?.snapshot?.val?.() ?? 0;
  if (!tx?.committed || after >= before) {
    throw insufficientError;
  }
  return after;
}

/** Returns the calendar date (YYYY-MM-DD) in a fixed UTC offset, default UTC+5 (Tashkent). */
export function localDate(offsetHours = 5, d = new Date()): string {
  return new Date(d.getTime() + offsetHours * 3600 * 1000).toISOString().slice(0, 10);
}

export function previousDate(dateStr: string): string {
  const d = new Date(dateStr + "T00:00:00Z");
  return new Date(d.getTime() - 86400000).toISOString().slice(0, 10);
}

export async function logLedger(entry: Record<string, unknown>) {
  try {
    await rtdb().ref("ledger").push({ ...entry, at: Date.now() });
  } catch (e) {
    console.error("[api] ledger write failed", e);
  }
}

/** Firestore handle for the trading domain (accounts/orders/trades). */
export function firestore(): any {
  ensureApp();
  return admin.firestore();
}

/** Admin Auth handle (P45 §4 — payer email → Firebase user mapping). */
export function adminAuth(): any {
  ensureApp();
  return admin.auth();
}
