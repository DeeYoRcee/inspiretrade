/**
 * P143 — owner's theme & UI package pins:
 * A) Fallen Crown / Crimson Moon / GT3 RS RETIRED from site themes + terminal
 *    backgrounds (profile catalog keeps them);
 * B) Nebula + Gold removed from profile backgrounds; Owner upload/custom
 *    background blocks removed;
 * C) five video themes (Rainy Traffic brown/gray, Silver Surfer black/gray,
 *    Porsche black/gray-transparent, Vanquished Knight pink/black, Sword Girl
 *    blue/pink) wired into dashboard themes + terminal backgrounds + profile
 *    backgrounds;
 * D) community-stats pills sit right of the title;
 * E) the P2P route explains P2P (no crypto note);
 * F) the five video assets exist and are DISTINCT.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";

const base = "../";
const read = (p: string): string => readFileSync(fileURLToPath(new URL(base + p, import.meta.url)), "utf8");
const size = (p: string): number => statSync(fileURLToPath(new URL(base + p, import.meta.url))).size;
const buf = (p: string): Buffer => readFileSync(fileURLToPath(new URL(base + p, import.meta.url)));

test("P143 A — wallpaper themes retired from THEMES/VIP/labels/dots; kept in profile catalog", () => {
  const tc = read("client/src/lib/theme-context.tsx");
  for (const gone of ["fallen-knight", "warrior", "rb22"]) {
    assert.ok(!tc.includes(`"${gone}"`), `${gone} removed from the theme set`);
  }
  for (const th of ["rain-traffic", "silver-surfer", "porsche", "vanquished-knight", "sword-girl"]) {
    assert.ok(tc.includes(`"${th}"`), `${th} is a theme`);
  }
  assert.ok(tc.includes('"rain-traffic": "Rainy Traffic"') && tc.includes('"sword-girl": "Sword Girl"'), "labels present");
  // P146 — the owner locked the meta color to pink/black ("#170208")
  assert.ok(tc.includes('"vanquished-knight": "#170208"'), "pink/black meta color");
  const css = read("client/src/index.css");
  for (const th of ["rain-traffic", "silver-surfer", "porsche", "vanquished-knight", "sword-girl"]) {
    assert.ok(css.includes(`.theme-dot-${th} `), `dot for ${th}`);
  }
  assert.ok(!css.includes("theme-dot-warrior"), "old dots removed");
  const tb = read("client/src/components/layout/ThemeBackdrop.tsx");
  assert.ok(!tb.includes("THEME_IMAGES") && !tb.includes("imgConf"), "backdrop is video-only now");
  const pb = read("client/src/lib/profile-backgrounds.tsx");
  assert.ok(pb.includes('"/backgrounds/fallen-crown.jpg"'), "wallpapers LIVE ON in the profile catalog");
  // terminal background lists: wallpapers out, video set in
  for (const f of ["client/src/components/terminal/chart/ChartToolbar.tsx", "client/src/components/terminal/InstrumentSettingsPanel.tsx"]) {
    const s = read(f);
    assert.ok(!s.includes("bg:fallen-crown") && !s.includes("bg:gt3-rs"), `${f}: wallpaper picks removed`);
    assert.ok(s.includes("video:rain-traffic") && s.includes("video:sword"), `${f}: video set present`);
  }
  const pc = read("client/src/components/terminal/PriceChart.tsx");
  assert.ok(!pc.includes("CHART_BG_IMAGE"), "image map gone from the chart renderer");
  assert.ok(pc.includes('"video:porsche": "/videos/porsche-rs.mp4"'), "chart video map carries the new set");
  assert.ok(pc.includes('src={resolveProfileMediaSrc(bg) || undefined}'), "img branch serves custom media only");
});

test("P143 B — profile catalog: Nebula/Gold out, video set in, Sword Girl named; owner upload/custom UI gone", () => {
  const pb = read("client/src/lib/profile-backgrounds.tsx");
  assert.ok(!pb.includes('id: "gold"') && !pb.includes('id: "nebula"'), "gold + nebula removed");
  for (const id of ["rain-traffic", "silver-surfer", "porsche", "vanquished-knight"]) {
    assert.ok(pb.includes(`id: "${id}"`), `${id} in the profile catalog`);
  }
  assert.ok(pb.includes('name: "Sword Girl"'), "sword slot renamed per owner");
  const d = read("client/src/components/profile/BackgroundPickerDialog.tsx");
  assert.ok(!d.includes("upload video / image"), "owner upload block removed");
  assert.ok(!d.includes("custom background"), "owner custom-URL block removed");
  assert.ok(!d.includes("media-upload") && !d.includes("authedFetch"), "upload machinery gone");
  assert.ok(d.includes("PROFILE_BACKGROUNDS.map"), "the site gallery itself stays");
});

test("P143 C — five video themes wired with the owner's color brief", () => {
  const tb = read("client/src/components/layout/ThemeBackdrop.tsx");
  assert.ok(tb.includes('"rain-traffic": { src: "/videos/rain-traffic.mp4"'), "rainy traffic video theme");
  assert.ok(tb.includes('"vanquished-knight": { src: "/videos/knight.mp4"'), "vanquished knight plays the knight clip");
  assert.ok(tb.includes('"sword-girl": { src: "/videos/sword.mp4"'), "sword girl theme");
  // P146 — the owner LOCKED the brief: brown/AMBER, pink/black, BLUE (the
  // P143 gray/pink-mix veils retired); CS2 Nuke rides the Snow veil exactly
  assert.ok(tb.includes("rgba(158,108,26"), "brown/amber veil (rain, P146 brief; hue kept, alpha lightened by the P152+P157 clarity passes)");
  assert.ok(tb.includes("rgba(190,24,109"), "pink veil (vanquished knight, P146 brief; hue kept, alpha lightened by the P152+P157 clarity passes)");
  assert.ok(tb.includes("rgba(29,78,216"), "blue veil (sword girl, P146 brief; hue kept, alpha lightened by the P152+P157 clarity passes)");
  assert.ok(tb.includes("rgba(202,138,4"), "yellow veil (Blindfold, P146; hue kept, alpha lightened by the P152+P157 clarity passes)");
  assert.ok(tb.includes("rgba(148,163,184"), "silver veil (Liquid, P146; hue kept, alpha lightened by the P152+P157 clarity passes)");
  assert.ok(tb.includes('f1: { src: "/videos/f1.mp4"'), "f1 untouched");
  assert.ok(tb.includes("MoneyRainCanvas") && tb.includes("SnowCanvas"), "canvas themes untouched");
});

test("P143 D — community-stats pills right of the title; header far side free", () => {
  const d = read("client/src/pages/Dashboard.tsx");
  assert.ok(d.includes("the five period pills sit directly RIGHT of the"), "P143 marker");
  const i = d.indexOf('flex flex-wrap items-center gap-x-3 gap-y-2');
  assert.ok(i > 0, "left-aligned wrap header");
  assert.ok(d.slice(i - 400, i).includes("communityStats") || d.slice(i, i + 700).includes("communityStats"), "the header owns the row");
  assert.ok(!d.slice(i, i + 900).includes("justify-between"), "pills no longer pushed to the far edge");
});

test("P143 E — P2P route explains P2P (all four locales)", () => {
  const w = read("client/src/pages/WalletPage.tsx");
  // P199 (owner) — the note is route-specific across THREE rails now:
  // card → the short card line, crypto (the 402pay rail) → the short
  // crypto line, p2p → the P2P flow explanation
  assert.ok(w.includes('payProvider === "card" ? t("depositCardFeeNote") : payProvider === "pay402" ? t("depositCryptoNote") : t("depositP2pNote")'), "route-specific note (card/crypto/p2p)");
  const l = read("client/src/lib/language-context.tsx");
  assert.equal((l.match(/depositP2pNote:/g) || []).length, 4, "depositP2pNote in all four locales");
  assert.ok(l.includes("send the amount to the merchant's card"), "EN text describes the P2P flow");
  assert.equal((l.match(/depositCardFeeNote:/g) || []).length, 4, "card note kept for the card route");
});

test("P143 F (P146-refreshed) — the owner video assets EXIST; knight/sword clips are DISTINCT", () => {
  // P146 — every slot was re-encoded from the owner's ORIGINAL uploads
  // (720p CRF30); the minimums follow the shipped files, and the three NEW
  // clips (blindfold, cs2-nuke, liquid) join the set
  const files: Array<[string, number]> = [
    ["client/public/videos/knight.mp4", 400000],
    ["client/public/videos/sword.mp4", 60000],
    ["client/public/videos/rain-traffic.mp4", 900000],
    ["client/public/videos/silver-surfer.mp4", 250000],
    ["client/public/videos/porsche-rs.mp4", 120000],
    ["client/public/videos/blindfold.mp4", 900000],
    ["client/public/videos/cs2-nuke.mp4", 600000],
    ["client/public/videos/liquid.mp4", 2000000],
  ];
  const md5s = new Map<string, string>();
  for (const [f, min] of files) {
    const b = buf(f);
    assert.equal(b.slice(4, 8).toString("ascii"), "ftyp", `${f} is a real MP4`);
    assert.ok(size(f) >= min, `${f} size ${size(f)} >= ${min}`);
    md5s.set(f, createHash("md5").update(b).digest("hex"));
  }
  assert.notEqual(md5s.get("client/public/videos/knight.mp4"), md5s.get("client/public/videos/sword.mp4"), "vanquished knight and sword girl are different videos");
});
