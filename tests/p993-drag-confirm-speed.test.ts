/**
 * PHASE 99.3 — SL/TP drag→confirm lifecycle + market-order execution speed.
 *
 * Locked behaviors (structural, no Firebase):
 *  P1: the SL/TP chip can no longer STEAL the drag; touch gets a wide grab
 *      band; a browser-cancel discards the preview instead of committing;
 *      a release arms an explicit Confirm/Cancel bubble; commit is tick-snapped;
 *      Remove SL/TP sends null for ONE level only, two-step confirmed.
 *  P2: the two pre-trade roundtrips run in parallel; the exec quote prefetches
 *      before the transaction; the client resolves the order response BEFORE
 *      the accounts refresh; the server returns its own stage timing.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

// ---------------------------------------------------------------------------
// P1 — drag lifecycle
// ---------------------------------------------------------------------------

test("P99.3 drag: SL/TP chips start a real drag (click-only only for entry chips)", () => {
  const src = read("../client/src/components/terminal/chart/DrawingCanvas.tsx");
  assert.ok(src.includes('const draggableKind = r.t.kind !== "entry" && r.t.kind !== "order-entry";'), "chip hit decides draggability by kind");
  assert.ok(src.includes("tradeClickOnly: !draggableKind"), "SL/TP chip press arms a draggable gesture");
});

test("P99.3 drag: touch gets a wide grab band, mouse a modest one", () => {
  const src = read("../client/src/components/terminal/chart/DrawingCanvas.tsx");
  assert.ok(src.includes('e.pointerType === "touch" ? 16 : 9'), "grabPx = touch 16 / pointer 9 (was a flat 6)");
});

test("P99.3 drag: pointer CANCEL discards a trade preview, never commits", () => {
  const src = read("../client/src/components/terminal/chart/DrawingCanvas.tsx");
  const cancelFn = src.slice(src.indexOf("const onPointerCancelCapture"), src.indexOf("const onDoubleClickCapture"));
  assert.ok(cancelFn.includes('if (drag.mode === "trade")'), "cancel handles trade mode");
  assert.ok(!/finishDrag\(\); \/\/ move\/handle\/trade/.test(cancelFn), "the old cancel-commits comment is gone");
  assert.ok(src.includes("onTradeLineDragEnd"), "drag release reaches the chart via onTradeLineDragEnd");
});

test("P99.3 confirm: commit happens ONLY through the explicit Confirm action", () => {
  const src = read("../client/src/components/terminal/PriceChart.tsx");
  assert.ok(src.includes("commitSltpEdit"), "explicit commit handler exists");
  assert.ok(src.includes(">Confirm</button>"), "a Confirm button exists");
  assert.ok(src.includes("Cancel (Esc)"), "a Cancel affordance exists");
  assert.ok(src.includes("roundToTick(inst, c.price)"), "commit snaps the preview price to the instrument");
  // the bubble shows the exact price and the USD result
  assert.ok(src.includes("sltpEdit.price.toFixed(dg)"), "bubble shows the exact selected price");
  assert.ok(src.includes("pnlAtFor(pos)(sltpEdit.price)"), "bubble shows the USD estimate");
  // failure keeps the bubble open (reposition allowed), success clears it
  assert.ok(src.includes("rejected"), "rejection path exists");
});

test("P99.3 confirm: busy lock can never silently drop a confirmed change", () => {
  const src = read("../client/src/components/terminal/PriceChart.tsx");
  assert.ok(src.includes("Promise<boolean> =>"), "withTradeLock reports whether the action ran");
  assert.ok(src.includes("confirm again in a moment"), "a skipped confirm is surfaced, not dropped");
});

test("P99.3 remove: null = removal, only ONE level, two-step confirmed", () => {
  const src = read("../client/src/components/terminal/PriceChart.tsx");
  assert.ok(src.includes("removeSltpLevel"), "removal handler exists");
  assert.ok(src.includes('{ sl: null } : { tp: null }'), "removal sends null for the chosen level only");
  assert.ok(src.includes('"Confirm remove SL"'), "removal asks for confirmation");
  assert.ok(src.includes('"Confirm remove TP"'), "TP removal asks for confirmation");
  // clearing an open preview of the same line so no ghost stays armed
  assert.ok(src.includes("setSltpEdit((cur) => (cur && cur.positionId === id && cur.kind === kind ? null : cur))"), "no ghost preview survives a removal");
  const store = read("../api/_src/trading/store.ts");
  const modifyPos = store.slice(store.indexOf("export async function modifyPosition"), store.indexOf("export async function modifyOrder"));
  assert.ok(modifyPos.includes("slNum = sl !== undefined ? (rawSl == null ? null : roundToTick(spec, rawSl))"), "server persists null (removal) or a tick-rounded level — never 0");
});

// ---------------------------------------------------------------------------
// P2 — order execution speed
// ---------------------------------------------------------------------------

test("P99.3 speed: the two pre-trade roundtrips run in parallel + quote prefetch", () => {
  const src = read("../api/_src/trading/store.ts");
  const place = src.slice(src.indexOf("export async function placeOrder"), src.indexOf("export async function closePosition"));
  assert.ok(place.includes("Promise.all([\n    getPlatformSettings(),"), "settings + restricted check are parallel");
  assert.ok(place.includes("quotePrefetch"), "the exec quote prefetches before the transaction");
  assert.ok(place.includes("await quotePrefetch;"), "the transaction drains the prefetch (cache-hit, no double upstream fetch)");
});

test("P99.3 speed: the server reports its own stage timing", () => {
  const src = read("../api/_src/trading/store.ts");
  const place = src.slice(src.indexOf("export async function placeOrder"), src.indexOf("export async function closePosition"));
  assert.ok(place.includes("timing: { checksMs, quotesMs, txMs: Date.now() - txT0, totalMs: Date.now() - t0 }"), "both order paths return stage timing");
  assert.equal(place.split("timing: { checksMs").length - 1, 2, "market + pending paths both carry timing");
});

test("P99.3 speed: the client resolves the order response before the accounts refresh", () => {
  const src = read("../client/src/hooks/use-trading.ts");
  assert.ok(src.includes("void exec.then(() => refresh())"), "refresh finalizes in the background");
  assert.ok(src.includes("patch({ busy: false });\n      }\n    })();\n    void exec"), "busy releases as soon as the server responds");
});

test("P99.3 safety: dup protection, risk checks and evaluation are untouched", () => {
  const src = read("../api/_src/trading/store.ts");
  const place = src.slice(src.indexOf("export async function placeOrder"), src.indexOf("export async function closePosition"));
  assert.ok(place.includes("DUPLICATE_REQUEST"), "idempotency protection intact");
  // P183 — the evaluation call may capture its close list (profit XP), but it
  // STILL runs first, unchanged
  assert.ok(/applyEvaluationTx\(tx, uid, req\.accountId, state, quotes, prices\)/.test(place), "account evaluation still runs first");
  assert.ok(place.includes("validateNewOrder"), "server-side order validation intact");
  assert.ok(place.includes("validateAgainstRules"), "prop rules intact");
});
