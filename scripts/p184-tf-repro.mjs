// P184 — reproduce the instrument-settings crash: real test account → local
// app → /terminal → click the settings button → capture the page error.
import { chromium } from "playwright";

const API_KEY = "AIzaSyDu3WOrGfGgBRyOdWdtePbs7WwKFHqCQtg";
const email = `p184tf${Date.now()}@inspiretrade-test.com`;
const password = "P184!tf-" + Math.random().toString(36).slice(2, 10);
const signUp = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${API_KEY}`, {
  method: "POST", headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ email, password, returnSecureToken: true }),
}).then((r) => r.json());
if (!signUp.idToken) throw new Error("signUp failed: " + JSON.stringify(signUp).slice(0, 200));
console.log("account:", email);

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on("pageerror", (e) => errors.push("PAGEERROR: " + String(e).slice(0, 500)));
page.on("console", (m) => { if (m.type() === "error") errors.push("CONSOLE: " + m.text().slice(0, 400)); });

await page.goto("http://localhost:5173/", { waitUntil: "domcontentloaded", timeout: 60000 });
await page.waitForTimeout(2500);
// sign in through the UI (email/password — no OAuth popups on localhost)
await page.fill("#email", email);
await page.fill("#password", password);
await page.click('button[type="submit"]');
await page.waitForTimeout(4000);
console.log("url after login:", page.url());
await page.goto("http://localhost:5173/terminal", { waitUntil: "domcontentloaded" });
await page.waitForTimeout(5000);
const btn = await page.$('button[title^="Instrument settings"]');
console.log("settings button found:", !!btn);
if (btn) {
  await btn.click();
  await page.waitForTimeout(1800);
}
const reload = await page.evaluate(() => document.body.innerText.includes("reload") || document.body.innerText.includes("Reload"));
console.log("reload-app visible:", reload);
console.log("--- errors (first 6):");
for (const e of errors.slice(0, 6)) console.log(e);
await browser.close();
