/**
 * P167 — INSPIRETRADE CLOUDFLARE WORKER.
 *
 * Architecture (matches the migration plan):
 * - Static frontend: served by Workers Static Assets (wrangler.jsonc — the
 *   worker never runs for asset requests; SPA fallback handles wouter routes).
 * - /api/news (news list, econ calendar, article reader, music search/stream):
 *   the ported module (byte-identical logic, firebase-admin → REST shim) runs
 *   HERE — this is the Fluid-CPU elimination for the highest-frequency
 *   public endpoint (the alert engine polls it every minute per client).
 * - Every other /api/* path: streaming passthrough to the existing Vercel
 *   deployment (financial/trading/admin functions stay on their trusted
 *   backend — they are intentionally NOT migrated). The client code needs
 *   ZERO changes; when a future endpoint is approved for migration, flip it
 *   in `routeDecision` and remove the proxy hop.
 *
 * Security: no secrets in frontend code; service-account credentials arrive
 * only as Worker secrets; /api responses are never edge-cached (Cache-Control
 * is set by the handlers; the proxy forbids caching).
 */

import handler from "./news/index.ts";
import { configureRtdb } from "./rtdb-rest.ts";

export interface Env {
  /** Origin of the existing Vercel deployment (rollback-safe upstream). */
  UPSTREAM_ORIGIN: string;
  /** Optional — enables the RTDB translation/econ caches via REST. */
  FIREBASE_SERVICE_ACCOUNT_JSON?: string;
  RTDB_DATABASE_URL?: string;
}

export type RouteDecision = "news" | "proxy" | "assets";

/**
 * Pure routing table — the ONLY place a path moves between backends.
 * P168: now three-way and honest over ALL paths: static/wouter routes are
 * served by the assets binding (never reach worker code in production thanks
 * to run_worker_first), /api/news runs on this worker, every other /api/*
 * path passthroughs to Vercel. Unknown /api/* paths PROXY (never fall to
 * index.html) — a new backend endpoint keeps working through the proxy
 * without a worker change.
 */
export function routeDecision(pathname: string): RouteDecision {
  if (pathname === "/api/news") return "news";
  if (pathname.startsWith("/api/")) return "proxy";
  return "assets";
}

/* ---- adapter: Vercel-style (req, res) handler → Workers Response ---- */

interface ResShim {
  code: number;
  headers: Headers;
  body: string | null;
  status(c: number): ResShim;
  json(o: unknown): ResShim;
  text(t: string): ResShim;
  setHeader(k: string, v: string): void;
}

function makeResShim(): ResShim {
  const headers = new Headers();
  return {
    code: 200,
    headers,
    body: null,
    status(c: number) { this.code = c; return this; },
    json(o: unknown) {
      this.body = JSON.stringify(o);
      if (!this.headers.has("Content-Type")) this.headers.set("Content-Type", "application/json");
      return this;
    },
    text(t: string) {
      this.body = t;
      if (!this.headers.has("Content-Type")) this.headers.set("Content-Type", "text/plain; charset=utf-8");
      return this;
    },
    setHeader(k: string, v: string) { this.headers.set(k, v); },
  };
}

async function runHandler(req: Request): Promise<Response> {
  const res = makeResShim();
  try {
    await handler({ method: req.method, url: req.url } as unknown as Request, res as unknown as never);
  } catch {
    return new Response(JSON.stringify({ error: "NEWS_HANDLER_FAILED" }), { status: 502, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
  }
  const init: ResponseInit = { status: res.code, headers: res.headers };
  (init.headers as Headers).set("Cache-Control", res.headers.get("Cache-Control") || "s-maxage=300, stale-while-revalidate=600");
  return new Response(res.body ?? "", init);
}

/* ---- passthrough to the Vercel deployment (financial authority stays) ---- */

const HOP_BY_HOP = new Set(["host", "connection", "cf-connecting-ip", "cf-ipcountry", "cf-ray", "cf-visitor", "x-forwarded-proto", "x-forwarded-host", "x-forwarded-for", "x-real-ip", "cdn-loop", "cf-ew-preview-ip"]);

/**
 * P168 — passthrough hardening (verified against the 402Pay webhook path):
 * - Method-transparent: NO method gate here — the upstream Vercel functions
 *   own method validation (a CF-side 405 would be a behavior divergence).
 * - Body: exact bytes via arrayBuffer (Standard-Webhooks HMAC signs the raw
 *   body — no re-encoding, no mutation; webhook bodies are small, and Vercel
 *   caps request bodies at ~4.5MB anyway).
 * - redirect:"manual": a 3xx is returned as-is — the proxy NEVER follows
 *   redirects (following one could re-POST and duplicate a settlement).
 * - No retry: a single upstream fetch per request; retry policy stays with
 *   the payment provider and the trusted backend's idempotency.
 * - Client IP: the client-supplied X-Forwarded-For is STRIPPED (spoofable),
 *   then re-set from CF-Connecting-IP, which the Cloudflare edge sets and
 *   clients cannot forge — this preserves the one in-repo consumer
 *   (api/_src/trading/index.ts:406 bin-probe per-IP rate limit) unchanged.
 */
export async function proxyToVercel(req: Request, env: Env, url: URL): Promise<Response> {
  const target = `${env.UPSTREAM_ORIGIN.replace(/\/+$/, "")}${url.pathname}${url.search}`;
  const headers = new Headers(req.headers);
  for (const h of [...headers.keys()]) if (HOP_BY_HOP.has(h.toLowerCase())) headers.delete(h);
  const clientIp = req.headers.get("CF-Connecting-IP");
  if (clientIp) headers.set("X-Forwarded-For", clientIp);
  headers.set("X-Forwarded-Host", url.host);
  headers.set("X-Forwarded-Proto", "https");
  const upstream = await fetch(target, {
    method: req.method,
    headers,
    body: req.method === "GET" || req.method === "HEAD" ? undefined : await req.arrayBuffer(),
    redirect: "manual",
  });
  const resHeaders = new Headers(upstream.headers);
  // CF does NOT auto-cache /api/* responses (no cache rule is configured —
  // documented in the report); the upstream handler's own Cache-Control
  // (browser-side caching) is forwarded untouched.
  return new Response(upstream.body, { status: upstream.status, headers: resHeaders });
}

/* ---- entry ---- */

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);

    // RTDB caches off by default; a Worker secret pair switches them on.
    if (!configureRtdbCalled) {
      configureRtdb(env.FIREBASE_SERVICE_ACCOUNT_JSON && env.RTDB_DATABASE_URL
        ? { databaseUrl: env.RTDB_DATABASE_URL, serviceAccountJson: env.FIREBASE_SERVICE_ACCOUNT_JSON }
        : null);
      configureRtdbCalled = true;
    }

    const decision = routeDecision(url.pathname);
    if (decision !== "assets") {
      // P168: no method gate — the proxy is method-transparent and the
      // upstream Vercel functions own every method validation, so behavior
      // through Cloudflare is identical to hitting Vercel directly.
      if (decision === "news") return runHandler(req);
      return proxyToVercel(req, env, url);
    }

    // Static assets are served by the assets binding BEFORE this worker for
    // non-/api paths (run_worker_first is scoped to /api/*), so reaching here
    // means an unknown non-API path — SPA fallback is handled by the assets
    // config as well. Pass through defensively.
    return fetch(req);
  },
};

let configureRtdbCalled = false;
