/**
 * P117 — REWARDS TASKS SYSTEM + OWNER PANEL MANAGEMENT (automatic XP,
 * P117.1 — no approval) + the owner's frame tweaks (thinner ring band,
 * upgraded trader-year championship bezel).
 *
 * Runtime tests drive the pure shared/tasks.ts validation engine; the API
 * surfaces, the client sections and the CSS are pinned by source (the
 * established repo pattern).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p: string): string => readFileSync(new URL(p, import.meta.url), "utf8");

// --------------------------------------------- task engine (pure logic) ---
test("P117 — sanitizeTask: a valid create passes with clean fields", async () => {
  const { sanitizeTask, TASK_PLATFORMS } = await import("../shared/tasks.ts");
  assert.ok((TASK_PLATFORMS as readonly string[]).includes("instagram"), "instagram is a first-class platform");
  const clean = sanitizeTask({
    title: "Follow InspireTrade on Instagram",
    desc: "Follow our official Instagram account and complete this task to earn XP.",
    platform: "instagram",
    url: "https://www.instagram.com/inspiretrade.site/",
    xp: 20,
    active: true,
  }, null);
  assert.ok(clean, "valid payload accepted");
  assert.equal(clean!.xp, 20);
  assert.equal(clean!.active, true);
  assert.ok(/^[a-z0-9][a-z0-9-]{2,48}$/.test(clean!.id), "id is a stable slug");
});

test("P117 — sanitizeTask: forged/invalid payloads are rejected (never trust the client)", async () => {
  const { sanitizeTask } = await import("../shared/tasks.ts");
  const base = { title: "T", desc: "", platform: "instagram", url: "https://x.test/", xp: 5, active: true };
  assert.equal(sanitizeTask({ ...base, xp: 0 }, null), null, "xp below 1 rejected");
  assert.equal(sanitizeTask({ ...base, xp: 10001 }, null), null, "xp above 10000 rejected");
  assert.equal(sanitizeTask({ ...base, xp: 5.5 }, null), null, "fractional xp rejected");
  assert.equal(sanitizeTask({ ...base, url: "javascript:alert(1)" }, null), null, "javascript: URL rejected");
  assert.equal(sanitizeTask({ ...base, url: "not a url" }, null), null, "garbage URL rejected");
  assert.equal(sanitizeTask({ ...base, platform: "snapchat" }, null), null, "unknown platform rejected");
  assert.equal(sanitizeTask({ ...base, title: "" }, null), null, "empty title rejected");
  assert.equal(sanitizeTask({ ...base, title: "x".repeat(91) }, null), null, "oversized title rejected");
  assert.equal(sanitizeTask(null, null), null, "non-object rejected");
  assert.equal(sanitizeTask({ ...base, xp: "999" }, null), null, "string xp never accepted — the amount is always server config");
});

test("P117 — sanitizeTask: an edit preserves identity and createdAt", async () => {
  const { sanitizeTask } = await import("../shared/tasks.ts");
  const existing = {
    id: "ig-follow-inspiretrade", title: "Old", desc: "", platform: "instagram" as const,
    url: "https://old.test/", xp: 10, active: true, createdAt: 1234567890, updatedAt: 1234567890,
  };
  const clean = sanitizeTask({ ...existing, title: "New", xp: 20 }, existing);
  assert.ok(clean);
  assert.equal(clean!.id, "ig-follow-inspiretrade", "edits cannot re-key a task");
  assert.equal(clean!.createdAt, 1234567890, "createdAt is immutable");
  assert.equal(clean!.xp, 20);
});

// --------------------------------------------------- claim dispatcher ---
test("P117 — task-claim: XP comes from the authoritative config, granted once, atomically", () => {
  const claim = read("../api/_src/rewards/claim.ts");
  assert.ok(claim.includes('rtdb().ref(`tasks/${taskId}`)'), "the reward is read from the SERVER task config");
  assert.ok(claim.includes('if (task.active !== true)'), "inactive tasks refuse to pay");
  assert.ok(claim.includes('TASK_NOT_FOUND'), "unknown task ids fail loudly");
  assert.ok(claim.includes('grantXpOnce(rtdb(), user.uid, "task", taskId, reward, now'), "the award runs through the SAME atomic grantXpOnce engine");
  assert.ok(claim.includes("already_claimed"), "a replayed/concurrent claim answers already_claimed, never a second payout");
  assert.ok(claim.includes("taskClaims/${taskId}/${user.uid}"), "owner statistics ride the claims mirror");
  const xpServer = read("../api/_src/lib/xp-server.ts");
  assert.ok(xpServer.includes("authoritative re-check — never twice"), "grantXpOnce re-checks the marker inside the transaction (concurrency-proof)");
});

test("P117 — task-list: the reference Instagram task is seeded idempotently", () => {
  const seed = read("../api/_src/rewards/task-seed.ts");
  assert.ok(seed.includes('id: "ig-follow-inspiretrade"'), "stable seed id");
  // P182 (owner) — the Instagram handle migrated to the .app domain
  assert.ok(seed.includes('url: "https://www.instagram.com/inspiretrade.app/"'), "the OFFICIAL instagram profile URL (P182 domain migration)");
  assert.ok(seed.includes("LEGACY_SEED_URLS"), "the legacy .site URL is registered for in-place migration");
  assert.ok(seed.includes("xp: 20"), "exactly 20 XP");
  assert.ok(seed.includes("active: true"), "status: Active");
  assert.ok(seed.includes('title: "Follow InspireTrade on Instagram"'), "exact owner-specified title");
  assert.ok(seed.includes("desc: \"Follow our official Instagram account and complete this task to earn XP.\""), "exact owner-specified description");
  const claim = read("../api/_src/rewards/claim.ts");
  assert.ok(claim.includes("seedRef.transaction"), "the seed writes through a transaction (concurrent first calls cannot duplicate)");
  assert.ok(claim.includes("LEGACY_SEED_URLS.includes"), "P182 — an existing seed task with a LEGACY url is refreshed in place (same id, same reward)");
  assert.ok(claim.includes("return undefined"), "an existing/owner-edited task is never overwritten by the seed");
});

test("P117 — owner CRUD is role-gated and deletes are safe", () => {
  const admin = read("../api/_src/admin/tasks.ts");
  assert.ok(admin.includes('assertRole(role, "tasks.read")'), "list is role-gated");
  assert.ok(admin.includes('assertRole(role, "tasks.write")'), "save/delete are role-gated");
  assert.ok(admin.includes("sanitizeTask"), "every write is sanitized server-side");
  assert.ok(admin.includes("TASK_EXISTS"), "id collisions are 409, never silent overwrites");
  // deleting a task removes ONLY the task node — xpGrants markers + taskClaims
  // stats survive, so a deleted task can never be re-claimed to farm XP
  assert.ok(!admin.includes("taskClaims/${id}") && !admin.includes('ref("taskClaims").remove()'), "delete never wipes claim history");
  const roles = read("../shared/roles.ts");
  assert.ok(roles.includes('"tasks.read": 1'), "read rank registered");
  assert.ok(roles.includes('"tasks.write": 3'), "write is admin-level (rank 3)");
  const index = read("../api/_src/admin/index.ts");
  assert.ok(index.includes("tasksAdmin(req, res)"), "the dispatcher routes the three task actions");
});

// ------------------------------------------------------------ client UI ---
test("P117 — Rewards → Tasks section: open link + auto-claim + completed state", () => {
  const ui = read("../client/src/components/rewards/TasksSection.tsx");
  assert.ok(ui.includes('window.open(task.url, "_blank", "noopener,noreferrer")'), "the official profile opens in a NEW TAB");
  assert.ok(ui.includes('action: "task-claim"'), "the claim action hits the server");
  assert.ok(ui.includes('"rewardTasks"'), "the list query is keyed per session");
  assert.ok(ui.includes("claimed[task.id] != null"), "completed tasks render the Completed chip");
  assert.ok(ui.includes("invalidateQueries({ queryKey: [\"economy\""), "economy (XP/level) refreshes after a grant");
  assert.ok(!ui.includes("approve") && !ui.includes("reject"), "P117.1: no approve/reject workflow in the client");
  const page = read("../client/src/pages/RewardsPage.tsx");
  assert.ok(page.includes("<TasksSection />"), "the section is mounted inside Rewards");
});

test("P117 — Owner Panel Tasks tab: full management, no approval flow", () => {
  const ui = read("../client/src/components/admin/TasksAdmin.tsx");
  assert.ok(ui.includes('action=task-save'), "create/edit endpoint");
  assert.ok(ui.includes('action=task-delete'), "delete endpoint");
  assert.ok(ui.includes("stats[task.id]"), "completion statistics per task");
  assert.ok(ui.includes("t(\"adminTaskActivate\")"), "activate/deactivate controls");
  const codeOnly = ui.replace(/^ *\/\*[\s\S]*?\*\/.*$/gm, "").replace(/\/\/.*$/gm, "");
  assert.ok(!/approve|reject/i.test(codeOnly), "the Approve/Reject submission workflow is fully removed (P117.1)");
  const admin = read("../client/src/components/admin/PlatformAdmin.tsx");
  assert.ok(admin.includes("<TasksAdminSection />"), "the tab is registered in the Owner Panel");
});

test("P117 — i18n coverage in all four languages", () => {
  const lang = read("../client/src/lib/language-context.tsx");
  for (const key of ["tasksTitle", "tasksComplete", "tasksCompleted", "tasksClaimOk", "adminTasksTab", "adminTaskCompletions"]) {
    const n = lang.split(`\n    ${key}: `).length - 1;
    assert.equal(n, 4, `${key} exists in en/ru/uz/ar`);
  }
});

// ------------------------------------------- owner frame tweaks (T1+T2) ---
test("P117-T1 — the avatar ring band is thinner (2px band, same 14px footprint)", () => {
  const r = read("../client/src/components/profile/ProfileFrame.tsx");
  assert.ok(r.includes('rounded-full p-[2px]'), "outer band thinned to 2px");
  assert.ok(r.includes("rounded-full p-[12px]"), "the gap grew to 12px (2+12=14, avatar size untouched)");
  assert.ok(!r.includes("w-fit rounded-full p-[3px]"), "no 3px band remains on the ring variant");
});

test("P117-T2 — trader-year is clearly richer than trader-month (layered metals + sheen)", async () => {
  const { FRAMES } = await import("../shared/frames.ts");
  const year = FRAMES.find((f) => f.id === "trader-year")!;
  const month = FRAMES.find((f) => f.id === "trader-month")!;
  assert.ok(year.innerRing2, "year carries the THIRD metal hairline (month has none)");
  assert.ok(!month.innerRing2 && !month.shimmer, "month stays two-layer, no sheen");
  assert.equal(year.shimmer, true, "year runs the slow light sweep");
  assert.ok(year.glow === "rgba(250, 204, 21, 0.5)" && month.glow === "rgba(244, 63, 94, 0.34)", "year keeps the deepest glow");
  const css = read("../client/src/index.css");
  assert.ok(css.includes(".it-award-sheen {") && css.includes("mask: radial-gradient(farthest-side, transparent calc(100% - 7px)"), "the sweep is mask-limited to the metal band — the avatar is never painted over");
  assert.ok(css.includes("prefers-reduced-motion: reduce"), "the sweep respects reduced motion");
});
