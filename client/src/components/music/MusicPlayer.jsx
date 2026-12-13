/**
 * MusicPlayer — site-wide floating music widget. v4.
 *
 * Ground truth from live probing (2026): every YouTube full-track path is
 * closed off — Piped/Invidious proxies are dead and YouTube's own InnerTube
 * player API is PO-token/SABR-gated on ALL clients (10 tried server-side).
 * Apple's public catalog only carries 30s previews. So the player maximizes
 * what actually WORKS, with zero autoplay and zero jargon:
 *
 *   1. Audius (free, decentralized) — FULL-LENGTH tracks, direct stream
 *      URLs, CORS-open. Listed FIRST: whatever the query finds playable in
 *      full comes on top (official artists + remixes/covers).
 *   2. iTunes catalog — the full MAINSTREAM index (every famous artist).
 *      Public API only exposes ~30s previews; those rows show 0:30 and are
 *      listed after the full-length ones. Always playable (Apple CDN).
 *
 * NO AUTO-PLAY: search fills the list only — the user taps the song they
 * want. If a tapped full track fails to load, the player silently retries
 * with the same song's 30s preview rather than staying silent.
 *
 * The panel is fully theme-aware (bg-card / border / muted tokens).
 * Sizes, position and pin state persist in localStorage for every visitor
 * AND in the account's RTDB copy — the moved position follows the user
 * across devices and survives browser-storage wipes.
 */
import { useEffect, useRef, useState } from "react";
import { Music, Play, Pause, SkipBack, SkipForward, Search, X, Volume2, ChevronDown, ChevronUp, Repeat, Repeat1, Shuffle, Loader2, ListMusic, RotateCcw, Heart, Minus, } from "lucide-react";
import { get, ref, set } from "firebase/database";
import { db } from "@/lib/firebase";
import { useAuth } from "@/hooks/use-auth";
import { useIsMobile } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";
// v2: the v1 key carried a saved position that could hide the widget (under
// the navbar / offscreen) — bumping the key resets EVERYONE to the default,
// always-visible spot. Only bump again if positions must be cleared.
const STORE_KEY = "inspire_music_v2";
// 64px sticky navbar + 8px gap — the widget may NEVER sit inside the navbar
// band: there it looks invisible (behind the bar) and cannot be grabbed
// anymore (reported: dragged "above the dashboard" → lost until storage
// cleared). Enforced while dragging AND on every load, so any old saved
// position that slipped past the old y≥8 clamp heals itself to 72.
const SAFE_TOP = 72;
// favorited tracks — [{id,title,artist,art,url,duration,hint}]
const FAVS_KEY = "inspire_music_favs";
function sanitize(raw) {
    return {
        view: raw?.view === "mini" || raw?.view === "dot" || raw?.view === "bar" ? raw.view : "dot",
        volume: typeof raw?.volume === "number" ? raw.volume : 0.8,
        opacity: typeof raw?.opacity === "number" ? Math.min(1, Math.max(0.2, raw.opacity)) : 1,
        pos: raw?.pos && typeof raw.pos.x === "number" && typeof raw.pos.y === "number"
            ? { x: raw.pos.x, y: raw.pos.y }
            : null,
        snap: raw?.snap === "top" || raw?.snap === "bottom" ? raw.snap : null,
        savedAt: typeof raw?.savedAt === "number" ? raw.savedAt : undefined,
    };
}
function loadPrefs() {
    try {
        return sanitize(JSON.parse(localStorage.getItem(STORE_KEY) || "{}"));
    }
    catch {
        return sanitize(null);
    }
}
/** change signature WITHOUT savedAt — clamping / normalizing writes nothing */
const sigOf = (p) => JSON.stringify([p.view, p.volume, p.opacity, p.pos, p.snap]);
/**
 * Prefs state with a cloud mirror. localStorage gives the instant restore for
 * everyone (anonymous visitors too); the per-account RTDB copy
 * (`musicPrefs/{uid}`) makes the widget position follow the USER — moving it
 * on one device keeps it there on another, and a cleared browser storage can
 * no longer reset it to the default spot. Same freshness rule as the terminal
 * settings: the copy with the newest `savedAt` wins.
 */
function useMusicPrefs() {
    const { user } = useAuth();
    const [prefs, setPrefs] = useState(loadPrefs);
    const cloudReady = useRef(false);
    const lastSig = useRef("");
    const saveTimer = useRef(null);
    // cloud copy → applied only when NEWER than the local mirror
    useEffect(() => {
        if (!user)
            return;
        let alive = true;
        get(ref(db, `musicPrefs/${user.uid}`))
            .then((s) => {
            if (!alive || !s.exists())
                return;
            const saved = s.val();
            if ((saved?.savedAt ?? 0) <= (loadPrefs().savedAt ?? 0))
                return;
            setPrefs(sanitize(saved));
        })
            .catch(() => { })
            .finally(() => {
            if (!alive)
                return;
            cloudReady.current = true;
            // remember what is already stored so mount-time clamping never
            // triggers a pointless cloud write
            lastSig.current = sigOf(loadPrefs());
        });
        return () => { alive = false; };
    }, [user]);
    // persist: localStorage always; RTDB debounced, real changes only
    useEffect(() => {
        try {
            localStorage.setItem(STORE_KEY, JSON.stringify(prefs));
        }
        catch { /* ignore */ }
        if (!user || !cloudReady.current)
            return;
        const sig = sigOf(prefs);
        if (sig === lastSig.current)
            return;
        lastSig.current = sig;
        if (saveTimer.current)
            clearTimeout(saveTimer.current);
        saveTimer.current = setTimeout(() => {
            set(ref(db, `musicPrefs/${user.uid}`), { ...prefs, savedAt: Date.now() }).catch(() => { });
        }, 800);
    }, [prefs, user]);
    return [prefs, setPrefs];
}
const fmt = (sec) => {
    if (!Number.isFinite(sec) || sec <= 0)
        return "0:00";
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${String(s).padStart(2, "0")}`;
};
/** Full-length free tracks from Audius (public discovery nodes, CORS: *). */
async function audiusSearch(q) {
    const hosts = [
        "https://api.audius.co",
        "https://discoveryprovider.audius.co",
        "https://discoveryprovider2.audius.co",
        "https://discoveryprovider3.audius.co",
    ];
    // P122 — RACE the nodes instead of walking them: the sequential loop sat
    // up to 4×7s on dead/slow nodes before giving up (the reported "searching
    // forever / music slow even on fast internet"). First non-empty list wins.
    const jobs = hosts.map(async (host) => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 6000);
        const res = await fetch(`${host}/v1/tracks/search?query=${encodeURIComponent(q)}&limit=40&app_name=InspireTrade`, {
            signal: controller.signal,
        });
        clearTimeout(timer);
        if (!res.ok)
            throw new Error(String(res.status));
        const json = await res.json();
        return (json?.data ?? [])
            .filter((t) => t?.id && t.title && t.is_original_available !== false && t.duration > 60)
            .map((t) => ({
            id: `a_${t.id}`,
            title: t.title,
            artist: t.user?.name ?? "Unknown artist",
            art: t.artwork?.["480x480"] ?? t.artwork?.["150x150"] ?? "",
            url: `${host}/v1/tracks/${t.id}/stream?app_name=InspireTrade`,
            duration: Number(t.duration) || 0,
        }));
    });
    // P133 — the winning job's host index rides along so every row also
    // carries the SAME track's stream URL on the other discovery hosts
    // (recovery rotates hosts instead of re-requesting a stuck node)
    const jobsWithHost = jobs.map((job, hi) => job.then((list) => ({ hi, list })));
    return new Promise((resolve) => {
        let pending = jobs.length;
        let done = false;
        if (!pending) {
            resolve([]);
            return;
        }
        for (const job of jobsWithHost) {
            job.then(({ hi, list }) => {
                if (!done && list.length) {
                    done = true;
                    resolve(list.map((t) => ({
                        ...t,
                        altUrls: hosts.filter((h) => h !== hosts[hi]).map((h) => `${h}/v1/tracks/${t.id.slice(2)}/stream?app_name=InspireTrade`),
                    })));
                }
                else if (--pending === 0 && !done)
                    resolve([]);
            }, () => { if (--pending === 0 && !done)
                resolve([]); });
        }
    });
}
/**
 * FULL-LENGTH YouTube catalog through our own serverless resolver
 * (/api/news?music=… — Vercel egress, browser CORS never involved).
 * Rows carry no URL — the stream is resolved at play time; if the resolver
 * fails the same song is retried as a 30s preview (never silence).
 */
async function ytApiSearch(q) {
    try {
        // P127 §A6 — bounded like every other client fetch: a stalled transport
        // can no longer hold the "Searching…" spinner open indefinitely
        const c = new AbortController();
        const t = setTimeout(() => c.abort(), 8000);
        const r = await fetch(`/api/news?music=search&q=${encodeURIComponent(q)}`, { signal: c.signal });
        clearTimeout(t);
        if (!r.ok)
            return [];
        const j = await r.json();
        return (j?.items ?? [])
            .filter((v) => v?.id)
            .slice(0, 30)
            .map((v) => ({
            id: String(v.id),
            title: String(v.title ?? ""),
            artist: String(v.author ?? "YouTube"),
            art: String(v.art ?? ""),
            url: "", // resolved at play time via ?music=stream
            duration: Number(v.duration) || 0,
            hint: typeof v.hint === "string" ? v.hint : undefined,
        }));
    }
    catch {
        return [];
    }
}
/** resolve the playable audio URL for a full-length track (server-side) */
// ---------------------------------------------------------------------------
// P38 — session audio cache. The player used to re-download every replay:
// <audio src> was re-assigned from the network URL each time, and YouTube
// streams resolve to a NEW signed URL per call. Two layers fix replays:
//   1. blob cache for direct sources (Audius / iTunes / SC mp3) keyed by
//      track id — warmed in the BACKGROUND after first play so playback is
//      never delayed, then replays start instantly from a blob URL (LRU, 15).
//   2. resolved-URL memo for YouTube/SoundCloud streams (signed links expire,
//      so 25 min TTL) — replay skips the resolver round-trip and the browser
//      HTTP cache serves the bytes.
// ---------------------------------------------------------------------------
const audioBlobCache = new Map();
// P127 §A5 — 8 full tracks (was 15): blob replay is a convenience, not an
// archive; ≈8×~8MB is a bounded, comfortable footprint for long sessions
const AUDIO_CACHE_MAX = 8;
// P127 §A5 — the URL the element is currently fed (blob or network): eviction
// must never revoke it mid-playback
let activeAudioSrc = null;
function cacheGet(key) {
    const hit = audioBlobCache.get(key);
    if (hit) {
        audioBlobCache.delete(key);
        audioBlobCache.set(key, hit);
    } // LRU touch
    return hit ?? null;
}
function cachePut(key, objectUrl) {
    if (audioBlobCache.has(key))
        return;
    audioBlobCache.set(key, objectUrl);
    while (audioBlobCache.size > AUDIO_CACHE_MAX) {
        const oldest = audioBlobCache.keys().next().value;
        if (oldest == null)
            break;
        const stale = audioBlobCache.get(oldest);
        // P127 §A5 — NEVER revoke the object URL the element is playing right
        // now (radio-style skipping used to kill the current track mid-stream)
        if (stale === activeAudioSrc)
            break;
        audioBlobCache.delete(oldest);
        if (stale) {
            try {
                URL.revokeObjectURL(stale);
            }
            catch { /* ignore */ }
        }
    }
}
/** P133 — full-track blob fetch. The old 15s-delayed warm let slow sources
 *  stutter for the whole first play; the fetch now starts IMMEDIATELY and its
 *  result hot-swaps playback to memory once the source struggles (see
 *  playIndex). Returns the object URL, or null on failure. */
function fetchTrackBlob(key, url) {
    const hit = cacheGet(key);
    if (hit)
        return Promise.resolve(hit);
    if (url.includes(".m3u8"))
        return Promise.resolve(null);
    return fetch(url, { mode: "cors" })
        .then((r) => { if (!r.ok)
        throw new Error(String(r.status)); return r.blob(); })
        .then((b) => { const o = URL.createObjectURL(b); cachePut(key, o); return o; })
        .catch(() => null); // CORS or size — playback stays on the network URL
}
const resolvedStreamCache = new Map();
const RESOLVED_TTL = 25 * 60 * 1000;
async function resolveYtStream(id, hint) {
    // P122 — one immediate RETRY: the resolver is a chain of third-party
    // mirrors server-side and a single 5xx/timeout is common, while two in a
    // row are not. (The old 6s cap also killed healthy-but-slow resolves.)
    for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
            const q = new URLSearchParams({ id });
            if (hint)
                q.set("hint", hint.slice(0, 400));
            const c = new AbortController();
            const t = setTimeout(() => c.abort(), 10000);
            const r = await fetch(`/api/news?music=stream&${q.toString()}`, { signal: c.signal });
            clearTimeout(t);
            if (!r.ok)
                continue;
            const j = await r.json();
            if (j?.url)
                return String(j.url);
        }
        catch { /* retry once, then fall through to the rescue chain */ }
    }
    return null;
}
/** Mainstream catalog index — iTunes Search API (CORS-open, no key). */
async function itunesSearch(q) {
    try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 8000);
        const res = await fetch(`https://itunes.apple.com/search?media=music&limit=30&term=${encodeURIComponent(q)}`, { signal: controller.signal });
        clearTimeout(timer);
        if (!res.ok)
            return [];
        const json = await res.json();
        return (json?.results ?? [])
            .filter((r) => r?.previewUrl && r?.trackName)
            .map((r) => ({
            id: `i_${r.trackId}`,
            title: String(r.trackName),
            artist: String(r.artistName ?? "Unknown artist"),
            art: String(r.artworkUrl100 ?? "").replace("100x100", "300x300"),
            url: String(r.previewUrl),
            duration: 30, // Apple previews are ~30s — honest value for the row
        }));
    }
    catch {
        return [];
    }
}
export function MusicPlayer() {
    // P64R2 user request — the music section is not wanted on the phone version
    const isMobile = useIsMobile();
    const { user } = useAuth();
    const [prefs, setPrefs] = useMusicPrefs();
    const [term, setTerm] = useState("");
    const [searching, setSearching] = useState(false);
    const [loading, setLoading] = useState(false);
    const [queue, setQueue] = useState([]);
    const [idx, setIdx] = useState(-1);
    const [playing, setPlaying] = useState(false);
    const [cur, setCur] = useState(0);
    const [dur, setDur] = useState(0);
    const [shuffle, setShuffle] = useState(false);
    const [repeat, setRepeat] = useState("off");
    const [note, setNote] = useState(null);
    // song list: auto-hidden WHILE a track plays, auto-returns on pause —
    // the header List button / the X inside the list override it manually
    const [showList, setShowList] = useState(true);
    useEffect(() => { setShowList(!playing); }, [playing]);
    // ---- favorites (localStorage — survives reloads) --------------------------
    const [favs, setFavs] = useState(() => {
        try {
            const r = JSON.parse(localStorage.getItem(FAVS_KEY) || "[]");
            return Array.isArray(r) ? r : [];
        }
        catch {
            return [];
        }
    });
    const [listTab, setListTab] = useState("queue");
    const removeFav = (i) => {
        setFavs((list) => {
            const next = list.filter((_, j) => j !== i);
            try {
                localStorage.setItem(FAVS_KEY, JSON.stringify(next));
            }
            catch { /* quota */ }
            return next;
        });
    };
    const audioRef = useRef(null);
    // the <audio> element only renders once the visitor is signed in — until
    // then audioRef.current is null, so effects must track the real element
    // (this state flips when it mounts and re-runs the listener subscription)
    const [audioEl, setAudioEl] = useState(null);
    // hls.js instance for SoundCloud HLS streams (m3u8) — destroyed on every switch
    const hlsRef = useRef(null);
    const dragRef = useRef(null);
    const suppressClick = useRef(false);
    const queueRef = useRef(queue);
    const idxRef = useRef(idx);
    const repeatRef = useRef(repeat);
    const shuffleRef = useRef(shuffle);
    // consecutive load failures — stop the auto-skip chain after too many
    const failRef = useRef(0);
    // P122 — stall watchdog state: playback that keeps stopping is detected as
    // a frozen currentTime / endless rebuffer and rescued automatically
    const playingRef = useRef(false);
    const loadingRef = useRef(false);
    const lastProgressRef = useRef({ time: 0, at: 0 });
    const stallTicksRef = useRef(0);
    const loadStartRef = useRef(0);
    // P123 — the P122 watchdog was too aggressive (an 8s initial buffer on a
    // slow source got rescued into the 30s preview, so songs that used to play
    // full fell to previews). Reworked: NUDGE-FIRST — the first stall verdict
    // restarts playback (kickstarts a stuck decoder/stream), only the SECOND
    // one switches the source; generous windows + seek grace.
    /** heard at least ~1s of THIS track — rebuffer verdicts only count after real progress */
    const progressSeenRef = useRef(false);
    /** a stall verdict was already answered with a soft nudge (pause→play) */
    const nudgedRef = useRef(false);
    /** last seek timestamp — a seek causes legitimate buffering, never rescue */
    const lastSeekAtRef = useRef(0);
    /** P133 — this episode rebuffered at least once after real playback */
    const stallSeenRef = useRef(false);
    // P127 §A3 — true only when the USER (not the watchdog) paused: an
    // intentionally paused track must never be nudged/rescued into playing
    const userPausedRef = useRef(false);
    // P128b — STRICT FULL-TRACK PROTECTION state:
    // `endedGuardRef` — id of the track we already auto-advanced from (dedup:
    // a duplicate `ended` or an `ended` racing a recovery must never advance
    // the playlist twice)
    const endedGuardRef = useRef(null);
    // `resumeAtRef` — position to restore after a same-track recovery reload
    // (consumed once on canplay; cleared on new tracks and user seeks)
    const resumeAtRef = useRef(null);
    // `recoverRef` — same-track recovery attempts in the current episode
    // (nudge → hard recover → hard recover → honest stop; never auto-advance)
    const recoverRef = useRef(0);
    // `hlsFatalRef` — fatal HLS errors already recovered this episode
    const hlsFatalRef = useRef(0);
    // track ids already retried as a 30s preview (avoid loops)
    const previewTriedRef = useRef(new Set());
    // track ids whose FULL version already failed once — the same-song retry
    // (a second row of the same track) must not loop back onto them
    const fullTriedRef = useRef(new Set());
    // top/bottom pin state — derived from the persisted prefs so the active
    // dock arrow survives reloads and follows the account
    const snap = prefs.snap;
    queueRef.current = queue;
    idxRef.current = idx;
    repeatRef.current = repeat;
    shuffleRef.current = shuffle;
    // P127 §A7 — sanitized playback diagnostics: throttled RTDB writes with
    // SCALAR fields only (event, source class, timings, outcome) — never a
    // stream URL, signed token, hint or credential. Worst case is a handful of
    // writes per minute while the user actively plays music.
    const lastDiagAtRef = useRef(0);
    const diagStartRef = useRef(0);
    const firstAudioDiagRef = useRef(false);
    const diag = (ev, extra, force = false) => {
        if (!user)
            return;
        const now = Date.now();
        if (!force && now - lastDiagAtRef.current < 3000)
            return;
        lastDiagAtRef.current = now;
        try {
            void set(ref(db, `musicDiag/${user.uid}/${now}`), { ev, ...extra, t: now });
        }
        catch { /* ignore */ }
    };
    const view = prefs.view;
    const setView = (v) => setPrefs((p) => ({ ...p, view: v }));
    const track = idx >= 0 && idx < queue.length ? queue[idx] : null;
    // favorite the CURRENT track (needs `track`, declared above)
    const isFav = !!track && favs.some((f) => f.id === track.id && f.title === track.title);
    const toggleFav = () => {
        if (!track)
            return;
        setFavs((list) => {
            const exists = list.some((f) => f.id === track.id);
            const next = exists
                ? list.filter((f) => f.id !== track.id)
                : [{ id: track.id, title: track.title, artist: track.artist, art: track.art, url: track.url, duration: track.duration, hint: track.hint }, ...list].slice(0, 200);
            try {
                localStorage.setItem(FAVS_KEY, JSON.stringify(next));
            }
            catch { /* quota */ }
            return next;
        });
    };
    // ---- drag-to-move (pointer events, viewport-clamped, persisted) ----
    const startDrag = (e) => {
        if (e.button !== 0)
            return;
        const r = e.currentTarget.closest("[data-music-panel]")?.getBoundingClientRect();
        if (!r)
            return;
        dragRef.current = { sx: e.clientX, sy: e.clientY, ox: r.left, oy: r.top, w: r.width, h: r.height, moved: false };
        e.preventDefault();
    };
    useEffect(() => {
        const onMove = (e) => {
            const d = dragRef.current;
            if (!d)
                return;
            const dx = e.clientX - d.sx;
            const dy = e.clientY - d.sy;
            if (!d.moved && Math.abs(dx) + Math.abs(dy) > 6)
                d.moved = true;
            if (!d.moved)
                return;
            const x = Math.min(window.innerWidth - d.w - 4, Math.max(4, d.ox + dx));
            // SAFE_TOP floor: the widget stops flush under the navbar — dragging it
            // "above the dashboard" can no longer park it somewhere unreachable
            const y = Math.min(window.innerHeight - d.h - 4, Math.max(SAFE_TOP, d.oy + dy));
            // 8px grid snap — the widget moves in precise steps, never drifts
            let sx = Math.round(x / 8) * 8;
            const sy = Math.round(y / 8) * 8;
            // edge docking — near the left/right border it snaps flush and STAYS
            // reachable
            if (sx <= 24)
                sx = 4;
            if (window.innerWidth - (sx + d.w) <= 24)
                sx = Math.max(4, window.innerWidth - d.w - 4);
            // free-dragged — no pin arrow is active anymore (persisted)
            setPrefs((p) => ({ ...p, pos: { x: sx, y: sy }, snap: null }));
        };
        const onUp = () => {
            if (dragRef.current?.moved) {
                suppressClick.current = true;
                // the click event lands right after pointerup — auto-clear so a stuck
                // flag can never make the widget permanently unclickable
                setTimeout(() => { suppressClick.current = false; }, 400);
            }
            dragRef.current = null;
        };
        window.addEventListener("pointermove", onMove);
        window.addEventListener("pointerup", onUp);
        return () => {
            window.removeEventListener("pointermove", onMove);
            window.removeEventListener("pointerup", onUp);
        };
    }, []);
    // keep the widget reachable: clamp the saved position into the viewport on
    // load, on every resize/orientation change, after view switches AND when
    // the song list opens/closes (the panel height changes) — using the
    // panel's REAL size, so a wide bar can never stick out of the screen. The
    // SAFE_TOP floor also AUTO-HEALS positions saved before the navbar-band
    // existed: after a restart the widget reappears in a reachable spot.
    useEffect(() => {
        const clamp = () => {
            const el = document.querySelector("[data-music-panel]");
            const w = el?.offsetWidth ?? 36;
            const h = el?.offsetHeight ?? 36;
            setPrefs((p) => {
                if (!p.pos)
                    return p;
                const x = Math.min(window.innerWidth - w - 4, Math.max(4, p.pos.x));
                const y = Math.min(window.innerHeight - h - 8, Math.max(SAFE_TOP, p.pos.y));
                return x === p.pos.x && y === p.pos.y ? p : { ...p, pos: { x, y } };
            });
        };
        const t = setTimeout(clamp, 60); // after first paint — real size available
        window.addEventListener("resize", clamp);
        window.addEventListener("orientationchange", clamp);
        return () => {
            clearTimeout(t);
            window.removeEventListener("resize", clamp);
            window.removeEventListener("orientationchange", clamp);
        };
    }, [prefs.view, showList]);
    // ---- playback core: one audio element, direct URLs only ----------------
    /** next index honouring repeat / shuffle; -1 = stop */
    const nextIndex = (from, natural) => {
        const q = queueRef.current;
        if (q.length === 0)
            return -1;
        if (repeatRef.current === "one" && natural)
            return from;
        if (shuffleRef.current && q.length > 1) {
            let j = from;
            while (j === from)
                j = Math.floor(Math.random() * q.length);
            return j;
        }
        const j = from + 1;
        if (j >= q.length)
            return repeatRef.current !== "off" ? 0 : -1;
        return j;
    };
    /** 30s-preview rescue for a track whose full version failed to load */
    /** play a resolved URL — SoundCloud HLS (m3u8) goes through hls.js (lazy
     *  import, code-split); everything else (mp3/m4a) plays natively */
    const playUrl = (url) => {
        const el = audioRef.current;
        if (!el)
            return;
        if (url.includes(".m3u8")) {
            void import("hls.js")
                .then(({ default: Hls }) => {
                if (!Hls.isSupported()) {
                    // Safari plays m3u8 natively
                    activeAudioSrc = null; // MSE/native m3u8 — blob cache not involved
                    el.src = url;
                    el.play().catch(() => { setPlaying(false); setLoading(false); });
                    return;
                }
                hlsRef.current?.destroy();
                const h = new Hls({ maxBufferLength: 30 });
                hlsRef.current = h;
                h.attachMedia(el);
                h.loadSource(url);
                // P128b — hls.js fatal errors are RECOVERY triggers, never skips.
                // SoundCloud playback URLs expire within MINUTES, so a long track
                // can hit segment/playlist 403s MID-SONG: recover the SAME track at
                // the SAME position with a freshly resolved url. Non-fatal errors
                // stay hls.js-internal (its own recovery). Bounded by hlsFatalRef.
                const myIdx = idxRef.current;
                h.on(Hls.Events.ERROR, (_evt, data) => {
                    if (!data.fatal)
                        return; // recoverable — hls.js handles it
                    const ct = queueRef.current[idxRef.current];
                    diag("error", { kind: "hls" }, true);
                    if (data.type === Hls.ErrorTypes.MEDIA_ERROR && hlsFatalRef.current < 3) {
                        hlsFatalRef.current += 1;
                        try {
                            h.recoverMediaError();
                        }
                        catch { /* fall through to reload */ }
                        return;
                    }
                    if (hlsFatalRef.current >= 3) {
                        setPlaying(false);
                        setLoading(false);
                        setNote("This stream keeps stopping — press play to retry, or skip to another song");
                        return;
                    }
                    hlsFatalRef.current += 1;
                    const pos = el.currentTime;
                    resumeAtRef.current = pos > 1 ? pos : null;
                    hlsRef.current?.destroy();
                    hlsRef.current = null;
                    if (ct?.hint && !ct.url) {
                        void resolveYtStream(ct.id, ct.hint).then((u2) => {
                            if (idxRef.current !== myIdx)
                                return;
                            if (u2)
                                playUrl(u2);
                            else {
                                setPlaying(false);
                                setLoading(false);
                                setNote("This stream keeps stopping — press play to retry, or skip to another song");
                            }
                        });
                    }
                    else if (ct) {
                        playUrl(el.currentSrc || el.src); // same source reload, position restored on canplay
                    }
                });
                activeAudioSrc = null;
                el.play().catch(() => { setPlaying(false); setLoading(false); });
            })
                .catch(() => setNote("Stream loader failed — try another song"));
            return;
        }
        // leaving HLS mode: a stale hls.js instance keeps the MediaSource
        // attached and silently breaks plain mp3/m4a playback — always detach
        hlsRef.current?.destroy();
        hlsRef.current = null;
        activeAudioSrc = url; // P127 §A5 — eviction guard knows what is live
        el.src = url;
        el.play().catch(() => { setPlaying(false); setLoading(false); });
    };
    const playPreviewFor = async (t) => {
        if (previewTriedRef.current.has(t.id))
            return false;
        previewTriedRef.current.add(t.id);
        diag("rescue", { kind: "preview" }, true); // P127 §A7
        const hits = await itunesSearch(`${t.title} ${t.artist}`.slice(0, 90));
        const hit = hits[0];
        const el = audioRef.current;
        if (!hit?.url || !el)
            return false;
        activeAudioSrc = hit.url;
        el.src = hit.url;
        el.play().catch(() => { setPlaying(false); setLoading(false); });
        // P128 §A7 — a preview fallback is NEVER silent: it is explicitly
        // identified as a 30-second preview, never pretending to be the song
        setNote("Full stream unavailable — playing the 30-second preview");
        return true;
    };
    const playIndex = (i, list) => {
        if (list)
            queueRef.current = list;
        const q = queueRef.current;
        if (i < 0 || i >= q.length)
            return;
        const t = q[i];
        setIdx(i);
        setCur(0);
        setDur(t.duration || 0);
        setNote(null);
        fullTriedRef.current.add(t.id); // this full version gets one shot
        // P127 §A7 — open a diagnostics episode (source class only, no URLs)
        diagStartRef.current = Date.now();
        firstAudioDiagRef.current = false;
        diag("track_start", { src: t.url ? "direct" : t.hint ? "sc" : "yt" }, true);
        // P123 — a fresh load episode: reset the watchdog state so the generous
        // initial-buffer window applies (never inherit the previous song's ticks)
        progressSeenRef.current = false;
        nudgedRef.current = false;
        stallTicksRef.current = 0;
        stallSeenRef.current = false;
        loadingRef.current = true;
        loadStartRef.current = Date.now();
        // P128b — full-track protection state resets with the new episode
        endedGuardRef.current = null;
        resumeAtRef.current = null;
        recoverRef.current = 0;
        hlsFatalRef.current = 0;
        const el = audioRef.current;
        if (!el)
            return;
        try {
            el.pause();
        }
        catch { /* ignore */ }
        setLoading(true);
        if (t.url) {
            // direct URL (Audius / iTunes preview / SoundCloud mp3)
            const cached = cacheGet(t.id);
            if (cached) {
                // P38 — replay from the session blob cache: instant start, no download
                if (idxRef.current === i)
                    playUrl(cached);
                return;
            }
            playUrl(t.url); // first play streams exactly as before…
            // P133 — progressive safety net: the FULL track downloads to the blob
            // cache immediately. When the download completes while this track is
            // still on its NETWORK source and the stream has struggled (a real
            // rebuffer) or the buffered headroom is thin, playback hot-swaps to
            // the blob at the current position — the rest of the song plays from
            // memory with ZERO network stalls ("to'xtab-to'xtab" fixed at the
            // source, without degrading a healthy fast stream).
            const episodeIdx = i;
            void fetchTrackBlob(t.id, t.url).then((blobUrl) => {
                if (!blobUrl || idxRef.current !== episodeIdx)
                    return; // user moved on
                const el2 = audioRef.current;
                if (!el2 || activeAudioSrc !== t.url)
                    return; // already swapped / recovered / another track
                let ahead = 0;
                try {
                    const b = el2.buffered;
                    if (b.length)
                        ahead = b.end(b.length - 1) - el2.currentTime;
                }
                catch { /* ignore */ }
                if (!stallSeenRef.current && ahead >= 90)
                    return; // healthy fast stream — no swap
                const pos = el2.currentTime;
                const wasPlaying = !el2.paused;
                resumeAtRef.current = pos > 1 ? pos : null; // onCan restores the position
                activeAudioSrc = blobUrl;
                el2.src = blobUrl;
                try {
                    el2.load();
                }
                catch { /* ignore */ }
                if (wasPlaying)
                    setTimeout(() => { el2.play().catch(() => { setPlaying(false); setLoading(false); }); }, 100);
                diag("swap", { kind: "blob" }, true);
            });
        }
        else {
            // full-length YouTube/SoundCloud track — resolve the stream first
            const memo = resolvedStreamCache.get(t.id);
            if (memo && Date.now() - memo.at < RESOLVED_TTL) {
                // P38 — replay within the TTL: skip the resolver round-trip entirely
                if (idxRef.current === i)
                    playUrl(memo.url);
                return;
            }
            setNote("Resolving stream…"); // P127 §A8 — resolving ≠ buffering
            const t0 = Date.now();
            void resolveYtStream(t.id, t.hint)
                .then((url) => {
                if (idxRef.current !== i)
                    return; // the user picked another song meanwhile
                diag("resolve", { ms: Date.now() - t0, ok: !!url });
                if (url) {
                    // P128 REGRESSION FIX — memo DIRECT URLs only. The P127 attempt
                    // to memo HLS caused the production "songs play 30 seconds now"
                    // regression: SoundCloud's playback edge
                    // (playback.media-streaming.soundcloud.cloud) issues per-resolve
                    // CloudFront URLs that die within MINUTES (verified live: 200 on
                    // fetch, 403 Forbidden ~10 min later), so a memoized playlist
                    // replayed as 403 → HLS error → silent 30-second preview
                    // fallback. The P126 audit said it all along: the transcodings
                    // hint is UNSIGNED and must be "re-resolved per play". Direct
                    // googlevideo/sndcdn mp3 URLs stay memoized (P122-verified safe).
                    if (!url.includes(".m3u8"))
                        resolvedStreamCache.set(t.id, { url, at: Date.now() });
                    setNote(null);
                    playUrl(url);
                }
                else {
                    void rescueTrack(t).then((ok) => {
                        if (ok)
                            return;
                        setLoading(false);
                        setNote("Couldn't load that song — press play to retry, or skip to another one");
                    });
                }
            })
                .catch(() => {
                // resolver itself failed (network) — same rescue path, never a
                // stuck loading spinner
                if (idxRef.current !== i)
                    return;
                void rescueTrack(t).then((ok) => {
                    if (ok)
                        return;
                    setLoading(false);
                    setNote("Couldn't load that song — press play to retry, or skip to another one");
                });
            });
        }
    };
    /**
     * Rescue chain when a track's full version fails — the 30s preview is the
     * LAST resort, not the first:
     *   1. another row of the SAME song with a full-length source we haven't
     *      tried (duplicate uploads, an official upload + a remix/cover …)
     *   2. the same song's iTunes 30s preview (always works)
     * Returns true when something started playing.
     */
    const rescueTrack = async (t) => {
        const myIdx = idxRef.current; // P128b — generation guard: the user may pick another song while we work
        const norm = (s) => s.toLowerCase().replace(/\(.*?\)|\[.*?\]|official|video|audio|lyrics?|hd|4k|feat\..*$/g, "").replace(/[^a-z0-9]+/g, "").slice(0, 44);
        const target = norm(`${t.title} ${t.artist}`);
        const alt = queueRef.current.find((x) => {
            if (x.id === t.id || fullTriedRef.current.has(x.id))
                return false;
            // must be a full-capable row: direct URL longer than a preview, or a
            // resolvable stream (sc_/hint) — never another dead-end row
            const fullCapable = (x.url && x.duration > 60) || (!x.url && (x.hint || x.id.startsWith("sc_")));
            if (!fullCapable)
                return false;
            // same song? tolerate small title/artist formatting differences
            return norm(`${x.title} ${x.artist}`) === target || norm(x.title) === norm(t.title);
        });
        if (alt) {
            const j = queueRef.current.indexOf(alt);
            if (j >= 0) {
                if (idxRef.current !== myIdx)
                    return false; // stale — never hijack the user's pick
                diag("rescue", { kind: "alt_full" }, true); // P127 §A7
                setNote("Trying another full-length source for this song…");
                playIndex(j);
                return true;
            }
        }
        if (idxRef.current !== myIdx)
            return false;
        return playPreviewFor(t);
    };
    useEffect(() => {
        const el = audioEl;
        if (!el)
            return;
        const onTime = () => {
            setCur(el.currentTime);
            setLoading(false);
            // P123 — the watchdog's progress signal (frozen time = stall) and the
            // "heard real audio" marker: rebuffer verdicts only count after ~1s of
            // actual playback, so a slow INITIAL buffer can never be rescued into
            // the 30s preview prematurely
            lastProgressRef.current = { time: el.currentTime, at: Date.now() };
            loadingRef.current = false;
            loadStartRef.current = 0;
            if (el.currentTime > 1) {
                // P127 §A7 — time to first audio of the episode (the key startup metric)
                if (!firstAudioDiagRef.current) {
                    firstAudioDiagRef.current = true;
                    diag("first_audio", { ms: Date.now() - diagStartRef.current }, true);
                }
                progressSeenRef.current = true;
            }
        };
        const onMeta = () => {
            const t = queueRef.current[idxRef.current];
            setDur(el.duration && Number.isFinite(el.duration) ? el.duration : t?.duration || 0);
        };
        // P127 §A4 — HLS (SoundCloud full-length m3u8) reports its real duration
        // only after the first level loads — `loadedmetadata` fires with
        // Infinity/0 and the seek bar stayed dead. `durationchange` carries the
        // actual level duration; guard against Infinity/NaN/0 for valid streams.
        const onDur = () => {
            if (el.duration && Number.isFinite(el.duration) && el.duration > 0)
                setDur(el.duration);
        };
        const onPlay = () => { playingRef.current = true; userPausedRef.current = false; stallTicksRef.current = 0; failRef.current = 0; setPlaying(true); };
        const onPause = () => { playingRef.current = false; setPlaying(false); };
        const onWait = () => {
            setLoading(true);
            loadingRef.current = true;
            if (!loadStartRef.current)
                loadStartRef.current = Date.now();
            if (progressSeenRef.current)
                stallSeenRef.current = true; // P133 — real rebuffer
        };
        const onCan = () => {
            // P128b — same-track recovery: restore the interrupted position once
            // the reloaded source can play again. Only seeks when the element
            // actually reset (currentTime < at); a play() is NEVER issued here, so
            // this cannot violate the no-autoplay-after-pause contract.
            const at = resumeAtRef.current;
            if (at != null) {
                resumeAtRef.current = null;
                if (el.currentTime < at - 0.75) {
                    try {
                        el.currentTime = at;
                    }
                    catch { /* some sources reject seeks */ }
                }
            }
            setLoading(false);
            loadingRef.current = false;
            loadStartRef.current = 0;
            stallTicksRef.current = 0;
        };
        // P123 — a seek legitimately buffers for a while: it must NEVER count as
        // a stall (the user scrubs a long track → silence while it re-buffers)
        const onSeeked = () => {
            lastSeekAtRef.current = Date.now();
            stallTicksRef.current = 0;
            loadStartRef.current = loadStartRef.current || Date.now();
            loadingRef.current = true;
            resumeAtRef.current = null; // the user's own position wins
        };
        // P128b — a genuine natural end is the ONLY automatic advancement
        // trigger. Duplicated `ended` events (or an `ended` racing a pending
        // recovery of the same track) are absorbed by the per-track guard so the
        // playlist can never advance twice for one song.
        const onEnd = () => {
            const t = queueRef.current[idxRef.current];
            if (!t)
                return;
            if (endedGuardRef.current === t.id)
                return; // duplicate — already handled
            endedGuardRef.current = t.id;
            const i = nextIndex(idxRef.current, true);
            if (i === idxRef.current) {
                // repeat-one: the SAME song restarts — re-arm the guard for its next end
                endedGuardRef.current = null;
                el.currentTime = 0;
                el.play().catch(() => { });
            }
            else if (i >= 0)
                playIndex(i);
            else
                setPlaying(false);
        };
        const onError = () => {
            const myIdx = idxRef.current; // generation guard for the async rescue
            const t = queueRef.current[idxRef.current];
            if (!t)
                return;
            loadingRef.current = false;
            diag("error", { kind: "media" }, true); // P127 §A7
            // P128b — a media error is a RECOVERY trigger, never a skip. The
            // P122 behavior ("skipped to the next song") is REMOVED: a transient
            // provider error mid-song must not advance the playlist. Same-song
            // ladder first (alt full source → explicitly-labeled preview), then an
            // HONEST stop the user controls.
            void rescueTrack(t).then((ok) => {
                if (idxRef.current !== myIdx)
                    return; // the user picked another song meanwhile
                if (ok)
                    return;
                setPlaying(false);
                setLoading(false);
                setNote("Couldn't load that song — press play to retry, or skip to another one");
            });
        };
        // P123 — STALL WATCHDOG v2 ("music keeps stopping", now WITHOUT the
        // P122 over-eagerness that pulled songs into the 30s preview):
        // every 2s classify the element state. P128b — the verdict ladder is
        // SAME-TRACK ONLY: soft nudge → hard recovery of the same song (position
        // restored, resolvable sources get a FRESH url) → honest stop. The old
        // "kept stopping — skipped to the next song" behavior is REMOVED: a
        // temporary stall, buffer or provider hiccup must never advance the
        // playlist. Verdict windows are generous:
        //   (a) never-started loading for >20s (dead URL)
        //   (b) initial buffer taking >25s (slow source — give it room)
        //   (c) rebuffering AFTER real playback for >16s (endless rebuffer)
        //   (d) element claims to play but time is frozen for >12s
        // A seek arms an 8s grace window so scrubbing can never trigger it.
        const SEEK_GRACE_MS = 8000;
        const watchdog = setInterval(() => {
            const t = queueRef.current[idxRef.current];
            if (!t)
                return;
            const now = Date.now();
            if (now - lastSeekAtRef.current < SEEK_GRACE_MS) {
                stallTicksRef.current = 0;
                return;
            }
            const myIdx = idxRef.current; // generation guard for async recovery
            const nudge = () => {
                // soft restart: often enough for a stuck CDN/decoder — keeps the FULL
                // track instead of degrading to the 30s preview
                nudgedRef.current = true;
                stallTicksRef.current = 0;
                loadStartRef.current = Date.now();
                try {
                    el.pause();
                }
                catch { /* ignore */ }
                setTimeout(() => { el.play().catch(() => { setPlaying(false); setLoading(false); }); }, 250);
            };
            // P128b — hard recovery of the SAME track (never a skip): reload the
            // same source and restore the last playback position; for resolvable
            // tracks re-resolve a FRESH url first (SoundCloud playback URLs expire
            // within minutes — a mid-song 403 is a stall, NOT the end of the song)
            const hardRecover = () => {
                recoverRef.current += 1;
                stallTicksRef.current = 0;
                loadStartRef.current = Date.now();
                loadingRef.current = true;
                const pos = lastProgressRef.current.time;
                resumeAtRef.current = pos > 1 ? pos : null;
                if (t.hint && !t.url) {
                    void resolveYtStream(t.id, t.hint).then((url) => {
                        if (idxRef.current !== myIdx)
                            return;
                        playUrl(url || el.currentSrc || el.src);
                    });
                }
                else {
                    // P133 — recovery upgrades: (1) a completed blob plays the rest of
                    // the song from memory instantly; (2) a direct Audius track rotates
                    // to the NEXT discovery host for the same track id — a stuck/slow
                    // node is bypassed instead of re-requesting the same failing URL.
                    const cached = cacheGet(t.id);
                    if (cached) {
                        activeAudioSrc = cached;
                        el.src = cached;
                    }
                    else {
                        const alts = t.altUrls ?? [];
                        const u = alts.length ? alts[(recoverRef.current - 1) % alts.length] : "";
                        if (u) {
                            activeAudioSrc = u;
                            el.src = u;
                        }
                        else {
                            try {
                                el.load();
                            }
                            catch { /* ignore */ }
                        }
                    }
                    setTimeout(() => { el.play().catch(() => { setPlaying(false); setLoading(false); }); }, 250);
                }
            };
            const verdict = () => {
                // P127 §A3 — an intentional user pause is NEVER a stall: no nudge, no
                // rescue, counters reset so resuming opens a fresh episode. This kills
                // the P126 B-4 hole (paused scrub + slow buffer → surprise autoplay).
                if (userPausedRef.current) {
                    stallTicksRef.current = 0;
                    loadStartRef.current = Date.now();
                    return;
                }
                // P128b — recovery ladder: soft nudge → hard same-track recovery ×2 →
                // HONEST STOP the user controls. No verdict may force the next track.
                diag("watchdog", { action: recoverRef.current > 0 ? "recover" : "nudge" });
                if (!nudgedRef.current) {
                    nudge();
                    return;
                }
                if (recoverRef.current < 3) {
                    hardRecover();
                    return;
                }
                stallTicksRef.current = 0;
                recoverRef.current = 0;
                nudgedRef.current = false;
                loadingRef.current = false;
                try {
                    el.pause();
                }
                catch { /* ignore */ }
                userPausedRef.current = true; // the episode ends here — no re-fire loop
                setPlaying(false);
                setLoading(false);
                setNote("This stream keeps stopping — press play to retry, or skip to another song");
            };
            // (a) dead loading with nothing playing at all
            if (loadingRef.current && !playingRef.current) {
                if (loadStartRef.current && now - loadStartRef.current > 20000)
                    verdict();
                return;
            }
            if (!playingRef.current)
                return;
            // (b)/(c) still waiting for the first second of audio (initial buffer)
            // vs. rebuffering after real playback started
            if (loadingRef.current) {
                stallTicksRef.current += 1;
                if (!progressSeenRef.current) {
                    if (loadStartRef.current && now - loadStartRef.current > 25000)
                        verdict();
                }
                else if (stallTicksRef.current >= 8)
                    verdict();
                return;
            }
            // (d) the element thinks it is playing but time is frozen
            if (el.currentTime - lastProgressRef.current.time < 0.3) {
                stallTicksRef.current += 1;
                if (stallTicksRef.current >= 6)
                    verdict();
            }
            else {
                stallTicksRef.current = 0;
                lastProgressRef.current = { time: el.currentTime, at: now };
            }
        }, 2000);
        el.addEventListener("timeupdate", onTime);
        el.addEventListener("loadedmetadata", onMeta);
        el.addEventListener("durationchange", onDur);
        el.addEventListener("play", onPlay);
        el.addEventListener("pause", onPause);
        el.addEventListener("waiting", onWait);
        el.addEventListener("seeked", onSeeked);
        el.addEventListener("playing", onCan);
        el.addEventListener("canplay", onCan);
        el.addEventListener("ended", onEnd);
        el.addEventListener("error", onError);
        return () => {
            // P127 §A5 — a GENUINE unmount (sign-out, desktop→mobile flip) must stop
            // the audio: without this, a detached element can keep sounding with no
            // UI. Hide/minimize never reaches here (the view switch keeps the
            // element mounted — "Hide (keep playing)" behavior is unchanged).
            try {
                el.pause();
            }
            catch { /* ignore */ }
            clearInterval(watchdog);
            hlsRef.current?.destroy();
            hlsRef.current = null;
            el.removeEventListener("timeupdate", onTime);
            el.removeEventListener("loadedmetadata", onMeta);
            el.removeEventListener("durationchange", onDur);
            el.removeEventListener("play", onPlay);
            el.removeEventListener("pause", onPause);
            el.removeEventListener("waiting", onWait);
            el.removeEventListener("seeked", onSeeked);
            el.removeEventListener("playing", onCan);
            el.removeEventListener("canplay", onCan);
            el.removeEventListener("ended", onEnd);
            el.removeEventListener("error", onError);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [audioEl]);
    // volume follows the slider without re-subscribing the audio events
    useEffect(() => {
        if (audioEl)
            audioEl.volume = prefs.volume;
    }, [prefs.volume, audioEl]);
    const search = async () => {
        const q = term.trim();
        if (!q)
            return;
        setSearching(true);
        setNote(null);
        failRef.current = 0;
        previewTriedRef.current = new Set();
        fullTriedRef.current = new Set();
        // P127 §A2 — prefetch the HLS loader on search intent so the FIRST
        // SoundCloud full-track play never pays the lazy-chunk fetch (~100-300ms)
        void import("hls.js").catch(() => { });
        try {
            // full-length sources first: our serverless YouTube resolver, then
            // Audius — the mainstream index ALWAYS follows so the exact song is
            // in the list (0:30 preview rows). NO autoplay: the user picks.
            const [yt, au0, it] = await Promise.all([ytApiSearch(q), audiusSearch(q), itunesSearch(q)]);
            let au = au0;
            if (au.length < 3) {
                // broader second look for remix/cover coverage
                const short = q.split(/\s+/).slice(0, 3).join(" ");
                if (short && short !== q) {
                    const extra = await audiusSearch(short);
                    au = [...au, ...extra.filter((x) => !au.some((y) => y.id === x.id))];
                }
            }
            const seen = new Set();
            const list = [...yt, ...au, ...it].filter((t) => {
                const k = `${t.title}|${t.artist}`.toLowerCase();
                if (seen.has(k))
                    return false;
                seen.add(k);
                return true;
            });
            if (list.length) {
                setQueue(list);
                setIdx(-1);
                setPlaying(false);
                try {
                    audioRef.current?.pause();
                }
                catch { /* ignore */ }
            }
            else {
                setNote("Nothing found — try another spelling");
            }
        }
        finally {
            setSearching(false);
        }
    };
    /** snap the widget flush to the top / bottom edge of the screen (x kept) */
    const snapV = (to) => {
        const r = document.querySelector("[data-music-panel]")?.getBoundingClientRect();
        if (!r)
            return;
        // 72px = below the 64px sticky navbar — pinned flush under it, never hidden
        const y = to === "top" ? SAFE_TOP : Math.max(8, window.innerHeight - r.height - 8);
        const x = Math.min(Math.max(4, r.left), Math.max(4, window.innerWidth - r.width - 4));
        setPrefs((p) => ({ ...p, pos: { x, y }, snap: to }));
    };
    const toggle = () => {
        const el = audioRef.current;
        if (!el || !track)
            return;
        if (el.paused)
            el.play().catch(() => { });
        else {
            userPausedRef.current = true; // P127 §A3 — intentional pause
            el.pause();
        }
    };
    const seek = (frac) => {
        const el = audioRef.current;
        if (el && dur > 0)
            el.currentTime = frac * dur;
    };
    // P127 §A8 — OS-level playback controls (lockscreen, media keys) when the
    // browser supports MediaSession; purely additive and silently skipped
    // otherwise. No deps array: closures stay fresh, the calls are trivial.
    useEffect(() => {
        const ms = typeof navigator !== "undefined" ? navigator.mediaSession : null;
        if (!ms || typeof MediaMetadata === "undefined")
            return;
        try {
            ms.metadata = track
                ? new MediaMetadata({
                    title: track.title,
                    artist: track.artist,
                    album: "InspireTrade",
                    artwork: track.art ? [{ src: track.art, sizes: "300x300" }] : [],
                })
                : null;
            ms.setActionHandler("play", () => toggle());
            ms.setActionHandler("pause", () => toggle());
            ms.setActionHandler("previoustrack", () => skip(-1));
            ms.setActionHandler("nexttrack", () => skip(1));
        }
        catch { /* some actions unsupported on this browser */ }
    });
    const skip = (dir) => {
        // bounds from queueRef — the ACTUAL list being played (it can be the
        // favorites list while the `queue` state still holds the search results)
        const len = queueRef.current.length;
        const i = dir === 1 ? nextIndex(idx, false) : idx + dir < 0 ? len - 1 : idx + dir;
        if (i >= 0 && i < len)
            playIndex(i);
    };
    const wide = view === "bar";
    const seekFrac = dur > 0 ? cur / dur : 0;
    const trackRow = (t, i) => (<button key={t.id} onClick={() => playIndex(i, queue)} className={cn("flex w-full items-center gap-2 rounded-lg px-1.5 py-1 text-left transition-colors hover:bg-muted/60", i === idx && "bg-primary/10")}>
      {t.art ? (<img src={t.art} alt="" className="h-8 w-8 rounded-md object-cover" loading="lazy"/>) : (<span className="flex h-8 w-8 items-center justify-center rounded-md bg-muted"><Music className="h-3.5 w-3.5 text-muted-foreground"/></span>)}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[11px] font-semibold text-foreground">{t.title}</span>
        <span className="block truncate text-[10px] text-muted-foreground">
          {t.artist}{t.duration ? ` · ${fmt(t.duration)}` : ""}
        </span>
      </span>
      {i === idx && loading && <Loader2 className="h-3 w-3 shrink-0 animate-spin text-primary"/>}
    </button>);
    // account feature — the player is hidden entirely until the visitor signs in
    // (P64R2: also hidden on phones — music is a desktop-only section now)
    if (!user || isMobile)
        return null;
    return (<>
      <audio ref={(el) => { audioRef.current = el; setAudioEl(el); }} className="hidden" preload="auto"/>
      <div data-music-panel className="fixed left-2 top-[7rem] z-[45] sm:left-3 sm:top-[4.25rem]" style={prefs.pos ? { left: prefs.pos.x, top: prefs.pos.y } : undefined}>
        {/* dot (1%) — only in dot view */}
        <button onClick={() => { if (suppressClick.current) {
        suppressClick.current = false;
        return;
    } setView("bar"); }} onPointerDown={startDrag} className={cn("relative h-9 w-9 touch-none items-center justify-center rounded-full border border-border/60 bg-card/90 shadow-lg backdrop-blur transition-colors hover:border-primary/50 active:cursor-grabbing", view === "dot" ? "flex" : "hidden")} title="Music player — drag to move">
          <Music className="h-4 w-4 text-primary"/>
          {playing && <span className="absolute -top-0.5 -right-0.5 h-2.5 w-2.5 animate-pulse rounded-full bg-primary"/>}
        </button>

        {/* card (bar / mini) — hidden in dot view, never unmounted mid-song */}
        <div className={cn(view !== "dot" ? "block" : "hidden", wide ? "w-80 max-w-[calc(100vw-12px)]" : "w-56")}>
          <div className="overflow-hidden rounded-2xl border border-border/60 bg-card/95 shadow-xl backdrop-blur-xl" style={{ opacity: prefs.opacity }}>
            {/* header: drag handle + search (bar) / title (mini) + view switches */}
            <div className="flex items-center gap-1.5 px-2.5 py-2">
              <div onPointerDown={startDrag} className="flex h-7 w-7 shrink-0 touch-none cursor-grab items-center justify-center rounded-md text-primary hover:bg-muted active:cursor-grabbing" title="Drag to move">
                <Music className="h-4 w-4"/>
              </div>
              {wide ? (<div className="relative min-w-0 flex-1">
                  <Search className="pointer-events-none absolute left-2 top-1/2 h-3 w-3 -translate-y-1/2 text-muted-foreground"/>
                  <input value={term} onChange={(e) => setTerm(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter")
            search(); }} placeholder="Song name…" className="h-7 w-full rounded-lg border border-border/60 bg-muted/50 pl-7 pr-2 text-[11px] text-foreground outline-none placeholder:text-muted-foreground focus:border-primary/50"/>
                  {searching && <Loader2 className="absolute right-2 top-1/2 h-3 w-3 -translate-y-1/2 animate-spin text-muted-foreground"/>}
                </div>) : (<span className="min-w-0 flex-1">
                  <span className="block truncate text-[11px] font-semibold text-foreground">{track?.title ?? "Music"}</span>
                  <span className="block truncate text-[10px] text-muted-foreground">{track?.artist ?? ""}</span>
                </span>)}
              {wide && (<button onClick={() => setShowList((v) => !v)} className={cn("shrink-0 text-muted-foreground hover:text-foreground", showList && "text-primary")} title="Song list — open/close (works while playing)">
                  <ListMusic className="h-4 w-4"/>
                </button>)}
              {/* position dock — its OWN bordered group, separated from the
            view buttons: pin to top / pin to bottom / reset (the pin
            arrows used to be mixed into the header with no state and
            reset existed only in the wide view). Active pin glows. */}
              <div className="flex shrink-0 items-center gap-0.5 rounded-lg border border-border/60 bg-muted/30 px-0.5 py-0.5" role="group" aria-label="Panel position">
                <button onClick={() => snapV("top")} className={cn("flex h-6 w-6 items-center justify-center rounded-md transition-colors", snap === "top" ? "bg-emerald-500/20 text-emerald-400" : "text-muted-foreground hover:bg-white/5 hover:text-foreground")} title="Pin to top — snap under the navbar">
                  <ChevronUp className="h-3.5 w-3.5"/>
                </button>
                <button onClick={() => snapV("bottom")} className={cn("flex h-6 w-6 items-center justify-center rounded-md transition-colors", snap === "bottom" ? "bg-emerald-500/20 text-emerald-400" : "text-muted-foreground hover:bg-white/5 hover:text-foreground")} title="Pin to bottom — snap above the bottom edge">
                  <ChevronDown className="h-3.5 w-3.5"/>
                </button>
                <button onClick={() => { setPrefs((p) => ({ ...p, pos: null, snap: null })); }} className="flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-white/5 hover:text-foreground" title="Reset position — back to the default corner">
                  <RotateCcw className="h-3 w-3"/>
                </button>
              </div>
              <button onClick={() => setView(wide ? "mini" : "bar")} className="shrink-0 text-muted-foreground hover:text-foreground" title={wide ? "Minimize" : "Expand"}>
                {wide ? <Minus className="h-4 w-4"/> : <Search className="h-4 w-4"/>}
              </button>
              <button onClick={() => setView("dot")} className="shrink-0 text-muted-foreground hover:text-foreground" title="Hide (keep playing)">
                <X className="h-4 w-4"/>
              </button>
            </div>

            {/* quiet info line — only when something actually needs saying */}
            {wide && note && (<div className="mx-3 mb-1.5 rounded-lg border border-border/60 bg-muted/50 px-2 py-1 text-[10px] leading-relaxed text-muted-foreground">
                {note}
              </div>)}

            {/* now playing — cover art (bar view) */}
            {wide && track && (<div className="flex items-center gap-3 px-3 pb-2">
                {track.art ? (<img src={track.art} alt="" className="h-20 w-20 rounded-xl object-cover shadow-lg"/>) : (<div className="flex h-20 w-20 items-center justify-center rounded-xl bg-muted">
                    <Music className="h-8 w-8 text-muted-foreground"/>
                  </div>)}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold text-foreground">{track.title}</p>
                  <p className="truncate text-xs text-muted-foreground">{track.artist}</p>
                  {loading && !playing && (<p className="mt-1 flex items-center gap-1 text-[10px] font-medium text-primary">
                      <Loader2 className="h-3 w-3 animate-spin"/> loading…
                    </p>)}
                </div>
              </div>)}

            {/* transport + seek */}
            {track && (<div className="px-3 pb-2.5">
                {/* seek — wide view only: the mini card stays compact */}
                {wide && (<>
                <input type="range" min={0} max={1000} step={1} value={Math.round(seekFrac * 1000)} onChange={(e) => seek(Number(e.target.value) / 1000)} className="h-1 w-full cursor-pointer accent-primary" title="Seek"/>
                <div className="mb-1.5 flex justify-between text-[10px] tabular-nums text-muted-foreground">
                  <span>{fmt(cur)}</span>
                  <span>{fmt(dur)}</span>
                </div>
                </>)}
                <div className="flex items-center justify-center gap-3">
                  <button onClick={() => setShuffle((v) => !v)} className={cn("rounded-lg p-1.5", shuffle ? "text-primary" : "text-muted-foreground hover:text-foreground")} title="Shuffle">
                    <Shuffle className="h-3.5 w-3.5"/>
                  </button>
                  <button onClick={() => skip(-1)} className="flex h-9 w-9 items-center justify-center rounded-lg border border-border/60 bg-white/5 text-foreground transition-colors hover:bg-white/10" title="Previous">
                    <SkipBack className="h-5 w-5"/>
                  </button>
                  <button onClick={toggle} className="flex h-9 w-9 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg transition-transform hover:scale-105" title={playing ? "Pause" : "Play"}>
                    {loading && !playing ? <Loader2 className="h-4 w-4 animate-spin"/> : playing ? <Pause className="h-4 w-4"/> : <Play className="h-4 w-4"/>}
                  </button>
                  <button onClick={() => skip(1)} className="flex h-9 w-9 items-center justify-center rounded-lg border border-border/60 bg-white/5 text-foreground transition-colors hover:bg-white/10" title="Next">
                    <SkipForward className="h-5 w-5"/>
                  </button>
                  {/* favorite the track that is playing right now */}
                  <button onClick={toggleFav} className={cn("flex h-9 w-9 items-center justify-center rounded-lg border transition-colors hover:bg-white/10", isFav ? "border-rose-400/50 bg-rose-500/10 text-rose-400" : "border-border/60 bg-white/5 text-foreground/70")} title={isFav ? "Remove from favorites" : "Add to favorites"}>
                    <Heart className={cn("h-5 w-5", isFav && "fill-current")}/>
                  </button>
                  <button onClick={() => setRepeat((r) => (r === "off" ? "all" : r === "all" ? "one" : "off"))} className={cn("rounded-lg p-1.5", repeat !== "off" ? "text-primary" : "text-muted-foreground hover:text-foreground")} title={`Repeat: ${repeat}`}>
                    {repeat === "one" ? <Repeat1 className="h-3.5 w-3.5"/> : <Repeat className="h-3.5 w-3.5"/>}
                  </button>
                </div>
                {/* volume — wide only */}
                {wide && (<div className="mt-2 flex items-center gap-1.5">
                  <Volume2 className="h-3.5 w-3.5 shrink-0 text-muted-foreground"/>
                  <input type="range" min={0} max={1} step={0.05} value={prefs.volume} onChange={(e) => setPrefs((p) => ({ ...p, volume: Number(e.target.value) }))} className="h-1 flex-1 cursor-pointer accent-primary" title="Volume"/>
                </div>)}
                {/* panel transparency — WIDE ONLY: nothing but the controls
                shows while minimized (user request) */}
                {wide && (<div className="mt-1.5 flex items-center gap-1.5">
                  <span className="shrink-0 text-[10px] font-semibold text-muted-foreground">Transparency</span>
                  <input type="range" min={20} max={100} step={5} value={Math.round(prefs.opacity * 100)} onChange={(e) => setPrefs((p) => ({ ...p, opacity: Number(e.target.value) / 100 }))} className="h-1 flex-1 cursor-pointer accent-primary" title="Panel transparency"/>
                  <span className="w-8 shrink-0 text-right text-[10px] tabular-nums text-muted-foreground">{Math.round(prefs.opacity * 100)}%</span>
                </div>)}
              </div>)}

            {/* song list — auto-hidden ONLY while a track plays; the header
            List button or this section's own X open/close it manually */}
            {wide && showList && (<div className="max-h-52 overflow-y-auto border-t border-border/60 px-2 py-1.5">
                <div className="flex items-center justify-between px-1.5 pb-1">
                  <div className="flex gap-1">
                    <button onClick={() => setListTab("queue")} className={cn("rounded-md px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide", listTab === "queue" ? "bg-white/10 text-foreground" : "text-muted-foreground hover:text-foreground")}>
                      Songs {queue.length > 0 && `(${queue.length})`}
                    </button>
                    <button onClick={() => setListTab("favs")} className={cn("flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide", listTab === "favs" ? "bg-white/10 text-foreground" : "text-muted-foreground hover:text-foreground")}>
                      <Heart className={cn("h-3 w-3", listTab === "favs" && "fill-current text-rose-400")}/>Favorites {favs.length > 0 && `(${favs.length})`}
                    </button>
                  </div>
                  <button onClick={() => setShowList(false)} className="text-muted-foreground hover:text-foreground" title="Close the list">
                    <X className="h-3 w-3"/>
                  </button>
                </div>
                {note && <div className="px-1.5 py-1 text-[10px] leading-relaxed text-muted-foreground">{note}</div>}
                {searching && (<div className="flex items-center justify-center gap-2 py-3 text-[11px] text-muted-foreground">
                    <Loader2 className="h-3.5 w-3.5 animate-spin"/> Searching…
                  </div>)}
                {!searching && listTab === "queue" && !queue.length && !note && (<div className="py-3 text-center text-[11px] leading-relaxed text-muted-foreground">
                    Type a song name and press Enter,<br />
                    then tap the song you want.
                  </div>)}
                {!searching && listTab === "favs" && !favs.length && (<div className="py-3 text-center text-[11px] leading-relaxed text-muted-foreground">
                    No favorites yet — tap the ♥ button<br />
                    on the playing song to save it here.
                  </div>)}
                {listTab === "queue" ? queue.map(trackRow) : favs.map((t, i) => (<div key={`${t.id}-${i}`} className="flex items-center gap-1 rounded-lg px-1.5 py-1 transition-colors hover:bg-muted/60">
                    <button onClick={() => {
                    // switch the ACTIVE QUEUE to the favorites list, state
                    // AND ref — before, only the ref swapped (prev/next and
                    // the now-playing title kept reading the search queue)
                    setQueue(favs);
                    playIndex(i, favs);
                }} className="flex min-w-0 flex-1 items-center gap-2 text-left">
                      {t.art ? (<img src={t.art} alt="" className="h-8 w-8 rounded-md object-cover" loading="lazy"/>) : (<span className="flex h-8 w-8 items-center justify-center rounded-md bg-muted"><Music className="h-3.5 w-3.5 text-muted-foreground"/></span>)}
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[11px] font-semibold text-foreground">{t.title}</span>
                        <span className="block truncate text-[10px] text-muted-foreground">
                          {t.artist}{t.duration ? ` · ${fmt(t.duration)}` : ""}
                        </span>
                      </span>
                    </button>
                    <button onClick={() => removeFav(i)} className="shrink-0 p-1 text-muted-foreground hover:text-red-400" title="Remove from favorites">
                      <X className="h-3.5 w-3.5"/>
                    </button>
                  </div>))}
              </div>)}
          </div>
        </div>
      </div>
    </>);
}
