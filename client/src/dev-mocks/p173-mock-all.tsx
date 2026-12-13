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
const authObj: any = {
  currentUser: FAKE_USER,
  onAuthStateChanged: (cb: (u: any) => void) => { try { cb?.(FAKE_USER); } catch { /* noop */ } return () => {}; },
  signInWithPopup: async () => ({ user: FAKE_USER }),
  signOut: async () => {},
};
export const auth = authObj;
export function getAuth(..._a: any[]) { return authObj; }
export const googleProvider = {};
export function GoogleAuthProvider(..._a: any[]) { return {}; }
export function signInWithPopup(..._a: any[]) { return Promise.resolve({ user: FAKE_USER }); }
export function signOut(..._a: any[]) { return Promise.resolve(); }
export function onAuthStateChanged(_a: any, cb: (u: any) => void) { try { cb?.(FAKE_USER); } catch { /* noop */ } return () => {}; }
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
