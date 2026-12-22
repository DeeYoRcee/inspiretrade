export const FAKE_USER = { uid: "testuid", displayName: "Tester", email: "test@example.com", photoURL: null };
const snap = (val = null) => ({ val: () => (val === null ? null : typeof val === "function" ? null : val), exists: () => val != null, key: null, forEach: () => false });
const stub = {
    ref: (..._a) => stub,
    child: () => stub,
    on: (_e, cb) => { try {
        cb?.(snap());
    }
    catch { /* noop */ } return stub; },
    off: () => stub,
    once: async (_e) => snap(),
    get: async (_o) => snap(),
    set: async () => { },
    update: async () => { },
    remove: async () => { },
    push: async () => ({ key: "stub" }),
    onDisconnect: () => stub,
    transaction: async (fn) => { try {
        fn?.({ val: () => null });
    }
    catch { /* noop */ } return { committed: true, snapshot: snap() }; },
    keepSynced: () => { },
    orderByKey: () => stub,
    orderByChild: () => stub,
    limitToLast: () => stub,
    limitToFirst: () => stub,
    startAfter: () => stub,
    startAt: () => stub,
    endAt: () => stub,
    query: () => stub,
};
export const db = stub;
export function getDatabase(..._a) { return stub; }
export const auth = {
    currentUser: { ...FAKE_USER, emailVerified: true, metadata: {}, providerData: [], reload: async () => { }, getIdToken: async () => "stub" },
    onAuthStateChanged: (fn) => { try {
        fn({ ...FAKE_USER, emailVerified: true });
    }
    catch { /* noop */ } return () => { }; },
    signOut: async () => { },
};
export const googleProvider = {};
// firebase/database function surface (stubbed — the `db` here is our stub)
export function ref(..._a) { return stub; }
export function onValue(_ref, cb, _err) { try {
    cb?.(snap());
}
catch { /* noop */ } return () => { }; }
export function get(..._a) { return Promise.resolve(snap()); }
export function query(..._a) { return stub; }
export function limitToLast(..._a) { return stub; }
export function push(..._a) { return Promise.resolve({ key: "stub" }); }
export function remove(..._a) { return Promise.resolve(); }
export function onChildAdded(..._a) { return () => { }; }
export function onChildChanged(..._a) { return () => { }; }
export function onChildRemoved(..._a) { return () => { }; }
export function serverTimestamp() { return 0; }
export function off(..._a) { }
export function set(..._a) { return Promise.resolve(); }
export function update(..._a) { return Promise.resolve(); }
export function runTransaction(..._a) { return Promise.resolve({ committed: true, snapshot: snap() }); }
export function createUserWithEmailAndPassword(..._a) { return Promise.resolve({ user: auth.currentUser }); }
export function signInWithEmailAndPassword(..._a) { return Promise.resolve({ user: auth.currentUser }); }
export function sendEmailVerification(..._a) { return Promise.resolve(); }
export function sendPasswordResetEmail(..._a) { return Promise.resolve(); }
export function updateProfile(..._a) { return Promise.resolve(); }
export function signInWithRedirect(..._a) { return Promise.resolve(); }
// firebase/auth function surface
export function getAuth(..._a) { return auth; }
export function signOut(..._a) { return Promise.resolve(); }
export function onAuthStateChanged(_a, fn) { try {
    fn({ ...FAKE_USER, emailVerified: true });
}
catch { /* noop */ } return () => { }; }
export function GoogleAuthProvider(..._a) { return {}; }
GoogleAuthProvider.credential = () => ({});
export function signInWithPopup(..._a) { return Promise.resolve({ user: auth.currentUser }); }
export function setPersistence(..._a) { return Promise.resolve(); }
export const browserLocalPersistence = {};
