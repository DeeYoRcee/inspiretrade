/**
 * P173 measurement mock — dev-only module aliased over firebase/database,
 * firebase/auth AND @/lib/firebase by vite.p173.config.ts. Never imported by
 * the app build. Based on the P169 stub semantics, extended to a PATH-AWARE
 * RTDB stub so the authed shell renders with a rich fake economy:
 * level 42 → prop5000 delivered, prop10000 delivered (freeProp30 marker),
 * prop25000 eligible, prop50000 locked; cosmetics up to L30 unlocked,
 * L40/L50 gifts locked; equipped title Contender.
 */
import type { ReactNode } from "react";
import { FAKE_USER } from "./mock-firebase";
import { totalXpForLevel } from "@shared/xp";

/* ---------- P175 — dev-only /api/referral stubs (partner promo UI) ----------
   The sandbox has no real API; partner surfaces would otherwise render the
   "not applied" state forever. Intercepts window.fetch for the referral
   dispatcher ONLY — every other request passes through untouched. */
const PARTNER_MOCK = {
  status: "approved" as const,
  promoCode: "DEYO",
  autoCode: "K7MQX2A",
  counters: { clicks: 1284, registered: 96, purchases: 23, promoRegistrations: 41 },
  balances: { pending: 18.55, available: 92.4, paid: 130.0, reversed: 0, total: 240.95 },
  takenCodes: new Set(["GOLD", "TRADER", "SIGNAL", "INSPIRE", "K7MQX2A"]),
};
if (typeof window !== "undefined" && !(window as any).__referralMockPatched) {
  (window as any).__referralMockPatched = true;
  const origFetch = window.fetch.bind(window);
  window.fetch = async (input: any, init?: any) => {
    const url = typeof input === "string" ? input : String(input?.url || "");
    // P178 — dev-only p2p-config / p2p-upload / deposit stubs so the REDESIGNED
    // P2P deposit dialog renders with real-looking card data in the sandbox
    // (the real API would 401 the mock token). Never imported by the app build.
    if (url.includes("/api/wallet?")) {
      const wAction = new URL(url, "http://localhost").searchParams.get("action") || "";
      const jsonResp = (body: any) => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
      if (wAction === "p2p-config") {
        return jsonResp({
          configured: true,
          visa: { card: "4278320012345678", holder: "D. RAKHIMOV" },
          uzcard: { card: "8600567890123456", holder: "D. RAKHIMOV" },
          instructions: "Transfer the exact USD amount, then upload the payment receipt here.",
          fx: { rate: 12650, at: Date.now(), source: "mock", stale: false },
          country: "UZ",
        });
      }
      if (wAction === "p2p-upload") {
        return jsonResp({ ok: true, id: `rcpt-mock-${Date.now() % 1000000}` });
      }
      if (wAction === "deposit") {
        let body: any = {};
        try { body = JSON.parse(String(init?.body || "{}")); } catch { /* noop */ }
        return jsonResp({ ok: true, request: { reference: `P2P-DEMO-${Date.now() % 100000}`, amount: body.amount } });
      }
      return origFetch(input as any, init);
    }
    if (!url.includes("/api/referral?")) return origFetch(input as any, init);
    const action = new URL(url, "http://localhost").searchParams.get("action") || "";
    console.log("[p175-mock] referral:", action, "authed:", !!(window as any).__mockAuthed);
    const json = (body: any) => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
    if (action === "partner-info") {
      return json({
        ok: true, status: PARTNER_MOCK.status,
        application: null,
        referralCode: PARTNER_MOCK.autoCode,
        referralLink: `https://inspiretrade.site/?ref=${PARTNER_MOCK.autoCode}`,
        promoCode: PARTNER_MOCK.promoCode,
        commissionPct: 7,
        stats: { ...PARTNER_MOCK.counters },
        balances: { ...PARTNER_MOCK.balances },
        minWithdrawUsd: 10,
        commissions: [
          { createdAt: Date.now() - 86400000, kind: "2step", priceUsd: 100, pct: 7, amountUsd: 7, status: "pending", currency: "USD" },
          { createdAt: Date.now() - 4 * 86400000, kind: "1step", priceUsd: 50, pct: 7, amountUsd: 3.5, status: "available", currency: "USD" },
          { createdAt: Date.now() - 9 * 86400000, kind: "instant", priceUsd: 250, pct: 7, amountUsd: 17.5, status: "paid", currency: "USD" },
        ],
        withdrawals: [],
      });
    }
    if (action === "promo-check") {
      const code = (new URL(url, "http://localhost").searchParams.get("code") || "").toUpperCase();
      if (code === PARTNER_MOCK.promoCode) return json({ ok: true, valid: true, kind: "partner-promo", name: "Deyo Media" });
      if (PARTNER_MOCK.takenCodes.has(code)) return json({ ok: true, valid: true, kind: "partner-link", name: "Deyo Media" });
      return json({ ok: true, valid: false, error: "NOT_FOUND" });
    }
    if (action === "partner-promo-set") {
      try {
        const body = typeof init?.body === "string" ? JSON.parse(init.body) : init?.body || {};
        const code = String(body.code || "").toUpperCase();
        if (PARTNER_MOCK.takenCodes.has(code) || code === PARTNER_MOCK.autoCode) {
          return json({ ok: false, error: "CODE_TAKEN", message: "This code is already taken — pick another one" });
        }
        PARTNER_MOCK.takenCodes.delete(PARTNER_MOCK.promoCode);
        PARTNER_MOCK.promoCode = code;
        return json({ ok: true, code, changed: true });
      } catch {
        return json({ ok: false, error: "BAD_CODE", message: "Invalid code" });
      }
    }
    if (action === "apply") return json({ ok: true, bonusNew: 0, referralCases: 0 });
    if (action === "info") return json({ ok: true, code: PARTNER_MOCK.autoCode, invited: PARTNER_MOCK.counters.registered, earned: 0, referredByCode: null, bonuses: { new: 0, referrerCase: 0, newUserCases: 1 }, milestones: [], claimedMilestones: [] });
    if (action === "partner-apply") return json({ ok: true, status: "pending" });
    if (action === "partner-withdraw") return json({ ok: true, request: { id: "mock-wd-1" } });
    return json({ ok: false, error: "BAD_ACTION", message: "Unknown referral action (mock)" });
  };
}

/* ---------- RTDB (firebase/database) — path-aware ---------- */
type Snap = { val: () => any; exists: () => boolean; key: string | null; forEach: (cb: (s: any) => boolean | void) => boolean };
const snap = (val: any = null): Snap => ({ val: () => val, exists: () => val != null, key: null, forEach: () => false });

const TODAY = new Date().toISOString().slice(0, 10);
const ECONOMY = {
  coins: 1250,
  cases: 6,
  goldCases: 3,
  tradingCases: 2,
  // level 42 (plus a little progress into 43) — L40 gifts unlocked, L50 locked
  xp: totalXpForLevel(42) + 77,
  streak: 4,
  lastClaimDate: TODAY, // suppress the auto-opening daily reward dialog
  totalClaimed: 40,
  equippedTitle: "contender",
  rewardClaims: {
    prop5000: { status: "granted", requestedAt: Date.now() },
  },
  xpGrants: { freeProp30: true },
};

const DATA: Record<string, any> = {
  [`economy/${FAKE_USER.uid}`]: ECONOMY,
  [`users/${FAKE_USER.uid}`]: { isPremium: false, displayName: "Tester" },
  // P174 — VIP display test: the Levels page reads users/{uid}/profile with
  // the expiry-aware predicate; flip isPremium to check the badge states.
  [`users/${FAKE_USER.uid}/profile`]: { isPremium: false, premiumUntil: 0, displayName: "Tester" },
};

const stub: any = {
  ref: (_db?: any, path?: string) => { stub.__path = path ?? ""; return stub; },
  child: () => stub, on: () => stub,
  off: () => stub, once: async function (this: any) { return snap(DATA[stub.__path] ?? null); },
  get: async function (this: any) { return snap(DATA[stub.__path] ?? null); },
  set: async () => {}, update: async () => {},
  remove: async () => {}, push: async () => ({ key: "stub" }), onDisconnect: () => stub,
  transaction: async (fn?: any) => { try { fn?.({ val: () => null }); } catch { /* noop */ } return { committed: true, snapshot: snap() }; },
  keepSynced: () => {}, orderByKey: () => stub, orderByChild: () => stub, limitToLast: () => stub, limitToFirst: () => stub,
  startAfter: () => stub, startAt: () => stub, endAt: () => stub, query: () => stub, goOffline: () => {}, goOnline: () => {},
};
export const db = stub;
export function getDatabase(..._a: any[]) { return stub; }
export function ref(...a: any[]) { stub.__path = typeof a[1] === "string" ? a[1] : ""; return stub; }
export function onValue(_r: any, cb?: (s: Snap) => void) { try { cb?.(snap(DATA[stub.__path] ?? null)); } catch { /* noop */ } return () => {}; }
export function get(r?: any) { return Promise.resolve(snap(DATA[(r && r.__path) || stub.__path] ?? null)); }
export function query(..._a: any[]) { return stub; }
export function limitToLast(..._a: any[]) { return stub; }
export function limitToFirst(..._a: any[]) { return stub; }
export function orderByChild(..._a: any[]) { return stub; }
export function orderByKey(..._a: any[]) { return stub; }
export function startAt(..._a: any[]) { return stub; }
export function endAt(..._a: any[]) { return stub; }
export function startAfter(..._a: any[]) { return stub; }
export function push(..._a: any[]) { return Promise.resolve({ key: "stub" }); }
export function set(..._a: any[]) { return Promise.resolve(); }
export function update(..._a: any[]) { return Promise.resolve(); }
export function remove(..._a: any[]) { return Promise.resolve(); }
export function runTransaction(_r: any, fn?: any) { try { fn?.({ val: () => null }); } catch { /* noop */ } return Promise.resolve({ committed: true, snapshot: snap() }); }
export function onDisconnect(..._a: any[]) { return stub; }
export function onChildAdded(..._a: any[]) { return () => {}; }
export function onChildChanged(..._a: any[]) { return () => {}; }
export function onChildRemoved(..._a: any[]) { return () => {}; }
export function serverTimestamp() { return 0; }
export function off(..._a: any[]) {}

/* ---------- Auth (firebase/auth + @/lib/firebase) ---------- */
// P175 — "/?anon=1" renders the AuthPage (promo-code field etc.) despite the
// auto-signed-in fake user. Harness use only.
const ANON = typeof window !== "undefined" && window.location.search.includes("anon=1");
// authedFetch needs getIdToken (P175 harness fix — the mock previously had no
// authedFetch surface at all, so this was never exercised)
const AUTH_USER: any = ANON ? null : { ...FAKE_USER, emailVerified: true, metadata: {}, providerData: [], getIdToken: async () => "stub" };
const authObj: any = {
  currentUser: AUTH_USER,
  onAuthStateChanged: (cb: (u: any) => void) => { try { cb?.(AUTH_USER); } catch { /* noop */ } return () => {}; },
  signInWithPopup: async () => ({ user: FAKE_USER }),
  signOut: async () => {},
};
export const auth = authObj;
export function getAuth(..._a: any[]) { return authObj; }
export const googleProvider = {};
export function GoogleAuthProvider(..._a: any[]) { return {}; }
export function signInWithPopup(..._a: any[]) { return Promise.resolve({ user: FAKE_USER }); }
export function signOut(..._a: any[]) { return Promise.resolve(); }
export function onAuthStateChanged(_a: any, cb: (u: any) => void) { try { cb?.(AUTH_USER); } catch { /* noop */ } return () => {}; }
export function sendEmailVerification(..._a: any[]) { return Promise.resolve(); }
export function updateProfile(..._a: any[]) { return Promise.resolve(); }
export function signInWithEmailAndPassword(..._a: any[]) { return Promise.resolve({ user: FAKE_USER }); }
export function createUserWithEmailAndPassword(..._a: any[]) { return Promise.resolve({ user: FAKE_USER }); }
export function signInWithRedirect(..._a: any[]) { return Promise.resolve(); }
export function getRedirectResult(..._a: any[]) { return Promise.resolve({ user: FAKE_USER }); }
export function sendPasswordResetEmail(..._a: any[]) { return Promise.resolve(); }
export function setPersistence(..._a: any[]) { return Promise.resolve(); }
export type User = any;

/* ---------- @/lib/firebase app surface ---------- */
export function AuthProvider({ children }: { children: ReactNode }) { return <>{children}</>; }
export function useAuth() {
  return { user: FAKE_USER as any, loading: false, logout: async () => {} };
}
