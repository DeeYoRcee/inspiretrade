/**
 * P121 — ELITE TRADER AWARDS + PREMIUM FRAME/TITLE DESIGN + DRAWING TOOLS
 * PERSISTENCE FIX (+ the owner's two UI tweaks: the LevelsPage road-ahead
 * rows removed, the dashboard leaderboard top-3 + scrollable 4-10).
 *
 * Runtime tests drive the PURE shared catalog (frames) and the pure
 * drawing-defaults logic; client components/pages are pinned by source
 * (the established repo pattern — aliases are not resolvable under
 * `node --test`).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p: string): string => readFileSync(new URL(p, import.meta.url), "utf8");

// ---------------------------------------------------------------- frames ---
test("P121.1 — the three award frames are registered in the catalog", async () => {
  const { FRAMES, getFrame } = await import("../shared/frames.ts");
  for (const id of ["trader-week", "trader-month", "trader-year"]) {
    const def = getFrame(id);
    assert.ok(def, `${id} registered`);
    assert.equal(def!.award, true, `${id} is flagged as a special award`);
    assert.ok(!def!.exclusive && !def!.vipOnly && !def!.minLevel, `${id} is visible to everyone and NEVER auto-unlocked`);
    assert.ok(def!.ring.startsWith("conic-gradient"), `${id} renders a real layered metal ring`);
    assert.ok(def!.labelText && def!.labelBorder, `${id} carries a nameplate identity`);
  }
  assert.equal(getFrame("trader-week")!.name, "Trader of the Week");
  assert.equal(getFrame("trader-month")!.name, "Trader of the Month");
  assert.equal(getFrame("trader-year")!.name, "Trader of the Year");
});

test("P121.1 — three ORIGINAL identities: unique rings, prestige layering on month/year", async () => {
  const { FRAMES } = await import("../shared/frames.ts");
  const rings = FRAMES.map((f) => f.ring);
  assert.equal(new Set(rings).size, rings.length, "no recolored duplicates — every frame has its own gradient");
  assert.ok(!getFrameInner("trader-week"), "week stays restrained (single band)");
  assert.ok(getFrameInner("trader-month"), "month layers an inner metal ring");
  assert.ok(getFrameInner("trader-year"), "year layers the platinum-gold inner ring");
  function getFrameInner(id: string): string | undefined {
    return FRAMES.find((f) => f.id === id)?.innerRing;
  }
});

test("P121.1 — the renderer + both galleries surface the award frames", () => {
  const renderer = read("../client/src/components/profile/ProfileFrame.tsx");
  assert.ok(renderer.includes("def.innerRing"), "ProfileFrame renders the layered inner ring");
  const page = read("../client/src/pages/FramesPage.tsx");
  const section = read("../client/src/components/profile/FramesSection.tsx");
  for (const [name, src] of [["FramesPage", page], ["FramesSection", section]] as const) {
    assert.ok(src.includes("f.award || !f.exclusive || isSuperAdmin"), `${name} shows award frames in the catalog`);
    assert.ok(src.includes("getFrame(previewFrame)?.award"), `${name} hides the equip button for award previews`);
    assert.ok(src.includes("frameAwardNote"), `${name} explains the award state`);
  }
  const server = read("../api/_src/admin/frame.ts");
  assert.ok(server.includes("def.award") && server.includes("AWARD_NOT_GRANTED"), "frame-equip refuses non-granted awards server-side");
  assert.ok(server.includes("awards/${user.uid}/${def.id}"), "the grant lives in RTDB awards/<uid>/<frameId> (owner-written)");
});

test("P121.1 — existing frames stay intact (catalog history preserved)", async () => {
  const { FRAMES } = await import("../shared/frames.ts");
  const ids = FRAMES.map((f) => f.id);
  assert.deepEqual(
    ids.slice(0, 7),
    ["rookie", "contender", "apex", "expert", "pro", "vip", "ceo"],
    "the original seven keep their order and ids",
  );
});

// ---------------------------------------------------------------- titles ---
test("P121.2 — the three award titles are registered and pair-matched", () => {
  const src = read("../client/src/pages/TitlesPage.tsx");
  for (const id of ["award-week", "award-month", "award-year"]) {
    assert.ok(src.includes(`id: "${id}"`), `${id} registered`);
  }
  assert.ok(src.includes('label: "Trader of the Week"'), "weekly title present");
  assert.ok(src.includes('label: "Trader of the Month"'), "monthly title present");
  assert.ok(src.includes('label: "Trader of the Year"'), "yearly title present");
  // frame ↔ title identity matching (same award family)
  assert.ok(src.includes("trader-week / trader-month / trader-year"), "the title defs document their frame pairs");
  const frames = read("../shared/frames.ts");
  assert.ok(frames.includes('id: "trader-week"') && src.includes('id: "award-week"'), "week pair");
  assert.ok(frames.includes('id: "trader-month"') && src.includes('id: "award-month"'), "month pair");
  assert.ok(frames.includes('id: "trader-year"') && src.includes('id: "award-year"'), "year pair");
});

test("P121.2 — award titles render, grant via the owner channel, never auto-assign", () => {
  const src = read("../client/src/pages/TitlesPage.tsx");
  assert.ok(src.includes("profile.titles?.[at.id] && !hidden[at.id]"), "titlesForProfile grants ONLY via the owner-written profile.titles map");
  assert.ok(src.includes("...AWARD_TITLE_DEFS].map"), "the All-titles list renders the award rows");
  assert.ok(src.includes('text-amber-300">Award</Badge>'), "un-granted award rows carry the Award badge");
  assert.ok(src.includes("award: true"), "the defs flag award:true (nothing earns them by level/time)");
  // existing titles untouched
  assert.ok(src.includes('id: "vip"') && src.includes('id: "collector"'), "vip/collector stay");
  assert.ok(src.includes("LEVEL_TITLE_DEFS].map") || src.includes("...LEVEL_TITLE_DEFS"), "level titles stay in the list");
});

// ------------------------------------------------- drawing tools persistence ---
test("P121.3 — pure defaults logic: sanitize + extract survive round-trips", async () => {
  const { sanitizeDefaultsMap, newDefaultFromStyle, styleForTool } = await import("../client/src/lib/drawing-defaults.ts");
  const style = { color: "#ff0000", width: 2, dash: "solid", extend: "right", junk: "drop-me", opacity: 0.5 } as any;
  const patch = newDefaultFromStyle(style, 25);
  assert.equal(patch.color, "#ff0000");
  assert.equal(patch.width, 2);
  assert.equal(patch.riskPct, 25);
  assert.equal((patch as any).junk, undefined, "unknown fields never persist");
  const clean = sanitizeDefaultsMap({ trendline: patch, bad: { color: 42 }, savedAt: 123 });
  assert.equal(clean.trendline?.color, "#ff0000");
  assert.ok(!("bad" in clean), "junk tool entries are dropped");
  assert.ok(!("savedAt" in clean), "the RTDB savedAt stamp is never read back as a tool");
  const applied = styleForTool(clean, "trendline", undefined as any);
  assert.equal(applied.color, "#ff0000", "styleForTool applies the saved default");
});

test("P121.3 — auto-persist + restore wiring in PriceChart (root-cause fix)", () => {
  const chart = read("../client/src/components/terminal/PriceChart.tsx");
  // ROOT CAUSE 1: style tweaks now update the tool default automatically
  assert.ok(chart.includes("AUTO-PERSIST tool defaults"), "the props-bar onChange writes the tool default");
  assert.ok(chart.includes("newDefaultFromStyle({ ...sel.style, ...stylePatch }, riskPatch ?? sel.riskPct)"), "the merged style is persisted");
  // ROOT CAUSE 2: guests could never save (the old `if (uid)` gate)
  assert.ok(chart.includes("saveDrawingDefaults(uid ?? \"\""), "guests persist via the localStorage-only strategy");
  // ROOT CAUSE 3: stale-closure default resurrection
  assert.ok(chart.includes("toolDefaultMapRef.current"), "the freshest map is used, not a stale closure");
  const persist = read("../client/src/lib/chart-persistence.ts");
  // restore after remount / refresh: LS mirror first paint + RTDB subscription
  assert.ok(persist.includes("localSet(uid, \"defaults\""), "every save mirrors localStorage");
  assert.ok(persist.includes("onValue(\n      dbRef(db, `users/${uid}/drawingDefaults`)".slice(0, 40)) || persist.includes("dbRef(db, `users/${uid}/drawingDefaults`)"), "signed-in users subscribe to their per-user defaults (isolation by path)");
  assert.ok(persist.includes("if (!val || typeof val !== \"object\") return;"), "an empty server snapshot can NEVER wipe the saved defaults");
  assert.ok(persist.includes("setTimeout"), "writes are debounced (one write per pause)");
  assert.ok(persist.includes("drawing defaults save failed — kept in localStorage"), "failed saves do not pretend: the LS mirror survives and the failure is reported");
});

// --------------------------------------------- owner UI tweaks (U1 + U2) ---
test("P121 — LevelsPage hero no longer renders the road-ahead rows", () => {
  const src = read("../client/src/pages/LevelsPage.tsx");
  assert.ok(!src.includes("prestige.pct"), "the 'Professional Trader @ 30 … 20%' strip is gone");
  assert.ok(!src.includes("dashNextMilestone"), "the 'Next: Trading Legend at level 100' line is gone");
  assert.ok(!src.includes("nextRank.name"), "the '→ next rank' line is gone");
  assert.ok(src.includes("levelStyleFor"), "the hero keeps level + rank + XP + per-level bar");
});

test("P121 — dashboard leaderboard: top 3 visible, ranks 4-10 scrollable", () => {
  const src = read("../client/src/components/dashboard/Leaderboard.tsx");
  assert.ok(src.includes("const TOP_N = 10;"), "the list caps at 10");
  assert.ok(src.includes("entries.slice(0, 3).map((entry, i) => renderRow(entry, i))"), "the podium renders first");
  assert.ok(src.includes("entries.slice(3, TOP_N).map((entry, i) => renderRow(entry, i + 3))"), "ranks 4-10 continue in the scroll area");
  assert.ok(src.includes("max-h-[9.75rem] space-y-2 overflow-y-auto"), "the scroll container shows ~3 rows before scrolling (P185 R1: tightened to exactly three rows on every screen)");
  assert.ok(src.includes("MEDAL[i] ||"), "medal styling for the top 3 stays");
});
