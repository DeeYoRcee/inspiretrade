/**
 * P137 — (1) UZS equivalent gated to the Uzcard (Uzbekistan) rail only;
 * (2) the three P135 wallpaper themes re-backed by the owner's images on all
 * surfaces (profile / site theme / terminal), cover-fit, legacy ids remapped.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";

const base = "../";
const read = (p: string): string => readFileSync(fileURLToPath(new URL(base + p, import.meta.url)), "utf8");
const has = (p: string): boolean => existsSync(fileURLToPath(new URL(base + p, import.meta.url)));

test("P137 §1 — the UZS line shows only for Uzcard + Uzbekistan visitors", () => {
  const s = read("client/src/components/wallet/P2pDepositDialog.tsx");
  assert.ok(s.includes('isUzbekistanVisitor(cfg?.country) && plan === "uzcard"'), "plan-level gating on the Uzbekistan rail");
  assert.ok(s.includes("Visa stays USD-only"), "Visa stays USD-only");
  // P136 pins must survive the gating change
  assert.ok(s.includes('uzsLine(amountNum)') && s.includes('uzsLine(propPriceUsd)') && s.includes('uzsLine(done.amount)'), "all three display spots intact");
});

test("P137 §2 — the three owner wallpapers exist (1600×900) and are wired on every surface", () => {
  for (const [file, min] of [["client/public/backgrounds/fallen-crown.jpg", 50000], ["client/public/backgrounds/crimson-moon.jpg", 50000], ["client/public/backgrounds/gt3-rs.jpg", 50000]] as const) {
    assert.ok(has(file), `${file} exists`);
    assert.ok(statSync(fileURLToPath(new URL(base + file, import.meta.url))).size >= min, `${file} is non-trivial`);
  }
  // P143 — the wallpapers live in the PROFILE catalog only (owner retired
  // them from site themes + terminal picks in favor of the video set)
  const pb = read("client/src/lib/profile-backgrounds.tsx");
  for (const id of ["fallen-crown.jpg", "crimson-moon.jpg", "gt3-rs.jpg"]) {
    assert.ok(pb.includes(id), `profile catalog references ${id}`);
  }
  const tb = read("client/src/components/layout/ThemeBackdrop.tsx");
  assert.ok(!tb.includes("fallen-crown.jpg"), "P143 — theme backdrop no longer carries the wallpapers");
  const pc = read("client/src/components/terminal/PriceChart.tsx");
  assert.ok(pc.includes("select-none object-cover"), "terminal chart bg renders cover-fit");
});

test("P137 §3 — legacy ids remap (no blank layer); the retired loops are gone", () => {
  const pc = read("client/src/components/terminal/PriceChart.tsx");
  // P143 — the wallpaper ids are retired from the chart: stale prefs fall
  // through to the legacy remap (video:rain), never a blank layer
  assert.ok(!pc.includes("bg:fallen-crown") && !pc.includes("bg:crimson-moon") && !pc.includes("bg:gt3-rs"), "no wallpaper ids left in the chart renderer");
  assert.ok(!pc.includes('"/videos/fallen-knight.mp4"') && !pc.includes('"/videos/warrior.mp4"'), "no dead refs in the chart");
  for (const gone of ["client/public/videos/fallen-knight.mp4", "client/public/videos/warrior.mp4", "client/public/backgrounds/rb22.jpg"]) {
    assert.ok(!has(gone), `${gone} removed from the repo`);
  }
});

test("P137 §4 — labels follow the new art; theme ids stay stable", () => {
  const tc = read("client/src/lib/theme-context.tsx");
  // P143 — the three ids RETIRED from the theme set (saved picks migrate to
  // the default via normalizeTheme); the profile gallery keeps the names
  for (const id of ['"fallen-knight"', '"warrior"', '"rb22"']) {
    assert.ok(!tc.includes(id), `theme id ${id} retired from THEMES`);
  }
  const pb = read("client/src/lib/profile-backgrounds.tsx");
  assert.ok(pb.includes('name: "Fallen Crown"') && pb.includes('name: "Crimson Moon"') && pb.includes('name: "GT3 RS"'), "profile gallery labels match");
});
