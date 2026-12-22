/**
 * P124 (P133-aligned) — runtime verification: ALL 10 shipped animated scenes
 * actually render.
 * The scenes are pure canvas-2D math, so a no-op Proxy context exercises the
 * real init/draw code paths (no browser, no pixels — but every property
 * access, seed build and draw call runs for real).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { ANIMATED_BGS } from "../client/src/lib/animated-backgrounds.ts";

const grad = { addColorStop() { /* no-op */ } };
// no-op 2D context: gradients return a stub, every method is a no-op
const ctx = new Proxy({}, {
  get(_t: any, prop: string | symbol) {
    if (prop === "createLinearGradient" || prop === "createRadialGradient") return () => grad;
    return () => undefined;
  },
}) as unknown as CanvasRenderingContext2D;

test("P124 — all 10 shipped scenes init and draw clean at several timestamps and sizes", () => {
  assert.equal(ANIMATED_BGS.length, 10);
  let failures = 0;
  for (const scene of ANIMATED_BGS) {
    try {
      const st = scene.init(300, 160);
      for (const t of [0, 1.37, 13.2, 61.5]) scene.draw(ctx, st, 300, 160, t);
      // a resize rebuild (the renderer re-inits on ResizeObserver fires)
      const st2 = scene.init(900, 500);
      scene.draw(ctx, st2, 900, 500, 7.7);
    } catch (e) {
      failures += 1;
      assert.fail(`${scene.id} threw: ${String((e as Error)?.message || e)}`);
    }
  }
  assert.equal(failures, 0, "every scene renders without exceptions");
});
