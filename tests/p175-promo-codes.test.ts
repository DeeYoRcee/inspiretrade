/**
 * P175 — CUSTOM PARTNER PROMO CODES & REGISTRATION ATTRIBUTION.
 *
 * The owner's mandated cases, driven against the REAL server logic with an
 * injected db whose transaction() reproduces the REAL firebase-admin
 * semantics (locally-null first speculative pass; undefined = instant abort;
 * a VALUE = server round — the P119/P120 harness).
 *
 * Covered:
 *   §1  validatePromoCode — format, case-insensitivity (lowercase input
 *       normalizes to the uppercase refCodes key), reserved words, offensive
 *       words; the owner's example codes (INSPIRE/TRADER/GOLD/DEYO/SIGNAL)
 *       stay claimable.
 *   §2  partner-promo-set — unique claim, duplicate rejection (409), the
 *       case-insensitive duplicate, change-code releases the old slot,
 *       auto-link-code guard, not-a-partner 403, no-op repeat.
 *   §3  promo-check — partner-promo / partner-link / referral kinds, unknown
 *       code, public display name only for approved partners.
 *   §4  attribution — a promo code registration flows through the SAME
 *       referralApplyCore (referredBy + counter + invited case), self-
 *       referral block, duplicate/replay protection, existing ?ref= link
 *       codes unchanged, normal referral rewards intact, and the 7%
 *       commission settles ONCE for a promo-attributed customer (webhook
 *       replay idempotency).
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import { validatePromoCode, normalizePromoCode } from "../shared/partner-codes.ts";
import { partnerPromoSet, promoCheck } from "../api/_src/referral/partner.ts";
import { referralApplyCore } from "../api/_src/referral/index.ts";
import { creditPartnerCommission } from "../api/_src/lib/partner-ledger.ts";
import { HttpError } from "../api/_src/lib/firebase.ts";

type Node = Record<string, any>;

function makeAdminSdkRtdb(seed: Node = {}) {
  const tree: Node = JSON.parse(JSON.stringify(seed));
  const deepGet = (path: string): any =>
    path.split("/").reduce<any>((acc, k) => (acc == null ? undefined : acc[k]), tree) ?? null;
  const deepSet = (path: string, v: any) => {
    const keys = path.split("/");
    const last = keys.pop()!;
    let cur: any = tree;
    for (const k of keys) { if (typeof cur[k] !== "object" || cur[k] === null) cur[k] = {}; cur = cur[k]; }
    cur[last] = v;
  };
  let pushN = 0;
  const db = {
    ref(path: string) {
      return {
        get: async () => ({ val: () => deepGet(path), exists: () => deepGet(path) != null }),
        once: async () => ({ val: () => deepGet(path) }),
        set: async (v: any) => { deepSet(path, v); },
        push: (v: any) => {
          const key = `p${++pushN}`;
          if (v) deepSet(`${path}/${key}`, v);
          return { key, set: async (x: any) => { deepSet(`${path}/${key}`, x); } };
        },
        transaction: async (fn: (cur: any) => any) => {
          let next = fn(null); // locally-null speculative pass (fresh instance)
          if (next === undefined) return { committed: false, snapshot: { val: () => null } };
          const server = deepGet(path);
          next = fn(server); // server round with the REAL value
          if (next === undefined) return { committed: false, snapshot: { val: () => server } };
          if (JSON.stringify(next) === JSON.stringify(server)) {
            return { committed: false, snapshot: { val: () => server } };
          }
          deepSet(path, next);
          return { committed: true, snapshot: { val: () => next } };
        },
      };
    },
  };
  return { db, tree };
}

function makeRes() {
  const out: any = { statusCode: 200, body: null };
  out.status = (c: number) => { out.statusCode = c; return out; };
  out.json = (b: any) => { out.body = b; return out; };
  return out;
}

function promoSeed(): Node {
  return {
    refCodes: {
      K7MQX2A: "partnerUid", // the partner's AUTO referral-link code
      GOLDXX1: "otherPartner",
      PERSONAL: "plainUser", // a normal (non-partner) user's referral code
    },
    partners: {
      partnerUid: {
        status: "approved",
        name: "Deyo Media",
        counters: { clicks: 10, registered: 3, purchases: 1, promoRegistrations: 0 },
        balances: { pending: 0, available: 7, paid: 0, reversed: 0 },
      },
      otherPartner: { status: "approved", name: "Rival Partner" },
    },
    referrals: {
      partnerUid: { code: "K7MQX2A", createdAt: 1, count: 3 },
      plainUser: { code: "PERSONAL", createdAt: 1, count: 0 },
    },
  };
}

// ---------------------------------------------------------------------------
// §1 — pure validation
// ---------------------------------------------------------------------------
test("§1.1 valid codes normalize to uppercase (case-insensitive)", () => {
  assert.deepEqual(validatePromoCode("deyo"), { ok: true, code: "DEYO" });
  assert.deepEqual(validatePromoCode("  Trader "), { ok: true, code: "TRADER" });
  assert.deepEqual(validatePromoCode("signal24"), { ok: true, code: "SIGNAL24" });
  assert.equal(normalizePromoCode("g-o.l#d"), "GOLD"); // junk stripped
});

test("§1.2 bad format: too short / too long / non-alphanumeric leftover", () => {
  assert.equal(validatePromoCode("AB").ok, false);
  assert.equal(validatePromoCode("ABCDEFGHIJ1").ok, false); // 11 chars
  assert.equal(validatePromoCode("--").ok, false); // strips to empty
  if (validatePromoCode("--").ok === false) assert.equal((validatePromoCode("--") as any).error, "BAD_FORMAT");
});

test("§1.3 reserved words rejected (exact + substring); owner examples NOT reserved", () => {
  for (const code of ["ADMIN", "ADMINX", "ADMIN1", "OFFICIAL1", "SUPPORT", "MODERATOR7"]) {
    const r = validatePromoCode(code);
    assert.equal(r.ok, false, code);
    if (!r.ok) assert.equal(r.error, "RESERVED", code);
  }
  assert.equal(validatePromoCode("INSPIRETRADE").ok, false); // 12 chars → BAD_FORMAT (still unclaimable)
  for (const code of ["INSPIRE", "TRADER", "GOLD", "DEYO", "SIGNAL"]) {
    assert.deepEqual(validatePromoCode(code), { ok: true, code }, `${code} must stay claimable`);
  }
});

test("§1.4 offensive substrings rejected", () => {
  for (const code of ["FUCKU", "SHITSTORM", "PORNHUB1", "NAZI2"]) {
    const r = validatePromoCode(code);
    assert.equal(r.ok, false, code);
    if (!r.ok) assert.equal(r.error, "OFFENSIVE", code);
  }
});

// ---------------------------------------------------------------------------
// §2 — partner-promo-set (atomic claim on the shared refCodes index)
// ---------------------------------------------------------------------------
function promoReq(code: string) {
  return { method: "POST", url: "http://localhost/", body: JSON.stringify({ code }) };
}

test("§2.1 an approved partner claims a UNIQUE code (history + counter untouched)", async () => {
  const { db, tree } = makeAdminSdkRtdb(promoSeed());
  const res = makeRes();
  await partnerPromoSet(promoReq("deyo"), res, { uid: "partnerUid" }, db);
  assert.equal(res.body.ok, true);
  assert.equal(res.body.code, "DEYO");
  assert.equal(res.body.changed, false); // first code — created, not changed
  assert.equal(tree.refCodes.DEYO, "partnerUid");
  assert.equal(tree.partners.partnerUid.promoCode.code, "DEYO");
  const hist = Object.values(tree.partners.partnerUid.promoHistory || {}) as any[];
  assert.equal(hist.length, 1);
  assert.equal(hist[0].action, "created");
});

test("§2.2 duplicate rejection — a code owned by ANOTHER partner can never be claimed", async () => {
  const { db } = makeAdminSdkRtdb(promoSeed());
  const res = makeRes();
  await assert.rejects(
    () => partnerPromoSet(promoReq("GOLDXX1"), res, { uid: "partnerUid" }, db),
    (e: HttpError) => e.status === 409 && e.code === "CODE_TAKEN",
  );
});

test("§2.3 the duplicate check is CASE-INSENSITIVE (lowercase input hits the same slot)", async () => {
  const { db, tree } = makeAdminSdkRtdb(promoSeed());
  const res = makeRes();
  await assert.rejects(
    () => partnerPromoSet(promoReq("goldxx1"), res, { uid: "partnerUid" }, db),
    (e: HttpError) => e.status === 409 && e.code === "CODE_TAKEN",
  );
  assert.equal(tree.refCodes.GOLDXX1, "otherPartner"); // ownership unchanged
});

test("§2.4 reserved / offensive / malformed codes rejected server-side", async () => {
  const { db, tree } = makeAdminSdkRtdb(promoSeed());
  await assert.rejects(
    () => partnerPromoSet(promoReq("ADMIN"), makeRes(), { uid: "partnerUid" }, db),
    (e: HttpError) => e.status === 400 && e.code === "CODE_RESERVED",
  );
  await assert.rejects(
    () => partnerPromoSet(promoReq("FUCKU"), makeRes(), { uid: "partnerUid" }, db),
    (e: HttpError) => e.status === 400 && e.code === "CODE_OFFENSIVE",
  );
  await assert.rejects(
    () => partnerPromoSet(promoReq("AB"), makeRes(), { uid: "partnerUid" }, db),
    (e: HttpError) => e.status === 400 && e.code === "BAD_CODE",
  );
  assert.equal(tree.refCodes.ADMIN, undefined); // nothing written
});

test("§2.5 only APPROVED partners manage codes (pending → 403)", async () => {
  const { db } = makeAdminSdkRtdb(promoSeed());
  const pendingSeed = makeAdminSdkRtdb({ ...promoSeed(), partners: { ...promoSeed().partners, partnerUid: { ...promoSeed().partners.partnerUid, status: "pending" } } });
  await assert.rejects(
    () => partnerPromoSet(promoReq("DEYO"), makeRes(), { uid: "partnerUid" }, pendingSeed.db),
    (e: HttpError) => e.status === 403 && e.code === "NOT_A_PARTNER",
  );
  await assert.rejects(
    () => partnerPromoSet(promoReq("DEYO"), makeRes(), { uid: "stranger" }, db),
    (e: HttpError) => e.status === 403 && e.code === "NOT_A_PARTNER",
  );
});

test("§2.6 changing the code releases the OLD slot and keeps the auto link code", async () => {
  const { db, tree } = makeAdminSdkRtdb(promoSeed());
  await partnerPromoSet(promoReq("DEYO"), makeRes(), { uid: "partnerUid" }, db);
  const res = makeRes();
  await partnerPromoSet(promoReq("DEYOSIGNAL"), res, { uid: "partnerUid" }, db);
  assert.equal(res.body.changed, true);
  assert.equal(tree.refCodes.DEYO, null); // old custom code released
  assert.equal(tree.refCodes.DEYOSIGNAL, "partnerUid");
  assert.equal(tree.refCodes.K7MQX2A, "partnerUid"); // AUTO link code untouched
  const hist = Object.values(tree.partners.partnerUid.promoHistory || {}) as any[];
  assert.equal(hist.length, 2);
  assert.equal(hist[1].action, "changed");
});

test("§2.7 a partner can never claim their own AUTO referral-link code as the custom code", async () => {
  const { db, tree } = makeAdminSdkRtdb(promoSeed());
  await assert.rejects(
    () => partnerPromoSet(promoReq("K7MQX2A"), makeRes(), { uid: "partnerUid" }, db),
    (e: HttpError) => e.status === 400 && e.code === "IS_AUTO_CODE",
  );
  assert.equal(tree.refCodes.K7MQX2A, "partnerUid"); // link system intact
});

test("§2.8 repeating the SAME code is a no-op (no double history rows)", async () => {
  const { db, tree } = makeAdminSdkRtdb(promoSeed());
  await partnerPromoSet(promoReq("DEYO"), makeRes(), { uid: "partnerUid" }, db);
  const res = makeRes();
  await partnerPromoSet(promoReq("DEYO"), res, { uid: "partnerUid" }, db);
  assert.equal(res.body.changed, false);
  const hist = Object.values(tree.partners.partnerUid.promoHistory || {}) as any[];
  assert.equal(hist.length, 1);
});

// ---------------------------------------------------------------------------
// §3 — promo-check (public, read-only)
// ---------------------------------------------------------------------------
function checkReq(code: string) {
  return { method: "GET", url: `http://localhost/?action=promo-check&code=${encodeURIComponent(code)}`, body: "" };
}

test("§3.1 a partner's promo code resolves with the public display name", async () => {
  const { db } = makeAdminSdkRtdb(promoSeed());
  await partnerPromoSet(promoReq("DEYO"), makeRes(), { uid: "partnerUid" }, db);
  const res = makeRes();
  await promoCheck(checkReq("deyo"), res, db); // lowercase query — case-insensitive
  assert.equal(res.body.valid, true);
  assert.equal(res.body.kind, "partner-promo");
  assert.equal(res.body.name, "Deyo Media");
  assert.equal(res.body.uid, undefined); // never leaks the uid
});

test("§3.2 a partner's LINK code and a plain user's code resolve distinctly", async () => {
  const { db } = makeAdminSdkRtdb(promoSeed());
  const link = makeRes();
  await promoCheck(checkReq("K7MQX2A"), link, db);
  assert.equal(link.body.valid, true);
  assert.equal(link.body.kind, "partner-link");
  const plain = makeRes();
  await promoCheck(checkReq("PERSONAL"), plain, db);
  assert.equal(plain.body.valid, true);
  assert.equal(plain.body.kind, "referral");
  assert.equal(plain.body.name, null); // non-partners expose no name
});

test("§3.3 unknown / malformed codes answer invalid (never throw)", async () => {
  const { db } = makeAdminSdkRtdb(promoSeed());
  const unknown = makeRes();
  await promoCheck(checkReq("NOBODY"), unknown, db);
  assert.equal(unknown.body.valid, false);
  assert.equal(unknown.body.error, "NOT_FOUND");
  const bad = makeRes();
  await promoCheck(checkReq("AB"), bad, db);
  assert.equal(bad.body.valid, false);
  assert.equal(bad.body.error, "BAD_FORMAT");
});

// ---------------------------------------------------------------------------
// §4 — attribution: promo codes ride the SAME referralApplyCore + commission
// ---------------------------------------------------------------------------
function applyReq() {
  return { uid: "newUser", code: "PROMO1", clickedAt: null, accountCreatedAt: Date.now() };
}

test("§4.1 registration with a promo code attributes through the SAME core", async () => {
  const seed = promoSeed();
  seed.refCodes.PROMO1 = "partnerUid";
  const { db, tree } = makeAdminSdkRtdb(seed);
  const core = await referralApplyCore(db, applyReq());
  assert.equal(core.ok, true);
  assert.equal(core.referrerUid, "partnerUid");
  assert.equal(tree.referrals.newUser.referredBy, "partnerUid");
  assert.equal(tree.referrals.newUser.referredByCode, "PROMO1");
  assert.equal(tree.referrals.partnerUid.count, 4); // 3 + 1
  assert.equal(tree.economy.newUser.cases, 1); // normal referral reward intact (P90.4)
});

test("§4.2 self-referral via one's own promo code is blocked", async () => {
  const seed = promoSeed();
  seed.refCodes.MYCODE = "partnerUid";
  const { db, tree } = makeAdminSdkRtdb(seed);
  await assert.rejects(
    () => referralApplyCore(db, { uid: "partnerUid", code: "MYCODE", clickedAt: null, accountCreatedAt: Date.now() }),
    (e: HttpError) => e.status === 400 && e.code === "SELF_REFERRAL",
  );
  assert.equal(tree.referrals.partnerUid.count, 3); // unchanged
});

test("§4.3 duplicate/replay registration can never re-attribute (once per account)", async () => {
  const seed = promoSeed();
  seed.refCodes.PROMO1 = "partnerUid";
  const { db, tree } = makeAdminSdkRtdb(seed);
  await referralApplyCore(db, applyReq());
  await assert.rejects(
    () => referralApplyCore(db, applyReq()),
    (e: HttpError) => e.status === 409 && e.code === "ALREADY_REFERRED",
  );
  assert.equal(tree.referrals.partnerUid.count, 4); // not 5 — no double count
  assert.equal(tree.economy.newUser.cases, 1); // not 2 — no double reward
});

test("§4.4 an EXISTING ?ref= link code still attributes identically (not broken)", async () => {
  const seed = promoSeed();
  seed.refCodes.K7MQX2A = "partnerUid"; // the partner's auto link code
  const { db, tree } = makeAdminSdkRtdb(seed);
  const core = await referralApplyCore(db, { ...applyReq(), code: "K7MQX2A" });
  assert.equal(core.ok, true);
  assert.equal(tree.referrals.newUser.referredByCode, "K7MQX2A");
  assert.equal(tree.referrals.newUser.referredBy, "partnerUid");
});

test("§4.5 a promo-attributed customer's purchase settles the 7% commission ONCE (webhook replay idempotent)", async () => {
  const seed = promoSeed();
  seed.refCodes.PROMO1 = "partnerUid";
  seed.referrals.newUser = { referredBy: "partnerUid", referredByCode: "PROMO1", referredAt: Date.now() };
  // §4.5 measures the counter DELTA from this purchase alone
  (seed.partners as any).partnerUid.counters = { clicks: 10, registered: 3, purchases: 0, promoRegistrations: 0 };
  const { db, tree } = makeAdminSdkRtdb(seed);
  const args = {
    source: "402pay" as const,
    artifactId: "pay-123",
    customerUid: "newUser",
    priceUsd: 100,
    kind: "2step",
  };
  const first = await creditPartnerCommission(args, db);
  assert.equal(first.created, true);
  const replay = await creditPartnerCommission(args, db);
  assert.equal(replay.created, false); // deterministic row id — never twice
  const rows = Object.values(tree.partnerCommissions || {}) as any[];
  assert.equal(rows.length, 1);
  assert.equal(rows[0].amountUsd, 7); // 7% of $100
  assert.equal(rows[0].partnerUid, "partnerUid");
  assert.equal(tree.partners.partnerUid.counters.purchases, 1);
});
