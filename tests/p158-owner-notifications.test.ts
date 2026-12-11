/**
 * P158 (owner request, separate from the CPU audit) — notification settings
 * are REMOVED: everything is permanently enabled and not configurable.
 * Critical financial events were always unhideable; now EVERYTHING is.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const read = (p: string): string => readFileSync(fileURLToPath(new URL(p, import.meta.url)), "utf8");
const has = (p: string): boolean => existsSync(fileURLToPath(new URL(p, import.meta.url)));

test("P158 §0a — the prefs card and its settings UI no longer exist", () => {
  assert.ok(!has("../client/src/components/profile/NotificationPrefsCard.tsx"), "the settings card file is deleted");
  const prof = read("../client/src/pages/ProfilePage.tsx");
  assert.ok(!prof.includes("NotificationPrefsCard"), "Profile no longer mounts any notification settings");
  const bell = read("../client/src/components/layout/NotificationBell.tsx");
  assert.ok(!bell.includes("Notification settings"), "the bell has no settings entry");
});

test("P158 §0b — the gate is always-on and stores nothing", () => {
  const p = read("../client/src/lib/notification-prefs.ts");
  for (const k of ["trading", "challenges", "wallet", "rewards", "community", "sound", "inAppToast"]) {
    assert.ok(p.includes(`${k}: true`), `${k} is permanently on`);
  }
  assert.ok(p.includes("export async function hydrateNotifPrefs"), "the bell API keeps its shape");
  assert.ok(p.includes("return { ...NOTIF_PREFS_DEFAULTS };"), "hydrate always returns the full-on set");
  assert.ok(!p.includes("firebase/database"), "no RTDB prefs read/write at all");
  assert.ok(p.includes("return true;\n}"), "isNotifVisible lets every record render");
  // the bell still compiles against it
  const bell = read("../client/src/components/layout/NotificationBell.tsx");
  assert.ok(bell.includes("isNotifVisible"), "the bell keeps calling the (now always-true) gate");
});
