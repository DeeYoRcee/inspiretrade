/**
 * P181 — PARTNER PROMO BANNER STORAGE (partnerBannerSave) behavioral tests.
 * Driven against the REAL server logic with an injected db (the P175/P179
 * harness) whose get()/set() mirror firebase-admin semantics.
 *
 * Covered:
 *   §1  happy path — an approved partner saves a banner for THEIR OWN promo
 *       code: content-addressed publicMedia node + the partners/<uid>/banners
 *       row + the public media-get URL in the response;
 *   §2  idempotency — re-saving the IDENTICAL image lands on the SAME hash
 *       (no duplicate rows — the owner's duplicate-generation guard);
 *   §3  ownership — a foreign/unknown code is refused (403 CODE_NOT_OURS);
 *   §4  non-partner / non-approved → 403 NOT_A_PARTNER;
 *   §5  validation — unknown template 400, garbage data URL 400, oversized
 *       payload 413.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { partnerBannerSave } from "../api/_src/referral/partner-banner.ts";

/** 64×34 dark JPEG (the generator's real output shape, tiny). */
const JPEG_B64 =
  "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgMCAgMDAwMEAwMEBQgFBQQEBQoHBwYIDAoMDAsKCwsNDhIQDQ4RDgsLEBYQERMUFRUVDA8XGBYUGBIUFRT/2wBDAQMEBAUEBQkFBQkUDQsNFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBT/wAARCAAiAEADASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUF";
const JPEG_DATA_URL = `data:image/jpeg;base64,${JPEG_B64}`;
const JPEG_HASH = createHash("sha256").update(Buffer.from(JPEG_B64, "base64")).digest("hex").slice(0, 32);

function mkDb(tree: Record<string, any>) {
  const deepGet = (path: string) =>
    path.split("/").filter(Boolean).reduce((acc: any, k: string) => (acc == null ? acc : acc[k]), tree as any);
  const deepSet = (path: string, v: any) => {
    const parts = path.split("/").filter(Boolean);
    let acc = tree as any;
    for (let i = 0; i < parts.length - 1; i++) {
      if (typeof acc[parts[i]] !== "object" || acc[parts[i]] === null) acc[parts[i]] = {};
      acc = acc[parts[i]];
    }
    acc[parts[parts.length - 1]] = v;
  };
  return {
    db: {
      ref: (path: string) => ({
        get: async () => ({ val: () => deepGet(path), exists: () => deepGet(path) != null }),
        set: async (v: any) => { deepSet(path, v); },
        remove: async () => { deepSet(path, null); },
      }),
    },
    tree,
  };
}

function mkRes() {
  const res: any = { statusCode: 0, body: null };
  res.status = (code: number) => { res.statusCode = code; return res; };
  res.json = (payload: any) => { res.body = payload; return res; };
  return res;
}

const APPROVED = {
  uid: "partner-1",
  partners: {
    "partner-1": { status: "approved", name: "Test Partner", promoCode: { code: "GOLD10", at: 1 } },
  },
};

function saveReq(body: any) {
  return { method: "POST", body: JSON.stringify(body) };
}

test("P181 §1 — approved partner saves a banner for their own code (publicMedia + banners row + public URL)", async () => {
  const { db, tree } = mkDb(structuredClone(APPROVED));
  const res = mkRes();
  await partnerBannerSave(saveReq({ code: "GOLD10", template: "neon-trading", seed: 7, data: JPEG_DATA_URL }), res, { uid: "partner-1" }, db);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.ok, true);
  assert.equal(res.body.banner.hash, JPEG_HASH, "the node key is the sha256 content address");
  assert.equal(res.body.banner.url, `/api/admin?action=media-get&id=${JPEG_HASH}`);
  assert.match(String(tree.publicMedia[JPEG_HASH]), /^data:image\/jpeg;base64,/);
  const row = tree.partners["partner-1"].banners[JPEG_HASH];
  assert.equal(row.code, "GOLD10");
  assert.equal(row.template, "neon-trading");
  assert.equal(row.seed, 7);
  assert.equal(tree.publicMediaIndex[JPEG_HASH].kind, "partner-banner");
});

test("P181 §2 — re-saving the identical image is IDEMPOTENT (same hash, no duplicate rows)", async () => {
  const { db, tree } = mkDb(structuredClone(APPROVED));
  await partnerBannerSave(saveReq({ code: "GOLD10", template: "neon-trading", seed: 7, data: JPEG_DATA_URL }), mkRes(), { uid: "partner-1" }, db);
  await partnerBannerSave(saveReq({ code: "GOLD10", template: "neon-trading", seed: 7, data: JPEG_DATA_URL }), mkRes(), { uid: "partner-1" }, db);
  assert.equal(Object.keys(tree.publicMedia).length, 1, "one publicMedia node");
  assert.equal(Object.keys(tree.partners["partner-1"].banners).length, 1, "one banner row — no duplicates");
});

test("P181 §3 — a banner for a FOREIGN code is refused (403 CODE_NOT_OURS)", async () => {
  const { db, tree } = mkDb(structuredClone(APPROVED));
  const res = mkRes();
  await assert.rejects(
    partnerBannerSave(saveReq({ code: "OTHER1", template: "neon-trading", seed: 1, data: JPEG_DATA_URL }), res, { uid: "partner-1" }, db),
    (e: any) => e?.code === "CODE_NOT_OURS" || e?.status === 403,
  );
  assert.equal(tree.publicMedia, undefined, "nothing was stored");
});

test("P181 §4 — non-approved caller → 403 NOT_A_PARTNER", async () => {
  const { db } = mkDb({ partners: { u9: { status: "pending" } } });
  await assert.rejects(
    partnerBannerSave(saveReq({ code: "GOLD10", template: "neon-trading", seed: 1, data: JPEG_DATA_URL }), mkRes(), { uid: "u9" }, db),
    (e: any) => e?.code === "NOT_A_PARTNER" || e?.status === 403,
  );
});

test("P181 §5 — validation: unknown template 400 · garbage data URL 400 · oversized 413", async () => {
  const { db, tree } = mkDb(structuredClone(APPROVED));
  await assert.rejects(
    partnerBannerSave(saveReq({ code: "GOLD10", template: "casino-mode", seed: 1, data: JPEG_DATA_URL }), mkRes(), { uid: "partner-1" }, db),
    (e: any) => e?.code === "BAD_TEMPLATE" || e?.status === 400,
  );
  await assert.rejects(
    partnerBannerSave(saveReq({ code: "GOLD10", template: "neon-trading", seed: 1, data: "not-a-data-url" }), mkRes(), { uid: "partner-1" }, db),
    (e: any) => e?.code === "BAD_DATA_URL" || e?.status === 400,
  );
  const big = `data:image/jpeg;base64,${Buffer.alloc(2 * 1024 * 1024, 7).toString("base64")}`;
  await assert.rejects(
    partnerBannerSave(saveReq({ code: "GOLD10", template: "neon-trading", seed: 1, data: big }), mkRes(), { uid: "partner-1" }, db),
    (e: any) => e?.code === "TOO_LARGE" || e?.status === 413,
  );
  assert.equal(tree.publicMedia, undefined, "no invalid payload ever reached storage");
});
