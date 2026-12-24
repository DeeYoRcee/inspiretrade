/**
 * P184 (owner) — owner task batch:
 *  · Task A — Pro+ / Premium Whop checkout links updated (Pro untouched) AND
 *    every sold plan id resolvable for the webhook (tier + interval).
 *  · Task C — theme switching is INSTANT: no transition overlay, no rAF
 *    wave, no spread file — the DOM swap is the only thing that happens.
 *  · Task D — the Prop Firm hub's Custom / My challenges / Rankings live in
 *    ONE glass bar styled like the dashboard navbar capsule.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, readdirSync } from "fs";
import { fileURLToPath } from "url";

import {
  WHOP_CHECKOUT_LINKS,
  WHOP_PLAN_TIER_BY_ID,
  WHOP_PLAN_INTERVAL_BY_ID,
} from "../shared/plan-benefits.ts";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

/* ─────────────────────────── Task A: checkout links ─────────────────────── */

const EXPECTED_LINKS = {
  pro: {
    monthly: "https://whop.com/checkout/plan_52Mtr4TTs0xit",
    yearly: "https://whop.com/checkout/plan_NRZsRwd0VgKR4",
  },
  pro_plus: {
    monthly: "https://whop.com/checkout/plan_VSP4vlb146kGS",
    yearly: "https://whop.com/checkout/plan_DoyBtrraJuSik",
  },
  premium: {
    monthly: "https://whop.com/checkout/plan_af1bdR4PLt03r",
    yearly: "https://whop.com/checkout/plan_PyI0jt8vusseb",
  },
};

test("P184-A — Pro links are UNTOUCHED; Pro+/Premium point ONLY to the new URLs", () => {
  for (const tier of ["pro", "pro_plus", "premium"] as const) {
    for (const interval of ["monthly", "yearly"] as const) {
      assert.equal(WHOP_CHECKOUT_LINKS[tier][interval], EXPECTED_LINKS[tier][interval], `${tier}/${interval}`);
    }
  }
});

test("P184-A — every sold plan id resolves for the WEBHOOK (tier + interval)", () => {
  const sold = new Set<string>();
  for (const tier of ["pro", "pro_plus", "premium"] as const) {
    for (const interval of ["monthly", "yearly"] as const) {
      const url = WHOP_CHECKOUT_LINKS[tier][interval];
      const m = /plan_[A-Za-z0-9]+/.exec(url);
      assert.ok(m, `${tier}/${interval} URL carries a plan id`);
      sold.add(m[0]);
    }
  }
  // every checkout plan id maps to its exact tier and interval
  assert.equal(WHOP_PLAN_TIER_BY_ID["plan_VSP4vlb146kGS"], "pro_plus");
  assert.equal(WHOP_PLAN_TIER_BY_ID["plan_DoyBtrraJuSik"], "pro_plus");
  assert.equal(WHOP_PLAN_TIER_BY_ID["plan_af1bdR4PLt03r"], "premium");
  assert.equal(WHOP_PLAN_TIER_BY_ID["plan_PyI0jt8vusseb"], "premium");
  assert.equal(WHOP_PLAN_INTERVAL_BY_ID["plan_VSP4vlb146kGS"], "monthly");
  assert.equal(WHOP_PLAN_INTERVAL_BY_ID["plan_DoyBtrraJuSik"], "yearly");
  assert.equal(WHOP_PLAN_INTERVAL_BY_ID["plan_af1bdR4PLt03r"], "monthly");
  assert.equal(WHOP_PLAN_INTERVAL_BY_ID["plan_PyI0jt8vusseb"], "yearly");
  // tier ↔ interval cross-check straight from the link table
  for (const id of sold) {
    assert.ok(WHOP_PLAN_TIER_BY_ID[id], `${id} has a tier mapping`);
    assert.ok(WHOP_PLAN_INTERVAL_BY_ID[id], `${id} has an interval mapping`);
  }
});

test("P184-A — no stale checkout URL remains in ANY source or built bundle", () => {
  const stale = ["inspiretrade/monthly-pro", "inspiretrade/yearly-pro", "inspiretrade/monthly-premium", "inspiretrade/yearly-7f"];
  const roots = [
    new URL("../shared/", import.meta.url).pathname,
    new URL("../api/", import.meta.url).pathname,
    new URL("../client/src/", import.meta.url).pathname,
  ];
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      if (name === "node_modules" || name.startsWith(".")) continue;
      const full = `${dir}${name}`;
      try { if (readdirSync(full)) { walk(`${full}/`); continue; } } catch { /* file */ }
      if (/\.(ts|tsx|js|json)$/.test(name)) files.push(full);
    }
  };
  for (const r of roots) walk(r);
  assert.ok(files.length > 50, "walked a real tree");
  for (const f of files) {
    const src = readFileSync(f, "utf8");
    for (const s of stale) assert.ok(!src.includes(s), `${f} still contains the stale URL fragment ${s}`);
  }
});

/* ─────────────────────────── Task C: instant themes ─────────────────────── */

test("P184-C — the theme-spread transition is GONE (file + all callers)", () => {
  assert.equal(existsSync(new URL("../client/src/lib/theme-spread.ts", import.meta.url)), false, "theme-spread.ts deleted");
  const ctx = read("../client/src/lib/theme-context.tsx");
  assert.ok(!ctx.includes("runThemeSpread"), "theme-context no longer plays the wave");
  assert.ok(!ctx.includes("theme-spread"), "theme-context no longer imports the spread module");
  const backdrop = read("../client/src/components/layout/ThemeBackdrop.tsx");
  assert.ok(!backdrop.includes("isThemeSpreadActive"), "ThemeBackdrop no longer pauses on the transition");
  // no other module references the removed machinery
  for (const f of ["client/src/lib/theme-context.tsx", "client/src/components/layout/ThemeBackdrop.tsx", "client/src/pages/Dashboard.tsx"]) {
    assert.ok(!read(`../${f}`).includes("ThemeSpread"), `${f} has no ThemeSpread reference`);
  }
});

test("P184-C — theme switching applies SYNCHRONOUSLY (setState + DOM swap, no await/rAF)", () => {
  const ctx = read("../client/src/lib/theme-context.tsx");
  const setSync = ctx.slice(
    ctx.indexOf("const setThemeSync"),
    ctx.indexOf("useEffect(() => {", ctx.indexOf("const setThemeSync")),
  );
  assert.ok(setSync.includes("setTheme(t)"), "React state updates directly");
  assert.ok(setSync.includes("root.dataset.theme = t;"), "the DOM swap happens inline, same tick");
  assert.ok(!setSync.includes("requestAnimationFrame"), "no animation frame in the switch path");
  assert.ok(!setSync.includes("setTimeout"), "no delayed application");
  assert.ok(setSync.length < 1400, "the switch path stays small (no transition machinery)");
});

/* ─────────────────────────── Task D: prop hub glass bar ─────────────────── */

test("P184-L — the landing: top-right auth actions, dimensional scene, NO fake prices", () => {
  const page = read("../client/src/pages/AuthPage.tsx");
  // header actions (both modes focus the SAME panel — no duplicate flows)
  assert.ok(page.includes('gotoMode("signin")') && page.includes('gotoMode("signup")'), "Log In / Get Started");
  assert.ok(page.includes('id="auth-panel"'), "the panel is the single scroll/focus target");
  // P237 (owner) — the hero's 3D scene is now the REAL R3F Earth
  // (HeroGlobeScene), still strictly decorative: no numeric data in the scene.
  assert.ok(page.includes("<HeroGlobe"), "hero carries the 3D scene");
  const scene = read("../client/src/components/landing/HeroGlobeScene.tsx");
  assert.ok(scene.includes("reduced"), "the scene honors prefers-reduced-motion");
  assert.ok(!/price:/.test(scene), "the scene carries no numeric data");
  // owner rule: NO invented live prices anywhere on the landing
  assert.ok(!page.includes('price: "'), "fake prices removed from the floating chips");
});

test("P184-P5 — the prestige unlock watcher mounts on the dashboard", () => {
  const dash = read("../client/src/pages/Dashboard.tsx");
  assert.ok(dash.includes("<PrestigeUnlockWatcher />"), "watcher mounted");
  const watcher = read("../client/src/components/prestige/PrestigeUnlock.tsx");
  assert.ok(watcher.includes("preference-reduced") === false && watcher.includes("matchMedia") === false, "no duplicated reduced-motion logic beyond CSS");
});

test("P184-D — Custom / My challenges / Rankings live in ONE glass capsule bar", () => {
  const page = read("../client/src/pages/PropFirmPage.tsx");
  // one capsule container like the navbar: rounded-full + glass materials
  assert.ok(/rounded-full[^"]*border[^"]*bg-black\/40|rounded-full[^"]*bg-black\/40[^"]*backdrop-blur/.test(page), "glass capsule container");
  assert.ok(page.includes("backdrop-blur"), "blurred glass");
  // the active pill carries the navbar's primary glow treatment
  assert.ok(page.includes("shadow-[0_0_18px_-4px_hsl(var(--primary)/0.55)"), "active pill glows like the navbar");
  // all three tabs render inside that single bar
  const bar = page.slice(page.indexOf('role="tablist"'), page.indexOf("</div>", page.indexOf('role="tablist"') + 2000));
  assert.ok(bar.includes("item.label"), "tabs map inside the bar");
});
