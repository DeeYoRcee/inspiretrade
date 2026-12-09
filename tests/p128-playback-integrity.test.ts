/**
 * P128b — PLAYBACK INTEGRITY pins: a temporary interruption must NEVER
 * advance the playlist. Pins the same-track recovery ladder, the `ended`
 * dedup guard, position restoration, the hls.js fatal-error recovery and
 * the stale-generation guards added by the P128 forensic audit.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p: string): string => readFileSync(new URL(p, import.meta.url), "utf8");
const mp = () => read("../client/src/components/music/MusicPlayer.tsx");
const between = (s: string, a: string, b: string): string => {
  const i = s.indexOf(a);
  if (i < 0) return "";
  const j = s.indexOf(b, i + a.length);
  return j < 0 ? s.slice(i) : s.slice(i, j);
};

test("P128b §B1/B2 — waiting/stalled/rebuffer NEVER skip the song (watchdog ladder is same-track only)", () => {
  const s = mp();
  // the P122 auto-skip note is GONE from the entire file
  assert.ok(!/setNote\([^)]*skipped to the next song/.test(s), "no code path may auto-advance on a stall");
  // verdict ladder: nudge → hard same-track recovery ×2 → honest stop
  assert.ok(s.includes("if (!nudgedRef.current) { nudge(); return; }"), "verdict 1 = soft nudge");
  assert.ok(s.includes("if (recoverRef.current < 3) { hardRecover(); return; }"), "verdicts 2-4 = same-track recovery");
  assert.ok(s.includes('setNote("This stream keeps stopping — press play to retry, or skip to another song");'), "final verdict = honest stop the user controls");
  // the hard recovery restores the position and re-resolves resolvable sources
  const hr = between(s, "const hardRecover = () => {", "};");
  assert.ok(hr.includes("resumeAtRef.current = pos > 1 ? pos : null;"), "hard recovery preserves the playback position");
  assert.ok(hr.includes("resolveYtStream(t.id, t.hint)"), "resolvable tracks get a FRESH url on recovery (SC urls expire mid-song)");
  assert.ok(hr.includes("idxRef.current !== myIdx"), "stale recovery cannot hijack a newer user pick");
  // the watchdog interval itself contains no playIndex/nextIndex call
  const wd = between(s, "const watchdog = setInterval(", "}, 2000);");
  assert.ok(!wd.includes("playIndex(") && !wd.includes("nextIndex("), "the watchdog interval never changes the active track");
  // `waiting` only marks loading — it never advances
  const onWait = between(s, "const onWait = () => {", "};");
  assert.ok(!onWait.includes("playIndex") && !onWait.includes("nextIndex") && onWait.includes("setLoading(true)"), "waiting = loading state only");
});

test("P128b §B5 — only a genuine natural end advances; duplicates absorbed", () => {
  const s = mp();
  const onEnd = between(s, "const onEnd = () => {", "};");
  assert.ok(onEnd.includes("if (endedGuardRef.current === t.id) return;"), "duplicate `ended` events are absorbed");
  assert.ok(onEnd.includes("endedGuardRef.current = t.id;"), "the guard is armed on the first natural end");
  assert.ok(onEnd.includes("endedGuardRef.current = null;"), "repeat-one restarts re-arm the guard (the song may legitimately end again)");
  assert.ok(onEnd.includes("nextIndex(idxRef.current, true)"), "advancement honours repeat/shuffle intent");
  // the episode reset clears the guard so a NEW track can end naturally
  assert.ok(s.includes("endedGuardRef.current = null;\n    resumeAtRef.current = null;"), "playIndex resets the full-track protection state");
});

test("P128b §B3/B4 — recovery keeps the SAME track and restores the position", () => {
  const s = mp();
  const onCan = between(s, "const onCan = () => {", "};");
  assert.ok(onCan.includes("const at = resumeAtRef.current;") && onCan.includes("el.currentTime = at;"), "canplay restores the interrupted position exactly once");
  assert.ok(onCan.includes("el.play()") === false, "position restore never issues a play() (no autoplay after pause)");
  const onSeeked = between(s, "const onSeeked = () => {", "};");
  assert.ok(onSeeked.includes("resumeAtRef.current = null;"), "the user's own seek always wins over the recovery position");
});

test("P128b §B2 — hls.js fatal errors recover the same song at the same position", () => {
  const s = mp();
  assert.ok(s.includes("h.on(Hls.Events.ERROR"), "the hls.js ERROR handler exists (was missing entirely)");
  assert.ok(s.includes("if (!data.fatal) return;"), "non-fatal errors stay hls.js-internal");
  assert.ok(s.includes("h.recoverMediaError();"), "fatal MEDIA_ERROR uses hls.js's own media recovery");
  const hlsHandler = between(s, "h.on(Hls.Events.ERROR", "activeAudioSrc = null;");
  assert.ok(hlsHandler.includes("resolveYtStream(ct.id, ct.hint)"), "fatal network error mid-song → FRESH url for the SAME track");
  assert.ok(hlsHandler.includes("resumeAtRef.current = pos > 1 ? pos : null;"), "…resuming at the interrupted position");
  assert.ok(hlsHandler.includes("hlsFatalRef.current >= 3"), "recovery is bounded, then an honest stop");
  assert.ok(!hlsHandler.includes("playIndex("), "the hls handler never advances the playlist");
});

test("P128b §B6 — stale async rescues cannot move the playlist (generation guards)", () => {
  const s = mp();
  const rescue = between(s, "const rescueTrack = async", "return playPreviewFor(t);");
  assert.ok(rescue.includes("const myIdx = idxRef.current;"), "rescue captures the current track index");
  assert.ok((rescue.match(/idxRef.current !== myIdx/g) || []).length >= 2, "alt-full AND preview paths bail when the user moved on");
  const onErr = between(s, "const onError = () => {", "void rescueTrack(t)");
  assert.ok(onErr.includes("const myIdx = idxRef.current;"), "the error handler captures its generation too");
  assert.ok(s.includes("if (idxRef.current !== myIdx) return; // the user picked another song meanwhile"), "a late rescue result cannot hijack the user's manual pick");
});

test("P128b §B8 — recovery failure is HONEST (no silent fake finish, no preview impersonation)", () => {
  const s = mp();
  assert.ok(!s.includes("Couldn't load that song — try another one"), "the vague P122 note is replaced");
  assert.ok(s.includes("press play to retry, or skip to another"), "both honest-stop notes are actionable");
  // preview remains explicitly identified (P128 §A7b unchanged)
  assert.ok(s.includes('setNote("Full stream unavailable — playing the 30-second preview");'), "a preview fallback is still explicitly labeled");
  const onErr = between(s, "const onError = () => {", "};");
  assert.ok(!onErr.includes("playIndex("), "the error handler itself never advances (rescue = same song only)");
});

test("P128b §D — rapid manual next/prev and user pause preserved", () => {
  const s = mp();
  assert.ok(s.includes('userPausedRef.current = true; // P127 §A3 — intentional pause'), "manual pause is still flagged");
  assert.ok(s.includes("if (userPausedRef.current) { stallTicksRef.current = 0; loadStartRef.current = Date.now(); return; }"), "a paused track is never touched by the watchdog");
  const skip = between(s, "const skip = (dir: 1 | -1) => {", "};");
  assert.ok(skip.includes("playIndex(i)"), "manual skip() still works from queueRef bounds");
  assert.ok(s.includes('ms.setActionHandler("nexttrack"'), "MediaSession next still maps to the user action");
});
