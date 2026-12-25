/**
 * CLOUDFLARE PORT (P167) — copied byte-for-byte from api/_src/news/index.ts with
 * exactly ONE change: the firebase-admin rtdb import is swapped for the REST
 * shim (../rtdb-rest). Re-sync from the source module when it changes; keep
 * this file's logic identical — the response contract must never diverge.
 *
 * GET /api/news[?lang=ru|uz|ar]
 *
 * Aggregated market news (RSS) for the instruments the journal supports:
 * XAUUSD (gold), EURUSD, GBPUSD, NASDAQ (indices/stocks), USD (macro) and
 * BTC (crypto). Public read-only endpoint — no auth, no DB access.
 *
 * - Direct feeds (Investing.com, ForexLive, Cointelegraph, CNBC) + one
 *   Google-News search feed per symbol (`when:7d`) for 7-day coverage.
 * - Stories older than 7 days are dropped; result is capped at 250 items.
 * - `?lang=` translates titles/summaries server-side via the public
 *   translate endpoint (batched, in-memory cache, English fallback).
 * - `calendar` = this week's HIGH-impact economic events (ForexFactory
 *   weekly JSON, 30-min cache). On failure the field is empty and
 *   `calendarOk:false` — the UI keeps working, alerts just stay quiet.
 *
 * Function budget: 10/12 (health, rewards/claim, cases/open, market,
 * fragments/combine, admin, wallet, whop, referral, news).
 */
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const GOOGLE_NEWS = (q) => `https://news.google.com/rss/search?q=${encodeURIComponent(q + " when:7d")}&hl=en-US&gl=US&ceid=US:en`;
const FEEDS = [
    { url: "https://www.investing.com/rss/news_1.rss", source: "Investing", google: false }, // forex
    { url: "https://www.investing.com/rss/news_11.rss", source: "Investing", google: false }, // commodities / gold
    { url: "https://www.investing.com/rss/news_14.rss", source: "Investing", google: false }, // economy
    { url: "https://www.investing.com/rss/news_25.rss", source: "Investing", google: false }, // stocks / indices
    { url: "https://www.investing.com/rss/news_285.rss", source: "Investing", google: false }, // most popular
    { url: "https://www.forexlive.com/feed/news", source: "ForexLive", google: false },
    { url: "https://cointelegraph.com/rss", source: "Cointelegraph", google: false },
    { url: "https://www.cnbc.com/id/20910258/device/rss/rss.html", source: "CNBC", google: false }, // economy
    // Yahoo Finance ticker feeds — longer summaries + server-fetchable links
    { url: "https://feeds.finance.yahoo.com/rss/2.0/headline?s=GC%3DF&region=US&lang=en-US", source: "Yahoo Finance", google: false }, // gold
    { url: "https://feeds.finance.yahoo.com/rss/2.0/headline?s=SI%3DF&region=US&lang=en-US", source: "Yahoo Finance", google: false }, // silver / gold complex
    { url: "https://feeds.finance.yahoo.com/rss/2.0/headline?s=EURUSD%3DX&region=US&lang=en-US", source: "Yahoo Finance", google: false }, // euro/dollar
    { url: "https://feeds.finance.yahoo.com/rss/2.0/headline?s=GBPUSD%3DX&region=US&lang=en-US", source: "Yahoo Finance", google: false }, // pound/dollar
    { url: "https://feeds.finance.yahoo.com/rss/2.0/headline?s=BTC-USD&region=US&lang=en-US", source: "Yahoo Finance", google: false }, // bitcoin
    { url: "https://feeds.finance.yahoo.com/rss/2.0/headline?s=%5ENDX&region=US&lang=en-US", source: "Yahoo Finance", google: false }, // Nasdaq 100
    // Per-symbol Google News searches — give the 7-day history the direct
    // feeds can't. Source is taken from the <source> tag inside each item.
    { url: GOOGLE_NEWS("gold price OR XAUUSD"), source: "Google News", google: true },
    { url: GOOGLE_NEWS("gold bullion market"), source: "Google News", google: true },
    { url: GOOGLE_NEWS("EURUSD OR \"euro dollar\""), source: "Google News", google: true },
    { url: GOOGLE_NEWS("ECB interest rate eurozone"), source: "Google News", google: true },
    { url: GOOGLE_NEWS("GBPUSD OR \"pound sterling dollar\""), source: "Google News", google: true },
    { url: GOOGLE_NEWS("Bank of England rate pound sterling"), source: "Google News", google: true },
    { url: GOOGLE_NEWS("NASDAQ stocks"), source: "Google News", google: true },
    { url: GOOGLE_NEWS("\"nasdaq 100\" OR \"wall street\" tech stocks"), source: "Google News", google: true },
    { url: GOOGLE_NEWS("\"federal reserve\" OR \"us dollar\" rates"), source: "Google News", google: true },
    { url: GOOGLE_NEWS("dollar index OR nonfarm payrolls OR cpi inflation"), source: "Google News", google: true },
    { url: GOOGLE_NEWS("bitcoin OR crypto market"), source: "Google News", google: true },
];
/** Keyword → symbol tagging. A story can carry several symbols. Stories that
 *  match NOTHING are dropped — the feed only carries the instruments the
 *  journal actually trades. */
const TAG_RULES = [
    { symbol: "XAUUSD", keywords: /\b(gold|xau|bullion|silver|xag|precious metals?|platinum|palladium)\b/i },
    { symbol: "EURUSD", keywords: /\b(eurusd|eur\/usd|euro|ecb|european central bank|eurozone|eur)\b/i },
    { symbol: "GBPUSD", keywords: /\b(gbpusd|gbp\/usd|pound|sterling|boe|bank of england|gbp)\b/i },
    { symbol: "NASDAQ", keywords: /\b(nasdaq|nas100|us100|ndx|qqq|tech stocks|big tech|magnificent seven|wall street|stock market)\b/i },
    {
        symbol: "USD",
        keywords: /\b(usd|dollar|greenback|fed|fomc|powell|federal reserve|treasury yields?|us indices|dxy|dollar index|nonfarm|payrolls|cpi|inflation|interest rates?)\b/i,
    },
    { symbol: "BTC", keywords: /\b(btc|bitcoin|crypto|ethereum|stablecoin|altcoin|blockchain)\b/i },
];
// ---- tiny RSS parsing (no dependencies) ------------------------------------
function decodeEntities(s) {
    return s
        .replace(/&#(\d+);/g, (_, d) => {
        try {
            return String.fromCodePoint(Number(d));
        }
        catch {
            return " ";
        }
    })
        .replace(/&#x([0-9a-f]+);/gi, (_, h) => {
        try {
            return String.fromCodePoint(parseInt(h, 16));
        }
        catch {
            return " ";
        }
    })
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'")
        .replace(/&nbsp;/g, " ")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&amp;/g, "&");
}
function cleanText(raw, maxLen) {
    const text = decodeEntities(String(raw || "")
        .replace(/<!\[CDATA\[|\]\]>/g, "")
        .replace(/<[^>]*>/g, " "))
        .replace(/\s+/g, " ")
        .trim();
    return text.length > maxLen ? `${text.slice(0, maxLen - 1).trimEnd()}…` : text;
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
            // "Headline - Publisher" → keep headline, use the <source> tag (falls
            // back to the trailing segment) as the publisher name.
            const srcTag = decodeEntities(pick(body, "source").replace(/<[^>]*>/g, "").trim());
            const idx = title.lastIndexOf(" - ");
            if (idx > 0) {
                const tail = title.slice(idx + 3);
                title = title.slice(0, idx);
                if (!srcTag)
                    source = tail;
            }
            if (srcTag)
                source = srcTag;
        }
        const link = cleanText(pick(body, "link"), 500);
        if (!title || !link)
            continue;
        const pubRaw = pick(body, "pubDate") || pick(body, "published") || pick(body, "updated");
        const publishedAt = pubRaw ? new Date(pubRaw.trim()).getTime() || Date.now() : Date.now();
        // Google News descriptions are just boilerplate link HTML — skip them.
        const summary = feed.google ? "" : cleanText(pick(body, "description"), 220);
        // Some feeds (Cointelegraph etc.) carry the FULL article in
        // <content:encoded> — keep it so the in-app reader can show the whole
        // story with zero extra fetching.
        const contentRaw = pick(body, "content:encoded") || pick(body, "content");
        let fullText;
        if (contentRaw) {
            const paras = contentRaw
                .split(/<\/(p|h2|h3|li)>/i)
                .filter((_, i) => i % 2 === 0)
                .map((chunk) => decodeEntities(chunk.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim())
                .filter((t) => t.length > 40);
            const joined = paras.join("\n\n");
            if (joined.length > 300)
                fullText = joined.slice(0, 12000);
        }
        // No content:encoded? Long descriptions (Yahoo Finance press feeds ship
        // 500+ chars) still beat the 10-word list summary — promote them.
        if (!fullText && !feed.google) {
            const dText = decodeEntities(pick(body, "description").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
            if (dText.length > 300)
                fullText = dText.slice(0, 12000);
        }
        const haystack = `${title} ${summary}`;
        const symbols = TAG_RULES.filter((rule) => rule.keywords.test(haystack)).map((r) => r.symbol);
        items.push({ title, link, source, publishedAt, summary, symbols, fullText });
    }
    return items;
}
// ---- in-memory caches -------------------------------------------------------
// P159D1 — these Maps are PER WARM INSTANCE, never shared across Vercel
// instances. The cross-instance shared cache is the Vercel edge itself:
// the handler sets `s-maxage` + `stale-while-revalidate`, so at most one
// invocation per TTL window worldwide re-collects the feeds. What changed in
// P159: the edge TTL now matches the feed TTL (5 min each), conditional
// requests (ETag/Last-Modified) let UNCHANGED feeds skip the download and
// the parse entirely, a single-flight map collapses concurrent misses into
// one fetch per feed, and failed feeds back off for 60s instead of being
// re-hit on every request.
const FEED_TTL = 5 * 60 * 1000;
const FEED_FAIL_TTL = 60 * 1000; // P159D6 — backoff for dead providers
const feedCache = new Map();
const inflightFeeds = new Map(); // P159D1 — single-flight
async function fetchFeed(url, feed) {
    const hit = feedCache.get(url);
    if (hit && Date.now() - hit.at < FEED_TTL)
        return hit.items;
    // P159D6 — a feed that just failed serves its previous items for 60s
    if (hit && hit.failedAt && Date.now() - hit.failedAt < FEED_FAIL_TTL)
        return hit.items;
    // P159D1 — concurrent misses share ONE fetch per feed per instance
    const inflight = inflightFeeds.get(url);
    if (inflight)
        return inflight;
    const task = (async () => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 8000);
        try {
            const headers = {
                "User-Agent": UA,
                Accept: "application/rss+xml, application/xml, text/xml, */*",
            };
            // P159D2 — revalidate conditionally when the provider advertised validators
            if (hit?.etag)
                headers["If-None-Match"] = hit.etag;
            if (hit?.lastModified)
                headers["If-Modified-Since"] = hit.lastModified;
            const res = await fetch(url, { headers, signal: controller.signal });
            if (res.status === 304 && hit) {
                // P159D3 — unchanged source: keep the parsed items, refresh the TTL,
                // skip the download-body parse entirely (the incremental path)
                hit.at = Date.now();
                hit.failedAt = 0;
                return hit.items;
            }
            if (!res.ok)
                throw new Error(`HTTP ${res.status}`);
            const xml = await res.text();
            const items = parseFeed(xml, feed);
            feedCache.set(url, {
                at: Date.now(),
                items,
                etag: res.headers.get("etag"),
                lastModified: res.headers.get("last-modified"),
                failedAt: 0,
            });
            return items;
        }
        catch (e) {
            // P159D6 — degrade to the previous items instead of blanking the source
            if (hit && hit.items.length > 0) {
                hit.failedAt = Date.now();
                return hit.items;
            }
            throw e;
        }
        finally {
            clearTimeout(timer);
        }
    })().finally(() => inflightFeeds.delete(url));
    inflightFeeds.set(url, task);
    return task;
}
// ---- translation (public Google translate endpoint, batched + cached) ------
// P159D4 — translations now survive cold instances: every translated text is
// mirrored to RTDB `newsTrans/{lang}` (server-written via the Admin SDK,
// never read by clients), keyed by an FNV-1a hash of the source text. The
// per-instance in-memory cache stays first; the shadow map is loaded once
// per instance per language (30-min revalidation) and new translations are
// persisted in ONE batched update per request. Cap 600 entries/language
// (oldest pruned) keeps the node ~120 KB. Originals are always the fallback
// when translation or persistence fails. No paid APIs.
const TRANSLATE_LANGS = new Set(["ru", "uz", "ar"]);
const TRANS_CACHE_TTL = 6 * 60 * 60 * 1000;
const transCache = new Map();
const TRANS_RDB_TTL = 7 * 24 * 60 * 60 * 1000;
const TRANS_RDB_MAX = 600;
const transShadow = new Map();
const transShadowAt = new Map();
const transShadowInflight = new Map();
/** FNV-1a 32-bit → 8-hex key (stable article/content identifier for D3/D4). */
function textHash(text) {
    let h = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) {
        h ^= text.charCodeAt(i);
        h = Math.imul(h, 0x01000193);
    }
    return (h >>> 0).toString(16).padStart(8, "0");
}
async function loadTransShadow(lang) {
    const cached = transShadow.get(lang);
    const at = transShadowAt.get(lang) || 0;
    if (cached && Date.now() - at < 30 * 60 * 1000)
        return cached;
    const inflight = transShadowInflight.get(lang);
    if (inflight)
        return inflight;
    const task = (async () => {
        try {
            const snap = await rtdb().ref(`newsTrans/${lang}`).get();
            const val = (snap.val() || {});
            const map = new Map();
            for (const [k, v] of Object.entries(val)) {
                if (v && typeof v.t === "string" && Date.now() - (v.at || 0) < TRANS_RDB_TTL)
                    map.set(k, { t: v.t, at: v.at || 0 });
            }
            transShadow.set(lang, map);
        }
        catch {
            transShadow.set(lang, cached || new Map()); // rules/DB hiccup — memory only
        }
        transShadowAt.set(lang, Date.now());
        return transShadow.get(lang);
    })().finally(() => transShadowInflight.delete(lang));
    transShadowInflight.set(lang, task);
    return task;
}
async function persistTrans(lang, entries) {
    if (entries.length === 0)
        return;
    try {
        const shadow = await loadTransShadow(lang);
        for (const [h, e] of entries)
            shadow.set(h, e);
        if (shadow.size > TRANS_RDB_MAX) {
            // prune oldest beyond the cap — rewrite the (bounded) node
            const keep = [...shadow.entries()].sort((a, b) => a[1].at - b[1].at).slice(-500);
            shadow.clear();
            for (const [k, v] of keep)
                shadow.set(k, v);
            await rtdb().ref(`newsTrans/${lang}`).set(Object.fromEntries(shadow));
        }
        else {
            await rtdb().ref(`newsTrans/${lang}`).update(Object.fromEntries(entries));
        }
    }
    catch { /* persistence is best-effort — the in-memory cache still works */ }
}
async function translateBatch(texts, lang) {
    const url = `https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=en&tl=${lang}` +
        texts.map((t) => `&q=${encodeURIComponent(t)}`).join("");
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
        const res = await fetch(url, { headers: { "User-Agent": UA }, signal: controller.signal });
        if (!res.ok)
            throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        // dict-chrome-ex answers with one string per q, in order.
        if (Array.isArray(data) && data.length === texts.length && data.every((x) => typeof x === "string")) {
            return data;
        }
        throw new Error("unexpected shape");
    }
    finally {
        clearTimeout(timer);
    }
}
/** Simple concurrency limiter — keeps us polite to the translate endpoint. */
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
/** Translate a list of texts; returns originals on any failure. */
async function translateTexts(texts, lang) {
    if (lang === "en" || !TRANSLATE_LANGS.has(lang) || texts.length === 0)
        return texts;
    const now = Date.now();
    const results = new Array(texts.length);
    const pending = [];
    texts.forEach((text, idx) => {
        const hit = transCache.get(`${lang}:${text}`);
        if (hit && now - hit.at < TRANS_CACHE_TTL)
            results[idx] = hit.text;
        else
            pending.push({ idx, text });
    });
    if (pending.length === 0)
        return results;
    // P159D4 — second layer: translations persisted by ANY instance. Fills the
    // in-memory cache so subsequent requests hit layer 1 again.
    try {
        const shadow = await loadTransShadow(lang);
        const stillPending = [];
        for (const p of pending) {
            const hit = shadow.get(textHash(p.text));
            if (hit) {
                results[p.idx] = hit.t;
                if (transCache.size > 5000)
                    transCache.clear();
                transCache.set(`${lang}:${p.text}`, { at: now, text: hit.t });
            }
            else {
                stillPending.push(p);
            }
        }
        pending.length = 0;
        pending.push(...stillPending);
    }
    catch { /* shadow lookup is optional — translate everything pending */ }
    if (pending.length === 0)
        return results;
    // Batch: titles are short (8/batch), summaries longer (4/batch).
    const batchSize = Math.max(...pending.map((p) => p.text.length)) > 140 ? 4 : 8;
    const batches = [];
    for (let i = 0; i < pending.length; i += batchSize)
        batches.push(pending.slice(i, i + batchSize));
    const fresh = [];
    await mapLimit(batches, 4, async (batch) => {
        try {
            const out = await translateBatch(batch.map((b) => b.text), lang);
            batch.forEach((b, i) => {
                results[b.idx] = out[i];
                if (transCache.size > 5000)
                    transCache.clear();
                transCache.set(`${lang}:${b.text}`, { at: Date.now(), text: out[i] });
                // D4 — only genuinely NEW translations are persisted (retries reuse)
                fresh.push([textHash(b.text), { t: out[i], at: Date.now() }]);
            });
        }
        catch {
            batch.forEach((b) => (results[b.idx] = b.text)); // English fallback
        }
    });
    void persistTrans(lang, fresh); // one batched RTDB write per request
    return results;
}
// ---- economic calendar (ForexFactory weekly JSON, high impact only) --------
const CAL_TTL = 30 * 60 * 1000;
let calCache = null;
async function fetchCalendar() {
    if (calCache && Date.now() - calCache.at < CAL_TTL) {
        return { events: calCache.events, ok: calCache.ok };
    }
    try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 8000);
        const res = await fetch("https://nfs.faireconomy.media/ff_calendar_thisweek.json", {
            headers: {
                "User-Agent": UA,
                Accept: "application/json, text/plain, */*",
                Referer: "https://www.forexfactory.com/calendar",
            },
            signal: controller.signal,
        });
        clearTimeout(timer);
        if (!res.ok)
            throw new Error(`HTTP ${res.status}`);
        const raw = await res.json();
        const weekStart = Date.now() - 2 * 24 * 60 * 60 * 1000; // keep a little history
        const events = raw
            .map((e) => {
            const impact = String(e.impact ?? e.Importance ?? "").toLowerCase();
            const currency = String(e.country ?? e.currency ?? "").toUpperCase().slice(0, 5);
            const date = new Date(e.date ?? "").getTime() || 0;
            const title = String(e.title ?? e.Title ?? "").trim();
            if (!title || !date || !currency)
                return null;
            return {
                id: `${currency}-${date}-${title.toLowerCase().replace(/[^a-z0-9]+/g, "").slice(0, 30)}`,
                title,
                currency,
                date,
                impact: impact.charAt(0).toUpperCase() + impact.slice(1),
                forecast: String(e.forecast ?? "").slice(0, 24),
                previous: String(e.previous ?? "").slice(0, 24),
            };
        })
            .filter((e) => !!e && e.impact === "High" && e.date >= weekStart)
            .sort((a, b) => a.date - b.date)
            .slice(0, 60);
        calCache = { at: Date.now(), events, ok: true };
        return { events, ok: true };
    }
    catch {
        // Rate-limited / unreachable — degrade quietly, client keeps working.
        calCache = { at: Date.now(), events: [], ok: false };
        return { events: [], ok: false };
    }
}
// ---- full article reader (?article=<url>) -----------------------------------
// Server-side extraction: no CORS problems, cached 30 min. Used by the
// in-site news reader so users read the WHOLE story without leaving.
const ART_TTL = 30 * 60 * 1000;
const artCache = new Map();
/** Google News wraps real publisher URLs — pull the target out of the page. */
function resolveGoogleNews(html) {
    const m = html.match(/data-n-au="(https?:\/\/[^"]+)"/i) ||
        html.match(/href="(https?:\/\/(?!news\.google|www\.google|accounts|policies|support)[^"]{25,})"/i);
    return m ? m[1].replace(/&amp;/g, "&") : null;
}
/** Extract <title> + <p> paragraphs (with a JSON-LD fallback) from HTML. */
function htmlToArticle(raw) {
    const tMatch = raw.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([\s\S]*?)["']/i) ||
        raw.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const title = tMatch ? decodeEntities(tMatch[1]).replace(/\s+/g, " ").trim().slice(0, 220) : undefined;
    let body = raw
        .replace(/<script[\s\S]*?<\/script>/gi, " ")
        .replace(/<style[\s\S]*?<\/style>/gi, " ")
        .replace(/<(nav|footer|header|aside|form|noscript|svg)[\s\S]*?<\/\1>/gi, " ")
        .replace(/<!--[\s\S]*?-->/g, " ");
    const out = [];
    const re = /<p[^>]*>([\s\S]*?)<\/p>/gi;
    let m;
    while ((m = re.exec(body)) && out.length < 200) {
        const text = decodeEntities(m[1].replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
        if (text.length < 60)
            continue; // skip captions / share prompts
        if (out.length && out[out.length - 1] === text)
            continue;
        out.push(text);
    }
    // JS-heavy pages: fall back to JSON-LD articleBody
    if (out.length < 3) {
        const ld = raw.match(/"articleBody"\s*:\s*"([\s\S]*?)"\s*[,}]/i);
        if (ld) {
            const text = decodeEntities(ld[1].replace(/\\n/g, " ").replace(/\\"/g, '"').replace(/\\u([\dA-Fa-f]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))).replace(/\s+/g, " ").trim();
            if (text.length > 120)
                out.push(text.slice(0, 20000));
        }
    }
    return out.length ? { title, paragraphs: out.slice(0, 120) } : null;
}
/**
 * Second chance via the public Jina reader (r.jina.ai) — their infra fetches
 * pages that block datacenter IPs (Cloudflare 403: investing.com etc.).
 * DISABLED: r.jina.ai now requires an API key (401 without one) and the
 * free CORS proxies are dead (522) — the reader falls back to the summary
 * + source link instead.
 */
async function extractArticle(rawUrl) {
    let target = "";
    try {
        const u = new URL(rawUrl);
        if (u.protocol !== "http:" && u.protocol !== "https:")
            throw new Error("bad protocol");
        target = u.toString();
    }
    catch {
        return { ok: false, paragraphs: [], link: rawUrl, error: "BAD_URL" };
    }
    const hit = artCache.get(target);
    if (hit && Date.now() - hit.at < ART_TTL)
        return hit.data;
    try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 9000);
        let parsed = null;
        // 1) direct fetch (follows Google News interstitials to the real URL)
        try {
            let res = await fetch(target, {
                signal: controller.signal,
                headers: { "User-Agent": UA, Accept: "text/html,application/xhtml+xml,*/*;q=0.8", "Accept-Language": "en,ru;q=0.9" },
                redirect: "follow",
            });
            if (res.ok) {
                let raw = (await res.text()).slice(0, 700000);
                // Google News interstitial → find the real publisher URL and refetch it
                if (/news\.google\.com/i.test(new URL(target).hostname)) {
                    const real = resolveGoogleNews(raw);
                    if (real) {
                        const res2 = await fetch(real, {
                            signal: controller.signal,
                            headers: { "User-Agent": UA, Accept: "text/html,application/xhtml+xml,*/*;q=0.8" },
                            redirect: "follow",
                        });
                        if (res2.ok) {
                            raw = (await res2.text()).slice(0, 700000);
                            target = real;
                        }
                    }
                }
                parsed = htmlToArticle(raw);
            }
        }
        catch { /* fall through to the summary+link fallback */ }
        clearTimeout(timer);
        if (!parsed)
            return { ok: false, paragraphs: [], link: target, error: "NO_CONTENT" };
        const data = { ok: true, title: parsed.title, paragraphs: parsed.paragraphs, link: target };
        if (artCache.size > 300)
            artCache.clear();
        artCache.set(target, { at: Date.now(), data });
        return data;
    }
    catch (e) {
        return { ok: false, paragraphs: [], link: target, error: e?.name === "AbortError" ? "TIMEOUT" : "FETCH_FAILED" };
    }
}
import { musicSearch, musicStream } from "../music/index.ts";
import { rtdb } from "../rtdb-rest.ts";
/**
 * Cron hook (alerts-cron): one UNCACHED fetch of every feed + the calendar,
 * deduped the same way the public handler does — English titles only (push
 * notifications stay source-language, translation is a per-request concern).
 */
export async function collectNewsCron() {
    const [settled, calendar] = await Promise.all([
        Promise.allSettled(FEEDS.map((f) => fetchFeed(f.url, f))),
        fetchCalendar().catch(() => ({ events: [], ok: false })),
    ]);
    const seen = new Set();
    const merged = [];
    for (const r of settled) {
        if (r.status !== "fulfilled")
            continue;
        for (const item of r.value) {
            const key = item.title.toLowerCase().replace(/[^a-z0-9]+/g, "").slice(0, 90);
            if (seen.has(key))
                continue;
            seen.add(key);
            merged.push(item);
        }
    }
    const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
    const items = merged
        .filter((i) => i.publishedAt >= weekAgo && i.symbols.length > 0)
        .sort((a, b) => b.publishedAt - a.publishedAt)
        .slice(0, 300);
    return { items, calendar: calendar.events || [], ok: !!calendar.ok };
}
// ---- full economic calendar (?econ=calendar&range=thisweek|nextweek|thismonth)
// Phase 5 fundamental suite: ALL impact levels (Low/Medium/High/Holiday) with
// forecast/previous/actual for the whole week/month — the legacy `calendar`
// field above stays HIGH-impact-only for the alert engine. Server-side fetch
// avoids CORS, caches 10 min and falls back to stale copies when the mirror
// rate-limits (stale:true tells the UI to say so).
//
// Upstream reality (verified 2026-11): the mirror hosts ONLY
// ff_calendar_thisweek.json — the nextweek/thismonth/nextmonth files are 404.
// So every range is served from that single weekly export, filtered into the
// requested window, and the response flags `limited` so the UI can state the
// honest scope instead of implying missing data.
import { normalizeFfCalendar } from "../../../shared/econ.ts";
const FF_URL = "https://nfs.faireconomy.media/ff_calendar_thisweek.json";
const ECON_TTL = 10 * 60 * 1000;
let econRaw = null;
/** Filter the weekly export into the requested calendar window (UTC). */
function filterRange(events, range) {
    const now = new Date();
    if (range === "nextweek") {
        // NEXT Monday 00:00 UTC … +7d (Sunday → tomorrow, otherwise Monday+7)
        const day = now.getUTCDay(); // 0 Sun … 6 Sat
        const monday = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), day === 0 ? now.getUTCDate() + 1 : now.getUTCDate() - day + 8);
        const end = monday + 7 * 86400000;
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
    if (hit && Date.now() - hit.at < ECON_TTL)
        return { events: hit.events, ok: hit.ok, stale: false };
    // one retry with a short backoff — the mirror sometimes answers an HTML
    // rate-limit page on the first hit, then succeeds
    for (let attempt = 0; attempt < 2; attempt++) {
        if (attempt > 0)
            await new Promise((r) => setTimeout(r, 1500));
        try {
            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), 8000);
            const res = await fetch(FF_URL, {
                headers: {
                    "User-Agent": UA,
                    Accept: "application/json, text/plain, */*",
                    Referer: "https://www.forexfactory.com/calendar",
                },
                signal: controller.signal,
            });
            clearTimeout(timer);
            if (!res.ok)
                throw new Error(`HTTP ${res.status}`);
            const body = await res.text();
            if (!body.trim().startsWith("["))
                throw new Error("rate-limit page");
            const { events, ok } = normalizeFfCalendar(JSON.parse(body));
            if (!ok)
                throw new Error("unusable payload");
            econRaw = { at: Date.now(), events, ok };
            // persist for every future cold instance — the admin SDK bypasses RTDB
            // rules, and clients never read this node directly
            try {
                rtdb().ref("econCache/thisweek").set({ at: Date.now(), events: events.slice(0, 400) });
            }
            catch { /* mirror cache is best-effort */ }
            return { events, ok, stale: false };
        }
        catch {
            // fall through to the retry, then to the caches
        }
    }
    // Rate-limited / unreachable — in-memory stale first, then the RTDB mirror
    if (hit)
        return { events: hit.events, ok: hit.ok, stale: true };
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
    }
    catch { /* no persisted copy either */ }
    return { events: [], ok: false, stale: false };
}
// ---- handler ----------------------------------------------------------------
export default async function handler(req, res) {
    if (req.method !== "GET" && req.method !== "HEAD") {
        return res.status(405).json({ error: "METHOD_NOT_ALLOWED", message: "GET only" });
    }
    const url = new URL(req.url || "/", "http://localhost");
    const lang = (url.searchParams.get("lang") || "en").toLowerCase();
    // music player dispatch (search + stream resolver) — lives here because
    // the Hobby plan is at its 12-function cap; see api/_src/music/index.ts
    const musicParam = url.searchParams.get("music");
    if (musicParam === "search") {
        const q = (url.searchParams.get("q") || "").slice(0, 80);
        if (!q)
            return res.status(400).json({ error: "q required" });
        const items = await musicSearch(q);
        res.setHeader("Cache-Control", "s-maxage=300, stale-while-revalidate=600");
        return res.status(200).json({ items });
    }
    if (musicParam === "stream") {
        const id = url.searchParams.get("id") || "";
        if (!/^[\w-]{6,20}$/.test(id))
            return res.status(400).json({ error: "bad id" });
        const streamUrl = await musicStream(id, url.searchParams.get("hint"));
        if (!streamUrl)
            return res.status(502).json({ error: "no stream" });
        res.setHeader("Cache-Control", "public, max-age=1800");
        return res.status(200).json({ url: streamUrl });
    }
    // single-article reader mode — ?article=<url> extracts the full story,
    // and ?article=<url>&lang=ru|uz|ar ALSO translates the extracted text
    // (batched + cached; capped at 40 paragraphs to keep the reply snappy)
    const articleParam = url.searchParams.get("article");
    if (articleParam) {
        const data = await extractArticle(articleParam);
        let out = data;
        if (TRANSLATE_LANGS.has(lang) && data.ok && data.paragraphs.length > 0) {
            const capped = data.paragraphs.slice(0, 40);
            const [tp, tt] = await Promise.all([
                translateTexts(capped, lang),
                data.title ? translateTexts([data.title], lang) : Promise.resolve([]),
            ]);
            out = {
                ...data,
                title: tt[0] ?? data.title,
                paragraphs: [...tp, ...data.paragraphs.slice(40)],
            };
        }
        res.setHeader("Cache-Control", "public, max-age=600, s-maxage=600");
        return res.status(200).json(out);
    }
    // full economic calendar mode — ?econ=calendar&range=thisweek|nextweek|thismonth
    // (all impact levels + actual values; ?lang=ru|uz|ar translates titles)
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
            note: range === "nextweek"
                ? "The free upstream publishes only the current week — next week's schedule appears once ForexFactory rolls the calendar (Sunday)."
                : range === "thismonth"
                    ? "Monthly view covers the current-week export of the free upstream — past and upcoming events of this calendar week."
                    : undefined,
            updatedAt: Date.now(),
            count: events.length,
            events,
            source: "ForexFactory weekly calendar (nfs.faireconomy.media)",
        });
    }
    const [settled, calendar] = await Promise.all([
        Promise.allSettled(FEEDS.map((f) => fetchFeed(f.url, f))),
        fetchCalendar(),
    ]);
    const seen = new Set();
    const merged = [];
    for (const r of settled) {
        if (r.status !== "fulfilled")
            continue;
        for (const item of r.value) {
            // dedupe by normalized title (same story across feeds)
            const key = item.title.toLowerCase().replace(/[^a-z0-9]+/g, "").slice(0, 90);
            if (seen.has(key)) {
                // duplicate story — keep the copy that carries the FULL text
                const at = merged.findIndex((x) => x.title.toLowerCase().replace(/[^a-z0-9]+/g, "").slice(0, 90) === key);
                if (at >= 0 && !merged[at].fullText && item.fullText)
                    merged[at] = item;
                continue;
            }
            seen.add(key);
            merged.push(item);
        }
    }
    const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
    // Stories that match NO instrument (sponsored picks, tech gossip, oil
    // politics…) are dropped entirely — the feed carries only what the
    // journal's symbols need, so the list stays dense and relevant.
    const items = merged
        .filter((i) => i.publishedAt >= weekAgo && i.symbols.length > 0)
        .sort((a, b) => b.publishedAt - a.publishedAt)
        .slice(0, 300);
    // Translate titles + summaries in one pass (English fallback per batch).
    let outItems = items;
    if (TRANSLATE_LANGS.has(lang)) {
        const titles = await translateTexts(items.map((i) => i.title), lang);
        const summaries = await translateTexts(items.map((i) => i.summary), lang);
        outItems = items.map((item, i) => ({
            ...item,
            title: titles[i],
            summary: summaries[i],
            titleEn: item.title,
        }));
    }
    // Calendar titles too, so alerts/toasts speak the user's language.
    let outCalendar = calendar.events;
    if (calendar.ok && TRANSLATE_LANGS.has(lang) && outCalendar.length > 0) {
        const calTitles = await translateTexts(outCalendar.map((e) => e.title), lang);
        outCalendar = outCalendar.map((e, i) => ({ ...e, title: calTitles[i], titleEn: e.title }));
    }
    // P159D5 — MEASURED on this deployment (P159): Vercel strips `s-maxage`
    // from serverless-function responses (live check: /api/news and even the
    // P148 /api/payout-stats answer `max-age=…` only), so responses are NOT
    // edge-cached across instances here. The effective sharing therefore comes
    // from, in order: (1) the CLIENT caches — React Query staleness and the
    // 45s alerts poll mean each signed-in browser issues at most ~1 request
    // per 45s; (2) THIS instance's in-memory feed cache (5 min TTL) + the
    // single-flight map collapse concurrent misses into ONE collection pass
    // per warm instance per TTL window; (3) conditional requests mean a
    // re-collect that finds no changes costs only lightweight 304 round-trips.
    // KNOWN LIMITATION, documented rather than hidden: two cold instances can
    // each collect once per 5-min window. A true cross-instance cache would
    // need a shared store (e.g. the RTDB mirror pattern used for the econ
    // calendar) — deliberately NOT built in this phase to keep the news path
    // Firebase-free.
    res.setHeader("Cache-Control", "s-maxage=300, stale-while-revalidate=600");
    res.status(200).json({
        ok: true,
        updatedAt: Date.now(),
        lang,
        count: outItems.length,
        items: outItems,
        calendar: outCalendar,
        calendarOk: calendar.ok,
    });
}
