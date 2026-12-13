/**
 * P112 dev-only firebase mock — lets the REAL app run fully authed in the
 * sandbox so a render crash inside the terminal can be reproduced in a real
 * browser. Every RTDB/auth call is a no-op stub (val:null / exists:false);
 * nothing touches the network. Not imported by the app build (aliases only
 * exist in vite.term-mock.config.ts).
 */
export interface FakeUserLike { uid: string; displayName: string | null; email: string | null; photoURL: string | null }

export const FAKE_USER: FakeUserLike = { uid: "testuid", displayName: "Tester", email: "test@example.com", photoURL: null };

type Snap = { val: () => any; exists: () => boolean; key: string | null; forEach: (cb: (s: any) => boolean | void) => boolean };
const snap = (val: any = null): Snap => ({ val: () => (val === null ? null : typeof val === "function" ? null : val), exists: () => val != null, key: null, forEach: () => false });

const stub: any = {
  ref: (..._a: any[]) => stub,
  child: () => stub,
  on: (_e: string, cb?: (s: Snap) => void) => { try { cb?.(snap()); } catch { /* noop */ } return stub; },
  off: () => stub,
  once: async (_e?: string) => snap(),
  get: async (_o?: any) => snap(),
  set: async () => {},
  update: async () => {},
  remove: async () => {},
  push: async () => ({ key: "stub" }),
  onDisconnect: () => stub,
  transaction: async (fn?: any) => { try { fn?.({ val: () => null }); } catch { /* noop */ } return { committed: true, snapshot: snap() }; },
  keepSynced: () => {},
  orderByKey: () => stub,
  orderByChild: () => stub,
  limitToLast: () => stub,
  limitToFirst: () => stub,
  startAfter: () => stub,
  startAt: () => stub,
  endAt: () => stub,
  query: () => stub,
};

export const db = stub as any;
export function getDatabase(..._a: any[]) { return stub; }
// P175 — dev-only anonymous mode: "/?anon=1" renders the AuthPage (promo-code
// field etc.) despite the auto-signed-in fake user. Harness use only.
const ANON = typeof window !== "undefined" && window.location.search.includes("anon=1");
const MOCK_USER = { ...FAKE_USER, emailVerified: true, metadata: {}, providerData: [], reload: async () => {}, getIdToken: async () => "stub" };
export const auth: any = {
  currentUser: ANON ? null : MOCK_USER,
  onAuthStateChanged: (fn: (u: any) => void) => { try { fn(ANON ? null : { ...FAKE_USER, emailVerified: true }); } catch { /* noop */ } return () => {}; },
  signOut: async () => {},
};
export const googleProvider: any = {};

// firebase/database function surface (stubbed — the `db` here is our stub)
export function ref(..._a: any[]) { return stub; }
export function onValue(_ref: any, cb?: (s: Snap) => void, _err?: any) { try { cb?.(snap()); } catch { /* noop */ } return () => {}; }
export function get(..._a: any[]) { return Promise.resolve(snap()); }
export function query(..._a: any[]) { return stub; }
export function limitToLast(..._a: any[]) { return stub; }
export function push(..._a: any[]) { return Promise.resolve({ key: "stub" }); }
export function remove(..._a: any[]) { return Promise.resolve(); }
export function onChildAdded(..._a: any[]) { return () => {}; }
export function onChildChanged(..._a: any[]) { return () => {}; }
export function onChildRemoved(..._a: any[]) { return () => {}; }
export function serverTimestamp() { return 0; }
export function off(..._a: any[]) {}
export function set(..._a: any[]) { return Promise.resolve(); }
export function update(..._a: any[]) { return Promise.resolve(); }
export function runTransaction(..._a: any[]) { return Promise.resolve({ committed: true, snapshot: snap() }); }
export type User = any;
export function createUserWithEmailAndPassword(..._a: any[]) { return Promise.resolve({ user: auth.currentUser }); }
export function signInWithEmailAndPassword(..._a: any[]) { return Promise.resolve({ user: auth.currentUser }); }
export function sendEmailVerification(..._a: any[]) { return Promise.resolve(); }
export function sendPasswordResetEmail(..._a: any[]) { return Promise.resolve(); }
export function updateProfile(..._a: any[]) { return Promise.resolve(); }
export function signInWithRedirect(..._a: any[]) { return Promise.resolve(); }

// firebase/auth function surface
export function getAuth(..._a: any[]) { return auth; }
export function signOut(..._a: any[]) { return Promise.resolve(); }
export function onAuthStateChanged(_a: any, fn: (u: any) => void) { try { fn({ ...FAKE_USER, emailVerified: true }); } catch { /* noop */ } return () => {}; }
export function GoogleAuthProvider(..._a: any[]) { return {}; }
(GoogleAuthProvider as any).credential = () => ({});
export function signInWithPopup(..._a: any[]) { return Promise.resolve({ user: auth.currentUser }); }
export function setPersistence(..._a: any[]) { return Promise.resolve(); }
export const browserLocalPersistence: any = {};
