/**
 * /api/admin?action=gift|withdrawals|deposits|chat-delete   (owner only)
 *
 * Single owner/admin serverless function (Vercel Hobby = max 12 functions).
 *
 *   ?action=gift            POST { uid?|username?, coins?, cases?, note? }
 *   ?action=withdrawals     GET  — list withdrawal requests (newest first)
 *                           POST { uid, id, action: "paid"|"rejected" }
 *   ?action=deposits        GET  — list deposit requests (newest first)
 *                           POST { uid, id, action: "approve"|"reject" }
 *                           approve credits the coins atomically.
 *   ?action=payouts         GET/POST — PHASE 96 owner payout queue (see ./payouts.ts)
 *   ?action=diag            GET  — PHASE 98.2 SELF-DIAGNOSIS (any authenticated
 *                           user, deliberately NOT requireAdmin-gated): reports
 *                           the CALLER'S admin-gate state (role, admins flag,
 *                           ADMIN_EMAILS configured?, listed?, first?) plus the
 *                           newest P82 unexpected errors. Read-only, no secrets.
 *   ?action=chat-delete     POST { messageId }
 *   ?action=chat-send       POST { text } — posts AS the CEO (stamped server-side)
 *   ?action=set-username    POST { username } — owner claims ANY handle (CEO badge)
 *   ?action=repair-profile-stub POST { key? } — ANY user: clear a uid-less
 *                             redirect stub at a handle they provably own
 *                             (self-service fix for PERMISSION_DENIED saves)
 */
import gift from "./gift";
import grantVip from "./grant-vip";
import withdrawals from "./withdrawals";
import deposits from "./deposits";
import depositReceipt from "./deposit-receipt";
import payouts from "./payouts";
import diag from "./diag";
import chatDelete from "./chat-delete";
import chatSend from "./chat-send";
import support from "./support";
import setUsername from "./set-username";
import { mediaUpload, mediaGet } from "./media";
import publishProfile from "./publish-profile";
import profileRepair from "./profile-repair";
import usernameMarket from "./username-market";
import caseAdmin from "./cases";
import frameAdmin from "./frame";
import tasksAdmin from "./tasks";
import * as platform from "./platform";
import * as activity from "./activity";
import { payProbe } from "./pay-probe";
import partnersAdmin from "./partners";
import { giveawayStatus, giveawayEnter, giveawayAdmin, giveawayEntrants } from "./giveaway";
import { getAdminRole } from "../lib/platform";
import { requireUser, requireAdmin } from "../lib/firebase";

function safeParse(raw: string): any {
  try { return JSON.parse(raw); } catch { return {}; }
}

function getAction(req: any): string {
  try {
    const url = new URL(req.url || "/", "http://localhost");
    const q = url.searchParams.get("action");
    if (q) return String(q);
  } catch {
    // fall through to body
  }
  const body = typeof req.body === "string" ? safeParse(req.body) : req.body;
  return String(body?.action || "");
}

// Phase 7 platform management — role-resolved surface. GET actions read
// query params; POST actions read the JSON body. Every handler enforces its
// permission server-side via assertRole (shared/roles.ts matrix).
const PLATFORM_ACTIONS: Record<string, { GET: boolean; run: (req: any, res: any, admin: any, role: any, body: any) => Promise<void> }> = {
  "users-list": { GET: true, run: (_q, res, a, r, b) => platform.listUsers(a, r, b).then((x) => res.json(x)) },
  "user-detail": { GET: true, run: (_q, res, a, r, b) => platform.userDetail(a, r, b).then((x) => res.json(x)) },
  // P329 — the activity surfaces replaced the trading-collection sweeps
  // (the old ?action=analytics / ?action=live-monitor actions are GONE —
  // breaking change by design; see ./activity.ts).
  "platform-analytics": { GET: true, run: (_q, res, a, r, b) => activity.platformAnalytics(a, r, b).then((x) => res.json(x)) },
  "live-activity": { GET: true, run: (_q, res, a, r, b) => activity.liveActivity(a, r, b).then((x) => res.json(x)) },
  "admin-alerts": { GET: true, run: (_q, res, a, r) => platform.listAlerts(a, r).then((x) => res.json(x)) },
  "admin-settings-get": { GET: true, run: (_q, res, a, r) => platform.getSettings(a, r).then((x) => res.json(x)) },
  "admin-roles-get": { GET: true, run: (_q, res, a, r) => platform.getRoles(a, r).then((x) => res.json(x)) },
  "user-set-state": { GET: false, run: (_q, res, a, r, b) => platform.setUserState(a, r, b).then((x) => res.json(x)) },
  "purge-profile-stubs": { GET: false, run: (_q, res, a, r, b) => platform.purgeProfileStubs(a, r, b).then((x) => res.json(x)) },
  "user-note": { GET: false, run: (_q, res, a, r, b) => platform.addNote(a, r, b).then((x) => res.json(x)) },
  "admin-account-create": { GET: false, run: (_q, res, a, r, b) => platform.createAccount(a, r, b).then((x) => res.json(x)) },
  "admin-alerts-read": { GET: false, run: (_q, res, a, r, b) => platform.markAlertsRead(a, r, b).then((x) => res.json(x)) },
  "admin-settings-save": { GET: false, run: (_q, res, a, r, b) => platform.saveSettings(a, r, b).then((x) => res.json(x)) },
  "admin-roles-set": { GET: false, run: (_q, res, a, r, b) => platform.setRole(a, r, b).then((x) => res.json(x)) },
  // P74 — level reward requests: queue + owner review (approved/rejected/delivered)
  "reward-pending": { GET: true, run: (_q, res, a, r, b) => platform.listRewardRequests(a, r, b).then((x) => res.json(x)) },
  "reward-review": { GET: false, run: (_q, res, a, r, b) => platform.reviewReward(a, r, b).then((x) => res.json(x)) },
  // P75 — deposits + prop purchases (server-written paymentIndex mirror)
  "payment-orders": { GET: true, run: (_q, res, a, r, b) => platform.listPaymentOrders(a, r, b).then((x) => res.json(x)) },
  // P98.5 — super_admin-only 402pay probe: live GET /settings/checkout +
  // fresh card-checkout redirect trace (probe payment canceled, no charge)
  // + guard state before/after. See ./pay-probe.ts.
  "pay-probe": { GET: true, run: (_q, res, _a, r) => payProbe(r, res) },
};

export default async function handler(req: any, res: any) {
  const action = getAction(req);

  // Phase 29-UI: the ONLY pre-auth action — profile background media streams
  // to signed-out visitors on /@username pages (hash-addressed, admin-write)
  if (action === "media-get" && req.method === "GET") return mediaGet(req, res);

  // P258 — Christmas Giveaway: public countdown/status (no auth needed for
  // the Instagram landing) + authenticated one-per-user entry.
  if (action === "giveaway-status" && req.method === "GET") return giveawayStatus(req, res);
  if (action === "giveaway-entrants" && req.method === "GET") {
    try {
      const u = await requireUser(req);
      return await giveawayEntrants(req, res, u);
    } catch (e: any) {
      const status = e?.status || e?.statusCode || 500;
      return res.status(status).json({ error: e?.code || "INTERNAL", message: e?.message || "server error" });
    }
  }
  if (action === "giveaway-enter") {
    try {
      const u = await requireUser(req);
      const body = typeof req.body === "string" ? safeParse(req.body) : req.body || {};
      return await giveawayEnter(req, res, u);
    } catch (e: any) {
      const status = e?.status || e?.statusCode || 500;
      return res.status(status).json({ error: e?.code || "INTERNAL", message: e?.message || "server error" });
    }
  }
  if (action === "giveaway") {
    try {
      const adminUser = await requireAdmin(req);
      const body = typeof req.body === "string" ? safeParse(req.body) : req.body || {};
      return await giveawayAdmin(req, res, adminUser, body);
    } catch (e: any) {
      const status = e?.status || e?.statusCode || (String(e?.message || "").includes("token") ? 401 : 500);
      return res.status(status).json({ error: e?.code || "INTERNAL", message: e?.message || "server error" });
    }
  }

  // Phase 7 platform surface — auth + role resolution + per-action matrix
  const platformEntry = PLATFORM_ACTIONS[action];
  if (platformEntry) {
    try {
      const admin = await requireUser(req);
      const role = await getAdminRole(admin);
      let body: any = {};
      if (platformEntry.GET) {
        const url = new URL(req.url || "/", "http://localhost");
        body = Object.fromEntries(url.searchParams.entries());
      } else {
        body = typeof req.body === "string" ? safeParse(req.body) : req.body || {};
      }
      return await platformEntry.run(req, res, admin, role, body);
    } catch (e: any) {
      const status = e?.status || e?.statusCode || (String(e?.message || "").includes("token") ? 401 : 500);
      return res.status(status).json({ error: e?.code || "INTERNAL", message: e?.message || "server error" });
    }
  }

  switch (action) {
    case "gift":
      return gift(req, res);
    case "grant-vip":
      return grantVip(req, res);
    case "withdrawals":
      // GET lists requests, POST marks one paid/rejected (handled inside).
      return withdrawals(req, res);
    case "deposits":
      // GET lists requests, POST approves (credits coins) / rejects one.
      return deposits(req, res);
    case "deposit-receipt":
      // P134 — the owner panel opens a submitted P2P receipt (admins only).
      return depositReceipt(req, res);
    case "payouts":
      // PHASE 96 — owner payout queue: GET lists open payout requests across
      // all users, POST approves (credits the site balance + burns/keeps per
      // the purchased setting) or rejects one. See ./payouts.ts.
      return payouts(req, res);
    case "partners":
      // PHASE 101 — partner program: GET the application queue + approved
      // partners + commission withdrawals; POST approve/reject/suspend/
      // reactivate/release/reverse/withdrawal decisions. See ./partners.ts.
      return partnersAdmin(req, res);
    case "diag":
      // PHASE 98 — owner-only read of the P82 unexpected-error ledger so the
      // real cause of any "Unexpected server error" toast is visible in the
      // panel itself. See ./diag.ts.
      return diag(req, res);
    case "chat-delete":
      return chatDelete(req, res);
    case "chat-send":
      return chatSend(req, res);
    case "support":
      return support(req, res);
    case "set-username":
      return setUsername(req, res);
    case "media-upload":
      return mediaUpload(req, res);
    case "publish-profile":
      // Phase 29-UI escape hatch: the CEO/owner could not ENABLE a public
      // profile — the per-user rules rejected ceo/vip snapshots. The admin
      // SDK write bypasses them; ownership is verified server-side.
      return publishProfile(req, res);
    case "repair-profile-stub":
      // Phase 19: self-service stub repair for ANY authenticated user whose
      // handle is provably theirs — the admin purge endpoint needs an admin
      // ROLE the CEO flag does not grant, which left users stuck on
      // "an admin needs to repair it" after an owner username move
      return profileRepair(req, res);
    case "usernameList":
    case "usernameUnlist":
      return usernameMarket(req, res);
    case "caseCreate":
    case "caseDelete":
    case "caseGrant":
      // owner's case factory — create/delete custom case definitions, grant
      // cases of ANY type (all three dispatched from one module)
      return caseAdmin(req, res);
    case "frame-equip":
    case "frame-clear":
    case "frame-role":
      // P75 profile frames — equip/clear/role-check (CEO exclusivity and all
      // writes enforced server-side inside the module; see frame.ts)
      return frameAdmin(req, res);
    case "tasks-list":
    case "task-save":
    case "task-delete":
      // P117 — Owner Panel task management (role-gated inside the module via
      // the shared tasks.read / tasks.write rank matrix)
      return tasksAdmin(req, res);
    default:
      return res
        .status(400)
        .json({ error: "BAD_ACTION", message: "Unknown admin action (use ?action=gift|withdrawals|deposits|chat-delete|chat-send|set-username|caseCreate|caseDelete|caseGrant)" });
  }
}
