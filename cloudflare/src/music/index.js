/**
 * Full-length music catalog + stream resolver for the in-app music player.
 * Dispatched from /api/news?music=search&q=… and ?music=stream&id=… — the
 * public read-only function hosts it because the Hobby plan sits at its
 * 12-function cap and cannot add another endpoint.
 *
 * Everything runs SERVER-side (Vercel egress), so browser CORS never
 * matters. Cascade, first success wins (hosts raced in parallel, 5s cap):
 *   search: Piped music_songs → Invidious video search
 *   stream: Piped audio streams (proxied, not IP-locked) → InnerTube
 *           ANDROID player → Invidious latest_version proxied redirect
 */
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const PIPED_HOSTS = [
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
    "https://pipedapi.phoenixthrush.com",
];
const INV_HOSTS = [
    "https://inv.nadeko.net",
    "https://invidious.nerdvpn.de",
    "https://yewtu.be",
    "https://invidious.private.coffee",
    "https://iv.datura.network",
    "https://invidious.f5.si",
    "https://iv.ggtyler.dev",
    "https://invidious.jing.rocks",
    "https://iv.melmac.space",
    "https://invidious.fdn.fr",
];
async function jget(url, ms = 5000) {
    try {
        const c = new AbortController();
        const t = setTimeout(() => c.abort(), ms);
        const r = await fetch(url, { signal: c.signal, headers: { "user-agent": UA } });
        clearTimeout(t);
        if (!r.ok)
            return null;
        return await r.json();
    }
    catch {
        return null;
    }
}
/** first FULFILLED result (all hosts raced in parallel); null when all fail */
async function firstOk(jobs) {
    return new Promise((resolve) => {
        let pending = jobs.length;
        let done = false;
        if (!pending) {
            resolve(null);
            return;
        }
        for (const job of jobs) {
            job.then((v) => { if (!done) {
                done = true;
                resolve(v);
            } }, () => { pending -= 1; if (pending === 0 && !done)
                resolve(null); });
        }
    });
}
// ---- SoundCloud ------------------------------------------------------------
// FULL-LENGTH tracks wherever artists/labels allow streaming (policy!=="SNIPPET").
// The web client_id is scraped from SoundCloud's own JS bundles and cached 1h.
let scIdCache = null;
async function soundcloudClientId() {
    if (scIdCache && Date.now() - scIdCache.at < 3600000)
        return scIdCache.id;
    try {
        const r = await fetch("https://soundcloud.com/", { headers: { "user-agent": UA } });
        if (r.ok) {
            const html = await r.text();
            // the homepage HTML itself often embeds a client_id — cheapest check
            const inline = html.match(/client_id\s*[:=]\s*"([a-zA-Z0-9]{28,36})"/);
            if (inline) {
                scIdCache = { id: inline[1], at: Date.now() };
                return inline[1];
            }
            const assets = [...html.matchAll(/https:\/\/a-v2\.sndcdn\.com\/assets\/[^"']+\.js/g)].map((m) => m[0]).slice(-8);
            for (const a of assets) {
                const j = await fetch(a, { headers: { "user-agent": UA } });
                if (!j.ok)
                    continue;
                const js = await j.text();
                const m = js.match(/client_id\s*[:=]\s*"([a-zA-Z0-9]{28,36})"/);
                if (m) {
                    scIdCache = { id: m[1], at: Date.now() };
                    return m[1];
                }
            }
        }
    }
    catch { /* network hiccup — retry next call */ }
    return null;
}
async function scSearch(q) {
    const id = await soundcloudClientId();
    if (!id)
        return [];
    const j = await jget(`https://api-v2.soundcloud.com/search/tracks?q=${encodeURIComponent(q)}&limit=24&client_id=${id}`, 7000);
    const out = [];
    for (const t of (j?.collection ?? [])) {
        if (t?.kind !== "track" || !t?.streamable || t?.policy === "SNIPPET" || Number(t?.duration) <= 90000)
            continue;
        const tr = (t?.media?.transcodings ?? []);
        // prefer progressive (plain mp3); fall back to hls (licensed full tracks —
        // the client plays m3u8 through hls.js)
        const prog = tr.find((x) => x?.format?.protocol === "progressive" && x?.url)?.url ?? null;
        const hls = tr.find((x) => x?.format?.protocol === "hls" && x?.url)?.url ?? null;
        const hint = prog ?? hls;
        if (!hint)
            continue;
        out.push({
            id: `sc_${t.id}`,
            title: String(t.title ?? ""),
            author: String(t.user?.username ?? ""),
            duration: Math.round((Number(t.duration) || 0) / 1000),
            art: String(t.artwork_url ?? "").replace("-large", "-t500x500"),
            hint: String(hint),
        });
    }
    return out;
}
/** resolve a SoundCloud media transcodings URL into a playable stream URL */
async function resolveScHint(hint) {
    const id = await soundcloudClientId();
    if (!id)
        return null;
    const sep = hint.includes("?") ? "&" : "?";
    const r = await jget(`${hint}${sep}client_id=${id}`, 7000);
    const url = r?.url ? String(r.url) : null;
    if (!url)
        return null;
    if (url.includes("m3u8"))
        return url; // playlist for hls.js — no audio HEAD
    if (await audioOk(url))
        return url;
    return null;
}
async function scStream(scNumericId) {
    const id = await soundcloudClientId();
    if (!id)
        return null;
    const t = await jget(`https://api-v2.soundcloud.com/tracks/${scNumericId}?client_id=${id}`, 7000);
    const tr = (t?.media?.transcodings ?? []);
    const prog = tr.find((x) => x?.format?.protocol === "progressive" && x?.url)?.url ?? null;
    // P127 §A6 — resolve progressive ONCE (the truthiness check used to call
    // resolveScHint a second time: double round-trip + double audioOk)
    const progUrl = prog ? await resolveScHint(String(prog)) : null;
    if (progUrl)
        return progUrl;
    const hls = tr.find((x) => x?.format?.protocol === "hls" && x?.url)?.url ?? null;
    if (hls)
        return resolveScHint(String(hls));
    return null;
}
export async function musicSearch(q) {
    const piped = PIPED_HOSTS.map(async (h) => {
        const j = await jget(`${h}/search?q=${encodeURIComponent(q)}&filter=music_songs`);
        const items = Array.isArray(j?.items) ? j.items : Array.isArray(j) ? j : [];
        const out = items
            .filter((x) => typeof x?.url === "string" && x.url.includes("watch?v="))
            .map((x) => ({
            id: String(x.url).split("watch?v=")[1]?.split("&")[0] ?? "",
            title: String(x.title ?? ""),
            author: String(x.uploaderName ?? x.author ?? ""),
            duration: Number(x.duration) || 0,
            art: String(x.thumbnail ?? ""),
        }))
            .filter((x) => x.id && x.title);
        if (!out.length)
            throw new Error("empty");
        return out;
    });
    const inv = INV_HOSTS.map(async (h) => {
        const j = await jget(`${h}/api/v1/search?q=${encodeURIComponent(q)}&type=video`);
        const out = (Array.isArray(j) ? j : [])
            .map((x) => ({
            id: String(x?.videoId ?? ""),
            title: String(x?.title ?? ""),
            author: String(x?.author ?? ""),
            duration: Number(x?.lengthSeconds) || 0,
            art: String(x?.videoThumbnails?.[1]?.url ?? x?.videoThumbnails?.[0]?.url ?? ""),
        }))
            .filter((x) => x.id && x.title);
        if (!out.length)
            throw new Error("empty");
        return out;
    });
    // SoundCloud runs alongside the YouTube-mirror race — its full-length,
    // streamable catalog is a real (if smaller) mainstream source
    const [raced, sc] = await Promise.all([
        firstOk([...piped, ...inv]),
        scSearch(q),
    ]);
    // SoundCloud's full-length rows are the ones that ACTUALLY resolve at play
    // time, so they lead the list; YouTube-mirror rows follow (their stream
    // path is PO-token gated from datacenter IPs and mostly ends in the 30s
    // preview rescue — they only fill gaps when SoundCloud finds nothing).
    const seen = new Set();
    const merged = [];
    for (const item of [...sc, ...(raced ?? [])]) {
        const key = `${item.title.toLowerCase()}|${item.author.toLowerCase()}`;
        if (seen.has(key))
            continue;
        seen.add(key);
        merged.push(item);
    }
    return merged;
}
/** HEAD-check that a URL actually serves AUDIO (rejects HTML error/consent
 *  pages). Some CDNs reject HEAD outright — fall back to a 2-byte GET, which
 *  they can't refuse, before giving up on a perfectly streamable mp3. */
async function audioOk(url) {
    const isAudio = (r) => {
        const ct = String(r.headers.get("content-type") ?? "").toLowerCase();
        return r.ok && (ct.startsWith("audio") || ct.includes("mpegurl") || ct === "application/octet-stream" || ct === "");
    };
    try {
        const c = new AbortController();
        // P128 — 8s (was 5s since P127): the P123 audit documented SLOW
        // googlevideo HEADs (its 3.5s tightening false-negatived healthy
        // streams); 8s stays bounded yet never kills a slow-but-healthy HEAD
        const t = setTimeout(() => c.abort(), 8000);
        // P127 §A6 — the HEAD check was the ONLY unbounded fetch (the abort
        // controller existed but its signal was never passed) — bound it
        const r = await fetch(url, { method: "HEAD", redirect: "follow", headers: { "user-agent": UA }, signal: c.signal });
        clearTimeout(t);
        if (isAudio(r))
            return true;
        // 403/405 on HEAD ≠ broken audio — retry with a tiny ranged GET
        const c2 = new AbortController();
        const t2 = setTimeout(() => c2.abort(), 5000);
        const r2 = await fetch(url, { redirect: "follow", headers: { "user-agent": UA, Range: "bytes=0-1" }, signal: c2.signal });
        clearTimeout(t2);
        return isAudio(r2);
    }
    catch {
        return false;
    }
}
export async function musicStream(id, hint) {
    // SoundCloud full-length tracks (sc_ prefix): resolve the transcodings hint
    // that came with the search row (stateless — /tracks/{id} is datacenter-blocked)
    if (id.startsWith("sc_")) {
        if (hint && /^https:\/\/api-v2\.soundcloud\.com\/media\/upload\/[A-Za-z0-9/_-]+$/.test(hint)) {
            return resolveScHint(hint);
        }
        return scStream(id.slice(3));
    }
    // YouTube's own player API with three clients raced — cheap POSTs (~1-2s).
    // Piped/Invidious stream extraction is REMOVED here: verified dead from
    // Vercel egress (13+10 hosts), they only added 9s of latency before the
    // honest failure. ANDROID URLs are historically non-IP-locked.
    // P127 §A6 — every POST is bounded: a hung request can no longer hold the
    // function. P128 — 8s (was 5s): keeps the bound while leaving real
    // headroom over the 1-2s responses measured in the P126 audit (raced, so
    // wall-clock ≤ 8s, still inside the client's 10s per-attempt budget).
    const tube = ["ANDROID", "IOS", "TV"].map(async (clientName) => {
        const c = new AbortController();
        const timer = setTimeout(() => c.abort(), 8000);
        try {
            const r = await fetch("https://www.youtube.com/youtubei/v1/player", {
                method: "POST",
                signal: c.signal,
                headers: { "content-type": "application/json", "user-agent": "com.google.android.youtube/19.09.37 (Linux; U; Android 11) gzip" },
                body: JSON.stringify({
                    videoId: id,
                    contentCheckOk: true,
                    racyCheckOk: true,
                    context: { client: { clientName, clientVersion: "19.09.37", androidSdkVersion: 30, hl: "en", gl: "US" } },
                }),
            });
            if (!r.ok)
                throw new Error("player fail");
            const j = await r.json();
            const f = (j?.streamingData?.adaptiveFormats ?? []);
            const aud = f.filter((x) => x?.url && String(x.mimeType ?? "").startsWith("audio/"));
            aud.sort((a, b) => (Number(b.bitrate) || 0) - (Number(a.bitrate) || 0));
            const url = aud[0]?.url ?? null;
            if (!url)
                throw new Error("no formats");
            if (!(await audioOk(url)))
                throw new Error("not audio");
            return url;
        }
        finally {
            clearTimeout(timer);
        }
    });
    return firstOk(tube);
}
