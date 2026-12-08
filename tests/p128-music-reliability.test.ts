/**
 * P128 Part A — MUSIC PLAYER RELIABILITY pins: every P126-confirmed bug fix,
 * startup-speed optimizations and the sanitized diagnostics layer, pinned as
 * source contracts. YouTube stays first-class (owner requirement A1).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p: string): string => readFileSync(new URL(p, import.meta.url), "utf8");
const mp = () => read("../client/src/components/music/MusicPlayer.tsx");
const srv = () => read("../api/_src/music/index.ts");

test("P128 §A3 — the watchdog never touches an intentionally paused track", () => {
  const s = mp();
  assert.ok(s.includes("const userPausedRef = useRef(false);"), "userPausedRef exists");
  assert.ok(s.includes("userPausedRef.current = true; // P127 §A3 — intentional pause"), "toggle() marks user pauses");
  assert.ok(s.includes("const onPlay = () => { playingRef.current = true; userPausedRef.current = false;"), "play clears the flag");
  assert.ok(s.includes("if (userPausedRef.current) { stallTicksRef.current = 0; loadStartRef.current = Date.now(); return; }"), "verdicts bail out on user pause (no auto-resume, no rescue)");
  assert.ok(s.includes("if (!nudgedRef.current) { nudge(); return; }"), "nudge-first architecture preserved (P128b ladder)");
});

test("P128 §A4 — HLS duration/seek fix (durationchange, Infinity/NaN/0 guarded)", () => {
  const s = mp();
  assert.ok(s.includes('el.addEventListener("durationchange", onDur)'), "durationchange listener registered");
  assert.ok(s.includes('el.removeEventListener("durationchange", onDur)'), "…and removed on cleanup");
  assert.ok(s.includes("Number.isFinite(el.duration) && el.duration > 0"), "Infinity/NaN/0 guarded");
  assert.ok(s.includes("seek()") === false ? true : s.includes("if (el && dur > 0) el.currentTime = frac * dur;"), "seek still gated on a real duration");
});

test("P128 §A5 — audio lifecycle: unmount pauses, blob cache safe", () => {
  const s = mp();
  assert.ok(s.includes("try { el.pause(); } catch { /* ignore */ }\n      clearInterval(watchdog);"), "genuine unmount pauses the audio (P126 B-3)");
  assert.ok(s.includes("Hide (keep playing)") || s.includes('"Hide (keep playing)"'), "hide/minimize stays keep-playing (design unchanged)");
  assert.ok(s.includes("const AUDIO_CACHE_MAX = 8;"), "blob cache capped at 8 (was 15)");
  assert.ok(s.includes("if (stale === activeAudioSrc) break;"), "eviction never revokes the playing URL (P126 B-7)");
  assert.ok(s.includes("let activeAudioSrc: string | null = null;"), "active-src guard variable exists");
});

test("P128 §A6 — bounded search + resolution + REGRESSION FIX: HLS never memoized", () => {
  const s = mp();
  assert.ok(s.includes("setTimeout(() => c.abort(), 8000)"), "ytApiSearch has the 8s AbortController");
  assert.ok(s.includes("void import(\"hls.js\").catch(() => { /* prefetch only */ });"), "HLS loader prefetched on search intent");
  // P128 REGRESSION FIX — the P127 unconditional memo served DEAD SoundCloud
  // playlists on replay (per-resolve CloudFront URLs die within minutes,
  // verified 403 after ~10 min) and the rescue chain silently degraded
  // previously full-length songs to 30-second previews
  assert.ok(s.includes('if (!url.includes(".m3u8")) resolvedStreamCache.set(t.id, { url, at: Date.now() });'), "m3u8 is NEVER memoized (re-resolved per play, P126-audit contract)");
  assert.ok(s.includes("playback.media-streaming.soundcloud.cloud"), "the regression root cause is documented at the fix site");
  assert.ok(s.includes("[...yt, ...au, ...it]"), "catalog order preserved — YouTube stays first-class");
  assert.ok(s.includes("async function ytApiSearch"), "YouTube search untouched");
  const s2 = srv();
  assert.ok(s2.includes('headers: { "user-agent": UA }, signal: c.signal });'), "server audioOk HEAD is bounded (signal passed)");
  assert.ok(s2.includes("const t = setTimeout(() => c.abort(), 8000);"), "audioOk HEAD budget 8s (tolerant of slow googlevideo HEADs, P123-documented)");
  assert.ok(s2.includes("const progUrl = prog ? await resolveScHint(String(prog)) : null;"), "SoundCloud resolves ONCE (double round-trip fixed)");
  assert.ok(s2.includes("const timer = setTimeout(() => c.abort(), 8000);"), "InnerTube POSTs bounded at 8s (headroom, still bounded)");
  assert.ok(s2.includes('return firstOk<string>(tube);'), "three-client race preserved");
});

test("P128 §A7b — previews are explicit and never impersonate full playback", () => {
  const s = mp();
  assert.ok(s.includes('setNote("Full stream unavailable — playing the 30-second preview");'), "a preview fallback is explicitly identified (never silent)");
  assert.ok(s.includes("const fullCapable = (x.url && x.duration > 60) || (!x.url && (x.hint || x.id.startsWith(\"sc_\")));"), "rescue only rides full-capable rows (preview rows 0:30 are excluded)");
  const pp = s.slice(s.indexOf("const playPreviewFor"), s.indexOf("const playIndex"));
  assert.ok(pp && !pp.includes("cachePut") && !pp.includes("resolvedStreamCache.set"), "switching tracks never caches a preview under a full track's id");
  assert.ok(pp.includes("previewTriedRef.current.has(t.id)"), "preview tried-state is per-track (no cross-track URL reuse)");
});

test("P128 §A7 — sanitized diagnostics: scalars only, throttled, no URLs/tokens", () => {
  const s = mp();
  assert.ok(s.includes("musicDiag/${user.uid}/"), "diag ledger path");
  assert.ok(s.includes("if (!force && now - lastDiagAtRef.current < 3000) return;"), "3s throttle (no Firebase spam)");
  assert.ok(s.includes('diag("track_start"'), "source-class event");
  assert.ok(s.includes('diag("first_audio", { ms: Date.now() - diagStartRef.current }, true)'), "time-to-first-audio measured");
  assert.ok(s.includes('diag("resolve", { ms: Date.now() - t0, ok: !!url })'), "resolve latency measured (boolean only — the URL is never written)");
  assert.ok(s.includes('diag("watchdog", { action: recoverRef.current > 0 ? "recover" : "nudge" })'), "watchdog verdicts recorded");
  assert.ok(s.includes('diag("rescue", { kind: "alt_full" }') && s.includes('diag("rescue", { kind: "preview" }'), "recovery path + kind recorded");
  // the diag `extra` objects must never interpolate a dynamic string value
  // (a stream URL/token would need `${…}` — booleans, numbers and fixed
  // source-class literals are the only allowed shapes)
  const diagCalls = [...s.matchAll(/diag\("([a-z_]+)"\s*,\s*\{([^}]*)\}/g)].map((m) => m[2]);
  for (const extra of diagCalls) {
    assert.ok(!/\$\{|`/.test(extra), `diag extra interpolates a dynamic value: {${extra}}`);
  }
});

test("P128 §A8 — OS media controls (MediaSession) added safely", () => {
  const s = mp();
  assert.ok(s.includes("ms.setActionHandler(\"play\", () => toggle());"), "play action");
  assert.ok(s.includes("ms.setActionHandler(\"pause\", () => toggle());"), "pause action");
  assert.ok(s.includes("ms.setActionHandler(\"previoustrack\""), "previous action");
  assert.ok(s.includes("ms.setActionHandler(\"nexttrack\""), "next action");
  assert.ok(s.includes("new MediaMetadata("), "lockscreen metadata");
  assert.ok(s.includes("album: \"InspireTrade\""), "branding");
});

test("P128 §A2 — resolving ≠ buffering (honest loading states)", () => {
  const s = mp();
  assert.ok(s.includes('setNote("Resolving stream…")'), "resolving indicator");
  assert.ok(s.includes("setNote(null);\n            playUrl(url);"), "note cleared the moment a stream is ready");
});
