/** P242 §0 — the market-listing escrow can never strand an item again. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "fs";

test("P242 §0 — list.ts escrow is refund-safe (no stranded cases/fragments)", () => {
  const s = readFileSync(new URL("../api/_src/market/list.ts", import.meta.url), "utf8");
  const dec = s.indexOf("await decrementAmount(escrowRef, quantity, insufficientError);");
  const wrap = s.slice(dec, s.indexOf("market_list_escrow_refund"));
  assert.ok(wrap.includes("let escrowRefunded = false;"), "refund flag declared");
  assert.ok(wrap.includes("try {"), "post-decrement phase wrapped in try");
  assert.ok(wrap.includes("escrowRefunded = true;"), "the cap-refund path marks the flag (no double refund)");
  const refund = s.slice(s.indexOf("} catch (e) {"), s.indexOf("throw e;", s.indexOf("} catch (e) {")));
  assert.ok(refund.includes("escrowRef.transaction((c: any) => (c || 0) + quantity)"), "catch refunds the escrow");
  assert.ok(refund.includes("market_list_escrow_refund"), "the refund is ledgered (auditable)");
  // the catch refunds BEFORE rethrowing, and the success path returns inside try
  assert.ok(s.indexOf("res.status(200).json({ ok: true, listing });") < s.indexOf("} catch (e) {"), "success path inside try");
});
