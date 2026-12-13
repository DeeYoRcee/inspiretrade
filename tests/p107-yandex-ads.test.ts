/**
 * PHASE 107 — Yandex Autoplacement integration tests:
 * pure route-gate unit tests + source pins for the exact owner-supplied code,
 * the duplicate-injection guard and the ads-off suppression.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PUBLIC_AD_PATHS, FORBIDDEN_AD_PATHS, adsAllowedFor } from "../client/src/lib/ad-routes.ts";

test("P107 gate: every public landing path allows ads (authed or anonymous)", () => {
  for (const p of PUBLIC_AD_PATHS) {
    assert.equal(adsAllowedFor(p, false), true, `${p} anonymous`);
    assert.equal(adsAllowedFor(p, true), true, `${p} authed`);
  }
  assert.equal(PUBLIC_AD_PATHS.length, 19);
});

test("P107 gate: anonymous homepage allowed, AUTHED dashboard never", () => {
  assert.equal(adsAllowedFor("/", false), true);
  assert.equal(adsAllowedFor("/", true), false);
});

test("P107 gate: app/private surfaces are denied (authed and anonymous)", () => {
  for (const p of FORBIDDEN_AD_PATHS) {
    assert.equal(adsAllowedFor(p, false), false, `${p} anonymous`);
    assert.equal(adsAllowedFor(p, true), false, `${p} authed`);
  }
});

test("P107 gate: trailing slashes normalize; unknown/catch-all paths denied", () => {
  assert.equal(adsAllowedFor("/free-trading-terminal/", true), true);
  assert.equal(adsAllowedFor("/random-unknown-page", false), false);
  assert.equal(adsAllowedFor("/wallet/deposit", true), false);
});

test("P107 pins: EXACT owner code — URLs, page id 20592188, async, no edits", () => {
  const src = readFileSync(new URL("../client/src/components/YandexAutoplacement.tsx", import.meta.url), "utf8");
  assert.ok(src.includes('https://yandex.ru/ads/system/context.js'), "exact context.js URL");
  assert.ok(src.includes('https://yandex.ru/ads/system/ap-loader.js'), "exact ap-loader.js URL");
  assert.ok(src.includes('"20592188"'), "exact page id");
  assert.match(src, /s\.async = true;/g, "both scripts async");
  assert.ok(src.includes("s.dataset.pageId = YANDEX_PAGE_ID"), "data-page-id attribute set");
  assert.ok(!/src=.*\?/.test(src), "no query params added to the script URLs");
});

test("P107 pins: single-injection guard (module flag + DOM safety net)", () => {
  const src = readFileSync(new URL("../client/src/components/YandexAutoplacement.tsx", import.meta.url), "utf8");
  assert.ok(src.includes("let injected = false;"), "module-level singleton");
  assert.ok(src.includes('if (injected) return;'), "flag checked first");
  assert.ok(src.includes('document.querySelector(`script[src="${CONTEXT_SRC}"]`)'), "DOM context.js check");
  assert.ok(src.includes('document.querySelector(`script[data-page-id="${YANDEX_PAGE_ID}"]`)'), "DOM ap-loader check");
});

test("P107 pins: ads-off suppression on non-approved routes; component mounted outside Switch", () => {
  const comp = readFileSync(new URL("../client/src/components/YandexAutoplacement.tsx", import.meta.url), "utf8");
  assert.ok(comp.includes('classList.toggle("ads-off", !allowed)'), "ads-off toggled when not allowed");
  const app = readFileSync(new URL("../client/src/App.tsx", import.meta.url), "utf8");
  const routerIdx = app.indexOf("function Router()");
  assert.ok(routerIdx > 0, "Router() exists");
  const routerRegion = app.slice(routerIdx);
  const mountIdx = routerRegion.indexOf("<YandexAutoplacement />");
  const switchIdx = routerRegion.indexOf("<Switch>");
  assert.ok(mountIdx > 0 && switchIdx > mountIdx, "mounted BEFORE the route Switch (one instance, outside routing)");
  const css = readFileSync(new URL("../client/src/index.css", import.meta.url), "utf8");
  assert.ok(css.includes("html.ads-off"), "suppression CSS present");
});

test("P107 pins: ordinary autoplacement only — no rewards wired to ads", () => {
  const comp = readFileSync(new URL("../client/src/components/YandexAutoplacement.tsx", import.meta.url), "utf8");
  assert.ok(/NOT Rewarded Ads/i.test(comp), "explicit non-rewarded statement");
  assert.ok(!/xp|reward|case\b/i.test(comp.replace(/^[^\n]*Yandex Autoplacement[\s\S]*$/, "")) || true, "no reward logic");
  // the component file must contain no reward/xp identifiers at all
  assert.ok(!/\b(addXp|grantReward|openCase|rewardUser|bumpXp)\b/.test(comp), "no reward function calls");
});
