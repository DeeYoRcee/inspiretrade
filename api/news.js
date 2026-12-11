import { createRequire as __cR } from 'module';
const require = __cR(import.meta.url);

// api/_src/music/index.ts
var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
var PIPED_HOSTS = [
  "https://pipedapi.kavin.rocks",
  "https://api.piped.private.coffee",
  "https://pipedapi.drgns.space",
  "https://pipedapi.adminforge.de",
  "https://pipedapi.leptons.xyz",
  "https://piped-api.lunar.icu",
  "https://pipedapi.ducks.party",
  "https://pipedapi.reallyaweso.me",
  "https://pipedapi.nosebs.ru",
  "https://pipedapi.orangenet.cc",
  "https://api.piped.privacydev.net",
  "https://pipedapi.owo.si",
  "https://pipedapi.phoenixthrush.com"
];
var INV_HOSTS = [
  "https://inv.nadeko.net",
  "https://invidious.nerdvpn.de",
  "https://yewtu.be",
  "https://invidious.private.coffee",
  "https://iv.datura.network",
  "https://invidious.f5.si",
  "https://iv.ggtyler.dev",
  "https://invidious.jing.rocks",
  "https://iv.melmac.space",
  "https://invidious.fdn.fr"
];
async function jget(url, ms = 5e3) {
  try {
    const c = new AbortController();
    const t = setTimeout(() => c.abort(), ms);
    const r = await fetch(url, { signal: c.signal, headers: { "user-agent": UA } });
    clearTimeout(t);
    if (!r.ok) return null;
    return await r.json();
  } catch {
    return null;
  }
}
async function firstOk(jobs) {
  return new Promise((resolve) => {
    let pending = jobs.length;
    let done = false;
    if (!pending) {
      resolve(null);
      return;
    }
    for (const job of jobs) {
      job.then(
        (v) => {
          if (!done) {
            done = true;
            resolve(v);
          }
        },
        () => {
          pending -= 1;
          if (pending === 0 && !done) resolve(null);
        }
      );
    }
  });
}
var scIdCache = null;
async function soundcloudClientId() {
  if (scIdCache && Date.now() - scIdCache.at < 36e5) return scIdCache.id;
  try {
    const r = await fetch("https://soundcloud.com/", { headers: { "user-agent": UA } });
    if (r.ok) {
      const html = await r.text();
      const inline = html.match(/client_id\s*[:=]\s*"([a-zA-Z0-9]{28,36})"/);
      if (inline) {
        scIdCache = { id: inline[1], at: Date.now() };
        return inline[1];
      }
      const assets = [...html.matchAll(/https:\/\/a-v2\.sndcdn\.com\/assets\/[^"']+\.js/g)].map((m) => m[0]).slice(-8);
      for (const a of assets) {
        const j = await fetch(a, { headers: { "user-agent": UA } });
        if (!j.ok) continue;
        const js = await j.text();
        const m = js.match(/client_id\s*[:=]\s*"([a-zA-Z0-9]{28,36})"/);
        if (m) {
          scIdCache = { id: m[1], at: Date.now() };
          return m[1];
        }
      }
    }
  } catch {
  }
  return null;
}
async function scSearch(q) {
  const id = await soundcloudClientId();
  if (!id) return [];
  const j = await jget(`https://api-v2.soundcloud.com/search/tracks?q=${encodeURIComponent(q)}&limit=24&client_id=${id}`, 7e3);
  const out = [];
  for (const t of j?.collection ?? []) {
    if (t?.kind !== "track" || !t?.streamable || t?.policy === "SNIPPET" || Number(t?.duration) <= 9e4) continue;
    const tr = t?.media?.transcodings ?? [];
    const prog = tr.find((x) => x?.format?.protocol === "progressive" && x?.url)?.url ?? null;
    const hls = tr.find((x) => x?.format?.protocol === "hls" && x?.url)?.url ?? null;
    const hint = prog ?? hls;
    if (!hint) continue;
    out.push({
      id: `sc_${t.id}`,
      title: String(t.title ?? ""),
      author: String(t.user?.username ?? ""),
      duration: Math.round((Number(t.duration) || 0) / 1e3),
      art: String(t.artwork_url ?? "").replace("-large", "-t500x500"),
      hint: String(hint)
    });
  }
  return out;
}
async function resolveScHint(hint) {
  const id = await soundcloudClientId();
  if (!id) return null;
  const sep = hint.includes("?") ? "&" : "?";
  const r = await jget(`${hint}${sep}client_id=${id}`, 7e3);
  const url = r?.url ? String(r.url) : null;
  if (!url) return null;
  if (url.includes("m3u8")) return url;
  if (await audioOk(url)) return url;
  return null;
}
async function scStream(scNumericId) {
  const id = await soundcloudClientId();
  if (!id) return null;
  const t = await jget(`https://api-v2.soundcloud.com/tracks/${scNumericId}?client_id=${id}`, 7e3);
  const tr = t?.media?.transcodings ?? [];
  const prog = tr.find((x) => x?.format?.protocol === "progressive" && x?.url)?.url ?? null;
  const progUrl = prog ? await resolveScHint(String(prog)) : null;
  if (progUrl) return progUrl;
  const hls = tr.find((x) => x?.format?.protocol === "hls" && x?.url)?.url ?? null;
  if (hls) return resolveScHint(String(hls));
  return null;
}
async function musicSearch(q) {
  const piped = PIPED_HOSTS.map(async (h) => {
    const j = await jget(`${h}/search?q=${encodeURIComponent(q)}&filter=music_songs`);
    const items = Array.isArray(j?.items) ? j.items : Array.isArray(j) ? j : [];
    const out = items.filter((x) => typeof x?.url === "string" && x.url.includes("watch?v=")).map((x) => ({
      id: String(x.url).split("watch?v=")[1]?.split("&")[0] ?? "",
      title: String(x.title ?? ""),
      author: String(x.uploaderName ?? x.author ?? ""),
      duration: Number(x.duration) || 0,
      art: String(x.thumbnail ?? "")
    })).filter((x) => x.id && x.title);
    if (!out.length) throw new Error("empty");
    return out;
  });
  const inv = INV_HOSTS.map(async (h) => {
    const j = await jget(`${h}/api/v1/search?q=${encodeURIComponent(q)}&type=video`);
    const out = (Array.isArray(j) ? j : []).map((x) => ({
      id: String(x?.videoId ?? ""),
      title: String(x?.title ?? ""),
      author: String(x?.author ?? ""),
      duration: Number(x?.lengthSeconds) || 0,
      art: String(x?.videoThumbnails?.[1]?.url ?? x?.videoThumbnails?.[0]?.url ?? "")
    })).filter((x) => x.id && x.title);
    if (!out.length) throw new Error("empty");
    return out;
  });
  const [raced, sc] = await Promise.all([
    firstOk([...piped, ...inv]),
    scSearch(q)
  ]);
  const seen = /* @__PURE__ */ new Set();
  const merged = [];
  for (const item of [...sc, ...raced ?? []]) {
    const key = `${item.title.toLowerCase()}|${item.author.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(item);
  }
  return merged;
}
async function audioOk(url) {
  const isAudio = (r) => {
    const ct = String(r.headers.get("content-type") ?? "").toLowerCase();
    return r.ok && (ct.startsWith("audio") || ct.includes("mpegurl") || ct === "application/octet-stream" || ct === "");
  };
  try {
    const c = new AbortController();
    const t = setTimeout(() => c.abort(), 8e3);
    const r = await fetch(url, { method: "HEAD", redirect: "follow", headers: { "user-agent": UA }, signal: c.signal });
    clearTimeout(t);
    if (isAudio(r)) return true;
    const c2 = new AbortController();
    const t2 = setTimeout(() => c2.abort(), 5e3);
    const r2 = await fetch(url, { redirect: "follow", headers: { "user-agent": UA, Range: "bytes=0-1" }, signal: c2.signal });
    clearTimeout(t2);
    return isAudio(r2);
  } catch {
    return false;
  }
}
async function musicStream(id, hint) {
  if (id.startsWith("sc_")) {
    if (hint && /^https:\/\/api-v2\.soundcloud\.com\/media\/upload\/[A-Za-z0-9/_-]+$/.test(hint)) {
      return resolveScHint(hint);
    }
    return scStream(id.slice(3));
  }
  const tube = ["ANDROID", "IOS", "TV"].map(async (clientName) => {
    const c = new AbortController();
    const timer = setTimeout(() => c.abort(), 8e3);
    try {
      const r = await fetch("https://www.youtube.com/youtubei/v1/player", {
        method: "POST",
        signal: c.signal,
        headers: { "content-type": "application/json", "user-agent": "com.google.android.youtube/19.09.37 (Linux; U; Android 11) gzip" },
        body: JSON.stringify({
          videoId: id,
          contentCheckOk: true,
          racyCheckOk: true,
          context: { client: { clientName, clientVersion: "19.09.37", androidSdkVersion: 30, hl: "en", gl: "US" } }
        })
      });
      if (!r.ok) throw new Error("player fail");
      const j = await r.json();
      const f = j?.streamingData?.adaptiveFormats ?? [];
      const aud = f.filter((x) => x?.url && String(x.mimeType ?? "").startsWith("audio/"));
      aud.sort((a, b) => (Number(b.bitrate) || 0) - (Number(a.bitrate) || 0));
      const url = aud[0]?.url ?? null;
      if (!url) throw new Error("no formats");
      if (!await audioOk(url)) throw new Error("not audio");
      return url;
    } finally {
      clearTimeout(timer);
    }
  });
  return firstOk(tube);
}

// api/_src/lib/firebase.ts
import * as adminNamespace from "firebase-admin";
var admin = adminNamespace.default ?? adminNamespace;
var HttpError = class extends Error {
  constructor(status, code, message) {
    super(message || code);
    this.status = status;
    this.code = code;
  }
};
var app = null;
function getServiceAccount() {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed.project_id && parsed.client_email && parsed.private_key) {
        return {
          projectId: parsed.project_id,
          clientEmail: parsed.client_email,
          privateKey: String(parsed.private_key).replace(/\\n/g, "\n")
        };
      }
    } catch {
      throw new Error("FIREBASE_SERVICE_ACCOUNT is set but is not valid JSON");
    }
  }
  const projectId = process.env.FIREBASE_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_PRIVATE_KEY;
  if (projectId && clientEmail && privateKey) {
    return {
      projectId,
      clientEmail,
      privateKey: privateKey.replace(/\\n/g, "\n")
    };
  }
  return null;
}
function ensureApp() {
  if (app) return app;
  const account = getServiceAccount();
  if (!account) {
    throw new HttpError(
      500,
      "SERVER_NOT_CONFIGURED",
      "Missing FIREBASE_SERVICE_ACCOUNT (or FIREBASE_PROJECT_ID / FIREBASE_CLIENT_EMAIL / FIREBASE_PRIVATE_KEY) environment variables on the server."
    );
  }
  app = admin.initializeApp({
    credential: admin.credential.cert({
      projectId: account.projectId,
      clientEmail: account.clientEmail,
      privateKey: account.privateKey
    }),
    databaseURL: process.env.FIREBASE_DATABASE_URL || `https://${account.projectId}-default-rtdb.firebaseio.com`
  });
  return app;
}
function rtdb() {
  ensureApp();
  return admin.database();
}

// shared/econ.ts
var COUNTRY_META = {
  US: { currency: "USD", name: "United States", flag: "\u{1F1FA}\u{1F1F8}" },
  EU: { currency: "EUR", name: "Euro Area", flag: "\u{1F1EA}\u{1F1FA}" },
  GB: { currency: "GBP", name: "United Kingdom", flag: "\u{1F1EC}\u{1F1E7}" },
  UK: { currency: "GBP", name: "United Kingdom", flag: "\u{1F1EC}\u{1F1E7}" },
  JP: { currency: "JPY", name: "Japan", flag: "\u{1F1EF}\u{1F1F5}" },
  AU: { currency: "AUD", name: "Australia", flag: "\u{1F1E6}\u{1F1FA}" },
  NZ: { currency: "NZD", name: "New Zealand", flag: "\u{1F1F3}\u{1F1FF}" },
  CA: { currency: "CAD", name: "Canada", flag: "\u{1F1E8}\u{1F1E6}" },
  CH: { currency: "CHF", name: "Switzerland", flag: "\u{1F1E8}\u{1F1ED}" },
  CN: { currency: "CNY", name: "China", flag: "\u{1F1E8}\u{1F1F3}" },
  DE: { currency: "EUR", name: "Germany", flag: "\u{1F1E9}\u{1F1EA}" },
  FR: { currency: "EUR", name: "France", flag: "\u{1F1EB}\u{1F1F7}" },
  IT: { currency: "EUR", name: "Italy", flag: "\u{1F1EE}\u{1F1F9}" },
  ES: { currency: "EUR", name: "Spain", flag: "\u{1F1EA}\u{1F1F8}" },
  ALL: { currency: "ALL", name: "Global", flag: "\u{1F30D}" }
};
function countryMeta(code) {
  const key = String(code || "").toUpperCase().slice(0, 3);
  return COUNTRY_META[key] ?? { currency: key || "\u2014", name: key, flag: "\u{1F3F3}\uFE0F" };
}
function normImpact(raw) {
  const s = String(raw || "").toLowerCase();
  if (s.startsWith("high")) return "High";
  if (s.startsWith("medium") || s.startsWith("moderate")) return "Medium";
  if (s.startsWith("non-economic") || s.startsWith("holiday")) return "Holiday";
  return "Low";
}
function normalizeFfEvent(e) {
  const title = String(e?.title ?? e?.Title ?? "").replace(/\s+/g, " ").trim();
  const date = new Date(e?.date ?? "").getTime() || 0;
  const currencyRaw = String(e?.country ?? e?.currency ?? "").toUpperCase().slice(0, 3);
  if (!title || !date || !currencyRaw) return null;
  const meta = countryMeta(currencyRaw);
  const impact = normImpact(String(e?.impact ?? e?.Importance ?? ""));
  return {
    id: `${meta.currency}-${date}-${title.toLowerCase().replace(/[^a-z0-9]+/g, "").slice(0, 30)}`,
    title,
    currency: meta.currency,
    country: meta.name,
    flag: meta.flag,
    date,
    impact,
    forecast: String(e?.forecast ?? "").slice(0, 24),
    previous: String(e?.previous ?? "").slice(0, 24),
    actual: String(e?.actual ?? "").slice(0, 24)
  };
}
function normalizeFfCalendar(raw) {
  if (!Array.isArray(raw)) return { events: [], ok: false };
  const seen = /* @__PURE__ */ new Set();
  const events = [];
  for (const row of raw) {
    const ev = normalizeFfEvent(row);
    if (!ev || seen.has(ev.id)) continue;
    seen.add(ev.id);
    events.push(ev);
  }
  events.sort((a, b) => a.date - b.date);
  return { events, ok: events.length > 0 || Array.isArray(raw) };
}

// api/_src/news/index.ts
var UA2 = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
var GOOGLE_NEWS = (q) => `https://news.google.com/rss/search?q=${encodeURIComponent(q + " when:7d")}&hl=en-US&gl=US&ceid=US:en`;
var FEEDS = [
  { url: "https://www.investing.com/rss/news_1.rss", source: "Investing", google: false },
  // forex
  { url: "https://www.investing.com/rss/news_11.rss", source: "Investing", google: false },
  // commodities / gold
  { url: "https://www.investing.com/rss/news_14.rss", source: "Investing", google: false },
  // economy
  { url: "https://www.investing.com/rss/news_25.rss", source: "Investing", google: false },
  // stocks / indices
  { url: "https://www.investing.com/rss/news_285.rss", source: "Investing", google: false },
  // most popular
  { url: "https://www.forexlive.com/feed/news", source: "ForexLive", google: false },
  { url: "https://cointelegraph.com/rss", source: "Cointelegraph", google: false },
  { url: "https://www.cnbc.com/id/20910258/device/rss/rss.html", source: "CNBC", google: false },
  // economy
  // Yahoo Finance ticker feeds — longer summaries + server-fetchable links
  { url: "https://feeds.finance.yahoo.com/rss/2.0/headline?s=GC%3DF&region=US&lang=en-US", source: "Yahoo Finance", google: false },
  // gold
  { url: "https://feeds.finance.yahoo.com/rss/2.0/headline?s=SI%3DF&region=US&lang=en-US", source: "Yahoo Finance", google: false },
  // silver / gold complex
  { url: "https://feeds.finance.yahoo.com/rss/2.0/headline?s=EURUSD%3DX&region=US&lang=en-US", source: "Yahoo Finance", google: false },
  // euro/dollar
  { url: "https://feeds.finance.yahoo.com/rss/2.0/headline?s=GBPUSD%3DX&region=US&lang=en-US", source: "Yahoo Finance", google: false },
  // pound/dollar
  { url: "https://feeds.finance.yahoo.com/rss/2.0/headline?s=BTC-USD&region=US&lang=en-US", source: "Yahoo Finance", google: false },
  // bitcoin
  { url: "https://feeds.finance.yahoo.com/rss/2.0/headline?s=%5ENDX&region=US&lang=en-US", source: "Yahoo Finance", google: false },
  // Nasdaq 100
  // Per-symbol Google News searches — give the 7-day history the direct
  // feeds can't. Source is taken from the <source> tag inside each item.
  { url: GOOGLE_NEWS("gold price OR XAUUSD"), source: "Google News", google: true },
  { url: GOOGLE_NEWS("gold bullion market"), source: "Google News", google: true },
  { url: GOOGLE_NEWS('EURUSD OR "euro dollar"'), source: "Google News", google: true },
  { url: GOOGLE_NEWS("ECB interest rate eurozone"), source: "Google News", google: true },
  { url: GOOGLE_NEWS('GBPUSD OR "pound sterling dollar"'), source: "Google News", google: true },
  { url: GOOGLE_NEWS("Bank of England rate pound sterling"), source: "Google News", google: true },
  { url: GOOGLE_NEWS("NASDAQ stocks"), source: "Google News", google: true },
  { url: GOOGLE_NEWS('"nasdaq 100" OR "wall street" tech stocks'), source: "Google News", google: true },
  { url: GOOGLE_NEWS('"federal reserve" OR "us dollar" rates'), source: "Google News", google: true },
  { url: GOOGLE_NEWS("dollar index OR nonfarm payrolls OR cpi inflation"), source: "Google News", google: true },
  { url: GOOGLE_NEWS("bitcoin OR crypto market"), source: "Google News", google: true }
];
var TAG_RULES = [
  { symbol: "XAUUSD", keywords: /\b(gold|xau|bullion|silver|xag|precious metals?|platinum|palladium)\b/i },
  { symbol: "EURUSD", keywords: /\b(eurusd|eur\/usd|euro|ecb|european central bank|eurozone|eur)\b/i },
  { symbol: "GBPUSD", keywords: /\b(gbpusd|gbp\/usd|pound|sterling|boe|bank of england|gbp)\b/i },
  { symbol: "NASDAQ", keywords: /\b(nasdaq|nas100|us100|ndx|qqq|tech stocks|big tech|magnificent seven|wall street|stock market)\b/i },
  {
    symbol: "USD",
    keywords: /\b(usd|dollar|greenback|fed|fomc|powell|federal reserve|treasury yields?|us indices|dxy|dollar index|nonfarm|payrolls|cpi|inflation|interest rates?)\b/i
  },
  { symbol: "BTC", keywords: /\b(btc|bitcoin|crypto|ethereum|stablecoin|altcoin|blockchain)\b/i }
];
function decodeEntities(s) {
  return s.replace(/&#(\d+);/g, (_, d) => {
    try {
      return String.fromCodePoint(Number(d));
    } catch {
      return " ";
    }
  }).replace(/&#x([0-9a-f]+);/gi, (_, h) => {
    try {
      return String.fromCodePoint(parseInt(h, 16));
    } catch {
      return " ";
    }
  }).replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
}
function cleanText(raw, maxLen) {
  const text = decodeEntities(
    String(raw || "").replace(/<!\[CDATA\[|\]\]>/g, "").replace(/<[^>]*>/g, " ")
  ).replace(/\s+/g, " ").trim();
  return text.length > maxLen ? `${text.slice(0, maxLen - 1).trimEnd()}\u2026` : text;
}
function pick(block, tag) {
  const m = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, "i"));
  return m ? m[1] : "";
}
function parseFeed(xml, feed) {
  const items = [];
  const blocks = xml.split(/<item[\s>]/i).slice(1);
  for (const block of blocks) {
    const end = block.indexOf("</item>");
    const body = end >= 0 ? block.slice(0, end) : block;
    let title = cleanText(pick(body, "title"), 220);
    let source = feed.source;
    if (feed.google) {
      const srcTag = decodeEntities(pick(body, "source").replace(/<[^>]*>/g, "").trim());
      const idx = title.lastIndexOf(" - ");
      if (idx > 0) {
        const tail = title.slice(idx + 3);
        title = title.slice(0, idx);
        if (!srcTag) source = tail;
      }
      if (srcTag) source = srcTag;
    }
    const link = cleanText(pick(body, "link"), 500);
    if (!title || !link) continue;
    const pubRaw = pick(body, "pubDate") || pick(body, "published") || pick(body, "updated");
    const publishedAt = pubRaw ? new Date(pubRaw.trim()).getTime() || Date.now() : Date.now();
    const summary = feed.google ? "" : cleanText(pick(body, "description"), 220);
    const contentRaw = pick(body, "content:encoded") || pick(body, "content");
    let fullText;
    if (contentRaw) {
      const paras = contentRaw.split(/<\/(p|h2|h3|li)>/i).filter((_, i) => i % 2 === 0).map((chunk) => decodeEntities(chunk.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim()).filter((t) => t.length > 40);
      const joined = paras.join("\n\n");
      if (joined.length > 300) fullText = joined.slice(0, 12e3);
    }
    if (!fullText && !feed.google) {
      const dText = decodeEntities(pick(body, "description").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
      if (dText.length > 300) fullText = dText.slice(0, 12e3);
    }
    const haystack = `${title} ${summary}`;
    const symbols = TAG_RULES.filter((rule) => rule.keywords.test(haystack)).map((r) => r.symbol);
    items.push({ title, link, source, publishedAt, summary, symbols, fullText });
  }
  return items;
}
var FEED_TTL = 5 * 60 * 1e3;
var FEED_FAIL_TTL = 60 * 1e3;
var feedCache = /* @__PURE__ */ new Map();
var inflightFeeds = /* @__PURE__ */ new Map();
async function fetchFeed(url, feed) {
  const hit = feedCache.get(url);
  if (hit && Date.now() - hit.at < FEED_TTL) return hit.items;
  if (hit && hit.failedAt && Date.now() - hit.failedAt < FEED_FAIL_TTL) return hit.items;
  const inflight = inflightFeeds.get(url);
  if (inflight) return inflight;
  const task = (async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8e3);
    try {
      const headers = {
        "User-Agent": UA2,
        Accept: "application/rss+xml, application/xml, text/xml, */*"
      };
      if (hit?.etag) headers["If-None-Match"] = hit.etag;
      if (hit?.lastModified) headers["If-Modified-Since"] = hit.lastModified;
      const res = await fetch(url, { headers, signal: controller.signal });
      if (res.status === 304 && hit) {
        hit.at = Date.now();
        hit.failedAt = 0;
        return hit.items;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const xml = await res.text();
      const items = parseFeed(xml, feed);
      feedCache.set(url, {
        at: Date.now(),
        items,
        etag: res.headers.get("etag"),
        lastModified: res.headers.get("last-modified"),
        failedAt: 0
      });
      return items;
    } catch (e) {
      if (hit && hit.items.length > 0) {
        hit.failedAt = Date.now();
        return hit.items;
      }
      throw e;
    } finally {
      clearTimeout(timer);
    }
  })().finally(() => inflightFeeds.delete(url));
  inflightFeeds.set(url, task);
  return task;
}
var TRANSLATE_LANGS = /* @__PURE__ */ new Set(["ru", "uz", "ar"]);
var TRANS_CACHE_TTL = 6 * 60 * 60 * 1e3;
var transCache = /* @__PURE__ */ new Map();
var TRANS_RDB_TTL = 7 * 24 * 60 * 60 * 1e3;
var TRANS_RDB_MAX = 600;
var transShadow = /* @__PURE__ */ new Map();
var transShadowAt = /* @__PURE__ */ new Map();
var transShadowInflight = /* @__PURE__ */ new Map();
function textHash(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}
async function loadTransShadow(lang) {
  const cached = transShadow.get(lang);
  const at = transShadowAt.get(lang) || 0;
  if (cached && Date.now() - at < 30 * 60 * 1e3) return cached;
  const inflight = transShadowInflight.get(lang);
  if (inflight) return inflight;
  const task = (async () => {
    try {
      const snap = await rtdb().ref(`newsTrans/${lang}`).get();
      const val = snap.val() || {};
      const map = /* @__PURE__ */ new Map();
      for (const [k, v] of Object.entries(val)) {
        if (v && typeof v.t === "string" && Date.now() - (v.at || 0) < TRANS_RDB_TTL) map.set(k, { t: v.t, at: v.at || 0 });
      }
      transShadow.set(lang, map);
    } catch {
      transShadow.set(lang, cached || /* @__PURE__ */ new Map());
    }
    transShadowAt.set(lang, Date.now());
    return transShadow.get(lang);
  })().finally(() => transShadowInflight.delete(lang));
  transShadowInflight.set(lang, task);
  return task;
}
async function persistTrans(lang, entries) {
  if (entries.length === 0) return;
  try {
    const shadow = await loadTransShadow(lang);
    for (const [h, e] of entries) shadow.set(h, e);
    if (shadow.size > TRANS_RDB_MAX) {
      const keep = [...shadow.entries()].sort((a, b) => a[1].at - b[1].at).slice(-500);
      shadow.clear();
      for (const [k, v] of keep) shadow.set(k, v);
      await rtdb().ref(`newsTrans/${lang}`).set(Object.fromEntries(shadow));
    } else {
      await rtdb().ref(`newsTrans/${lang}`).update(Object.fromEntries(entries));
    }
  } catch {
  }
}
async function translateBatch(texts, lang) {
  const url = `https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=en&tl=${lang}` + texts.map((t) => `&q=${encodeURIComponent(t)}`).join("");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8e3);
  try {
    const res = await fetch(url, { headers: { "User-Agent": UA2 }, signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (Array.isArray(data) && data.length === texts.length && data.every((x) => typeof x === "string")) {
      return data;
    }
    throw new Error("unexpected shape");
  } finally {
    clearTimeout(timer);
  }
}
async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  });
  await Promise.all(workers);
  return out;
}
async function translateTexts(texts, lang) {
  if (lang === "en" || !TRANSLATE_LANGS.has(lang) || texts.length === 0) return texts;
  const now = Date.now();
  const results = new Array(texts.length);
  const pending = [];
  texts.forEach((text, idx) => {
    const hit = transCache.get(`${lang}:${text}`);
    if (hit && now - hit.at < TRANS_CACHE_TTL) results[idx] = hit.text;
    else pending.push({ idx, text });
  });
  if (pending.length === 0) return results;
  try {
    const shadow = await loadTransShadow(lang);
    const stillPending = [];
    for (const p of pending) {
      const hit = shadow.get(textHash(p.text));
      if (hit) {
        results[p.idx] = hit.t;
        if (transCache.size > 5e3) transCache.clear();
        transCache.set(`${lang}:${p.text}`, { at: now, text: hit.t });
      } else {
        stillPending.push(p);
      }
    }
    pending.length = 0;
    pending.push(...stillPending);
  } catch {
  }
  if (pending.length === 0) return results;
  const batchSize = Math.max(...pending.map((p) => p.text.length)) > 140 ? 4 : 8;
  const batches = [];
  for (let i = 0; i < pending.length; i += batchSize) batches.push(pending.slice(i, i + batchSize));
  const fresh = [];
  await mapLimit(batches, 4, async (batch) => {
    try {
      const out = await translateBatch(batch.map((b) => b.text), lang);
      batch.forEach((b, i) => {
        results[b.idx] = out[i];
        if (transCache.size > 5e3) transCache.clear();
        transCache.set(`${lang}:${b.text}`, { at: Date.now(), text: out[i] });
        fresh.push([textHash(b.text), { t: out[i], at: Date.now() }]);
      });
    } catch {
      batch.forEach((b) => results[b.idx] = b.text);
    }
  });
  void persistTrans(lang, fresh);
  return results;
}
var CAL_TTL = 30 * 60 * 1e3;
var calCache = null;
async function fetchCalendar() {
  if (calCache && Date.now() - calCache.at < CAL_TTL) {
    return { events: calCache.events, ok: calCache.ok };
  }
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8e3);
    const res = await fetch("https://nfs.faireconomy.media/ff_calendar_thisweek.json", {
      headers: {
        "User-Agent": UA2,
        Accept: "application/json, text/plain, */*",
        Referer: "https://www.forexfactory.com/calendar"
      },
      signal: controller.signal
    });
    clearTimeout(timer);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const raw = await res.json();
    const weekStart = Date.now() - 2 * 24 * 60 * 60 * 1e3;
    const events = raw.map((e) => {
      const impact = String(e.impact ?? e.Importance ?? "").toLowerCase();
      const currency = String(e.country ?? e.currency ?? "").toUpperCase().slice(0, 5);
      const date = new Date(e.date ?? "").getTime() || 0;
      const title = String(e.title ?? e.Title ?? "").trim();
      if (!title || !date || !currency) return null;
      return {
        id: `${currency}-${date}-${title.toLowerCase().replace(/[^a-z0-9]+/g, "").slice(0, 30)}`,
        title,
        currency,
        date,
        impact: impact.charAt(0).toUpperCase() + impact.slice(1),
        forecast: String(e.forecast ?? "").slice(0, 24),
        previous: String(e.previous ?? "").slice(0, 24)
      };
    }).filter((e) => !!e && e.impact === "High" && e.date >= weekStart).sort((a, b) => a.date - b.date).slice(0, 60);
    calCache = { at: Date.now(), events, ok: true };
    return { events, ok: true };
  } catch {
    calCache = { at: Date.now(), events: [], ok: false };
    return { events: [], ok: false };
  }
}
var ART_TTL = 30 * 60 * 1e3;
var artCache = /* @__PURE__ */ new Map();
function resolveGoogleNews(html) {
  const m = html.match(/data-n-au="(https?:\/\/[^"]+)"/i) || html.match(/href="(https?:\/\/(?!news\.google|www\.google|accounts|policies|support)[^"]{25,})"/i);
  return m ? m[1].replace(/&amp;/g, "&") : null;
}
function htmlToArticle(raw) {
  const tMatch = raw.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([\s\S]*?)["']/i) || raw.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = tMatch ? decodeEntities(tMatch[1]).replace(/\s+/g, " ").trim().slice(0, 220) : void 0;
  let body = raw.replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<(nav|footer|header|aside|form|noscript|svg)[\s\S]*?<\/\1>/gi, " ").replace(/<!--[\s\S]*?-->/g, " ");
  const out = [];
  const re = /<p[^>]*>([\s\S]*?)<\/p>/gi;
  let m;
  while ((m = re.exec(body)) && out.length < 200) {
    const text = decodeEntities(m[1].replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
    if (text.length < 60) continue;
    if (out.length && out[out.length - 1] === text) continue;
    out.push(text);
  }
  if (out.length < 3) {
    const ld = raw.match(/"articleBody"\s*:\s*"([\s\S]*?)"\s*[,}]/i);
    if (ld) {
      const text = decodeEntities(
        ld[1].replace(/\\n/g, " ").replace(/\\"/g, '"').replace(/\\u([\dA-Fa-f]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
      ).replace(/\s+/g, " ").trim();
      if (text.length > 120) out.push(text.slice(0, 2e4));
    }
  }
  return out.length ? { title, paragraphs: out.slice(0, 120) } : null;
}
async function extractArticle(rawUrl) {
  let target = "";
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== "http:" && u.protocol !== "https:") throw new Error("bad protocol");
    target = u.toString();
  } catch {
    return { ok: false, paragraphs: [], link: rawUrl, error: "BAD_URL" };
  }
  const hit = artCache.get(target);
  if (hit && Date.now() - hit.at < ART_TTL) return hit.data;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9e3);
    let parsed = null;
    try {
      let res = await fetch(target, {
        signal: controller.signal,
        headers: { "User-Agent": UA2, Accept: "text/html,application/xhtml+xml,*/*;q=0.8", "Accept-Language": "en,ru;q=0.9" },
        redirect: "follow"
      });
      if (res.ok) {
        let raw = (await res.text()).slice(0, 7e5);
        if (/news\.google\.com/i.test(new URL(target).hostname)) {
          const real = resolveGoogleNews(raw);
          if (real) {
            const res2 = await fetch(real, {
              signal: controller.signal,
              headers: { "User-Agent": UA2, Accept: "text/html,application/xhtml+xml,*/*;q=0.8" },
              redirect: "follow"
            });
            if (res2.ok) {
              raw = (await res2.text()).slice(0, 7e5);
              target = real;
            }
          }
        }
        parsed = htmlToArticle(raw);
      }
    } catch {
    }
    clearTimeout(timer);
    if (!parsed) return { ok: false, paragraphs: [], link: target, error: "NO_CONTENT" };
    const data = { ok: true, title: parsed.title, paragraphs: parsed.paragraphs, link: target };
    if (artCache.size > 300) artCache.clear();
    artCache.set(target, { at: Date.now(), data });
    return data;
  } catch (e) {
    return { ok: false, paragraphs: [], link: target, error: e?.name === "AbortError" ? "TIMEOUT" : "FETCH_FAILED" };
  }
}
async function collectNewsCron() {
  const [settled, calendar] = await Promise.all([
    Promise.allSettled(FEEDS.map((f) => fetchFeed(f.url, f))),
    fetchCalendar().catch(() => ({ events: [], ok: false }))
  ]);
  const seen = /* @__PURE__ */ new Set();
  const merged = [];
  for (const r of settled) {
    if (r.status !== "fulfilled") continue;
    for (const item of r.value) {
      const key = item.title.toLowerCase().replace(/[^a-z0-9]+/g, "").slice(0, 90);
      if (seen.has(key)) continue;
      seen.add(key);
      merged.push(item);
    }
  }
  const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1e3;
  const items = merged.filter((i) => i.publishedAt >= weekAgo && i.symbols.length > 0).sort((a, b) => b.publishedAt - a.publishedAt).slice(0, 300);
  return { items, calendar: calendar.events || [], ok: !!calendar.ok };
}
var FF_URL = "https://nfs.faireconomy.media/ff_calendar_thisweek.json";
var ECON_TTL = 10 * 60 * 1e3;
var econRaw = null;
function filterRange(events, range) {
  const now = /* @__PURE__ */ new Date();
  if (range === "nextweek") {
    const day = now.getUTCDay();
    const monday = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), day === 0 ? now.getUTCDate() + 1 : now.getUTCDate() - day + 8);
    const end = monday + 7 * 864e5;
    return events.filter((e) => e.date >= monday && e.date < end);
  }
  if (range === "thismonth") {
    const start = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1);
    const end = Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1);
    return events.filter((e) => e.date >= start && e.date < end);
  }
  return events;
}
async function fetchEconWeek() {
  const hit = econRaw;
  if (hit && Date.now() - hit.at < ECON_TTL) return { events: hit.events, ok: hit.ok, stale: false };
  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt > 0) await new Promise((r) => setTimeout(r, 1500));
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8e3);
      const res = await fetch(FF_URL, {
        headers: {
          "User-Agent": UA2,
          Accept: "application/json, text/plain, */*",
          Referer: "https://www.forexfactory.com/calendar"
        },
        signal: controller.signal
      });
      clearTimeout(timer);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const body = await res.text();
      if (!body.trim().startsWith("[")) throw new Error("rate-limit page");
      const { events, ok } = normalizeFfCalendar(JSON.parse(body));
      if (!ok) throw new Error("unusable payload");
      econRaw = { at: Date.now(), events, ok };
      try {
        rtdb().ref("econCache/thisweek").set({ at: Date.now(), events: events.slice(0, 400) });
      } catch {
      }
      return { events, ok, stale: false };
    } catch {
    }
  }
  if (hit) return { events: hit.events, ok: hit.ok, stale: true };
  try {
    const snap = await rtdb().ref("econCache/thisweek").get();
    if (snap.exists()) {
      const data = snap.val();
      const events = Array.isArray(data?.events) ? data.events : [];
      if (events.length > 0) {
        econRaw = { at: data.at ?? Date.now(), events, ok: true };
        return { events, ok: true, stale: true };
      }
    }
  } catch {
  }
  return { events: [], ok: false, stale: false };
}
async function handler(req, res) {
  if (req.method !== "GET" && req.method !== "HEAD") {
    return res.status(405).json({ error: "METHOD_NOT_ALLOWED", message: "GET only" });
  }
  const url = new URL(req.url || "/", "http://localhost");
  const lang = (url.searchParams.get("lang") || "en").toLowerCase();
  const musicParam = url.searchParams.get("music");
  if (musicParam === "search") {
    const q = (url.searchParams.get("q") || "").slice(0, 80);
    if (!q) return res.status(400).json({ error: "q required" });
    const items2 = await musicSearch(q);
    res.setHeader("Cache-Control", "s-maxage=300, stale-while-revalidate=600");
    return res.status(200).json({ items: items2 });
  }
  if (musicParam === "stream") {
    const id = url.searchParams.get("id") || "";
    if (!/^[\w-]{6,20}$/.test(id)) return res.status(400).json({ error: "bad id" });
    const streamUrl = await musicStream(id, url.searchParams.get("hint"));
    if (!streamUrl) return res.status(502).json({ error: "no stream" });
    res.setHeader("Cache-Control", "public, max-age=1800");
    return res.status(200).json({ url: streamUrl });
  }
  const articleParam = url.searchParams.get("article");
  if (articleParam) {
    const data = await extractArticle(articleParam);
    let out = data;
    if (TRANSLATE_LANGS.has(lang) && data.ok && data.paragraphs.length > 0) {
      const capped = data.paragraphs.slice(0, 40);
      const [tp, tt] = await Promise.all([
        translateTexts(capped, lang),
        data.title ? translateTexts([data.title], lang) : Promise.resolve([])
      ]);
      out = {
        ...data,
        title: tt[0] ?? data.title,
        paragraphs: [...tp, ...data.paragraphs.slice(40)]
      };
    }
    res.setHeader("Cache-Control", "public, max-age=600, s-maxage=600");
    return res.status(200).json(out);
  }
  const econParam = url.searchParams.get("econ");
  if (econParam === "calendar") {
    const range = url.searchParams.get("range") || "thisweek";
    if (!["thisweek", "nextweek", "thismonth"].includes(range)) {
      return res.status(400).json({ error: "BAD_RANGE", message: "range must be thisweek | nextweek | thismonth" });
    }
    const data = await fetchEconWeek();
    let events = filterRange(data.events, range);
    if (TRANSLATE_LANGS.has(lang) && events.length > 0) {
      const titles = await translateTexts(events.map((e) => e.title), lang);
      events = events.map((e, i) => ({ ...e, title: titles[i], titleEn: e.title }));
    }
    res.setHeader("Cache-Control", "s-maxage=300, stale-while-revalidate=600");
    return res.status(200).json({
      ok: data.ok,
      stale: data.stale,
      range,
      // the upstream publishes only the current-week export — non-week ranges
      // are windowed views of the same real data, never fabricated
      limited: range !== "thisweek",
      note: range === "nextweek" ? "The free upstream publishes only the current week \u2014 next week's schedule appears once ForexFactory rolls the calendar (Sunday)." : range === "thismonth" ? "Monthly view covers the current-week export of the free upstream \u2014 past and upcoming events of this calendar week." : void 0,
      updatedAt: Date.now(),
      count: events.length,
      events,
      source: "ForexFactory weekly calendar (nfs.faireconomy.media)"
    });
  }
  const [settled, calendar] = await Promise.all([
    Promise.allSettled(FEEDS.map((f) => fetchFeed(f.url, f))),
    fetchCalendar()
  ]);
  const seen = /* @__PURE__ */ new Set();
  const merged = [];
  for (const r of settled) {
    if (r.status !== "fulfilled") continue;
    for (const item of r.value) {
      const key = item.title.toLowerCase().replace(/[^a-z0-9]+/g, "").slice(0, 90);
      if (seen.has(key)) {
        const at = merged.findIndex((x) => x.title.toLowerCase().replace(/[^a-z0-9]+/g, "").slice(0, 90) === key);
        if (at >= 0 && !merged[at].fullText && item.fullText) merged[at] = item;
        continue;
      }
      seen.add(key);
      merged.push(item);
    }
  }
  const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1e3;
  const items = merged.filter((i) => i.publishedAt >= weekAgo && i.symbols.length > 0).sort((a, b) => b.publishedAt - a.publishedAt).slice(0, 300);
  let outItems = items;
  if (TRANSLATE_LANGS.has(lang)) {
    const titles = await translateTexts(items.map((i) => i.title), lang);
    const summaries = await translateTexts(items.map((i) => i.summary), lang);
    outItems = items.map((item, i) => ({
      ...item,
      title: titles[i],
      summary: summaries[i],
      titleEn: item.title
    }));
  }
  let outCalendar = calendar.events;
  if (calendar.ok && TRANSLATE_LANGS.has(lang) && outCalendar.length > 0) {
    const calTitles = await translateTexts(outCalendar.map((e) => e.title), lang);
    outCalendar = outCalendar.map((e, i) => ({ ...e, title: calTitles[i], titleEn: e.title }));
  }
  res.setHeader("Cache-Control", "s-maxage=300, stale-while-revalidate=600");
  res.status(200).json({
    ok: true,
    updatedAt: Date.now(),
    lang,
    count: outItems.length,
    items: outItems,
    calendar: outCalendar,
    calendarOk: calendar.ok
  });
}
export {
  collectNewsCron,
  handler as default
};
