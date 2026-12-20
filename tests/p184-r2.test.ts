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
  // P194 (owner) — the decorative demo terminal is replaced by the BIG
  // professional XAUUSD chart (A variant), wired to the SAME real spot
  // pipeline the terminal uses (gold-api 1s ticks + gated biquote tail);
  // the mobile entry becomes content-first with a small live XAU preview.
  assert.ok(page.includes("<HeroXauChart") && page.includes("compact"), "full-height live XAUUSD chart + mobile preview");
  const pg = read("../client/src/components/landing/HeroXauChart.tsx");
  assert.ok(pg.includes("api.gold-api.com/price/XAU"), "the terminal's real gold-api tick source");
  assert.ok(pg.includes("fapi.binance.com/fapi/v1/klines?symbol=XAUUSDT"), "the platform's own gold-futures klines for history (P159E instrument)");
  assert.ok(pg.includes("api.binance.com/api/v3/klines?symbol=PAXGUSDT"), "PAXG spot klines fallback");
  assert.ok(pg.includes("0.005"), "the P90 level gate protects the history join");
  assert.ok(!pg.includes("Math.random()"), "no synthetic candles anywhere");
});

test("R2 — mobile fixes + VIP balance purchase", () => {
  const caseDlg = read("../client/src/components/rewards/CaseOpeningDialog.tsx");
  assert.ok(caseDlg.includes("max-h-[86dvh]"), "case dialog capped on phones");
  const rewards = read("../client/src/pages/RewardsPage.tsx");
  assert.ok((rewards.match(/grid grid-cols-3 gap-2 sm:gap-3/g) || []).length >= 3, "fragments 3 per row");
  assert.ok(rewards.includes("max-w-[17.5rem]"), "compact glass milestone tabs");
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
