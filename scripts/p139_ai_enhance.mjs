// P139-1 — AI-enhance the three wallpapers via z-ai-web-dev-sdk (backend),
// base64 data URLs for the local sources (the CLI dropped local files).
import ZAI from "/home/z/.bun/install/global/node_modules/z-ai-web-dev-sdk/dist/index.js";
import fs from "fs";

const UP = "/home/z/my-project/upload";
const OUT = "/tmp/p139ai";
fs.mkdirSync(OUT, { recursive: true });

const COMMON = "Ultra-detailed professional enhancement: sharpen and upscale this artwork to crisp 4K quality, refine fine details and textures, rich cinematic contrast, clean noise-free gradients, keep the EXACT same composition, subject, colors and mood completely unchanged, no added text, no watermark, no border";
const JOBS = [
  ["fallen crown.jfif", "fallen-crown.png", "Dark medieval knight king with fallen golden crown artwork"],
  ["Без названия (2).jfif", "crimson-moon.png", "Fierce warrior under a giant crimson blood-red moon artwork"],
  ["Без названия (3).jfif", "gt3-rs.png", "Porsche 911 GT3 RS racing car artwork"],
];

const zai = await ZAI.create();
for (const [src, dst, subject] of JOBS) {
  const b64 = fs.readFileSync(`${UP}/${src}`).toString("base64");
  const dataUrl = `data:image/jpeg;base64,${b64}`;
  let done = false, lastErr;
  for (let attempt = 1; attempt <= 3 && !done; attempt++) {
    try {
      const res = await zai.images.generations.edit({
        prompt: `${subject}, ${COMMON}`,
        images: [{ url: dataUrl }],
        size: "1344x768",
      });
      const buf = Buffer.from(res.data[0].base64, "base64");
      if (buf.length < 10000) throw new Error("suspiciously small output");
      fs.writeFileSync(`${OUT}/${dst}`, buf);
      console.log("OK", dst, buf.length, "bytes");
      done = true;
    } catch (e) {
      lastErr = e;
      console.error(`attempt ${attempt} failed:`, String(e?.message || e).slice(0, 160));
      await new Promise(r => setTimeout(r, 1500 * attempt));
    }
  }
  if (!done) { console.error("FAILED", src, String(lastErr?.message || lastErr).slice(0, 200)); process.exit(1); }
}
console.log("ALL DONE");
