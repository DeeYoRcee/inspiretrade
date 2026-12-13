// P140-1 — SECOND AI pass for even sharper wallpapers: the current 4K
// renders are downscaled to the model's 1344x768 input, re-enhanced, and
// post-processed back to 3840x2160 with a stronger final unsharp.
import ZAI from "/home/z/.bun/install/global/node_modules/z-ai-web-dev-sdk/dist/index.js";
import fs from "fs";
import { execSync } from "child_process";

const BG = "/home/z/my-project/client/public/backgrounds";
const IN = "/tmp/p140ai";
const OUT = "/tmp/p140ai";
fs.mkdirSync(IN, { recursive: true });

// pass-2 prompts: push sharpness/micro-detail further, composition frozen
const JOBS = [
  ["fallen-crown.jpg", "fallen-crown.png", "Dark medieval knight king raising a fallen golden crown over a field of helmets and swords under a stormy sky"],
  ["crimson-moon.jpg", "crimson-moon.png", "Samurai warrior with a katana under a giant glowing crimson blood-red moon, red flower field and a dark tree silhouette"],
  ["gt3-rs.jpg", "gt3-rs.png", "White Porsche 911 GT3 RS sports car side profile with large rear wing on a dark reflective studio background"],
];
const COMMON = "Pass-2 ultra-sharpening enhancement: make this artwork dramatically crisper with razor-sharp micro-detail and refined textures, higher clarity and punchy contrast, zero noise, zero artifacts, keep the EXACT same composition, framing, colors, lighting and subject completely unchanged, no added text, no watermark";

// prepare 1344x768 inputs from the current 4K renders
for (const [src] of JOBS) {
  execSync(`python3 -c "from PIL import Image; im=Image.open('${BG}/${src}').convert('RGB'); im.resize((1344,768), Image.LANCZOS).save('${IN}/in-${src}', quality=92)"`);
}

const zai = await ZAI.create();
for (const [src, dst, subject] of JOBS) {
  const b64 = fs.readFileSync(`${IN}/in-${src}`).toString("base64");
  let done = false, lastErr;
  for (let attempt = 1; attempt <= 3 && !done; attempt++) {
    try {
      const res = await zai.images.generations.edit({
        prompt: `${subject}, ${COMMON}`,
        images: [{ url: `data:image/jpeg;base64,${b64}` }],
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
