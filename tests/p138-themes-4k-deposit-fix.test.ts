/**
 * P138 — (1) the three wallpapers re-rendered at 4K and clearly more visible
 * (brighter opacity, lighter veils, brighter terminal default);
 * (2) deposit approve/reject 500 fixed (TDZ bug in the status-claim
 * transaction); (3) after a P2P request the dialog shows Close + Support
 * buttons and the support chat auto-opens on the request thread.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";

const base = "../";
const read = (p: string): string => readFileSync(fileURLToPath(new URL(base + p, import.meta.url)), "utf8");
const size = (p: string): number => statSync(fileURLToPath(new URL(base + p, import.meta.url))).size;

test("P138 §1 — deposit approve/reject works again (TDZ bug fixed)", () => {
  const s = read("api/_src/admin/deposits.ts");
  assert.ok(!s.includes("current?.kind"), "the TDZ reference to the not-yet-declared `current` is gone");
  assert.ok(s.includes("cur?.kind !== \"prop\""), "the transaction callback reads its own value (cur)");
  assert.ok(s.includes("P138 fix"), "the fix is documented at the site");
  // the post-claim code still uses the committed snapshot (unchanged contract);
  // P141 added a resume branch that re-reads the row — both paths converge on it
  assert.ok(s.includes("current = claim.snapshot.val();"), "post-claim snapshot unchanged");
  assert.ok(s.includes("cur.status !== \"pending\""), "the atomic pending-claim is intact");
});

test("P138 §2 — support chat can be summoned programmatically", () => {
  const g = read("client/src/components/chat/GlobalChat.tsx");
  assert.ok(g.includes('addEventListener("inspire:open-support"'), "GlobalChat listens for inspire:open-support");
  assert.ok(g.includes('setOpen(true); setTab("support")'), "the event opens the support tab");
  assert.ok(g.includes('removeEventListener("inspire:open-support"'), "the listener is cleaned up");
});

test("P138 §3 — after a request: Close + Support buttons, support auto-opens", () => {
  const d = read("client/src/components/wallet/P2pDepositDialog.tsx");
  assert.ok(d.includes('setTimeout(() => window.dispatchEvent(new CustomEvent("inspire:open-support")), 500)'), "support auto-opens after submit");
  assert.ok(d.includes('{t("p2pOpenSupport")}'), "the Support button is present");
  assert.ok(d.includes('{t("close")}'), "the Close button is retained");
  assert.ok(d.includes('inspire:open-support")); onOpenChange(false)'), "the Support button opens the chat and closes the dialog");
  const l = read("client/src/lib/language-context.tsx");
  assert.equal((l.match(/p2pOpenSupport/g) || []).length, 3, "the label is translated in all three locales");
});

test("P138 §4 — the wallpapers are 4K and clearly more visible", () => {
  for (const f of ["client/public/backgrounds/fallen-crown.jpg", "client/public/backgrounds/crimson-moon.jpg", "client/public/backgrounds/gt3-rs.jpg"]) {
    assert.ok(size(f) >= 250000, `${f} is a 4K render (got ${size(f)} bytes)`);
  }
  // P143 — the wallpapers left the theme backdrop; the 4K renders serve the
  // profile catalog (brighter still: opacity 0.62 pins live there as tints)
  const tb = read("client/src/components/layout/ThemeBackdrop.tsx");
  assert.ok(!tb.includes("/backgrounds/"), "P143 — backdrop carries videos only");
  const pb = read("client/src/lib/profile-backgrounds.tsx");
  assert.ok(pb.includes('"/backgrounds/fallen-crown.jpg"') && pb.includes('"/backgrounds/crimson-moon.jpg"') && pb.includes('"/backgrounds/gt3-rs.jpg"'), "4K renders wired in the profile catalog");
  const pc = read("client/src/components/terminal/PriceChart.tsx");
  assert.ok(pc.includes("mergedSettings.bgOpacity ?? 0.78"), "terminal default 78% (P152 clarity pass — brighter default)");
  const sp = read("client/src/components/terminal/InstrumentSettingsPanel.tsx");
  assert.equal((sp.match(/global\.bgOpacity \?\? 0\.78/g) || []).length, 2, "settings slider default 78% (P152 clarity pass)");
});
