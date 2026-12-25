/**
 * PHASE 98.6 — unified admin-role precedence (shared/owner.ts resolveRoleFrom).
 * Pure unit tests: every admin gate (requireAdmin, getAdminRole, diag, CEO
 * frame) delegates to this single chain, so testing it here covers the whole
 * panel's authorization semantics.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveRoleFrom, parseAdminEmails, OWNER_UID, OWNER_EMAIL } from "../shared/owner.ts";

test("P98.6: RTDB adminRoles is authoritative (any listed role wins)", () => {
  assert.equal(resolveRoleFrom("u1", "a@b.c", { rtdbRole: "moderator" }), "moderator");
  assert.equal(resolveRoleFrom(OWNER_UID, OWNER_EMAIL, { rtdbRole: "analyst" }), "analyst");
});
test("P98.6: invalid RTDB role string falls through", () => {
  assert.equal(resolveRoleFrom("u1", "a@b.c", { rtdbRole: "root" }), null);
  assert.equal(resolveRoleFrom(OWNER_UID, OWNER_EMAIL, { rtdbRole: "root" }), "super_admin");
});
test("P98.6: RTDB read failure (null/undefined) falls through gracefully", () => {
  assert.equal(resolveRoleFrom(OWNER_UID, OWNER_EMAIL, { rtdbRole: null }), "super_admin");
  assert.equal(resolveRoleFrom(OWNER_UID, OWNER_EMAIL, { rtdbRole: undefined, adminsFlag: false, adminEmails: "" }), "super_admin");
});
test("P98.6: owner bootstrap resolves super_admin with NO env and NO RTDB state", () => {
  // the Dec 1 incident: ADMIN_EMAILS lost the owner's email → every panel
  // action 403'd. The version-controlled bootstrap can never be lost.
  assert.equal(resolveRoleFrom(OWNER_UID, OWNER_EMAIL, {}), "super_admin");
});
test("P98.6: owner bootstrap beats a non-first ADMIN_EMAILS listing", () => {
  assert.equal(resolveRoleFrom(OWNER_UID, OWNER_EMAIL, { adminEmails: "someoneelse@example.com,inspireisback7@gmail.com" }), "super_admin");
});
test("P98.6: owner bootstrap requires the token email to match (when present)", () => {
  assert.equal(resolveRoleFrom(OWNER_UID, "other@example.com", {}), null);
});
test("P98.6: legacy admins/{uid} flag grants admin (not super)", () => {
  assert.equal(resolveRoleFrom("u1", "a@b.c", { adminsFlag: true }), "admin");
});
test("P98.6: ADMIN_EMAILS first entry = super_admin, later entries = admin", () => {
  assert.equal(resolveRoleFrom("u1", "first@example.com", { adminEmails: "first@example.com,second@example.com" }), "super_admin");
  assert.equal(resolveRoleFrom("u2", "second@example.com", { adminEmails: "first@example.com,second@example.com" }), "admin");
});
test("P98.6: ADMIN_EMAILS matching is case/whitespace tolerant", () => {
  assert.equal(resolveRoleFrom("u1", "First@Example.com ", { adminEmails: " first@example.com , other@x.y " }), "super_admin");
});
test("P98.6: nobody else gets anything", () => {
  assert.equal(resolveRoleFrom("u1", "a@b.c", {}), null);
  assert.equal(resolveRoleFrom("u1", "a@b.c", { adminEmails: "first@example.com" }), null);
  assert.equal(resolveRoleFrom(OWNER_UID.replace("6", "7"), OWNER_EMAIL, {}), null);
});
test("P98.6: precedence — adminRoles > owner bootstrap > admins flag > env", () => {
  assert.equal(resolveRoleFrom(OWNER_UID, OWNER_EMAIL, { rtdbRole: "analyst" }), "analyst");
  assert.equal(resolveRoleFrom(OWNER_UID, OWNER_EMAIL, { adminsFlag: true }), "super_admin");
  assert.equal(resolveRoleFrom("u1", "u1@x.y", { adminsFlag: true, adminEmails: "u1@x.y" }), "admin");
});
test("P98.6: ADMIN_EMAILS parsing helper", () => {
  assert.deepEqual(parseAdminEmails(" A@B.c ,, d@e.f "), ["a@b.c", "d@e.f"]);
  assert.deepEqual(parseAdminEmails(undefined), []);
});
test("P98.6: owner identity constants are well-formed identifiers", () => {
  assert.match(OWNER_UID, /^[a-zA-Z0-9]{20,40}$/);
  assert.match(OWNER_EMAIL, /^[^@\s]+@[^@\s]+\.[^@\s]+$/);
});
