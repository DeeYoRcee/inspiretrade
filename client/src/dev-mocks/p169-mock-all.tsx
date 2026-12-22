/**
 * P169 measurement mock — dev-only module aliased over firebase/database,
 * firebase/auth AND @/lib/firebase by vite.p169.config.ts. Never imported by
 * the app build. Reuses the P112 stub semantics (no network, val:null).
 */
import type { ReactNode } from "react";
import { FAKE_USER } from "./mock-firebase";

/* ---------- RTDB (firebase/database) ---------- */
type Snap = { val: () => any; exists: () => boolean; key: string | null; forEach: (cb: (s: any) => boolean | void) => boolean };
const snap = (val: any = null): Snap => ({ val: () => val, exists: () => val != null, key: null, forEach: () => false });
const stub: any = {
  ref: () => stub, child: () => stub, on: (_e: string, cb?: (s: Snap) => void) => { try { cb?.(snap()); } catch { /* noop */ } return stub; },
  off: () => stub, once: async () => snap(), get: async () => snap(), set: async () => {}, update: async () => {},
  remove: async () => {}, push: async () => ({ key: "stub" }), onDisconnect: () => stub,
  transaction: async (fn?: any) => { try { fn?.({ val: () => null }); } catch { /* noop */ } return { committed: true, snapshot: snap() }; },
  keepSynced: () => {}, orderByKey: () => stub, orderByChild: () => stub, limitToLast: () => stub, limitToFirst: () => stub,
  startAfter: () => stub, startAt: () => stub, endAt: () => stub, query: () => stub, goOffline: () => {}, goOnline: () => {},
};
export const db = stub;
export function getDatabase(..._a: any[]) { return stub; }
export function ref(..._a: any[]) { return stub; }
export function onValue(_r: any, cb?: (s: Snap) => void) { try { cb?.(snap()); } catch { /* noop */ } return () => {}; }
export function get(..._a: any[]) { return Promise.resolve(snap()); }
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
