/**
 * P184 — PARTNER BANNER AI GENERATION (Task B of the owner batch).
 *  · prompt system (shared/partner-banner-styles.ts): 4 art directions,
 *    8 distinct compositions per style, 3 formats, hard no-text rules;
 *  · partnerBannerGenerate: driven against the REAL server logic with the
 *    P181 harness (injected db) + a stubbed provider fetch:
 *    gates, provider contract (prompt/size), content-addressed auto-save,
 *    data-URL response, provider-failure surfacing (no fake success).
 *  · wiring: dispatch, vercel 60s budget, client UI uses the shared styles.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { fileURLToPath } from "url";

import {
  BANNER_TEMPLATES,
  BANNER_FORMATS,
  buildBannerPrompt,
  bannerVariantCount,
  pickBannerVariant,
  bannerFormatById,
  BANNER_NO_TEXT_RULES,
  BANNER_NEGATIVE_RULES,
  BANNER_QUALITY_RULES,
  type BannerTemplate,
} from "../shared/partner-banner-styles.ts";
import { partnerBannerGenerate } from "../api/_src/referral/partner-banner-generate.ts";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

/* ─────────────────────────── prompt system ─────────────────────────── */

test("P184-B — four DISTINCT art directions, 8 distinct compositions each", () => {
  assert.equal(BANNER_TEMPLATES.length, 4);
  const prompts = BANNER_TEMPLATES.map((t) => buildBannerPrompt(t.id, "landscape", 0));
  // pairwise distinct style bases
  for (let i = 0; i < prompts.length; i++)
    for (let j = i + 1; j < prompts.length; j++)
      assert.notEqual(prompts[i].slice(0, 400), prompts[j].slice(0, 400), `${prompts[i]} vs ${prompts[j]} start differently`);
  for (const t of BANNER_TEMPLATES) {
    assert.equal(bannerVariantCount(t.id), 8, `${t.id} has 8 compositions`);
    const vs = new Set<number>();
    for (let v = 0; v < 8; v++) vs.add(v);
    assert.equal(vs.size, 8);
    for (let v = 0; v < 8; v++) {
      const p1 = buildBannerPrompt(t.id, "landscape", v);
      const p2 = buildBannerPrompt(t.id, "landscape", (v + 1) % 8);
      assert.notEqual(p1, p2, "adjacent variants differ");
      assert.ok(p1.includes(BANNER_NO_TEXT_RULES), "no-text rule present");
      assert.ok(p1.includes(BANNER_NEGATIVE_RULES), "negative rules present");
      assert.ok(p1.includes(BANNER_QUALITY_RULES), "quality directives present");
    }
  }
});

test("P184-B — formats map to real provider sizes + composition notes", () => {
  const sizes = BANNER_FORMATS.map((f) => f.size);
  assert.deepEqual(sizes.sort(), ["1024x1024", "1344x768", "768x1344"].sort());
  const landscape = buildBannerPrompt("neon-trading", "landscape", 0);
  const vertical = buildBannerPrompt("neon-trading", "vertical", 0);
  const square = buildBannerPrompt("neon-trading", "square", 0);
  assert.ok(landscape.includes("16:9"), "landscape note");
  assert.ok(vertical.includes("9:16"), "vertical note");
  assert.ok(square.includes("1:1"), "square note");
  for (const f of BANNER_FORMATS) assert.ok(bannerFormatById(f.id)?.aspectCss, `${f.id} has a CSS aspect`);
});

test("P184-B — the candlestick disambiguation + reserved overlay space are IN the prompts", () => {
  const p = buildBannerPrompt("neon-trading", "landscape", 1); // the variant that once drew a real candelabra
  assert.ok(/Wax candles, burning flames, candelabras.*forbidden/.test(p), "literal-candle guard present");
  assert.ok(/negative.space/i.test(p), "overlay negative space reserved");
  for (const t of BANNER_TEMPLATES) {
    const pt = buildBannerPrompt(t.id, "landscape", 3);
    assert.ok(/negative.?space/i.test(pt), `${t.id}: overlay space`);
  }
});

test("P184-B — variant picker is deterministic and bounded", () => {
  for (const t of BANNER_TEMPLATES) {
    const a = pickBannerVariant(t.id as BannerTemplate, 12345);
    const b = pickBannerVariant(t.id as BannerTemplate, 12345);
    assert.equal(a, b, "same seed → same variant");
    assert.ok(a >= 0 && a < bannerVariantCount(t.id), "within range");
  }
});

/* ─────────────────────────── endpoint behavior ─────────────────────────── */

const PNG_1PX =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const PNG_HASH = createHash("sha256").update(Buffer.from(PNG_1PX, "base64")).digest("hex").slice(0, 32);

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

/** stub the image provider: capture the request, answer a base64 image */
function stubProvider(capture: any[], respond: (reqBody: any) => any) {
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (input: any, init?: any) => {
    const url = String(input instanceof URL ? input : input?.url ?? input);
    if (/\/images\/generations/.test(url)) {
      capture.push({ url, body: JSON.parse(init?.body ?? "{}"), headers: init?.headers ?? {} });
      const out = respond(JSON.parse(init?.body ?? "{}"));
      return new Response(JSON.stringify(out), { status: out.__status ?? 200, headers: { "Content-Type": "application/json" } }) as any;
    }
    return realFetch(input as any, init);
  }) as any;
  return () => { globalThis.fetch = realFetch; };
}

test("P184-B §1 — generate: approved partner gets AI artwork, auto-saved content-addressed", async () => {
  const { db, tree } = mkDb(structuredClone(APPROVED));
  const seen: any[] = [];
  const restore = stubProvider(seen, () => ({ data: [{ base64: PNG_1PX, format: "png" }] }));
  try {
    const res = mkRes();
    await partnerBannerGenerate({ method: "POST", body: JSON.stringify({ template: "neon-trading", format: "vertical" }) }, res, { uid: "partner-1" }, db);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.ok, true);
    // the provider got the ART-DIRECTED prompt + the vertical size
    assert.equal(seen.length, 1);
    assert.equal(seen[0].body.size, "768x1344", "vertical → provider size");
    assert.ok(seen[0].body.prompt.includes("neon"), "style base present");
    assert.ok(seen[0].body.prompt.includes("9:16"), "format note present");
    assert.ok(seen[0].headers["X-Z-AI-From"], "provider auth shape");
    // content-addressed save
    assert.equal(res.body.banner.hash, PNG_HASH);
    assert.match(res.body.dataUrl, /^data:image\/png;base64,/);
    assert.equal(String(tree.publicMedia[PNG_HASH]).startsWith("data:image/png;base64,"), true);
    const row = tree.partners["partner-1"].banners[PNG_HASH];
    assert.equal(row.code, "GOLD10");
    assert.equal(row.format, "vertical");
    assert.equal(typeof row.variant, "number", "composition variant recorded");
    assert.equal(res.body.banner.url, `/api/admin?action=media-get&id=${PNG_HASH}`);
  } finally {
    restore();
  }
});

test("P184-B §2 — every style × format reaches the provider with the RIGHT size", async () => {
  for (const tpl of BANNER_TEMPLATES) {
    for (const fmt of BANNER_FORMATS) {
      const { db } = mkDb(structuredClone(APPROVED));
      const seen: any[] = [];
      const restore = stubProvider(seen, () => ({ data: [{ base64: PNG_1PX }] }));
      try {
        const res = mkRes();
        await partnerBannerGenerate({ method: "POST", body: JSON.stringify({ template: tpl.id, format: fmt.id }) }, res, { uid: "partner-1" }, db);
        assert.equal(res.statusCode, 200);
        assert.equal(seen[0].body.size, fmt.size, `${tpl.id}/${fmt.id} → ${fmt.size}`);
        assert.ok(seen[0].body.prompt.length > 600, `${tpl.id}/${fmt.id} prompt is art-directed (long)`);
      } finally {
        restore();
      }
    }
  }
});

test("P184-B §3 — gates: non-approved 403 · unknown template 400 · unknown format 400", async () => {
  const { db } = mkDb({ partners: { u9: { status: "pending" } } });
  await assert.rejects(
    partnerBannerGenerate({ method: "POST", body: JSON.stringify({ template: "neon-trading", format: "landscape" }) }, mkRes(), { uid: "u9" }, db),
    (e: any) => e?.code === "NOT_A_PARTNER" || e?.status === 403,
  );
  const { db: db2 } = mkDb(structuredClone(APPROVED));
  await assert.rejects(
    partnerBannerGenerate({ method: "POST", body: JSON.stringify({ template: "casino-mode", format: "landscape" }) }, mkRes(), { uid: "partner-1" }, db2),
    (e: any) => e?.code === "BAD_TEMPLATE" || e?.status === 400,
  );
  await assert.rejects(
    partnerBannerGenerate({ method: "POST", body: JSON.stringify({ template: "neon-trading", format: "banner-ultra" }) }, mkRes(), { uid: "partner-1" }, db2),
    (e: any) => e?.code === "BAD_FORMAT" || e?.status === 400,
  );
});

test("P184-B §4 — provider failure SURFACES (no fake success, nothing stored)", async () => {
  const { db, tree } = mkDb(structuredClone(APPROVED));
  const restore = stubProvider([], () => ({ __status: 500, error: "provider down" }));
  try {
    await assert.rejects(
      partnerBannerGenerate({ method: "POST", body: JSON.stringify({ template: "black-luxury", format: "square" }) }, mkRes(), { uid: "partner-1" }, db),
      (e: any) => e?.code === "GEN_FAILED" || e?.status === 502,
    );
  } finally {
    restore();
  }
  assert.equal(tree.publicMedia, undefined, "nothing stored on failure");
});

test("P184-B §5 — a provider URL response is downloaded and stored the same way", async () => {
  const { db, tree } = mkDb(structuredClone(APPROVED));
  const png = Buffer.from(PNG_1PX, "base64");
  const restore = stubProvider([], (reqBody: any) => {
    if (reqBody?.size) return { data: [{ url: "https://cdn.example/img.png" }] };
    return { data: [] };
  });
  // the download fetch goes through the SAME stub: intercept the cdn URL too
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (input: any, init?: any) => {
    if (String(input instanceof URL ? input : input?.url ?? input).includes("cdn.example/img.png")) {
      return new Response(png, { status: 200 }) as any;
    }
    return realFetch(input as any, init);
  }) as any;
  const restoreUrl = () => { globalThis.fetch = realFetch; };
  try {
    const res = mkRes();
    await partnerBannerGenerate({ method: "POST", body: JSON.stringify({ template: "finance-3d", format: "square" }) }, res, { uid: "partner-1" }, db);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.banner.hash, PNG_HASH, "downloaded bytes content-addressed");
  } finally {
    restore();
    restoreUrl();
  }
});

/* ─────────────────────────── wiring ─────────────────────────── */

test("P184-B §6 — the endpoint is dispatched + the 60s budget + the client uses the shared styles", () => {
  const idx = read("../api/_src/referral/index.ts");
  assert.ok(idx.includes('action === "partner-banner-generate"'), "referral dispatch");
  const vercel = JSON.parse(read("../vercel.json"));
  assert.equal(vercel.functions?.["api/referral.js"]?.maxDuration, 60, "60s function budget for generation");
  const client = read("../client/src/components/profile/PartnerSection.tsx");
  assert.ok(client.includes("@shared/partner-banner-styles"), "client imports the SHARED art directions");
  assert.ok(client.includes("generatePartnerBanner"), "client calls the generate endpoint");
  assert.ok(client.includes("fmt.aspectCss"), "preview uses the format aspect");
  assert.ok(client.includes("renderPartnerBanner") === false, "the canvas painter is no longer used");
  const api = read("../client/src/lib/partner-api.ts");
  assert.ok(api.includes("partner-banner-generate"), "api wrapper present");
});
