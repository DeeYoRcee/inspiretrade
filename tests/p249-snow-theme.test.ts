/**
 * P249 item 3 — "Snow" chart theme: preset colors + overlay safety guards.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "fs";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

test("Snow — preset exists with the exact reference palette", () => {
  const s = read("../client/src/components/terminal/chart/dialogs.tsx");
  assert.ok(s.includes('id: "snow"'), "snow preset registered");
  assert.ok(s.includes("#2F6D8F") || s.includes("#1F3F74"), "deep blue base");
  assert.ok(s.includes('"rgba(255,255,255,0.06)"'), "6% white grid");
  assert.ok(s.includes("#D6ECFF") && s.includes("#4A82CC"), "bull/bear body colors");
  assert.ok(s.includes("#DCEBFA"), "axis text color");
  assert.ok(s.includes("#9CC4EA"), "crosshair color");
  assert.ok(s.includes("snowFx: true"), "fx flag rides the preset");
  // other presets untouched — snowFx only set by snow
  assert.equal(s.match(/snowFx: true/g)?.length, 1, "exactly one preset enables snowFx");
});

test("Snow — overlay: pointer-safe, motion-aware, bounded, candle-only caps", () => {
  const fx = read("../client/src/components/terminal/chart/SnowFx.tsx");
  assert.ok(fx.includes('pointerEvents: "none"') && fx.includes("pointer-events-none"), "never blocks mouse/touch");
  assert.ok(fx.includes("prefers-reduced-motion: reduce") && fx.includes("FLAKES = reduced ? 0"), "reduce-motion disables the animation");
  assert.ok(fx.includes("coarse ? 14 : 42"), "fewer flakes on mobile/coarse pointers");
  assert.ok(fx.includes("timeToCoordinate") && fx.includes("priceToCoordinate"), "live chart-coordinate alignment");
  assert.ok(fx.includes("capsOn = kind === \"candle\" || kind === \"hollow\""), "caps only on candle-style charts");
  assert.ok(fx.includes("document.hidden"), "no work on hidden tabs");
  const chart = read("../client/src/components/terminal/PriceChart.tsx");
  assert.ok(chart.includes("linear-gradient(135deg, #2F6D8F 0%, #1F3F74 100%)"), "diagonal gradient on the chart host");
  assert.ok(chart.includes("lineStyle: LineStyle.Dashed"), "dashed crosshair");
});
