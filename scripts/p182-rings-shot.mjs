// P182 — screenshot the rings harness.
import { chromium } from "playwright";
import { readFileSync } from "fs";

const js = readFileSync("/tmp/p182-rings/p182rings.js", "utf8");
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 460 } });
await page.route("**/*", (route) => {
  if (route.request().url().endsWith("/harness.html")) {
    route.fulfill({ body: `<html><head><style>
  .relative{position:relative}.block{display:block}.w-fit{width:fit-content}.w-full{width:100%}.aspect-square{aspect-ratio:1/1}
  .absolute{position:absolute}.left-\\1\\2{left:50%}.top-\\1\\2{top:50%}
  .-translate-x-\\1\\2{--tw-translate-x:-50%}.-translate-y-\\1\\2{--tw-translate-y:-50%}
  .left-\\1\\2,.-translate-x-\\1\\2{transform:translate(var(--tw-translate-x,0),var(--tw-translate-y,0))}
  .pointer-events-none{pointer-events:none}.overflow-visible{overflow:visible}.z-10{z-index:10}
  @keyframes p182-ring-rotor{from{transform:rotate(0)}to{transform:rotate(360deg)}}
  .p182-ring-rotor{transform-box:view-box;transform-origin:50% 50%;animation:p182-ring-rotor 24s linear infinite}
  @keyframes p182-ring-pulse{0%,100%{opacity:.45}50%{opacity:1}}
  .p182-ring-pulse{animation:p182-ring-pulse 3.6s ease-in-out infinite}
  @keyframes p182-ring-breathe{0%,100%{opacity:1}50%{opacity:.82}}
  .p182-ring-breathe{animation:p182-ring-breathe 5.5s ease-in-out infinite}
</style></head><body style="margin:0"><div id="root"></div></body></html>`, contentType: "text/html" });
  } else {
    route.fulfill({ body: "", contentType: "text/plain" });
  }
});
await page.goto("https://localhost/harness.html");
await page.addScriptTag({ content: "window.process = window.process || { env: {} };" }); // shim for bundled deps
page.on("pageerror", (e) => console.log("PAGEERROR:", String(e).slice(0, 300)));
page.on("console", (m) => { if (m.type() === "error") console.log("CONSOLE:", m.text().slice(0, 300)); });
await page.addScriptTag({ content: js });
await page.waitForTimeout(700);
const rootHtml = await page.evaluate(() => (document.getElementById("root")?.innerHTML || "").slice(0, 400));
console.log("ROOT:", rootHtml);
console.log("PROBE:", await page.evaluate(() => window.__probe));
console.log("root html length:", rootHtml);
await page.screenshot({ path: "/tmp/p182-rings/rings.png" });
console.log("screenshot saved");
await browser.close();
