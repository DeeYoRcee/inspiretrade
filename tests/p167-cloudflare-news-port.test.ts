/**
 * P167 — Cloudflare migration pins: the routing table, the RTDB REST shim,
 * and the byte-faithful news port contract.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const read = (p: string): string => readFileSync(fileURLToPath(new URL(p, import.meta.url)), "utf8");

test("P167 §1 — routing table: news on the worker, everything else passthrough", async () => {
  const w = await import("../cloudflare/src/worker.ts");
  assert.equal(w.routeDecision("/api/news"), "news", "the high-frequency public endpoint runs on Cloudflare");
  assert.equal(w.routeDecision("/api/news?x=1".split("?")[0]), "news");
  assert.equal(w.routeDecision("/api/trading"), "proxy", "financial authority stays on Vercel");
  assert.equal(w.routeDecision("/api/wallet"), "proxy");
  assert.equal(w.routeDecision("/api/quotes"), "proxy");
  assert.equal(w.routeDecision("/api/admin"), "proxy");
  assert.equal(w.routeDecision("/api/newsniff"), "proxy", "exact path match only — no prefix leaks");
  const src = read("../cloudflare/wrangler.jsonc");
  assert.ok(src.includes('"not_found_handling": "single-page-application"'), "wouter SPA fallback");
  assert.ok(src.includes('"run_worker_first": ["/api/*"]'), "assets stay on the free pipeline; only /api/* runs the worker");
});

test("P167 §2 — RTDB REST shim: memory mode, RS256 JWT round-trip, REST verbs", async (t) => {
  const mod = await import("../cloudflare/src/rtdb-rest.ts");

  // default: memory-only mode — throws nothing, degrades like the module expects
  mod.configureRtdb(null);
  assert.equal(mod.rtdbConfigured(), false);
  const snap = await mod.rtdb().ref("newsTrans/en").get();
  assert.equal(snap.exists(), false, "memory mode reads miss");
  await mod.rtdb().ref("newsTrans/en").set({}); // no-op, no throw

  // real mode: generate an RSA key, sign, exchange, then REST get/set/update
  const kp = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" } as unknown as AlgorithmIdentifier, true, ["sign", "verify"]) as unknown as { privateKey: CryptoKey; publicKey: CryptoKey };
  const pkcs8 = await crypto.subtle.exportKey("pkcs8", kp.privateKey);
  const b64 = Buffer.from(new Uint8Array(pkcs8)).toString("base64");
  const pem = `-----BEGIN PRIVATE KEY-----\n${b64.replace(/(.{64})/g, "$1\n").trim()}\n-----END PRIVATE KEY-----`;
  const email = "sa@test-project.iam.gserviceaccount.com";
  mod.configureRtdb({ databaseUrl: "https://test-db.firebaseio.com", serviceAccountJson: JSON.stringify({ client_email: email, private_key: pem }) });

  const calls: { url: string; method: string; body?: string }[] = [];
  const realFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = realFetch; });
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method || "GET";
    calls.push({ url, method, body: init?.body != null ? String(init.body) : undefined });
    if (url.startsWith("https://oauth2.googleapis.com/token")) {
      return new Response(JSON.stringify({ access_token: "tok123", expires_in: 3600 }), { status: 200 });
    }
    if (url.includes("/newsTrans/en.json")) {
      return new Response(JSON.stringify({ hash1: { t: "translated", at: Date.now() } }), { status: 200 });
    }
    return new Response("{}", { status: 200 });
  }) as typeof fetch;

  // get() → snapshot semantics identical to firebase-admin
  const got = await mod.rtdb().ref("newsTrans/en").get();
  assert.equal(got.exists(), true);
  assert.equal((got.val() as { hash1: { t: string } }).hash1.t, "translated");
  const getUrl = calls.find((c) => c.url.includes("/newsTrans/en.json") && c.method === "GET")!;
  assert.ok(getUrl.url.startsWith("https://test-db.firebaseio.com/newsTrans/en.json?access_token=tok123"), "REST GET on the exact node with the OAuth token");
  await mod.rtdb().ref("x").set({ a: 1 });
  assert.equal(calls.find((c) => c.method === "PUT")?.method, "PUT", "set() = whole-node PUT");
  await mod.rtdb().ref("x").update({ b: 2 });
  assert.equal(calls.find((c) => c.method === "PATCH")?.method, "PATCH", "update() = merge PATCH");

  // the OAuth assertion is a real RS256 JWT for the service account
  const tokenCall = calls.find((c) => c.url.startsWith("https://oauth2.googleapis.com/token"))!;
  const params = new URLSearchParams(tokenCall.body!);
  assert.equal(params.get("grant_type"), "urn:ietf:params:oauth:grant-type:jwt-bearer");
  const jwt = params.get("assertion")!;
  const [h, p, sig] = jwt.split(".");
  assert.equal(JSON.parse(Buffer.from(h, "base64url").toString()).alg, "RS256");
  const claims = JSON.parse(Buffer.from(p, "base64url").toString());
  assert.equal(claims.iss, email);
  assert.ok(claims.scope.includes("auth/firebase.database"), "RTDB scope");
  const spki = await crypto.subtle.exportKey("spki", kp.publicKey);
  const pub = await crypto.subtle.importKey("spki", spki, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" } as unknown as AlgorithmIdentifier, false, ["verify"]);
  const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", pub, Buffer.from(sig, "base64url"), Buffer.from(`${h}.${p}`));
  assert.equal(ok, true, "the JWT signature verifies against the service-account public key");

  mod.configureRtdb(null); // restore memory mode for other tests
});

test("P167 §3 — the news port is the Vercel module with EXACTLY one import change", async () => {
  const mod = (await import("../cloudflare/src/news/index.ts")) as { default: unknown };
  assert.equal(typeof mod.default, "function", "the ported handler exports the same default entrypoint");

  // byte-faithful port proof: reconstruct the port from the source and compare
  const src = read("../api/_src/news/index.ts");
  const port = read("../cloudflare/src/news/index.ts");
  const swapped = src
    .replace('import { rtdb } from "../lib/firebase";', 'import { rtdb } from "../rtdb-rest.ts";')
    .replace('import { musicSearch, musicStream } from "../music/index";', 'import { musicSearch, musicStream } from "../music/index.ts";')
    .replace('from "../../../shared/econ";', 'from "../../../shared/econ.ts";');
  const header =
    "/**\n * CLOUDFLARE PORT (P167) — copied byte-for-byte from api/_src/news/index.ts with\n" +
    " * exactly ONE change: the firebase-admin rtdb import is swapped for the REST\n" +
    " * shim (../rtdb-rest). Re-sync from the source module when it changes; keep\n" +
    " * this file's logic identical — the response contract must never diverge.\n" +
    " *\n * GET /api/news";
  assert.equal(port, header + swapped.replace("/**\n * GET /api/news", ""), "no silent logic divergence from the Vercel module");
  assert.ok(!/from ["']firebase/.test(port), "no firebase-admin import anywhere in the worker graph");
});

test("P167 §4 — news response contract preserved (shape equals the Vercel handler)", async (t) => {
  const { default: handler } = (await import("../cloudflare/src/news/index.ts")) as { default: (req: unknown, res: unknown) => Promise<unknown> };
  const realFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = realFetch; });
  const rss = (title: string, link: string) =>
    `<?xml version="1.0"?><rss version="2.0"><channel><item><title>${title}</title><link>${link}</link><description>d</description><pubDate>Wed, 10 Dec 2026 10:00:00 GMT</pubDate></item></channel></rss>`;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes("faireconomy.media")) {
      return new Response(JSON.stringify([]), { status: 200 });
    }
    return new Response(rss("Gold rally lifts XAUUSD to record", "https://example.com/a1"), { status: 200 });
  }) as typeof fetch;

  const shim = {
    code: 200,
    headers: new Map<string, string>(),
    body: null as string | null,
    status(c: number) { this.code = c; return this; },
    json(o: unknown) { this.body = JSON.stringify(o); return this; },
    text(x: string) { this.body = x; return this; },
    setHeader(k: string, v: string) { this.headers.set(k, v); },
  };
  await handler({ method: "GET", url: "http://localhost/api/news?lang=en" }, shim);
  const data = JSON.parse(shim.body!);
  // the exact top-level contract the client and the alert engine rely on
  assert.equal(data.ok, true);
  assert.equal(data.lang, "en");
  assert.equal(typeof data.updatedAt, "number");
  assert.equal(typeof data.count, "number");
  assert.ok(Array.isArray(data.items));
  assert.ok(Array.isArray(data.calendar));
  assert.equal(typeof data.calendarOk, "boolean");
  const item = data.items[0];
  if (item) {
    for (const key of ["title", "link", "source", "publishedAt", "symbols"]) {
      assert.ok(key in item, `item carries ${key} like the Vercel response`);
    }
  }
});
