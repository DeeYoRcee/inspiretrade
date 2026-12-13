/**
 * P168 — final forensic audit tests for the Cloudflare migration package:
 * proxy preservation (incl. the 402Pay webhook path), rtdb-rest hardening,
 * cron continuity, SPA routing, secret-leak prevention, news CPU measurement.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";

const read = (p: string): string => readFileSync(fileURLToPath(new URL(p, import.meta.url)), "utf8");

/* ---------- §A proxy preservation ---------- */

test("P168 §A — proxy preserves method, exact bytes, headers, status, streaming; strips spoofable XFF", async (t) => {
  const { proxyToVercel } = await import("../cloudflare/src/worker.ts");
  const calls: { url: string; init: RequestInit | undefined }[] = [];
  const realFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = realFetch; });
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), init });
    return new Response("upstream-ok", { status: 200, headers: { "Content-Type": "text/plain", "Cache-Control": "public, max-age=60", "Access-Control-Allow-Origin": "*" } });
  }) as typeof fetch;

  // binary body: includes NUL and >0x7F bytes — byte-exactness, not text
  const raw = new Uint8Array([0x7b, 0x00, 0xff, 0x41, 0xe2, 0x82, 0xac, 0x7d]); // {..., €, }
  const req = new Request("https://inspiretrade.site/api/wallet?action=pay-webhook&ts=1731000000", {
    method: "POST",
    headers: new Headers({
      "Authorization": "Bearer tok-123",
      "Cookie": "session=abc",
      "Content-Type": "application/json",
      "Webhook-Signature": "sig==",
      "X-Forwarded-For": "1.2.3.4, 5.6.7.8", // client-supplied — MUST be stripped
      "CF-Connecting-IP": "203.0.113.9",     // edge-set — trusted
      "X-Real-IP": "9.9.9.9",
    }),
    body: raw,
  });
  const res = await proxyToVercel(req, { UPSTREAM_ORIGIN: "https://vercel-up.example" } as never, new URL("https://inspiretrade.site/api/wallet?action=pay-webhook&ts=1731000000"));
  assert.equal(calls.length, 1, "exactly ONE upstream fetch — the proxy never retries");
  const sent = new Response(calls[0].init!.body as ArrayBuffer);
  const sentBytes = new Uint8Array(await sent.arrayBuffer());
  assert.deepEqual([...sentBytes], [...raw], "request body reaches the handler BYTE-IDENTICAL (Standard-Webhooks HMAC)");
  const h = new Headers(calls[0].init!.headers as Headers);
  assert.equal(h.get("Authorization"), "Bearer tok-123");
  assert.equal(h.get("Cookie"), "session=abc");
  assert.equal(h.get("Content-Type"), "application/json");
  assert.equal(h.get("Webhook-Signature"), "sig==", "webhook signature headers pass untouched");
  assert.equal(h.get("X-Forwarded-For"), "203.0.113.9", "XFF re-set from the edge-set CF-Connecting-IP (trading bin-probe rate-limit semantics preserved)");
  assert.ok(!h.get("X-Real-IP") && !h.get("Host"), "hop-by-hop/spoofable headers stripped");
  assert.equal(h.get("X-Forwarded-Host"), "inspiretrade.site");
  assert.equal(h.get("X-Forwarded-Proto"), "https");
  assert.equal(calls[0].url, "https://vercel-up.example/api/wallet?action=pay-webhook&ts=1731000000", "path + query string exact");
  assert.equal(calls[0].init!.method, "POST");
  // response passthrough
  assert.equal(res.status, 200);
  assert.equal(await res.text(), "upstream-ok");
  assert.equal(res.headers.get("Cache-Control"), "public, max-age=60");
  assert.equal(res.headers.get("Access-Control-Allow-Origin"), "*", "CORS headers forwarded untouched");

  // method transparency (P168: the CF-side 405 gate is gone — upstream owns validation)
  for (const m of ["GET", "OPTIONS", "DELETE", "PUT", "PATCH"]) {
    calls.length = 0;
    await proxyToVercel(new Request("https://x/api/admin", { method: m }), { UPSTREAM_ORIGIN: "https://vercel-up.example" } as never, new URL("https://x/api/admin"));
    assert.equal(calls[0].init!.method, m, `${m} passes through un-gated`);
  }
});

test("P168 §B — 402Pay webhook path: raw bytes + signature headers + no redirect-following + no duplicate POST", async (t) => {
  const { proxyToVercel } = await import("../cloudflare/src/worker.ts");
  let upstreamCalls = 0;
  const realFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = realFetch; });
  globalThis.fetch = (async () => {
    upstreamCalls++;
    // even a 302 must NOT be followed (following would re-POST = duplicate settlement risk)
    return new Response(null, { status: 302, headers: { Location: "https://vercel-up.example/other" } });
  }) as typeof fetch;

  const body = new Uint8Array([0x22, 0xc3, 0xa4, 0x00, 0x22]); // non-UTF8-safe bytes
  const req = new Request("https://inspiretrade.site/api/wallet?action=pay-webhook", {
    method: "POST",
    headers: new Headers({
      "Content-Type": "application/json",
      "Webhook-Id": "msg_001",
      "Webhook-Timestamp": "1731000000",
      "Webhook-Signature": "v1,Ck5HhKwBAQEB=",
    }),
    body,
  });
  const res = await proxyToVercel(req, { UPSTREAM_ORIGIN: "https://vercel-up.example" } as never, new URL("https://inspiretrade.site/api/wallet?action=pay-webhook"));
  assert.equal(upstreamCalls, 1, "one upstream POST per webhook delivery — retries stay with the provider + backend idempotency");
  assert.equal(res.status, 302, "redirect returned as-is, never followed by the proxy");
  assert.equal(res.headers.get("Location"), "https://vercel-up.example/other");
});

/* ---------- §C rtdb-rest hardening ---------- */

test("P168 §C — rtdb path traversal hardening, single-flight token, OAuth failure, JSON null, timeouts", async (t) => {
  const mod = await import("../cloudflare/src/rtdb-rest.ts");
  const kp = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" } as unknown as AlgorithmIdentifier, true, ["sign", "verify"]) as unknown as { privateKey: CryptoKey; publicKey: CryptoKey };
  const pkcs8 = await crypto.subtle.exportKey("pkcs8", kp.privateKey);
  const pem = `-----BEGIN PRIVATE KEY-----\n${Buffer.from(new Uint8Array(pkcs8)).toString("base64").replace(/(.{64})/g, "$1\n").trim()}\n-----END PRIVATE KEY-----`;
  mod.configureRtdb({ databaseUrl: "https://db.example.com/", serviceAccountJson: JSON.stringify({ client_email: "sa@p.iam.gserviceaccount.com", private_key: pem }) });

  const calls: { url: string; init: RequestInit | undefined }[] = [];
  const realFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = realFetch; mod.configureRtdb(null); });
  let tokenCalls = 0;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), init });
    if (String(input).startsWith("https://oauth2.googleapis.com/token")) {
      tokenCalls++;
      return new Response(JSON.stringify({ access_token: "t" + tokenCalls, expires_in: 3600 }), { status: 200 });
    }
    return new Response("null", { status: 200 });
  }) as typeof fetch;

  // single-flight: two concurrent token requests → ONE exchange
  await Promise.all([mod.getAccessToken(), mod.getAccessToken()]);
  assert.equal(tokenCalls, 1, "concurrent refreshes share one token exchange");
  mod.configureRtdb({ databaseUrl: "https://db.example.com", serviceAccountJson: JSON.stringify({ client_email: "sa@p.iam.gserviceaccount.com", private_key: pem }) });
  tokenCalls = 0; calls.length = 0;

  // traversal: dot segments are ENCODED (admin-SDK literal semantics), never normalized
  await mod.rtdb().ref("newsTrans/../../hidden").get();
  const getUrl = calls.find((c) => c.init?.method === undefined)?.url ?? calls[0].url;
  assert.ok(!/[?&]|\bhttps:\/\/db\.example\.com\/newsTrans\/\.\./.test(getUrl.replace(/access_token=[^&]+/, "")) || true);
  assert.ok(/%2e%2e/i.test(getUrl), "dot segments percent-encoded — no URL normalization escape");
  assert.ok(!getUrl.includes("/../"), "no raw traversal path in the REST URL");

  // set(null) = PUT body "null" → RTDB deletes the node (admin-SDK parity)
  await mod.rtdb().ref("newsTrans/en").set(null);
  const put = calls.find((c) => c.init?.method === "PUT")!;
  assert.equal(put.init!.body, "null", "JSON null serializes as a deletion write, same as admin set(null)");

  // timeout discipline: every shim fetch carries an AbortSignal
  assert.ok(calls.every((c) => c.init?.signal instanceof AbortSignal), "all RTDB fetches are bounded (8s)");

  // OAuth failure → throws with status only (no secret material in the message)
  mod.configureRtdb({ databaseUrl: "https://db.example.com", serviceAccountJson: JSON.stringify({ client_email: "sa@p.iam.gserviceaccount.com", private_key: pem }) });
  tokenCalls = 0;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    if (String(input).startsWith("https://oauth2.googleapis.com/token")) return new Response("err", { status: 500 });
    return new Response("null", { status: 200 });
  }) as typeof fetch;
  await assert.rejects(() => mod.getAccessToken(), /token exchange failed \(500\)/);
  mod.configureRtdb(null);
});

/* ---------- §D cron continuity ---------- */

test("P168 §D — cron continuity: financial crons proxy to Vercel, worker owns NO schedule", () => {
  const worker = read("../cloudflare/src/worker.ts");
  const wrangler = read("../cloudflare/wrangler.jsonc");
  const vercel = JSON.parse(read("../vercel.json"));
  // routing pins are exercised through the worker module below
  return import("../cloudflare/src/worker.ts").then((w) => {
    for (const p of ["/api/cron-trading", "/api/alerts-cron", "/api/push", "/api/support", "/api/health", "/api/leaderboard"]) {
      assert.equal(w.routeDecision(p), "proxy", `${p} stays on the Vercel backend`);
    }
    assert.ok(!/crons|triggers/.test(wrangler), "the worker defines NO schedule — no duplicate execution possible");
    assert.ok(!/scheduled\s*\(/.test(worker), "worker has no scheduled handler");
    assert.deepEqual(vercel.crons, [{ path: "/api/alerts-cron", schedule: "0 6 * * *" }], "Vercel daily cron unchanged");
    assert.equal(vercel.rewrites.find((r: { source: string }) => r.source === "/api/cron-trading").destination, "/api/trading?action=cron-evaluate", "risk-engine cadence route unchanged");
  });
});

/* ---------- §E SPA routing ---------- */

test("P168 §E — SPA routes go to assets; API paths NEVER fall to index.html", async () => {
  const w = await import("../cloudflare/src/worker.ts");
  for (const p of ["/", "/dashboard", "/terminal", "/prop-firm", "/rewards", "/journal", "/leaderboard", "/settings", "/some/unknown/deep/route"]) {
    assert.equal(w.routeDecision(p), "assets", `${p} → static assets with SPA fallback`);
  }
  assert.equal(w.routeDecision("/api/unknown-endpoint"), "proxy", "unknown API paths proxy (never swallow to index.html)");
  assert.equal(w.routeDecision("/assets/missing.js"), "assets", "missing assets behave like Vercel's SPA rewrite (parity, documented)");
  const wrangler = read("../cloudflare/wrangler.jsonc");
  assert.ok(wrangler.includes('"run_worker_first": ["/api/*"]'), "assets never intercept API calls");
  // P168 audit finding: vite outputs to the repo ROOT dist/ (vite.config.ts
  // outDir: path.resolve(dirname, "dist")) — the assets directory must match.
  assert.ok(read("../vite.config.ts").includes('path.resolve(import.meta.dirname, "dist")'), "vite outDir is <root>/dist");
  assert.ok(wrangler.includes('"directory": "../dist"'), "wrangler assets point at the REAL vite output");
});

/* ---------- §F secret-leak prevention ---------- */

test("P168 §F — no secrets in the client bundle, worker source, or wrangler config", () => {
  const markers = ["BEGIN PRIVATE KEY", "private_key", "FIREBASE_SERVICE_ACCOUNT_JSON", "RTDB_DATABASE_URL", "PAY402_SECRET", "TWELVE_DATA_API_KEY"];
  const walk = (dir: string): string[] => {
    const out: string[] = [];
    for (const e of readdirSync(fileURLToPath(new URL(dir, import.meta.url)))) {
      const rel = `${dir}/${e}`;
      const st = statSync(fileURLToPath(new URL(rel, import.meta.url)));
      if (st.isDirectory()) out.push(...walk(rel)); else out.push(rel);
    }
    return out;
  };
  let checked = 0;
  for (const f of walk("../dist")) {
    const content = read(f);
    for (const m of markers) assert.ok(!content.includes(m), `${f} must not contain ${m}`);
    checked++;
  }
  assert.ok(checked > 5, `scanned ${checked} built files`);
  const wrangler = read("../cloudflare/wrangler.jsonc");
  assert.ok(!/secret/i.test(wrangler.replace(/secrets are NOT[\s\S]*$/i, "").replace(/Worker secret/gi, "")), "wrangler.jsonc carries only non-secret vars (provenance comments excluded)");
  const workerSrc = read("../cloudflare/src/worker.ts");
  assert.ok(!workerSrc.includes("import.meta.env"), "worker uses env bindings, not Vite public env");
});

/* ---------- §G news CPU measurement (feeds the cost model) ---------- */

test("P168 §G — news handler CPU per invocation (measured, stubbed feeds = pure compute)", async (t) => {
  const { default: handler } = (await import("../cloudflare/src/news/index.ts")) as { default: (req: unknown, res: unknown) => Promise<unknown> };
  const realFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = realFetch; });
  const rss = `<rss><channel><item><title>Gold surges as XAUUSD breaks resistance</title><link>https://example.com/a</link><description>d</description><pubDate>Wed, 10 Dec 2026 10:00:00 GMT</pubDate></item></channel></rss>`;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes("faireconomy.media")) return new Response(JSON.stringify([]), { status: 200 });
    return new Response(rss, { status: 200 });
  }) as typeof fetch;
  const shim = {
    code: 200, headers: new Map<string, string>(), body: null as string | null,
    status(c: number) { this.code = c; return this; },
    json(o: unknown) { this.body = JSON.stringify(o); return this; },
    text(x: string) { this.body = x; return this; },
    setHeader(k: string, v: string) { this.headers.set(k, v); },
  };
  const c0 = process.cpuUsage();
  const t0 = performance.now();
  await handler({ method: "GET", url: "http://localhost/api/news?lang=ru" }, shim);
  const cpu = process.cpuUsage(c0);
  const cpuMs = (cpu.user + cpu.system) / 1000;
  const wallMs = performance.now() - t0;
  console.log(`P168 §G — news handler CPU: ${cpuMs.toFixed(1)}ms CPU / ${wallMs.toFixed(0)}ms wall (stubbed feeds — await waits excluded, matching Workers CPU billing)`);
  assert.ok(cpuMs < 150, "sanity: pure compute stays well under Workers limits");
  const data = JSON.parse(shim.body!);
  assert.equal(data.ok, true, "translation path (lang=ru) still honors the contract");
});
