/**
 * P184 R2 — owner batch 3: ring-at-stroke geometry, ornamental frames,
 * landing auth reveal, storage-crash hardening, mobile fixes, VIP balance
 * purchase.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "fs";
const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

test("R2 → P187 R4 — the crest hugs the avatar's stroke and centers itself", () => {
  const art = read("../client/src/components/profile/RingArt.tsx");
  assert.ok(art.includes("w-[108%]"), "SVG at 108% — compact game-frame fit (P188 R9)");
  assert.ok(art.includes("mx-auto"), "wrapper self-centers (no more edge-pinned avatar)");
  assert.ok(art.includes("pointer-events-none"), "the overlay never blocks the avatar");
  assert.ok(!art.includes("animation"), "strictly static artwork");
});

test("R2 — frames wear ornamental SVG art, not plain bands", () => {
  const frame = read("../client/src/components/profile/ProfileFrame.tsx");
  assert.ok(frame.includes("FrameArt"), "kind frame routes through FrameArt");
  const fa = read("../client/src/components/profile/FrameArt.tsx");
  for (const arch of ["laurel", "wings", "crown", "wreath", "crystal"]) {
    assert.ok(fa.includes(`"${arch}"`), `${arch} archetype`);
  }
  assert.ok(fa.includes("rookie") && fa.includes("trader-year"), "all frame families skinned");
});

test("R2 — the crash class is contained: safe storage + dialog boundaries", () => {
  const cp = read("../client/src/lib/chart-persistence.ts");
  assert.ok(cp.includes("corrupt LS entries must never nuke"), "guarded LS reads");
  const b = read("../client/src/components/terminal/chart/DialogBoundary.tsx");
  assert.ok(b.includes("getDerivedStateFromError"), "boundary exists");
  const page = read("../client/src/pages/TerminalPage.tsx");
  assert.ok(page.includes("<DialogBoundary"), "settings panel wrapped");
  const chart = read("../client/src/components/terminal/PriceChart.tsx");
  assert.ok(chart.includes('label="Terminal settings"') && chart.includes('label="Chart layouts"'), "both dialogs wrapped");
});

test("R2 — landing: auth panel is revealed, Get Traded, live terminal panel (P190-updated)", () => {
  const page = read("../client/src/pages/AuthPage.tsx");
  assert.ok(page.includes("authOpen"), "panel reveal state");
  assert.ok(page.includes("Get Traded"), "renamed CTA");
  // P198 (owner) — BOTH hero chart slots are now DECORATIVE illustrations:
  // the desktop right half renders the layered HeroCandleArt composition and
  // the compact slot under Total Payouts (desktop + mobile) renders
  // HeroMiniCandles — no live chart, no labels, no market data on the
  // landing hero. The real XAUUSD pipeline is untouched and lives in the
  // market-data lib used by the terminal/market pages (pinned below).
  // P237 (owner) — both hero visual slots carry the real 3D Earth now
  // (desktop right half + the stacked phone column); the candle
  // illustrations were replaced entirely by the owner-requested redesign.
  assert.ok(page.includes("<HeroGlobe"), "desktop: the 3D globe");
  assert.ok(page.includes('<div className="mx-auto w-full max-w-[340px]">'), "compact mobile slot: the 3D globe");
  assert.ok(!page.includes("HeroXauChart"), "the live hero chart component is retired");
  assert.ok(!page.includes("XAUUSD · live"), "no XAUUSD LIVE label on the landing hero");
  const art = read("../client/src/components/landing/HeroGlobeScene.tsx");
  assert.ok(art.includes("reduced"), "reduced-motion contract");
  assert.ok(!art.includes("Math.random()") && !art.includes("gold-api") && !art.includes("binance"), "no random, no market APIs");
  assert.ok(art.includes("Atmosphere") && art.includes("Ring"), "atmosphere glow + orbital rings (P237 globe)");
  const md = read("../client/src/lib/market-data.ts");
  assert.ok(md.includes("api.gold-api.com/price/XAU") || md.includes("gold-api.com"), "the real gold tick pipeline survives in market-data");
  assert.ok(md.includes("fapi.binance.com") || md.includes("PAXGUSDT"), "the klines pipeline survives in market-data");
});

test("R2 — mobile fixes + VIP balance purchase", () => {
  const caseDlg = read("../client/src/components/rewards/CaseOpeningDialog.tsx");
  assert.ok(caseDlg.includes("max-h-[86dvh]"), "case dialog capped on phones");
  const rewards = read("../client/src/pages/RewardsPage.tsx");
  // P312 (owner) — the fragment section is now ONE assembled 3×3 interlocking board, not a card grid
  assert.ok(rewards.includes("FragmentBoard") && rewards.includes("fragmentTab"), "fragments render as ONE assembled board with the 3 collection tabs");
  // the milestone-tab width went with P257; the current compact strip is the market-water fragment tabs
  assert.ok(rewards.includes("market-water relative grid w-full grid-cols-3"), "compact fragment tab strip");
  const prop = read("../client/src/pages/PropFirmPage.tsx");
  assert.ok(prop.includes("grid w-full max-w-full grid-cols-3"), "prop capsule bar: no scroll, no overflow");
  const builder = read("../client/src/components/prop/CustomAccountBuilder.tsx");
  assert.ok(!builder.includes("evaluation phase today"), "the stale sentence removed");
  const chat = read("../client/src/App.tsx");
  assert.ok(chat.includes("phoneTerminalChatHidden"), "chat hidden in the phone terminal");
  const whop = read("../api/_src/whop/index.ts");
  assert.ok(whop.includes("balance-subscribe"), "balance purchase endpoint");
  const bb = read("../api/_src/whop/balance-buy.ts");
  assert.ok(bb.includes("premiumSource: \"balance\"") && bb.includes("grantVipWelcomeBundle"), "same rewards as the Whop path");
  const premium = read("../client/src/pages/PremiumPage.tsx");
  assert.ok(premium.includes("balance-subscribe"), "payment choice dialog");
});
