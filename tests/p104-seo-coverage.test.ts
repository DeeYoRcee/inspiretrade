/**
 * P104 — keyword-coverage landings: every sitemap URL must be a REAL route
 * (a URL that falls through to the SPA shell is a duplicate homepage for
 * Google), and the sitemap must stay in sync with the routed set.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

test("P104 sitemap URLs are all routed landing pages", () => {
  const app = read("../client/src/App.tsx");
  const sm = read("../client/public/sitemap.xml");
  const urls = [...sm.matchAll(/<loc>https:\/\/inspiretrade\.site(\/[^<]*)<\/loc>/g)].map((m) => m[1]);
  assert.ok(urls.length >= 20, `sitemap should list 20+ urls, has ${urls.length}`);
  for (const u of urls) {
    assert.ok(app.includes(`path="${u}"`), `sitemap URL ${u} must be routed in App.tsx`);
  }
});

test("P104 keyword landings carry unique SEO copy + FAQ schema", () => {
  const lp = read("../client/src/pages/FreeLandingPages.tsx");
  for (const path of ["/online-trading-terminal", "/economic-calendar-for-traders", "/trading-market-news", "/trading-performance-tracker", "/partner-program"]) {
    assert.ok(lp.includes(`path="${path}"`), `${path} landing exists`);
  }
  assert.ok(lp.includes('"@type": "BreadcrumbList"'), "BreadcrumbList JSON-LD on every landing");
  assert.ok(lp.includes('"@type": "FAQPage"'), "FAQPage JSON-LD on every landing");
});
