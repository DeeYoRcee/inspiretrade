/**
 * P205 — in-memory Firebase/quotes mocks used by the close-position repro.
 * Every mock the store touches, one module; the loader shims re-export from
 * here so the REAL api/_src/trading/store.ts runs unmodified.
 */

const docs = new Map();
const log = [];
const ledger = [];

const api = { docs, log, ledger };
globalThis.__p205StoreAPI = api;

function normPath(p) { return p.replace(/^\/+/, "").replace(/\/+$/, ""); }
function childrenOf(prefix) {
  const out = [];
  for (const [p, data] of docs) {
    if (p.startsWith(prefix + "/") && p.slice(prefix.length + 1).split("/").length === 1) {
      out.push({ id: p.slice(prefix.length + 1), data });
    }
  }
  return out;
}
function applyS(data, cur) {
  const out = { ...(data || {}) };
  for (const k of Object.keys(out)) {
    const v = out[k];
    if (v && typeof v === "object" && v.__increment !== undefined) {
      out[k] = Math.round(((Number(cur?.[k]) || 0) + v.__increment) * 100) / 100;
    }
  }
  return out;
}
function docRef(fullPath) {
  const p = normPath(fullPath);
  const segs = p.split("/");
  return {
    __kind: "doc", id: segs[segs.length - 1], path: p,
    async get() {
      const data = docs.get(p);
      return { exists: data !== undefined, data: () => (data === undefined ? undefined : { ...data }), id: this.id };
    },
    set(data, opts) {
      log.push({ op: opts?.merge ? "set-merge" : "set", path: p });
      const cur = docs.get(p) || {};
      docs.set(p, opts?.merge ? { ...cur, ...applyS(data, cur) } : applyS(data, {}));
    },
    update(data) {
      log.push({ op: "update", path: p });
      const cur = docs.get(p);
      if (cur === undefined) throw new Error("No document to update: " + p);
      docs.set(p, { ...cur, ...applyS(data, cur) });
    },
    delete() { log.push({ op: "delete", path: p }); docs.delete(p); },
    collection(sub) { return collRef(`${p}/${sub}`); },
  };
}
function collRef(p) {
  return {
    __kind: "collection", path: p,
    doc(id) { return docRef(p + "/" + (id || "auto" + Math.random().toString(36).slice(2, 10))); },
    async get() {
      const kids = childrenOf(p);
      return { empty: kids.length === 0, size: kids.length, docs: kids.map((k) => ({ id: k.id, data: () => ({ ...k.data }), exists: true })) };
    },
    where() { return this; }, orderBy() { return this; }, limit() { return this; },
    async add(data) { const d = docRef(p + "/" + Math.random().toString(36).slice(2, 12)); d.set(data); return d; },
  };
}
function makeTx() {
  return {
    async get(ref) { return ref.get(); },
    set(ref, data, opts) { ref.set(data, opts); },
    update(ref, data) { ref.update(data); },
    delete(ref) { ref.delete(); },
  };
}

export class HttpError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}

export function firestore() {
  return {
    collection: (p) => collRef(p),
    doc: (p) => docRef(p),
    runTransaction: async (fn) => fn(makeTx()),
    batch: () => ({ set() {}, update() {}, delete() {}, commit: async () => {} }),
  };
}
export const db = firestore;

export function rtdb() {
  return {
    ref: (p) => ({
      async get() { return { val: () => docs.get("rtdb:" + p) ?? null }; },
      async once() { return { val: () => docs.get("rtdb:" + p) ?? null }; },
      async update(u) { docs.set("rtdb:" + p, { ...(docs.get("rtdb:" + p) || {}), ...u }); },
      async set(v) { docs.set("rtdb:" + p, v); },
      async remove() { docs.delete("rtdb:" + p); },
      push(v) { const k = "push" + Math.random().toString(36).slice(2, 8); docs.set("rtdb:" + p + "/" + k, v); return { key: k }; },
      async transaction(fn) {
        const cur = docs.get("rtdb:" + p) ?? null;
        const next = fn(cur);
        if (next !== undefined) docs.set("rtdb:" + p, next);
        return { committed: true, snapshot: { val: () => next } };
      },
    }),
  };
}

export async function logLedger(e) { ledger.push(e); }

// ---- firebase-admin namespace ----
const FieldValue = { increment: (n) => ({ __increment: n }), arrayUnion: (x) => ({ __arrayUnion: x }) };
export const admin = {
  firestore: Object.assign(() => firestore(), { FieldValue, Timestamp: { now: () => ({ toDate: () => new Date() }) } }),
  database: () => rtdb(),
  auth: () => ({ verifyIdToken: async () => { throw new Error("auth mocked"); } }),
  credential: { cert: () => ({}) },
  initializeApp: () => ({}),
  apps: [],
};
export default admin;

// ---- trading/prices ----
export async function getQuotes(symbols) {
  const q = globalThis.__p205Quotes || {};
  const out = {};
  for (const s of symbols || []) if (q[s]) out[s] = { ...q[s] };
  return out;
}
export function withConversionSymbols(symbols) { return [...new Set([...(symbols || []), "USD"])]; }
export function quoteHealth() { return {}; }

// ---- lib/notify ----
export async function pushNotif() {}
export async function pushTradeDigestNotif() {}
export function utcDayKey(ts) { return new Date(ts).toISOString().slice(0, 10); }
export function r2(n) { return Math.round(Number(n) * 100) / 100; }

// ---- lib/platform ----
export async function getPlatformSettings() { return { commissionPerLotUsd: globalThis.__p205Commission || 0 }; }
export async function writeAdminAlert() {}

// ---- lib/trade-xp ----
export async function awardTradeProfitXp() { return null; }

// ---- lib/prestige ----
export async function syncPrestigeUnlocks() { return []; }

// ---- lib/mail ----
export async function sendPayoutEmail() {}
export async function sendMail() {}
