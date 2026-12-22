/**
 * P185 R1 (owner, SEO migration brief §2) — INITIAL-HTML canonicals for every
 * public route.
 *
 * The SPA serves one index.html for all URLs; its static head carries the
 * homepage canonical. React's runtime applySeo() fixes the head AFTER
 * hydration, but Google Search Console's "user-declared canonical" frequently
 * comes from the INITIAL response — so /free-trading-terminal was declared
 * canonical "/" and consolidated into the homepage.
 *
 * This postbuild step writes dist/<route>/index.html for every sitemap URL
 * with the route's OWN absolute self-canonical (inspiretrade.app only, path
 * preserved, no tracking params, no trailing slash) + matching og:url.
 * Vercel serves these static files in preference to the SPA rewrite, so the
 * initial HTML response carries the correct declarations; hydration then
 * keeps them in sync (applySeo uses the same SITE base).
 */
import { readFileSync, writeFileSync, mkdirSync } from "fs";
import { dirname, join } from "path";

const DIST = new URL("../dist/", import.meta.url).pathname;
const SITE = "https://inspiretrade.app";

const base = readFileSync(join(DIST, "index.html"), "utf8");
const sitemap = readFileSync(join(DIST, "sitemap.xml"), "utf8");

// the sitemap is the single source of public routes — the exact paths Google
// is told to crawl. No trailing slashes, no query/hash.
const routes = [...sitemap.matchAll(/<loc>https:\/\/inspiretrade\.app(\/[^<]*)<\/loc>/g)]
  .map((m) => m[1].replace(/\/+$/, ""))
  .filter((p) => p !== "" && p !== "/");

let wrote = 0;
for (const route of routes) {
  const url = `${SITE}${route}`;
  let html = base
    // self-canonical for this exact route (replace the homepage declaration)
    .replace(/<link rel="canonical" href="[^"]*" \/>/, `<link rel="canonical" href="${url}" />`)
    // og:url follows the route
    .replace(/<meta property="og:url" content="[^"]*" \/>/, `<meta property="og:url" content="${url}" />`);

  // sanity: the injected declarations MUST exist — never ship a copy with the
  // homepage canonical left inside
  if (!html.includes(`rel="canonical" href="${url}"`)) throw new Error(`canonical injection failed for ${route}`);
  if (!html.includes(`og:url" content="${url}"`)) throw new Error(`og:url injection failed for ${route}`);
  if (html.includes("inspiretrade.site")) throw new Error(`stale .site reference in ${route}`);

  const file = join(DIST, route, "index.html");
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, html);
  wrote++;
}
console.log(`[p185-prerender] wrote ${wrote} route pages with self-canonicals`);
