/**
 * PHASE 103 — owner's four phone/panel requests, all regression-guarded:
 *   1. Partners admin: reject works from EVERY state (the two test
 *      applications could not be rejected before), approved partners get an
 *      explicit revoke button, odd record shapes can't crash the list.
 *   2. Get Premium shows the exact VIP expiry (premiumUntil rides the verify
 *      response; admin grants carry it, Whop subs show the renewal date).
 *   3. Phone dashboard compaction: SessionTracker countdown rides the header,
 *      Community stats share one 3-column row, the PNL/WinRate/Trades cards
 *      collapse into one compact grid row.
 *   4. Phone terminal: the shell top strip is GONE (chart starts at the top),
 *      the account chip lives in the chart toolbar BEFORE Indicators, the
 *      pencil FAB sits at the chart's bottom-left, SELL/BUY buttons are
 *      shorter, and phones skip the loading gate so the chart fetch starts
 *      in parallel with the accounts fetch.
 */
import { readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

test("P103 partners: reject/approve accept any non-active state; list shape is guarded", () => {
  const api = read("../api/_src/admin/partners.ts");
  // P112.4 (owner) — approve blocks ONLY already-approved; suspended →
  // approved is allowed now, and reject accepts EVERY state (the owner must
  // never hit a 409 wall while cleaning up partner records).
  // P114 — the transitions live in the db-injected core functions the
  // behavioral tests drive; the handler is a thin JSON wrapper.
  const approveBlock = api.slice(api.indexOf("export async function approvePartner"), api.indexOf("/** P114 — reject core"));
  // P119 — the tx fn reads `cur?.status` (optional chaining is part of the
  // never-undefined fix): the locally-null speculative pass must still produce
  // a VALUE, and only already-approved is a no-op.
  assert.ok(approveBlock.includes('if (cur?.status === "approved") return cur;'),
    "approve blocks only already-approved partners");
  assert.ok(!approveBlock.includes('cur.status === "suspended"'),
    "approve no longer blocks on suspended (P112.4)");
  assert.ok(!approveBlock.includes("return undefined;"), "P119: the approve tx fn NEVER returns undefined (the fresh-instance abort gotcha)");
  assert.ok(api.includes("PARTNER_NOT_FOUND"), "reject on a missing record is a clear 404, not a generic 409");
  const rejectBlock = api.slice(api.indexOf("export async function rejectPartner"), api.indexOf("export default handle"));
  assert.ok(!rejectBlock.includes('cur.status === "suspended"'),
    "reject accepts EVERY state — pending/approved/suspended/odd statuses all rejectable (P112.4)");
  assert.ok(api.includes("Array.isArray(p.channels) ? p.channels : p.channels && typeof p.channels === \"object\" ? Object.values(p.channels) : []"),
    "channels normalize to an array (script-written object shapes can't crash the panel)");
});

test("P103 partners UI: approve + reject on every application row, revoke on approved partners", () => {
  const ui = read("../client/src/components/admin/PartnersAdmin.tsx");
  assert.ok(ui.includes("Approve + Reject on EVERY application row"), "no status gate around the reject button anymore");
  assert.ok(ui.includes("(Array.isArray(a.channels) ? a.channels : []).map"), "channels render guard");
  assert.ok(ui.includes("completely rejected from"), "approved partners carry an explicit Reject (revoke) button");
  const buttons = ui.split("data.applications.map")[1] || "";
  assert.ok(buttons.includes('action: "approve"') && buttons.includes('action: "reject"'), "both actions wired per row");
});

test("P103 premium: the exact VIP expiry reaches the client and renders", () => {
  const verify = read("../api/_src/whop/verify.ts");
  const n = (verify.match(/premiumUntil: typeof profile\.premiumUntil === "number" \? profile\.premiumUntil : null/g) || []).length;
  assert.ok(n >= 3, `premiumUntil surfaced in every profile-based response path (found ${n})`);
  const lib = read("../client/src/lib/whop.ts");
  assert.ok(lib.includes("premiumUntil: number | null"), "WhopSubscription type carries premiumUntil");
  assert.ok(lib.includes("premiumUntil: typeof d.premiumUntil === \"number\" ? d.premiumUntil : null"), "parse keeps the field");
  assert.ok(lib.includes("whopFormatExpiry"), "date+time formatter exists (owner asked for the EXACT date)");
  const page = read("../client/src/pages/PremiumPage.tsx");
  assert.ok(page.includes("whopFormatExpiry(premiumUntil"), "Get Premium renders the expiry");
  const lang = read("../client/src/lib/language-context.tsx");
  assert.ok((lang.match(/whopExpires:/g) || []).length === 4, "expiry label in all 4 languages");
});

test("P103 phone dashboard: tracker countdown rides the header, stats share one row", () => {
  const tracker = read("../client/src/components/dashboard/SessionTracker.tsx");
  assert.ok(tracker.includes("sm:hidden"), "compact countdown visible ONLY on phones");
  assert.ok(tracker.includes("hidden items-center justify-end gap-1.5 text-[11px] text-muted-foreground sm:flex"), "bottom countdown row removed on phones");
  const dash = read("../client/src/pages/Dashboard.tsx");
  assert.ok(dash.includes("grid grid-cols-3 gap-2 sm:flex sm:flex-wrap"), "community stats: one 3-col row on phones");
  assert.ok(dash.includes("flex flex-nowrap gap-1 overflow-x-auto rounded-lg bg-secondary/60"), "period selector: ONE nowrap row (P104 fix — display:flex was missing)");
  const cards = read("../client/src/components/dashboard/StatsCards.tsx");
  assert.ok(cards.includes("grid grid-cols-3 md:grid-cols-3 gap-2 md:gap-6"), "PNL/WinRate/Trades cards: single compact row");
  assert.ok(cards.includes("hidden md:block text-sm text-muted-foreground mt-2"), "the verbose wins line is phone-hidden");
});

test("P103 phone terminal: top strip gone, account chip before Indicators, FAB relocated", () => {
  const shell = read("../client/src/components/terminal/mobile/MobileTerminalShell.tsx");
  assert.ok(!shell.includes("ask</span>"), "ask/bid display removed from the shell");
  assert.ok(!shell.includes("on-demand timeframe row"), "strip TF row removed");
  assert.ok(shell.includes("ToolbarSlotsContext.Provider"), "shell provides the toolbar slots");
  assert.ok(shell.includes("accountChip"), "account switcher rides the chart toolbar");
  assert.ok(shell.includes('aria-label="Account — balance, equity, margin"'), "chip keeps its accessible label");
  const slots = read("../client/src/components/terminal/chart/ToolbarSlots.tsx");
  assert.ok(slots.includes("accountSlot"), "slot contract exists");
  const toolbar = read("../client/src/components/terminal/chart/ChartToolbar.tsx");
  const before = toolbar.indexOf("{slots?.accountSlot}");
  const indicators = toolbar.indexOf("Indicator library");
  assert.ok(before > 0 && indicators > before, "account chip renders BEFORE the Indicators button");
  const chart = read("../client/src/components/terminal/PriceChart.tsx");
  assert.ok(chart.includes("bottom-9 left-1.5"), "pencil FAB relocated to the chart's bottom-left corner");
  assert.ok(!chart.includes("left-1.5 top-1/2"), "old mid-left FAB position gone");
});

test("P103 phone terminal: shorter SELL/BUY bar + parallel chart boot", () => {
  const bar = read("../client/src/components/terminal/mobile/ExecutionBar.tsx");
  assert.ok(!bar.includes("h-12"), "old tall buttons gone");
  assert.ok((bar.match(/h-10 min-w-0 flex-1/g) || []).length === 2, "both SELL and BUY are h-10");
  const page = read("../client/src/pages/TerminalPage.tsx");
  // P113 (owner) — the gate is GONE on every viewport: desktop used to sit on
  // a full-page spinner for the whole accounts round-trip before the chart
  // could even mount. Assert the spinner gate no longer exists.
  assert.ok(!page.includes('loading && !account && mode === "live"'), "no viewport blocks the chart on the accounts round-trip");
  assert.ok(!page.includes("loading…"), "the full-page loading… gate is removed");
  assert.ok(page.includes("P113 (owner): desktop now skips it too") || page.includes("desktop now skips it too"), "the gate removal is documented");
});
