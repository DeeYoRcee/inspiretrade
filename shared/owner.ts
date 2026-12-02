/**
 * PHASE 98.6 — unified admin-role resolution (ONE source of truth).
 *
 * Root cause fixed here: the app had TWO divergent admin gates —
 * requireAdmin (firebase.ts, switch-case modules: payouts/gift/deposits/…)
 * understood only ADMIN_EMAILS + the legacy admins/{uid} flag, while
 * getAdminRole (platform.ts, PLATFORM_ACTIONS + CEO frame + diag)
 * understood only RTDB adminRoles/{uid} + ADMIN_EMAILS. Setting the RTDB
 * role fixed half the panel and still 403'd the payout queue (and vice
 * versa). Every gate now resolves through resolveRoleFrom below.
 *
 * OWNER BOOTSTRAP: the account owner's immutable Firebase identity lives
 * HERE, in version control, so the admin gate can never again be lost to a
 * Vercel env edit (the 2026-12-01 incident: ADMIN_EMAILS existed without the
 * owner's email → every panel action 403'd). This is an identifier, NOT a
 * secret, and grants nothing to anyone else: the caller must BE this exact
 * authenticated Firebase user (uid from a verified ID token, cross-checked
 * against the token email when present).
 *
 * Precedence (highest first):
 *   1. RTDB adminRoles/{uid}   — authoritative, explicitly managed role
 *   2. owner bootstrap          — the immutable account owner (super_admin)
 *   3. legacy admins/{uid}=true — historical flag → "admin"
 *   4. ADMIN_EMAILS env         — first entry bootstraps super_admin
 *   5. null                     — not an admin
 */
import { ADMIN_ROLES, type AdminRole } from "./roles.ts";

export const OWNER_UID = "67oikpFvivNDrqNpXnekm26kEXL2";
export const OWNER_EMAIL = "inspireisback7@gmail.com";

export interface RoleInputs {
  /** raw value of RTDB adminRoles/{uid} (null when absent/unreadable) */
  rtdbRole?: string | null;
  /** raw value of RTDB admins/{uid} */
  adminsFlag?: boolean | null;
  /** raw ADMIN_EMAILS env value ("" when unset) */
  adminEmails?: string | null;
}

/** Pure precedence resolver — unit-tested; every gate delegates to this. */
export function resolveRoleFrom(uid: string, email: string, inputs: RoleInputs): AdminRole | null {
  const em = String(email || "").trim().toLowerCase();
  if (typeof inputs.rtdbRole === "string" && (ADMIN_ROLES as string[]).includes(inputs.rtdbRole)) {
    return inputs.rtdbRole as AdminRole;
  }
  if (uid === OWNER_UID && (!em || em === OWNER_EMAIL)) return "super_admin";
  if (inputs.adminsFlag === true) return "admin";
  const listed = parseAdminEmails(inputs.adminEmails);
  if (em) {
    const at = listed.indexOf(em);
    if (at >= 0) return at === 0 ? "super_admin" : "admin";
  }
  return null;
}

/** Parse ADMIN_EMAILS into its normalized list (used by diag reporting). */
export function parseAdminEmails(raw: string | undefined | null): string[] {
  return String(raw || "")
    .toLowerCase()
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}
