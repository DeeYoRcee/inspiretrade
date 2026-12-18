import { chromium } from "playwright";
import { readFileSync } from "fs";
const js = readFileSync("/tmp/p185-visual/out/p185v.js", "utf8");
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
const errors = [];
page.on("pageerror", (e) => errors.push("PAGEERROR: " + String(e).slice(0, 900)));
page.on("console", (m) => { if (m.type() === "error") errors.push("CONSOLE: " + m.text().slice(0, 600)); });
await page.route("**/*", (route) => {
  if (route.request().url().endsWith("/h.html")) {
    route.fulfill({ body: `<html><body style="margin:0;background:#0b1220"><div id="root"></div></body></html>`, contentType: "text/html" });
  } else { route.fulfill({ body: "", contentType: "text/plain" }); }
});
await page.goto("https://localhost/h.html");
await page.addScriptTag({ content: "window.process = window.process || { env: {} };" });
await page.addScriptTag({ content: js });
await page.waitForTimeout(1500);
const len = await page.evaluate(() => (document.getElementById("root")?.innerHTML || "").length);
console.log("root html length:", len);
await page.screenshot({ path: "/tmp/render/p185-levels.png", fullPage: false });
for (const e of errors.slice(0, 8)) console.log(e);
await browser.close();
