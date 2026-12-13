/**
 * P122 — the owner's four fixes:
 *   1. the Rewards level chip surfaces the $10,000 Level-30 reward (the P102
 *      truth) instead of the old "$5,000 prop reward unlocks at level 20";
 *      the SERVER ladder itself (5k@20 + 10k@30 + weekly@100) is untouched.
 *   2. the Frames gallery award nameplates shrink to the tile (compact plate)
 *      instead of overflowing onto neighbouring tiles.
 *   3. the Titles page title chips render on ONE line (nowrap + shrink-0).
 *   4. the music player's reliability: stall watchdog (frozen time / endless
 *      rebuffer → automatic same-song rescue), raced Audius nodes, resolver
 *      retry, buffer-first blob warm, faster server-side audio checks.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p: string): string => readFileSync(new URL(p, import.meta.url), "utf8");

// --------------------------------------------------------- 1) level chip ---
test("P122 §1 — the Rewards chip speaks the $10,000@30 reward in all 4 languages", () => {
  const page = read("../client/src/pages/RewardsPage.tsx");
  assert.ok(page.includes('t("propUnlock30")'), "the chip uses propUnlock30");
  assert.ok(page.includes("FREE_PROP_LEVEL"), "the completed state checks level 30 (FREE_PROP_LEVEL)");
  assert.ok(!page.includes("propUnlock20"), "the stale $5,000@20 chip text is gone from the page");
  const lang = read("../client/src/lib/language-context.tsx");
  assert.equal((lang.match(/propUnlock30:/g) || []).length, 4, "propUnlock30 in en/ru/uz/ar");
  assert.ok(!lang.includes("propUnlock20:"), "the old key is fully removed");
  assert.ok(lang.includes('propUnlock30: "$10,000 prop reward unlocks at level 30",'), "en value mentions $10,000 at level 30");
  // the server ladder is untouched: $5,000@20 + $10,000@30 + weekly@100
  const xp = read("../shared/xp.ts");
  assert.ok(xp.includes('id: "prop5000", level: 20'), "the level-20 $5,000 schedule entry survives");
  assert.ok(xp.includes("export const FREE_PROP_LEVEL = 30;"), "the level-30 free-prop constant is exported");
  const claim = read("../api/_src/rewards/claim.ts");
  assert.ok(claim.includes('id: "prop5000", minLevel: 20'), "the level-20 $5,000 auto-grant is unchanged");
});

// --------------------------------------------------- 2) frames gallery ---
test("P122 §2 — compact nameplate for the gallery tiles, full plate for wide cards", () => {
  const pf = read("../client/src/components/profile/ProfileFrame.tsx");
  assert.ok(pf.includes("compact?: boolean"), "the compact prop exists");
  assert.ok(pf.includes("max-w-[min(100%,150px)] truncate px-2 py-[1px] text-[8px] tracking-[0.14em]"), "compact = 8px, tighter tracking, clipped to the tile");
  assert.ok(pf.includes('compact = false,'), "wide cards keep the full 11px plate by default");
  const page = read("../client/src/pages/FramesPage.tsx");
  assert.ok(page.includes("<ProfileFrame variant=\"card\" frame={f.id} compact>"), "gallery tiles pass compact");
  assert.ok(page.includes("<ProfileFrame variant=\"card\" frame={selected}>"), "the big preview keeps the full plate");
});

// ------------------------------------------------------- 3) titles rows ---
test("P122 §3 — the title chip stays on ONE line (nowrap + shrink-0)", () => {
  const page = read("../client/src/pages/TitlesPage.tsx");
  assert.ok(page.includes("shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5"), "the All-titles chip cannot wrap or shrink");
});

// ------------------------------------------------------------ 4) music ---
// P123 rework — the P122 verdicts (12s dead-load / 8s stall) were TOO eager:
// an 8s initial buffer on a slow source got rescued into the 30s preview, so
// songs that used to play full fell to previews. v2 = nudge-first + generous
// windows; pinned here so the eager verdicts can never come back.
test("P122 §4 — the music player recovers from stalls automatically (v2: nudge-first)", () => {
  const mp = read("../client/src/components/music/MusicPlayer.tsx");
  assert.ok(mp.includes("STALL WATCHDOG v2"), "the watchdog exists");
  assert.ok(mp.includes("setInterval(() => {"), "it polls every 2s");
  assert.ok(mp.includes("now - loadStartRef.current > 20000"), "20s dead-loading verdict");
  assert.ok(mp.includes("now - loadStartRef.current > 25000"), "25s initial-buffer verdict (slow sources get room)");
  assert.ok(mp.includes("stallTicksRef.current >= 8"), "16s post-playback rebuffer verdict");
  assert.ok(mp.includes("stallTicksRef.current >= 6"), "12s frozen-time verdict");
  assert.ok(mp.includes("SEEK_GRACE_MS = 8000"), "seek grace — scrubbing never rescues");
  assert.ok(mp.includes("progressSeenRef.current = true"), "rebuffer verdicts only after real audio");
  // P128b policy evolution — the verdict ladder is now SAME-TRACK ONLY:
  // nudge → hard recover (position restored) ×2 → honest stop. The P122
  // "source switch" (skip to next song) was removed by owner requirement B7.
  assert.ok(mp.includes("if (!nudgedRef.current) { nudge(); return; }") && mp.includes("if (recoverRef.current < 3) { hardRecover(); return; }"), "first verdict = soft nudge, then same-track recovery (now x3), never a skip");
  assert.ok(!/setNote\([^)]*skipped to the next song/.test(mp), "P128b: a stall must NEVER skip to the next song (honest stop instead)");
  assert.ok(mp.includes("void fetchTrackBlob(t.id, t.url)"), "P133 — the full-track blob fetch starts immediately (no 15s stall window)");
  assert.ok(mp.includes("if (!stallSeenRef.current && ahead >= 90) return;"), "the blob swap never disturbs a healthy fast stream");
  assert.ok(mp.includes('preload="auto"'), "the audio element preloads aggressively");
  // Audius nodes race instead of a sequential 4×7s walk
  const before = mp.indexOf("const jobs = hosts.map");
  const race = mp.indexOf("if (!done && list.length)");
  assert.ok(before >= 0 && race > before, "audiusSearch races the discovery nodes (first non-empty wins)");
  assert.ok(!mp.includes("if (list.length) return list;\n    } catch { /* try the next discovery node */ }"), "the sequential node walk is gone");
  // resolver: 10s cap + one immediate retry
  assert.ok(mp.includes("for (let attempt = 0; attempt < 2; attempt += 1)"), "the stream resolver retries once");
  assert.ok(mp.includes("c.abort(), 10000"), "10s resolver timeout (healthy-but-slow resolves survive)");
});

test("P122 §4 — server resolver verdicts are reliable again (≥5s, never the regression 3.5s)", () => {
  const m = read("../api/_src/music/index.ts");
  // P128 — HEAD moved to an 8s budget (bounded but tolerant of the slow
  // googlevideo HEADs the P123 audit documented); the ranged GET stays 5s
  assert.ok(m.includes("c.abort(), 8000);") && m.includes("c2.abort(), 5000);"), "HEAD (8s) + ranged-GET (5s) audio checks stay bounded, never the 3.5s regression");
  assert.ok(!m.includes("c.abort(), 3500);") && !m.includes("c2.abort(), 3500);"), "the 3.5s verdicts are gone (they false-negatived googlevideo → previews)");
});

// ------------------------------------------- 5) replay ≠ live P/L (P123) ---
test("P123 §5 — bar replay can no longer poison the live price bus", () => {
  const pc = read("../client/src/components/terminal/PriceChart.tsx");
  assert.ok(pc.includes("if (!replayModeRef.current) priceBusUpdate(symbol, lastBar.close);"), "the live-feed publish is gated on replay mode");
  assert.ok(!pc.includes("if (last) priceBusUpdate(symbol, last.close);"), "the replay-cursor publish is removed entirely");
  assert.ok(pc.includes("replay prices must never reach"), "the no-poison rationale is pinned in the source");
  const blotter = read("../client/src/components/terminal/TradingBlotter.tsx");
  assert.ok(blotter.includes("usePriceMap()"), "the blotter still reads the (now clean) shared store");
});
