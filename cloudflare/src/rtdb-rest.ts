/**
 * P167 — CLOUDFLARE RTDB REST SHIM.
 *
 * The Vercel news module reaches Firebase Realtime Database through
 * firebase-admin, which is fundamentally Workers-incompatible (gRPC/TLS
 * sockets). The two RTDB touchpoints the news module has (the translation
 * cache under `newsTrans/{lang}` and the economic-calendar mirror under
 * `econCache/thisweek`) go through this REST-backed shim exposing the SAME
 * ref surface the admin SDK gives it: ref(path).get() → snapshot with
 * exists()/val(), plus set()/update() writes.
 *
 * Semantics preserved:
 * - set()  = PUT  (writes the whole node — used when the translation shadow
 *           is pruned and rewritten);
 * - update() = PATCH (merges keys — the incremental translation write);
 * - get()  = GET with a snapshot-like result;
 * - EVERY failure throws, because the ported module already catches and
 *   degrades to its in-memory cache (verified at loadTransShadow/persistTrans/
 *   fetchEconWeek) — the endpoint keeps its contract even with no credentials.
 *
 * Auth: service-account JWT (RS256 signed with WebCrypto) exchanged at
 * https://oauth2.googleapis.com/token for an OAuth access token. The service
 * account JSON is NEVER bundled or logged — it arrives as a Worker secret.
 * Without configuration the shim runs in MEMORY-ONLY mode (reads miss,
 * writes no-op) — same behaviour as the module's own degraded path.
 */

export interface RtdbConfig {
  databaseUrl: string; // e.g. https://<project>-default-rtdb.firebaseio.com
  serviceAccountJson: string; // the full service-account key JSON (Worker secret)
  clientEmail?: string;
  privateKeyPem?: string;
}

let config: RtdbConfig | null = null;
let accessToken: { token: string; exp: number } | null = null;
let jwtCache: { jwt: string; exp: number } | null = null;

/** Called once per isolate by the worker before dispatching (and by tests). */
export function configureRtdb(cfg: RtdbConfig | null): void {
  config = cfg && cfg.databaseUrl && cfg.serviceAccountJson ? cfg : null;
  accessToken = null;
  jwtCache = null;
}

/** Test-visible: whether real RTDB access is configured. */
export function rtdbConfigured(): boolean {
  return config !== null;
}

const b64url = (bytes: Uint8Array): string =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

function pemToArrayBuffer(pem: string): ArrayBuffer {
  const body = pem.replace(/-----BEGIN PRIVATE KEY-----/, "").replace(/-----END PRIVATE KEY-----/, "").replace(/\s+/g, "");
  const raw = atob(body);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out.buffer;
}

async function getServiceJwt(now: number): Promise<string> {
  if (!config) throw new Error("rtdb-rest: not configured");
  if (jwtCache && jwtCache.exp > now + 60_000) return jwtCache.jwt;

  let email = config.clientEmail;
  let pem = config.privateKeyPem;
  if (!email || !pem) {
    const sa = JSON.parse(config.serviceAccountJson) as { client_email?: string; private_key?: string };
    email = email || sa.client_email;
    pem = pem || sa.private_key;
  }
  if (!email || !pem) throw new Error("rtdb-rest: service account missing client_email/private_key");

  const iat = Math.floor(now / 1000);
  const header = b64url(new TextEncoder().encode(JSON.stringify({ alg: "RS256", typ: "JWT" })));
  const claims = b64url(new TextEncoder().encode(JSON.stringify({
    iss: email,
    scope: "https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/firebase.database",
    aud: "https://oauth2.googleapis.com/token",
    iat,
    exp: iat + 3600,
  })));
  const key = await crypto.subtle.importKey("pkcs8", pemToArrayBuffer(pem), { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(`${header}.${claims}`)));
  const jwt = `${header}.${claims}.${b64url(sig)}`;
  jwtCache = { jwt, exp: iat * 1000 };
  return jwt;
}

/** Exchange the signed JWT for an OAuth access token (cached until near-expiry).
 * P168: single-flight — concurrent cache misses share ONE exchange instead of
 * stampeding the token endpoint with duplicate JWT grants. */
let tokenInflight: Promise<string> | null = null;

export async function getAccessToken(now: number = Date.now()): Promise<string> {
  if (!config) throw new Error("rtdb-rest: not configured");
  if (accessToken && accessToken.exp > now + 60_000) return accessToken.token;
  if (tokenInflight) return tokenInflight;
  tokenInflight = (async () => {
    const jwt = await getServiceJwt(now);
    // 8s bound — callers catch and degrade to their in-memory caches, but a
    // hung token exchange must not hold a Worker request open indefinitely.
    const res = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
        assertion: jwt,
      }),
      signal: AbortSignal.timeout(8000),
    });
    // error text is intentionally NOT echoed into the Error — Google's error
    // body is generic, but the discipline keeps any future surface secret-free
    if (!res.ok) throw new Error(`rtdb-rest: token exchange failed (${res.status})`);
    const data = (await res.json()) as { access_token?: string; expires_in?: number };
    if (!data.access_token) throw new Error("rtdb-rest: token exchange returned no access_token");
    accessToken = { token: data.access_token, exp: now + (data.expires_in || 3600) * 1000 };
    return accessToken.token;
  })().finally(() => { tokenInflight = null; });
  return tokenInflight;
}

export interface RtdbSnapshot { exists(): boolean; val(): unknown }
export interface RtdbRef {
  get(): Promise<RtdbSnapshot>;
  set(value: unknown): Promise<void>;
  update(value: Record<string, unknown>): Promise<void>;
}

const memorySnapshot: RtdbSnapshot = { exists: () => false, val: () => null };

function restUrl(path: string, token: string): string {
  if (!config) throw new Error("rtdb-rest: not configured");
  // P168 — path hardening: the admin SDK treats a path like
  // `newsTrans/../secrets` as literal key names, but a URL path with dot
  // segments gets NORMALIZED by the URL spec (traversal!). Encode every
  // segment so the REST URL keeps admin-SDK literal semantics, and reject
  // anything that would produce an empty segment.
  const segments = path.replace(/^\/+/, "").split("/").filter((s) => s.length > 0);
  // CRITICAL: encodeURIComponent does NOT encode "." (unreserved) — a whole-
  // segment ".." would survive into the URL and be NORMALIZED by the URL
  // parser (real path traversal). Encode whole-segment dots as %2e explicitly;
  // every other segment rides encodeURIComponent (keeps literal admin keys).
  const encoded = segments.map((s) => (s === "." ? "%2e" : s === ".." ? "%2e%2e" : encodeURIComponent(s))).join("/");
  if (encoded.length === 0) throw new Error("rtdb-rest: empty path");
  return `${config.databaseUrl.replace(/\/+$/, "")}/${encoded}.json?access_token=${encodeURIComponent(token)}&shallow=false`;
}

/** P168 — monitoring visibility: the ported module's catch-blocks degrade
 * silently by design; this warn makes RTDB failures visible to Workers
 * observability WITHOUT changing behavior. Never logs tokens or secrets. */
function warnRtdb(op: string, path: string, err: unknown): void {
  const status = err instanceof Error && /\((\d{3})\)/.test(err.message) ? err.message.match(/\((\d{3})\)/)![1] : "n/a";
  console.warn(`rtdb-rest: ${op} ${path} failed (${status}) — serving from memory cache`);
}

/**
 * The shim the ported modules call. Throws on any failure — callers degrade
 * to their in-memory caches (the same contract firebase-admin ref.get() has
 * inside the ported code's try/catch blocks).
 */
export function rtdb(): { ref(path: string): RtdbRef } {
  if (!config) {
    // MEMORY-ONLY MODE — the ported module's catch blocks make this behave
    // exactly like a rules/DB hiccup on Vercel.
    return {
      ref: () => ({
        get: async () => memorySnapshot,
        set: async () => {},
        update: async () => {},
      }),
    };
  }
  return {
    ref: (path: string) => ({
      get: async () => {
        try {
          const token = await getAccessToken();
          const res = await fetch(restUrl(path, token), { signal: AbortSignal.timeout(8000) });
          if (!res.ok) throw new Error(`rtdb-rest: GET failed (${res.status})`);
          const val = await res.json();
          return { exists: () => val !== null, val: () => val } satisfies RtdbSnapshot;
        } catch (err) {
          warnRtdb("GET", path, err);
          throw err;
        }
      },
      set: async (value) => {
        try {
          const token = await getAccessToken();
          const res = await fetch(restUrl(path, token), { method: "PUT", body: JSON.stringify(value), headers: { "Content-Type": "application/json" }, signal: AbortSignal.timeout(8000) });
          if (!res.ok) throw new Error(`rtdb-rest: PUT failed (${res.status})`);
        } catch (err) {
          warnRtdb("PUT", path, err);
          throw err;
        }
      },
      update: async (value) => {
        try {
          const token = await getAccessToken();
          const res = await fetch(restUrl(path, token), { method: "PATCH", body: JSON.stringify(value), headers: { "Content-Type": "application/json" }, signal: AbortSignal.timeout(8000) });
          if (!res.ok) throw new Error(`rtdb-rest: PATCH failed (${res.status})`);
        } catch (err) {
          warnRtdb("PATCH", path, err);
          throw err;
        }
      },
    }),
  };
}
