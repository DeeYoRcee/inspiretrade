/**
 * PHASE 98.6 — the version-controlled Firestore index configuration must
 * contain EXACTLY the single-field COLLECTION_GROUP exemptions the code's
 * collection-group queries need (no invented composite indexes). Guards
 * against deploy drift: if someone removes an override the admin queues or
 * the engine cron start failing again with FAILED_PRECONDITION.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const cfg = JSON.parse(readFileSync(join(root, "firestore.indexes.json"), "utf8"));

test("P98.6: no composite indexes are invented (only fieldOverrides)", () => {
  assert.deepEqual(cfg.indexes, []);
});
const overrides: Array<{ collectionGroup: string; fieldPath: string; indexes: Array<{ order: string; queryScope: string }> }> = cfg.fieldOverrides;
const cgAsc = (col: string, field: string) =>
  overrides.some((o) => o.collectionGroup === col && o.fieldPath === field && o.indexes.some((i) => i.order === "ASCENDING" && i.queryScope === "COLLECTION_GROUP"));
test("P98.6: payouts.status COLLECTION_GROUP ASC (payouts queue)", () => {
  assert.ok(cgAsc("payouts", "status"), "missing payouts/status COLLECTION_GROUP exemption");
});
test("P98.6: accounts.type COLLECTION_GROUP ASC (admin trading accounts)", () => {
  assert.ok(cgAsc("accounts", "type"), "missing accounts/type COLLECTION_GROUP exemption");
});
test("P98.6: __name__ COLLECTION_GROUP ASC for positions/orders/accounts (cron-evaluate documentId pagination)", () => {
  for (const col of ["positions", "orders", "accounts"]) {
    assert.ok(cgAsc(col, "__name__"), `missing ${col}/__name__ COLLECTION_GROUP exemption`);
  }
});
test("P98.6: parent-collection single-field defaults are preserved in overrides", () => {
  for (const o of overrides) {
    if (o.fieldPath === "__name__") continue; // __name__ needs no COLLECTION-scope entry
    assert.ok(o.indexes.some((i) => i.queryScope === "COLLECTION" && i.order === "ASCENDING"), `${o.collectionGroup}.${o.fieldPath} lost its COLLECTION-scope ASC default`);
  }
});
