// P184 — screenshot the prestige/landing harness.
import { chromium } from "playwright";
import { readFileSync } from "fs";
const js = readFileSync("/tmp/p184-visual/p184v.js", "utf8");
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1180, height: 900 } });
await page.route("**/*", (route) => {
  if (route.request().url().endsWith("/h.html")) {
    route.fulfill({ body: `<html><head><style>
  .relative{position:relative}.block{display:block}.w-fit{width:fit-content}.w-full{width:100%}.aspect-square{aspect-ratio:1/1}
  .pointer-events-none{pointer-events:none}.overflow-visible{overflow:visible}.z-10{z-index:10}.z-0{z-index:0}
  .overflow-hidden{overflow:hidden}.rounded-2xl{border-radius:16px}.backdrop-blur-md{backdrop-filter:blur(12px)}
  @keyframes p182-ring-rotor{from{transform:rotate(0)}to{transform:rotate(360deg)}}
  .p182-ring-rotor{transform-box:view-box;transform-origin:50% 50%;animation:p182-ring-rotor 24s linear infinite}
  @keyframes p182-ring-pulse{0%,100%{opacity:.45}50%{opacity:1}}
  .p182-ring-pulse{animation:p182-ring-pulse 3.6s ease-in-out infinite}
</style></head><body style="margin:0"><div id="root"></div></body></html>`, contentType: "text/html" });
  } else {
    route.fulfill({ body: "", contentType: "text/plain" });
  }
});
await page.goto("https://localhost/h.html");
await page.addScriptTag({ content: "window.process = window.process || { env: {} };" });
page.on("pageerror", (e) => console.log("PAGEERROR:", String(e).slice(0, 300)));
page.on("console", (m) => { if (m.type() === "error") console.log("CONSOLE:", m.text().slice(0, 300)); });
await page.addScriptTag({ content: js });
await page.waitForTimeout(1200);
const len = await page.evaluate(() => (document.getElementById("root")?.innerHTML || "").length);
console.log("root html length:", len);
await page.screenshot({ path: "/tmp/render/p184-visual.png", fullPage: true });
await browser.close();
console.log("shot /tmp/render/p184-visual.png");
