#!/usr/bin/env python3
"""P133 (owner-corrected) — remove the 10 ANIMATED canvas backgrounds
(Cosmic Nebula … Dark Matter) + the Intensity slider; and P133-MUSIC —
fix the stutter / self-stop playback issues."""
import io, os

BASE = "/home/z/my-project/"

def rd(p): return io.open(BASE + p, encoding="utf-8").read()
def wr(p, s): io.open(BASE + p, "w", encoding="utf-8").write(s); print(f"OK  {p}")

def rep(s, old, new, what):
    if old not in s:
        # idempotent rerun: the patch is already applied — verify the result
        assert new in s, f"neither old nor new present for {what}"
        return s
    return s.replace(old, new)

# ================= A. Animated category removal =================

# ---- A1. ChartToolbar.tsx ----
p = "client/src/components/terminal/chart/ChartToolbar.tsx"
s = rd(p)
s = rep(s, """import { ANIMATED_BGS, normalizeAnimatedBgId } from "@/lib/animated-backgrounds";
import { AnimatedBgThumb } from "@/components/terminal/chart/AnimatedBg";
""", "", "toolbar imports")
s = rep(s, "  const [animIntensityDraft, setAnimIntensityDraft] = useState<number | null>(null);\n", "", "intensity draft state")
s = rep(s, """    try { return normalizeAnimatedBgId(String(JSON.parse(localStorage.getItem("it_chart_settings") || "{}").bgImage ?? "")); }
    catch { return ""; }""",
"""    // P133 — the retired anim: canvas library maps onto Rain so a saved
    // preference can never point at a removed scene (no blank background)
    try { const id = String(JSON.parse(localStorage.getItem("it_chart_settings") || "{}").bgImage ?? ""); return id.startsWith("anim:") ? "video:rain" : id; }
    catch { return ""; }""", "readBgImage remap")
s = rep(s, """  // P125 — animated-scene intensity (0..1, DEFAULT 100%): a dedicated control
  // so the vivid scenes never inherit bgOpacity's 0.45 dim; rides the same
  // settings blob (localStorage + cloud) as every other chart setting
  const readAnimIntensity = (): number => {
    try {
      const v = JSON.parse(localStorage.getItem("it_chart_settings") || "{}").animIntensity;
      return typeof v === "number" ? Math.min(1, Math.max(0, v)) : 1;
    } catch { return 1; }
  };
  const applyAnimIntensity = (v: number) => {
    let prev: Partial<ChartSettings> = {};
    try { prev = JSON.parse(localStorage.getItem("it_chart_settings") || "{}") as Partial<ChartSettings>; } catch { /* fresh blob */ }
    const next = { ...prev, animIntensity: Math.min(1, Math.max(0, v)) } as ChartSettings;
    applyChartSettings(user?.uid, next); // cloud-save included, live layer update included
  };

""", "", "intensity fns")
if 'P124 — the ORIGINAL animated scene library' in s:
    i = s.index('              {/* P124 — the ORIGINAL animated scene library')
    j = s.index('              {/* P84 — VIP custom image')
    s = s[:i] + s[j:]
assert "ANIMATED_BGS" not in s and "AnimatedBgThumb" not in s and "animIntensity" not in s and "Animated" not in s.replace("animation", "")
wr(p, s)

# ---- A2. PriceChart.tsx ----
p = "client/src/components/terminal/PriceChart.tsx"
s = rd(p)
s = rep(s, """import { AnimatedBg } from "@/components/terminal/chart/AnimatedBg";
import { normalizeAnimatedBgId } from "@/lib/animated-backgrounds";
""", "", "chart imports")
s = rep(s, """  // P125 — the 10 vivid scenes pass through; RETIRED anim ids (the P124
  // library was replaced) map onto Cosmic Nebula so no saved preference can
  // ever reference a missing scene
  if (id.startsWith("anim:")) return normalizeAnimatedBgId(id);""",
"""  // P133 — the anim: canvas library (P124 15 + P125 10 scenes) is REMOVED
  // at the owner's direction: any stale saved anim id remaps onto Rain so
  // no preference can reference a missing scene (never a blank layer)
  if (id.startsWith("anim:")) return "video:rain";""", "normalizeChartBg anim branch")
s = rep(s, """          // P125 — the 10 vivid canvas scenes ("anim:*"): one lightweight
          // canvas behind the panes, zero network cost (pure code art), only
          // the SELECTED scene runs. Intensity is a DEDICATED user setting
          // (animIntensity, DEFAULT 100%) — bgOpacity keeps governing the
          // video/image picks only, so scenes never inherit its 0.45 dim.
          if (bg.startsWith("anim:")) {
            const intensity = Math.min(1, Math.max(0, mergedSettings.animIntensity ?? 1));
            return <AnimatedBg id={bg} intensity={intensity} />;
          }
""", "", "chart anim render branch")
assert "AnimatedBg" not in s and "normalizeAnimatedBgId" not in s and "animIntensity" not in s
wr(p, s)

# ---- A3. dialogs.tsx (ChartSettings) ----
p = "client/src/components/terminal/chart/dialogs.tsx"
s = rd(p)
s = rep(s, """  // P125 — animated-scene intensity (0..1); undefined = the 100% default.
  // DEDICATED to "anim:*" scenes (bgOpacity keeps governing videos/images):
  // the vivid scenes must never ship dimmed by the old 0.45 transparency.
  animIntensity?: number;
""", "", "settings type field")
s = rep(s, "  animIntensity: 1, // P125 — scenes render at 100% by default\n", "", "settings default")
wr(p, s)

# ---- A4. delete the library + renderer ----
for f in ["client/src/lib/animated-backgrounds.ts", "client/src/components/terminal/chart/AnimatedBg.tsx"]:
    if os.path.exists(BASE + f):
        os.remove(BASE + f)
        print(f"DEL {f}")

# ================= B. Music player: stutter + self-stop fix =================

p = "client/src/components/music/MusicPlayer.tsx"
s = rd(p)
# B1 — Track.altUrls
s = rep(s, """  /** SoundCloud media transcodings URL from the search row — resolved
   *  server-side at play time (the track endpoint is datacenter-blocked) */
  hint?: string;""",
"""  /** SoundCloud media transcodings URL from the search row — resolved
   *  server-side at play time (the track endpoint is datacenter-blocked) */
  hint?: string;
  /** P133 — the SAME track's stream URL on the other Audius discovery
   *  hosts: recovery rotates hosts instead of re-requesting a stuck node */
  altUrls?: string[];""", "Track.altUrls")
# B2 — audiusSearch: winner host → altUrls (race strings preserved for pins)
s = rep(s, """  return new Promise<Track[]>((resolve) => {
    let pending = jobs.length;
    let done = false;
    if (!pending) { resolve([]); return; }
    for (const job of jobs) {
      job.then(
        (list) => { if (!done && list.length) { done = true; resolve(list); } else if (--pending === 0 && !done) resolve([]); },
        () => { if (--pending === 0 && !done) resolve([]); },
      );
    }
  });""",
"""  // P133 — the winning job's host index rides along so every row also
  // carries the SAME track's stream URL on the other discovery hosts
  // (recovery rotates hosts instead of re-requesting a stuck node)
  const jobsWithHost = jobs.map((job, hi) => job.then((list) => ({ hi, list })));
  return new Promise<Track[]>((resolve) => {
    let pending = jobs.length;
    let done = false;
    if (!pending) { resolve([]); return; }
    for (const job of jobsWithHost) {
      job.then(
        ({ hi, list }) => {
          if (!done && list.length) {
            done = true;
            resolve(list.map((t) => ({
              ...t,
              altUrls: hosts.filter((h) => h !== hosts[hi]).map((h) => `${h}/v1/tracks/${t.id.slice(2)}/stream?app_name=InspireTrade`),
            })));
          } else if (--pending === 0 && !done) resolve([]);
        },
        () => { if (--pending === 0 && !done) resolve([]); },
      );
    }
  });""", "audiusSearch altUrls")
# B3 — fetchTrackBlob replaces the fire-and-forget warm
s = rep(s, """function warmBlobCache(key: string, url: string): void {
  if (cacheGet(key) || url.includes(".m3u8")) return;
  void fetch(url, { mode: "cors" })
    .then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.blob(); })
    .then((b) => cachePut(key, URL.createObjectURL(b)))
    .catch(() => { /* CORS or size — replays just stay on the network URL */ });
}""",
"""/** P133 — full-track blob fetch. The old 15s-delayed warm let slow sources
 *  stutter for the whole first play; the fetch now starts IMMEDIATELY and its
 *  result hot-swaps playback to memory once the source struggles (see
 *  playIndex). Returns the object URL, or null on failure. */
function fetchTrackBlob(key: string, url: string): Promise<string | null> {
  const hit = cacheGet(key);
  if (hit) return Promise.resolve(hit);
  if (url.includes(".m3u8")) return Promise.resolve(null);
  return fetch(url, { mode: "cors" })
    .then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.blob(); })
    .then((b) => { const o = URL.createObjectURL(b); cachePut(key, o); return o; })
    .catch(() => null); // CORS or size — playback stays on the network URL
}""", "fetchTrackBlob")
# B4 — stallSeenRef declaration
s = rep(s, """  /** last seek timestamp — a seek causes legitimate buffering, never rescue */
  const lastSeekAtRef = useRef(0);""",
"""  /** last seek timestamp — a seek causes legitimate buffering, never rescue */
  const lastSeekAtRef = useRef(0);
  /** P133 — this episode rebuffered at least once after real playback */
  const stallSeenRef = useRef(false);""", "stallSeenRef")
# B5 — episode reset in playIndex
s = rep(s, """    progressSeenRef.current = false;
    nudgedRef.current = false;
    stallTicksRef.current = 0;""",
"""    progressSeenRef.current = false;
    nudgedRef.current = false;
    stallTicksRef.current = 0;
    stallSeenRef.current = false;""", "episode reset")
# B6 — onWait marks a real rebuffer
s = rep(s, """    const onWait = () => {
      setLoading(true);
      loadingRef.current = true;
      if (!loadStartRef.current) loadStartRef.current = Date.now();
    };""",
"""    const onWait = () => {
      setLoading(true);
      loadingRef.current = true;
      if (!loadStartRef.current) loadStartRef.current = Date.now();
      if (progressSeenRef.current) stallSeenRef.current = true; // P133 — real rebuffer
    };""", "onWait stall mark")
# B7 — direct-URL branch: immediate blob fetch + seamless swap (replaces the 15s warm)
s = rep(s, """      playUrl(t.url); // first play streams exactly as before…
      // P122 — the background warm used to start INSTANTLY, competing with
      // the actual playback for bandwidth (the "keeps stopping" stutter):
      // give the player ~15s to fill its buffer before pre-warming replays
      if (warmTimerRef.current) clearTimeout(warmTimerRef.current);
      warmTimerRef.current = setTimeout(() => warmBlobCache(t.id, t.url), 15000);""",
"""      playUrl(t.url); // first play streams exactly as before…
      // P133 — progressive safety net: the FULL track downloads to the blob
      // cache immediately. When the download completes while this track is
      // still on its NETWORK source and the stream has struggled (a real
      // rebuffer) or the buffered headroom is thin, playback hot-swaps to
      // the blob at the current position — the rest of the song plays from
      // memory with ZERO network stalls ("to'xtab-to'xtab" fixed at the
      // source, without degrading a healthy fast stream).
      const episodeIdx = i;
      void fetchTrackBlob(t.id, t.url).then((blobUrl) => {
        if (!blobUrl || idxRef.current !== episodeIdx) return; // user moved on
        const el2 = audioRef.current;
        if (!el2 || activeAudioSrc !== t.url) return; // already swapped / recovered / another track
        let ahead = 0;
        try { const b = el2.buffered; if (b.length) ahead = b.end(b.length - 1) - el2.currentTime; } catch { /* ignore */ }
        if (!stallSeenRef.current && ahead >= 90) return; // healthy fast stream — no swap
        const pos = el2.currentTime;
        const wasPlaying = !el2.paused;
        resumeAtRef.current = pos > 1 ? pos : null; // onCan restores the position
        activeAudioSrc = blobUrl;
        el2.src = blobUrl;
        try { el2.load(); } catch { /* ignore */ }
        if (wasPlaying) setTimeout(() => { el2.play().catch(() => { setPlaying(false); setLoading(false); }); }, 100);
        diag("swap", { kind: "blob" }, true);
      });""", "direct branch swap")
# B8 — hardRecover: blob-first + host rotation
s = rep(s, """        if (t.hint && !t.url) {
          void resolveYtStream(t.id, t.hint).then((url) => {
            if (idxRef.current !== myIdx) return;
            playUrl(url || el.currentSrc || el.src);
          });
        } else {
          try { el.load(); } catch { /* ignore */ }
          setTimeout(() => { el.play().catch(() => { setPlaying(false); setLoading(false); }); }, 250);
        }""",
"""        if (t.hint && !t.url) {
          void resolveYtStream(t.id, t.hint).then((url) => {
            if (idxRef.current !== myIdx) return;
            playUrl(url || el.currentSrc || el.src);
          });
        } else {
          // P133 — recovery upgrades: (1) a completed blob plays the rest of
          // the song from memory instantly; (2) a direct Audius track rotates
          // to the NEXT discovery host for the same track id — a stuck/slow
          // node is bypassed instead of re-requesting the same failing URL.
          const cached = cacheGet(t.id);
          if (cached) {
            activeAudioSrc = cached;
            el.src = cached;
          } else {
            const alts = t.altUrls ?? [];
            const u = alts.length ? alts[(recoverRef.current - 1) % alts.length] : "";
            if (u) {
              activeAudioSrc = u;
              el.src = u;
            } else {
              try { el.load(); } catch { /* ignore */ }
            }
          }
          setTimeout(() => { el.play().catch(() => { setPlaying(false); setLoading(false); }); }, 250);
        }""", "hardRecover upgrades")
# B9 — longer same-track ladder (fewer self-stops)
s = rep(s, "if (recoverRef.current < 2) { hardRecover(); return; }",
          "if (recoverRef.current < 3) { hardRecover(); return; }", "ladder depth")
# B10 — warmTimerRef is gone
s = rep(s, "  const warmTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);\n", "", "warmTimer decl")
s = rep(s, """      clearInterval(watchdog);
      if (warmTimerRef.current) clearTimeout(warmTimerRef.current);
""", "      clearInterval(watchdog);\n", "cleanup warmTimer")
assert "warmTimerRef" not in s and "warmBlobCache" not in s
wr(p, s)

# ================= C. test pins =================
p = "tests/p122-owner-fixes.test.ts"
s = rd(p)
s = rep(s, 'assert.ok(mp.includes("if (!nudgedRef.current) { nudge(); return; }") && mp.includes("if (recoverRef.current < 2) { hardRecover(); return; }"), "first verdict = soft nudge, then same-track recovery, never a skip");',
          'assert.ok(mp.includes("if (!nudgedRef.current) { nudge(); return; }") && mp.includes("if (recoverRef.current < 3) { hardRecover(); return; }"), "first verdict = soft nudge, then same-track recovery (now x3), never a skip");', "p122 ladder pin")
s = rep(s, 'assert.ok(mp.includes("setTimeout(() => warmBlobCache(t.id, t.url), 15000)"), "the blob warm no longer competes with playback (15s buffer-first)");',
          'assert.ok(mp.includes("void fetchTrackBlob(t.id, t.url)"), "P133 — the full-track blob fetch starts immediately (no 15s stall window)");\\n  assert.ok(mp.includes("if (!stallSeenRef.current && ahead >= 90) return;"), "the blob swap never disturbs a healthy fast stream");', "p122 warm pin")
wr(p, s)

p = "tests/p128-playback-integrity.test.ts"
s = rd(p)
s = rep(s, 'assert.ok(s.includes("if (recoverRef.current < 2) { hardRecover(); return; }"), "verdicts 2-3 = same-track recovery");',
          'assert.ok(s.includes("if (recoverRef.current < 3) { hardRecover(); return; }"), "verdicts 2-4 = same-track recovery");', "p128b ladder pin")
wr(p, s)

# residual audit
import subprocess
out = subprocess.run(["grep", "-rn", "-i", "animated-backgrounds\\|ANIMATED_BGS\\|AnimatedBgThumb\\|normalizeAnimatedBgId\\|animIntensity\\|warmBlobCache",
                      "client/src"], capture_output=True, text=True).stdout.strip()
print("RESIDUAL animated refs:", len([x for x in out.split("\\n") if x]))
for ln in out.split("\\n")[:6]:
    if ln: print("  ", ln[:130])
