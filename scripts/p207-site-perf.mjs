/**
 * P207 §4 — production full-site perf probe (public pages; authed flows need
 * credentials that must not be exercised on real accounts). One pass per page:
 * navigation timing, FCP, resource transfer totals, horizontal overflow at
 * 1440 and 375. Usage: node scripts/p207-site-perf.mjs <url> <label>
 */
import { spawnSync } from "node:child_process";

const url = process.argv[2] || "https://inspiretrade.app/";
const label = process.argv[3] || url;

const EVAL = "(()=>{const nav=performance.getEntriesByType('navigation')[0]||{};const fcp=(performance.getEntriesByType('paint').find(p=>p.name==='first-contentful-paint')||{}).startTime||null;const res=performance.getEntriesByType('resource');const kb=(l)=>Math.round(l.reduce((a,r)=>a+(r.transferSize||0),0)/1024);const js=res.filter(r=>r.initiatorType==='script');const imgs=res.filter(r=>r.initiatorType==='img'||/\\.(png|jpe?g|webp|avif|svg)/.test(r.name));const vids=res.filter(r=>r.name.includes('/videos/'));return JSON.stringify({ttfb:Math.round(nav.responseStart||0),dcl:Math.round(nav.domContentLoadedEventEnd||0),load:Math.round(nav.loadEventEnd||0),fcp:Math.round(fcp||0)||null,reqTotal:res.length,jsKB:kb(js),jsCount:js.length,imgKB:kb(imgs),videoKB:kb(vids),videoCount:vids.length,hOverflow:document.documentElement.scrollWidth>document.documentElement.clientWidth+2,bodyChars:document.body.innerText.length,brokenImgs:[...document.images].filter(i=>i.complete&&i.naturalWidth===0).length});})()";

const measure = (w, h) => {
  for (const c of [
    ["set", "viewport", String(w), String(h)],
    ["open", url],
    ["sleep", "10"],
    ["eval", EVAL],
  ]) {
    const r = spawnSync("agent-browser", c, { timeout: 90000, encoding: "utf8" });
    if (c[0] === "eval") {
      const out = (r.stdout || "").trim();
      try {
        let v = JSON.parse(out);            // agent-browser eval prints a JSON string
        if (typeof v === "string") v = JSON.parse(v);
        return { viewport: `${w}x${h}`, ...(typeof v === "string" ? { raw: v } : v) };
      }
      catch { return { viewport: `${w}x${h}`, raw: (r.stdout || r.stderr || "eval failed").slice(0, 400) }; }
    }
  }
};

console.log(JSON.stringify({ label, url, desktop: measure(1440, 900), mobile: measure(375, 812) }, null, 2));
