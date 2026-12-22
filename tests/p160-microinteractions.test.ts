/**
 * P160 — premium microinteraction system. Pins the shared motion design
 * system and each implemented interaction site. Excluded interactions are
 * pinned as EXCLUDED (with the reason) so they cannot regress silently.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const read = (p: string): string => readFileSync(fileURLToPath(new URL(p, import.meta.url)), "utf8");

test("P160 §1 — one animation system: framer-motion tokens, no new dependency", () => {
  const pkg = read("../package.json");
  assert.ok(pkg.includes('"framer-motion": "^11'), "the existing framer-motion is the single animation library");
  assert.ok(!/react-spring|@react-spring|gsap|motion\/react/.test(pkg), "no second animation library was added");
  const m = read("../client/src/lib/motion.ts");
  for (const token of ["MOTION_DUR", "MOTION_EASE", "MOTION_SPRING", "useFinePointer", "spotlightHandlers"]) {
    assert.ok(m.includes(token), `the shared token ${token} exists`);
  }
  assert.ok(m.includes("(hover: hover) and (pointer: fine)"), "mouse-dependent effects are gated to real pointers");
  const pr = read("../client/src/components/ui/motion-primitives.tsx");
  assert.ok(pr.includes("useReducedMotion"), "primitives respect reduced motion");
});

test("P160 §2 — button press + tab indicator + counters + spotlight + magnetic", () => {
  const btn = read("../client/src/components/ui/button.tsx");
  assert.ok(btn.includes("active:scale-[0.97]"), "#1 tactile press on EVERY button (disabled keeps pointer-events-none)");
  const tabs = read("../client/src/components/ui/tabs.tsx");
  assert.ok(tabs.includes("MutationObserver") && tabs.includes('data-state="active"'), "#2 the indicator follows Radix's own active state");
  assert.ok(tabs.includes("MOTION_SPRING") && !tabs.includes("data-[state=active]:bg-background"), "#2 the sliding pill replaced the teleporting background");
  const stats = read("../client/src/components/dashboard/StatsCards.tsx");
  assert.ok(stats.includes("<AnimatedNumber"), "#3 the dashboard counters tween instead of snapping");
  assert.ok(stats.includes("SPOTLIGHT_CLASS") && stats.includes("spotlightHandlers()"), "#6 cursor spotlight on the stat cards");
  assert.ok(stats.includes("useFinePointer()"), "#6 spotlight is desktop-only");
  const auth = read("../client/src/pages/AuthPage.tsx");
  assert.ok(auth.includes("<MagneticButton"), "#5 the landing CTA is magnetic");
});

test("P160 §3 — state-morph buttons ride REAL mutation results; undo restores journal rows", () => {
  const rw = read("../client/src/pages/RewardsPage.tsx");
  assert.ok(rw.includes('state={claimMutation.isPending ? "loading"'), "#8 claim button morphs from the real mutation state");
  const pp = read("../client/src/components/prop/PropPurchaseDialog.tsx");
  assert.ok(pp.includes('orderMutation.isSuccess ? "success" : orderMutation.isError ? "error"'), "#8 success/error come from the server result — never faked");
  const pr = read("../client/src/components/ui/motion-primitives.tsx");
  assert.ok(pr.includes("never fakes success") || pr.includes("never fakes"), "#8 the primitive documents the honesty contract");
  const tt = read("../client/src/components/trades/TradeTable.tsx");
  assert.ok(tt.includes("trades/${user?.uid}/${trade.id}") && tt.includes('t("undo")'), "#13 delete offers an animated undo that rewrites the RTDB record");
  assert.ok(tt.includes("setQueryData(key, prev)"), "#13 a failed delete rolls the optimistic removal back");
  const lang = read("../client/src/lib/language-context.tsx");
  assert.ok((lang.match(/tradeDeletedTitle:/g) || []).length === 4, "the undo toast is translated in all four languages");
});

test("P160 §4 — expanding cards + icon morphs + animated sorting; #9 and #11 handled honestly", () => {
  const pf = read("../client/src/pages/PropFirmPage.tsx");
  assert.ok(pf.includes("<Expandable open={rulesOpen}") && pf.includes("<MorphChevron"), "#4 challenge cards expand their rules in place; #7 the chevron morphs");
  const lb = read("../client/src/components/leaderboard/LeaderboardPanel.tsx");
  assert.ok(lb.includes("motion.tr") && lb.includes('key={r.name ?? `#${r.rank}`}'), "#10 rows glide to their new rank on stable keys");
  const bell = read("../client/src/components/layout/NotificationBell.tsx");
  assert.ok(bell.includes('key={unread > 0 ? "ring" : "bell"}'), "#7 the bell morphs between idle and has-unread");
  const app = read("../client/src/App.tsx");
  assert.ok(app.includes("P153_VARIANTS") && app.includes("custom={dirRef.current}"), "#9 directional slide already exists (P153) — coordinated, not duplicated");
  // #11 drag-and-drop: intentionally EXCLUDED this phase (the multi-list
  // RTDB watchlist reorder would change persisted user data shape; the spec
  // forbids unnecessary DnD in the trading terminal). Nothing half-wired:
  assert.ok(!existsSync("../client/src/hooks/use-dnd.ts"), "no experimental drag-and-drop module was left in the tree");
});
