import { FAKE_USER } from "./mock-firebase";
const snap = (val = null) => ({ val: () => val, exists: () => val != null, key: null, forEach: () => false });
const stub = {
    ref: () => stub, child: () => stub, on: (_e, cb) => { try {
        cb?.(snap());
    }
    catch { /* noop */ } return stub; },
    off: () => stub, once: async () => snap(), get: async () => snap(), set: async () => { }, update: async () => { },
    remove: async () => { }, push: async () => ({ key: "stub" }), onDisconnect: () => stub,
    transaction: async (fn) => { try {
        fn?.({ val: () => null });
    }
    catch { /* noop */ } return { committed: true, snapshot: snap() }; },
    keepSynced: () => { }, orderByKey: () => stub, orderByChild: () => stub, limitToLast: () => stub, limitToFirst: () => stub,
    startAfter: () => stub, startAt: () => stub, endAt: () => stub, query: () => stub, goOffline: () => { }, goOnline: () => { },
};
export const db = stub;
export function getDatabase(..._a) { return stub; }
export function ref(..._a) { return stub; }
export function onValue(_r, cb) { try {
    cb?.(snap());
}
catch { /* noop */ } return () => { }; }
export function get(..._a) { return Promise.resolve(snap()); }
export function query(..._a) { return stub; }
export function limitToLast(..._a) { return stub; }
export function limitToFirst(..._a) { return stub; }
export function orderByChild(..._a) { return stub; }
export function orderByKey(..._a) { return stub; }
export function startAt(..._a) { return stub; }
export function endAt(..._a) { return stub; }
export function startAfter(..._a) { return stub; }
export function push(..._a) { return Promise.resolve({ key: "stub" }); }
export function set(..._a) { return Promise.resolve(); }
export function update(..._a) { return Promise.resolve(); }
export function remove(..._a) { return Promise.resolve(); }
export function runTransaction(_r, fn) { try {
    fn?.({ val: () => null });
}
catch { /* noop */ } return Promise.resolve({ committed: true, snapshot: snap() }); }
export function onDisconnect(..._a) { return stub; }
export function onChildAdded(..._a) { return () => { }; }
export function onChildChanged(..._a) { return () => { }; }
export function onChildRemoved(..._a) { return () => { }; }
export function serverTimestamp() { return 0; }
export function off(..._a) { }
/* ---------- Auth (firebase/auth + @/lib/firebase) ---------- */
const authObj = {
    currentUser: FAKE_USER,
    onAuthStateChanged: (cb) => { try {
        cb?.(FAKE_USER);
    }
    catch { /* noop */ } return () => { }; },
    signInWithPopup: async () => ({ user: FAKE_USER }),
    signOut: async () => { },
};
export const auth = authObj;
export function getAuth(..._a) { return authObj; }
export const googleProvider = {};
export function GoogleAuthProvider(..._a) { return {}; }
export function signInWithPopup(..._a) { return Promise.resolve({ user: FAKE_USER }); }
export function signOut(..._a) { return Promise.resolve(); }
export function onAuthStateChanged(_a, cb) { try {
    cb?.(FAKE_USER);
}
catch { /* noop */ } return () => { }; }
export function sendEmailVerification(..._a) { return Promise.resolve(); }
export function updateProfile(..._a) { return Promise.resolve(); }
export function signInWithEmailAndPassword(..._a) { return Promise.resolve({ user: FAKE_USER }); }
export function createUserWithEmailAndPassword(..._a) { return Promise.resolve({ user: FAKE_USER }); }
export function signInWithRedirect(..._a) { return Promise.resolve(); }
export function getRedirectResult(..._a) { return Promise.resolve({ user: FAKE_USER }); }
export function sendPasswordResetEmail(..._a) { return Promise.resolve(); }
export function setPersistence(..._a) { return Promise.resolve(); }
/* ---------- @/lib/firebase app surface ---------- */
export function AuthProvider({ children }) { return <>{children}</>; }
export function useAuth() {
    return { user: FAKE_USER, loading: false, logout: async () => { } };
}
