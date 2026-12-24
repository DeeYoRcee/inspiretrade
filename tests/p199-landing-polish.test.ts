/**
 * P199 — landing polish batch: theme dots for the P150+ video themes, the
 * levels titles&frames previews removed, card/crypto deposit copy simplified
 * (402pay reads "Crypto" to customers), a Crypto method on the prop purchase
 * dialog, and the landing hero: ONE seamless #09090c background with a
 * full-page glow layer + a real-data live price strip under the header.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "fs";
const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

test("P199 §1 — every dashboard theme chip has a colored dot", () => {
  const css = read("../client/src/index.css");
  // the owner's colorless list: Seamless, Queen, Moonlight, Campfire,
  // Rainy City, Fallen Knight, Lake, Mountains
  for (const th of ["seamless", "lake", "queen", "moonlight", "campfire", "mountains", "rainy-city", "fallen-knight-hd"]) {
    assert.ok(css.includes(`.theme-dot-${th} {`), `dot color for ${th}`);
  }
});

test("P199 §2 — levels titles & frames: the duplicated previews are gone", () => {
  const page = read("../client/src/pages/LevelsPage.tsx");
  assert.ok(!page.includes("ProfileFrame frame={title.frame}"), "no mini frame preview in the tiles");
  assert.ok(page.includes("titlesTitle"), "the section itself stays");
});

test("P199 §3 — card deposit copy is short; 402pay reads Crypto; the verify-note is gone", () => {
  const lang = read("../client/src/lib/language-context.tsx");
  const cardNotes = (lang.match(/depositCardFeeNote: "/g) || []).length;
  const cryptoNotes = (lang.match(/depositCryptoNote: "/g) || []).length;
  assert.equal(cardNotes, 4, "card note in all 4 languages");
  assert.equal(cryptoNotes, 4, "crypto note in all 4 languages");
  assert.ok(!lang.includes("Crypto payments are recommended"), "the long crypto-recommendation sentence is gone");
  assert.ok(!lang.includes("credited after the payment is verified") || !read("../client/src/pages/WalletPage.tsx").includes('t("depositInstantNote")'), "the verify-note never renders (text may stay as an unused key)");
  assert.equal((lang.match(/payWithCard: "Crypto",/g) || []).length, 4, "the 402pay rail label = Crypto (×4)");
  assert.equal((lang.match(/payWith402: "Crypto",/g) || []).length, 4, "the deposit method label = Crypto (×4)");
  const wallet = read("../client/src/pages/WalletPage.tsx");
  assert.ok(!wallet.includes('t("depositInstantNote")'), "the verify-note paragraph no longer renders");
  assert.ok(wallet.includes('payProvider === "card" ? t("depositCardFeeNote") : payProvider === "pay402" ? t("depositCryptoNote")'), "card/crypto each get their one-liner");
  assert.ok(!wallet.includes(" · 402pay · "), "history rows read Crypto");
});

test("P199 §4 — prop purchase carries a Crypto method riding the 402pay rail", () => {
  const dlg = read("../client/src/components/prop/PropPurchaseDialog.tsx");
  assert.ok(dlg.includes('"wallet" | "card" | "crypto" | "p2p"'), "4 methods");
  assert.ok(dlg.includes('setPayWith("crypto")') && dlg.includes("payWithCryptoLabel"), "the Crypto button exists");
  assert.ok(dlg.includes('payWith: payWith === "crypto" ? "pay402" : "card"'), "crypto routes through the 402pay rail");
  assert.ok(dlg.includes('payWith !== "wallet" && data?.checkoutUrl'), "card AND crypto redirect to the hosted checkout");
});

test("P199 §5 — ONE seamless hero: no per-half backgrounds/borders, full-page glow", () => {
  const page = read("../client/src/pages/AuthPage.tsx");
  assert.ok(page.includes("bg-[#09090c]"), "single page background");
  assert.ok(page.includes("radial-gradient(ellipse 60% 75% at 75% 80%, rgba(47,224,176,0.16), transparent)"), "teal glow pool");
  assert.ok(page.includes("radial-gradient(ellipse 58% 70% at 45% 20%, rgba(77,141,255,0.14), transparent)"), "blue glow pool");
  assert.ok(page.includes("pointer-events-none absolute inset-0 z-0"), "glow layer behind all content, non-interactive");
  assert.ok(!page.includes("radial-gradient(1100px 500px"), "left column private gradient removed");
  assert.ok(!page.includes("radial-gradient(700px 420px"), "auth panel private wash removed");
  assert.ok(!page.includes("border-l border-border/40") && !page.includes("border-r border-border/40"), "no column split borders");
  // P237 (owner) — the candle animations were replaced by the 3D Earth hero
  assert.ok(page.includes("<HeroGlobe"), "the hero visual is the P237 globe");
  // P200 — the strip is a 32px marquee now; the art container cleared it at 104px
  assert.ok(page.includes("top-[104px]") && page.includes("h-8 sm:top-[72px]"), "the art container starts below the thin strip");
});

test("P199 §6 — the live price strip: real /api/quotes batch data, no fake prices", () => {
  const strip = read("../client/src/components/landing/HeroPriceStrip.tsx");
  for (const s of ["XAUUSD", "EURUSD", "GBPUSD", "BTCUSD", "NAS100"]) {
    assert.ok(strip.includes(`"${s}"`), `${s} on the strip`);
  }
  assert.ok(strip.includes("/api/quotes?symbols="), "the project's own batch quote source");
  assert.ok(strip.includes("#2fe0b0") && strip.includes("#ff6b6b"), "green/red change colors");
  assert.ok(strip.includes('"—"'), "unavailable → em dash, never a fake number");
  assert.ok(!strip.includes("Math.random"), "no synthetic prices");
  // P200 — the strip is a seamless LTR marquee (two identical halves), 30s loop
  assert.ok(strip.includes("strip-marquee-track"), "marquee track classes");
  assert.ok(strip.includes("half(false)") && strip.includes("half(true)"), "two identical halves for the seamless loop");
  assert.ok(strip.includes("overflow-hidden"), "overflow stays inside the strip");
  assert.ok(strip.includes("#111115") && strip.includes("#2a2a30"), "strip chrome per the brief");
  const page = read("../client/src/pages/AuthPage.tsx");
  assert.ok(page.includes("<HeroPriceStrip"), "the strip is mounted on the landing");
  const quotes = read("../api/_src/quotes.ts");
  const hu = quotes.indexOf("quotesHandler = async");
  assert.ok(quotes.indexOf("// P199 — PUBLIC", hu) > -1, "the batch branch is public");
  assert.ok(quotes.indexOf("await requireUser(req);", hu) > quotes.indexOf("Batch quote mode", hu), "public batch precedes the authed section");
});
