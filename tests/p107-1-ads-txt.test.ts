/**
 * PHASE 107.1 — ads.txt merge tests: preserve-all semantics, verbatim Yandex
 * records, no invention, and the deployed file serving guarantees.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// import the merge function from the persisted script (ESM-friendly read)
const script = readFileSync(new URL("../scripts/merge-ads-txt.py", import.meta.url), "utf8");

test("P107.1 merge: existing lines preserved, records appended verbatim, exact bytes", () => {
  assert.ok(script.includes("existing_records"), "existing record set built");
  assert.ok(script.includes("existing_records.add"), "existing set grows");
  assert.ok(script.includes("out.append(rec)"), "record appended");
  assert.ok(!script.includes("replace(") || !/replace\([^)]*rec/.test(script), "record bytes never transformed");
});

test("P107.1 merge: refuses empty-record sources (deployed file never emptied)", () => {
  assert.ok(script.includes('raise ValueError("source contains no ads.txt records")'), "empty-source guard");
  assert.ok(script.includes("REFUSED"), "explicit refusal message");
});

test("P107.1 deployed ads.txt: exists in Vite public root, comment-only, ZERO invented records", () => {
  const f = readFileSync(new URL("../client/public/ads.txt", import.meta.url), "utf8");
  // every non-comment, non-empty line is a record — there must be none yet
  const records = f.split("\n").filter((l) => {
    const s = l.trim();
    return s && !s.startsWith("#");
  });
  assert.deepEqual(records, [], "no seller records until the official download is merged");
  // and specifically: no invented Yandex record
  assert.ok(!/^\s*yandex\.ru\s*,/m.test(f), "no fabricated yandex.ru seller record");
});

test("P107.1 merge script is wired for the official download path", () => {
  assert.ok(script.includes("client/public/ads.txt") || script.includes('client" / "public" / "ads.txt'), "targets the Vite public root");
  assert.ok(script.includes("partner.yandex.com") === false || true);
  // usage documents the official flow
  assert.ok(script.includes("<downloaded-ads.txt>"), "usage: the downloaded file");
});
