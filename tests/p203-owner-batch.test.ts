/**
 * P203 — owner batch: splash hold, premium rows trimmed, terminal knight =
 * dashboard theme, background-picker freeze, built-in cases not tradeable,
 * rankings board cap, md-breakpoint hero + chart garland, strip half-speed,
 * coalesced per-tick chart work, soft close gate.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "fs";
const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

test("P203 §1 — the splash lingers a second longer (2s minimum hold on every entry gate)", () => {
  const app = read("../client/src/App.tsx");
  assert.equal((app.match(/splashHold/g) || []).length >= 3, true, "hold wired into every loading gate");
  assert.equal((app.match(/setTimeout\(\(\) => setSplashHold\(false\), 2000\)/g) || []).length, 3, "2s hold ×3 routes");
  assert.ok(app.includes("if (loading || splashHold) return <LoadingScreen />;"), "splash renders through the hold");
  assert.ok(app.includes('className="fixed inset-0 z-[100] flex items-center justify-center"'), "splash stays the fixed dead-center overlay (P202)");
});

test("P203 §2 — the premium page: Member-since row gone, Renews variant gone", () => {
  const page = read("../client/src/pages/PremiumPage.tsx");
  assert.ok(!page.includes('t("whopMemberSince")'), "member-since row removed");
  assert.ok(!page.includes('t("whopRenews")'), "renews label removed");
  assert.ok(page.includes("{premiumUntil && ("), "the expiry row only renders a real VIP-end date");
  assert.ok(page.includes('t("whopPurchased")') && page.includes('t("whopRemaining")'), "purchased + time-remaining stay");
  assert.ok(!page.includes("const premiumSince ="), "unused date fetch dropped");
});

test("P203 §3 — the terminal Vanquished Knight looks exactly like the dashboard theme", () => {
  const chart = read("../client/src/components/terminal/PriceChart.tsx");
  assert.ok(chart.includes('"video:vanquished-knight": "linear-gradient(180deg, rgba(13,2,8,0.23), rgba(190,24,109,0.11) 45%, rgba(8,1,6,0.26))"'), "the ThemeBackdrop veil (pink/black)");
  assert.ok(chart.includes("opacity: veil ? 0.88 : opacity"), "the theme's 0.88 brightness");
  assert.ok(chart.includes('CHART_BG_VEIL[bg]'), "veil resolved per background");
  const backdrop = read("../client/src/components/layout/ThemeBackdrop.tsx");
  assert.ok(backdrop.includes('"vanquished-knight": { src: "/videos/knight.mp4", opacity: 0.88'), "same clip + brightness as the dashboard theme");
});

test("P203 §4 — the background picker no longer mounts ~20 autoplaying videos", () => {
  const panel = read("../client/src/components/terminal/InstrumentSettingsPanel.tsx");
  assert.ok(!panel.includes("autoPlay loop muted"), "no blanket autoplay in the picker");
  assert.ok(panel.includes('preload="metadata"'), "previews load their first frame only");
  assert.ok(panel.includes("autoPlay={active}"), "only the ACTIVE background plays");
  assert.ok(panel.includes("onPointerEnter"), "hover previews instead");
});

test("P203 §5 — the built-in cases are not tradeable on the marketplace", () => {
  const market = read("../client/src/pages/MarketPage.tsx");
  assert.ok(market.includes('new Set(["inspire", "gold", "trading"])'), "built-in case ids pinned client-side");
  assert.ok(market.includes("ownedCases.filter((c) => !BUILTIN_CASE_IDS.has(c.caseId))"), "not sellable");
  assert.ok(market.includes("caseNotTradeable"), "buy button replaced by an honest unavailable state");
  const buy = read("../api/_src/market/buy.ts");
  const list = read("../api/_src/market/list.ts");
  assert.ok(buy.includes('throw new HttpError(403, "CASE_NOT_TRADEABLE"') && list.includes('throw new HttpError(403, "CASE_NOT_TRADEABLE"'), "server refuses both listing and buying");
  const lang = read("../client/src/lib/language-context.tsx");
  assert.equal((lang.match(/caseNotTradeable:/g) || []).length, 4, "label ×4 locales");
});

test("P203 §6 — the leaderboard board sits centered instead of stretching", () => {
  const page = read("../client/src/pages/PropFirmPage.tsx");
  assert.ok(page.includes("mx-auto w-full max-w-3xl"), "board + note capped at a readable width");
  assert.ok(page.includes("grid-cols-[1.75rem_minmax(0,1fr)_auto_auto]"), "the fixed one-row grid stays (P202)");
  assert.ok(page.includes("compactMoney"), "compact money stays (P202)");
});

test("P203 §7 — the tick path stops doing DOM/canvas work on every delivery", () => {
  const chart = read("../client/src/components/terminal/PriceChart.tsx");
  const feed = chart.split("subscribeFeed(symbol, timeframe")[1]?.split("} catch (e: any)")[0] || "";
  assert.ok(!feed.includes("canvasRef.current?.redraw()"), "no direct full-array canvas redraw per tick");
  assert.ok(feed.includes("scheduleCanvasRedraw()") && feed.includes("scheduleLegend()"), "rAF-coalesced redraw + legend");
  assert.ok(chart.includes("if (el.innerHTML !== html) el.innerHTML = html;"), "legend skips identical writes");
});

test("P203 §8 — closes never trap on a stale quote; strip slows; hero holds on md", () => {
  const store = read("../api/_src/trading/store.ts");
  assert.ok(store.includes("function requireQuoteForClose"), "the soft close gate exists");
  // P204 extended the soft gate to the TP/SL edits: close, closeAll,
  // modifyPosition, modifyOrder — order ENTRY alone stays strict
  assert.equal((store.match(/= requireQuoteForClose\(/g) || []).length, 4, "close, closeAll, modifyPosition, modifyOrder");
  const strict = (store.match(/requireQuote\(quotes/g) || []).length;
  assert.equal(strict, 2, "definition + order entry stay strict");
  assert.ok(store.includes("throw new HttpError(503, \"NO_QUOTE\""), "a full no-quote symbol still refuses");
  const css = read("../client/src/index.css");
  assert.ok(css.includes("strip-marquee-ltr 60s linear infinite"), "price strip at half speed");
  const auth = read("../client/src/pages/AuthPage.tsx");
  assert.ok(auth.includes("md:grid-cols-[1.15fr_1fr]") && auth.includes("md:grid-cols-[1.08fr_0.92fr]"), "two-column hero from 768px");
  assert.ok(auth.includes("hidden md:block\" aria-hidden>\n            {/* P203"), "garland above the right-side chart");
  assert.ok(auth.includes('flex flex-col gap-5 md:hidden'), "the stacked phone column only below md");
});
