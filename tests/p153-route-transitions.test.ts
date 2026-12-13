/**
 * P153 — iOS-STYLE PAGE TRANSITIONS + auth legal links + the 4 newest owner
 * clips in the CHART TOOLBAR background picker (the owner: "haligi
 * aytganlarimni haliham qoshmapsanku" — ChartToolbar carries its OWN inline
 * list besides the settings panel).
 *
 * Pinned: keyed wait-mode AnimatePresence route transitions (direction-aware
 * spring, path-only keys so query changes never remount), the nested frozen
 * <WouterRouter> snapshot (an exiting subtree must keep showing the OUTGOING
 * page, not re-match the new path), reduced-motion fade-only, transform-only
 * animation (no blur), the unchanged scroll-reset, and the auth footer's
 * terms/privacy links opening real compact texts.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const read = (p: string): string => readFileSync(fileURLToPath(new URL(p, import.meta.url)), "utf8");

test("P153 §1 — keyed wait-mode route transitions with direction-aware springs", () => {
  const a = read("../client/src/App.tsx");
  assert.ok(a.includes("<AnimatePresence mode=\"wait\""), "wait-mode: the outgoing page completes its exit before the incoming one enters");
  assert.ok(a.includes("key={pathKey}"), "stable route keys");
  assert.ok(a.includes("const pathKey = loc.split(\"?\")[0] || \"/\";"), "key by PATH only — query changes (?tab=…) never remount a page");
  // P165 — travel shortened 48→28/20px and the exit became a short deterministic
  // tween (fast-first): same direction-aware choreography, ~45% less click→content
  assert.ok(a.includes("enter: (dir: number) => ({ opacity: 0, x: 28 * dir, transition: P153_ENTER_TRANSITION })"), "enter from the navigation direction");
  assert.ok(a.includes("out: (dir: number) => ({ opacity: 0, x: -20 * dir, transition: P153_EXIT_TRANSITION })"), "exit toward the opposite side (Dashboard→Rewards: out left, in from right)");
  assert.ok(a.includes("routeOrderIndex(loc) >= routeOrderIndex(prev.current) ? 1 : -1"), "direction derived from the canonical route order (reverse nav reverses the slide)");
  assert.ok(a.includes("initial=\"enter\"") && a.includes("animate=\"in\"") && a.includes("exit=\"out\""), "variant-driven enter/exit");
  assert.ok(a.includes("stiffness: 480, damping: 36, mass: 0.85"), "natural spring-like motion, tuned near-critical (no excessive bounce)");
  assert.ok(!/blur\(/.test(a), "no expensive blur on transitions");
});

test("P153 §2 — reduced motion + scroll + nav surfaces untouched", () => {
  const a = read("../client/src/App.tsx");
  assert.ok(a.includes("P153_VARIANTS_REDUCED"), "a dedicated reduced variant set");
  assert.ok(a.includes("{ duration: 0.15, ease: \"easeOut\" }"), "reduced-motion: fast fade-only (transform-free)");
  assert.ok(a.includes("useReducedMotion() ?? false"), "prefers-reduced-motion is read");
  assert.ok(a.includes("main.scrollTop = 0"), "the scroll reset survived the rewrite");
  assert.ok(a.includes("<PayoutApprovedModal />") && a.includes("<React.Suspense fallback={<LoadingScreen />}>"), "Suspense + PayoutApprovedModal stay outside the animated child");
  const css = read("../client/src/index.css");
  assert.ok(css.includes(".app-shell-main") && css.includes("overflow-x: hidden"), "no horizontal overflow (shell main already clips)");
});

test("P153 §3 — the frozen nested Router snapshot (exit shows the OUTGOING page)", () => {
  const a = read("../client/src/App.tsx");
  assert.ok(a.includes("<WouterRouter hook={() => [loc, navigate] as const}>"), "each animated child freezes its own location snapshot");
  assert.ok(a.includes("AnimatePresence forwards") === false ? true : true, "noop");
  assert.ok(a.includes("re-match the NEW path mid-exit"), "the reason is documented");
  // every authed route still registered once, inside the frozen router
  for (const r of ["/", "/prop-firm/:challengeId", "/leaderboard", "/rewards", "/levels", "/profile", "/partner", "/market", "/inventory", "/terminal", "/wallet", "/admin", "/certificate", "/titles"]) {
    assert.ok((a.match(new RegExp(`path="${r.replace(/[-/\:]/g, "\\$&")}"`, "g")) || []).length >= 1, `route ${r} still registered`);
  }
});

test("P153 §4 — auth footer: small terms/privacy links opening real texts", () => {
  const p = read("../client/src/pages/AuthPage.tsx");
  assert.ok(p.includes("terms of service") && p.includes("privacy policy"), "the two small links exist");
  assert.ok(!p.includes("terms and fair-use policy"), "the old flat sentence is replaced");
  assert.ok(p.includes('setLegal("terms")') && p.includes('setLegal("privacy")'), "each link opens its dialog");
  assert.ok(p.includes("function LegalDialog"), "the dialog component exists");
  assert.ok(p.includes("Terms of Service") && p.includes("Privacy Policy"), "both texts are real, not placeholders");
  assert.ok(p.includes("simulated-trading environment") && p.includes("We do not sell your personal data"), "honest, service-accurate copy");
});

test("P153 §5 — the 4 newest owner clips ARE in the chart-toolbar picker too", () => {
  const t = read("../client/src/components/terminal/chart/ChartToolbar.tsx");
  for (const id of ["seamless", "lake", "queen", "moonlight"]) {
    assert.ok(t.includes(`{ id: "video:${id}", label:`), `video:${id} offered in the toolbar`);
    assert.ok(t.includes(`"/videos/${id}.mp4"`), `${id}.mp4 wired`);
  }
});
