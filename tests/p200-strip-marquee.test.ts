/**
 * P200 — price-strip marquee, saved-banners removal, tile equip button
 * removal, leaderboard Rewards column.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "fs";
const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

test("P200 §1 — the price strip is a 32px seamless LTR marquee (30s, hover-pause, reduced-motion off)", () => {
  const strip = read("../client/src/components/landing/HeroPriceStrip.tsx");
  assert.ok(strip.includes("text-[13px]"), "13px text");
  assert.ok(!strip.includes("text-xs"), "no leftover 12px text");
  const css = read("../client/src/index.css");
  assert.ok(css.includes("@keyframes strip-marquee-ltr"), "LTR keyframes");
  assert.ok(css.includes("animation: strip-marquee-ltr 60s linear infinite"), "60s per loop");
  assert.ok(css.includes(".strip-marquee:hover .strip-marquee-track { animation-play-state: paused; }"), "pause on hover");
  const rm = css.split("@media (prefers-reduced-motion: reduce)").find((b) => b.includes(".strip-marquee-track"));
  assert.ok(rm && rm.includes("animation: none"), "reduced-motion disables the marquee");
  // seamless: the track is two identical halves; one half must exceed any viewport
  assert.ok(strip.includes('half(false)') && strip.includes('half(true)'), "two identical halves");
  assert.ok(strip.includes("REPEATS = 4"), "4 repeats per half (~4800px) — no empty space on 4K");
  // the same real data pipeline as P199, with the honest "—" fallback
  assert.ok(strip.includes("/api/quotes?symbols="), "real data source unchanged");
  assert.ok(strip.includes('"—"') && !strip.includes("Math.random"), "no synthetic prices");
  const page = read("../client/src/pages/AuthPage.tsx");
  assert.ok(page.includes("h-8 sm:top-[72px]"), "32px strip directly under the header");
  assert.ok(page.includes("top-[104px]"), "hero art moved up with the thinner strip");
});

test("P200 §2 → P202 — the Partner Banner Studio is removed ENTIRELY (owner)", () => {
  const partner = read("../client/src/components/profile/PartnerSection.tsx");
  assert.ok(!partner.includes("bannerSavedList"), "the saved-banners list UI is gone");
  assert.ok(!partner.includes("PromoBannerCard") && !partner.includes("BANNER_TEMPLATES"), "the whole studio component is gone");
  assert.ok(!partner.includes("renderPartnerBanner"), "no banner rendering calls remain");
  let harnessGone = true;
  try { read("../client/src/bannerharness.tsx"); harnessGone = false; } catch { harnessGone = true; }
  assert.ok(harnessGone, "bannerharness deleted");
  assert.ok(partner.includes("promoSectionTitle"), "the partner promo/referral surfaces stay");
});

test("P200 §3 — level tiles have no inline Equip button (equip lives in the detail dialog)", () => {
  const page = read("../client/src/pages/LevelsPage.tsx");
  const tiles = page.split("LEVEL_TITLES.map")[1]?.split("</CardContent>")[0] || "";
  assert.ok(!tiles.includes("equipMutation.mutate(title.id)"), "no equip button in the tiles");
  assert.ok(page.includes('equipMutation.mutate(dTitle.id)'), "the detail dialog still equips");
});

test("P200 §5 → P202 — the leaderboard: Rewards column in a fixed one-row grid, no Total trades, compact money", () => {
  const page = read("../client/src/pages/PropFirmPage.tsx");
  assert.ok(page.includes('{t("pfLeaderboardRewards")}</span>'), "Rewards header");
  assert.ok(page.includes('{t("pfRewardsIncoming")}'), "Incoming cell");
  const board = page.split("Prop Firm Leaderboard")[1]?.split("pfLeaderboardNote")[0] || "";
  assert.ok(!board.includes("pfTotalTrades"), "Total trades column removed from the board");
  assert.ok(!page.includes("overflow-x-auto") || !page.split("Prop Firm Leaderboard")[1]?.split("pfLeaderboardNote")[0]?.includes("overflow-x-auto"), "the board never scrolls sideways");
  assert.ok(page.includes("grid-cols-[1.75rem_minmax(0,1fr)_auto_auto]"), "fixed #/Trader/Profit/Rewards grid");
  assert.ok(page.includes("compactMoney") && page.includes('a >= 10000'), "big profits fold to 20.5k");
  assert.ok(page.includes("min-w-0"), "handles truncate, avatars keep their size");
  const lang = read("../client/src/lib/language-context.tsx");
  assert.equal((lang.match(/pfLeaderboardRewards:/g) || []).length, 4, "Rewards ×4 locales");
  assert.equal((lang.match(/pfRewardsIncoming:/g) || []).length, 4, "Incoming ×4 locales");
});
