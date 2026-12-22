// P141-5 — THIRD AI pass for the three wallpapers: the owner's complaint is
// XIRA (dull/dim). This pass is a VIVIDNESS pass on top of the two sharpening
// passes: brighter exposure, saturated colors, lifted shadows — same scenes,
// same composition, then post-processed to true 4K.
import ZAI from "/home/z/.bun/install/global/node_modules/z-ai-web-dev-sdk/dist/index.js";
import fs from "fs";
import { execSync } from "child_process";

const BG = "/home/z/my-project/client/public/backgrounds";
const IO = "/tmp/p141ai";
fs.mkdirSync(IO, { recursive: true });

const JOBS = [
  ["fallen-crown.jpg", "fallen-crown.png", "Dark medieval knight king raising a glowing golden crown over a field of helmets and swords under a dramatic stormy sky"],
  ["crimson-moon.jpg", "crimson-moon.png", "Samurai warrior with a katana under a giant glowing crimson blood-red moon, vivid red flower field and a dark tree silhouette"],
  ["gt3-rs.jpg", "gt3-rs.png", "White Porsche 911 GT3 RS sports car side profile with large rear wing, brilliant studio reflections on a dark background"],
];
const COMMON = "Vividness and clarity enhancement: make this artwork dramatically BRIGHTER and more VIVID — punchy saturated colors, lifted shadows, higher exposure, gleaming highlights, rich contrast, razor-sharp crisp micro-detail, zero noise, zero blur, zero artifacts. Keep the EXACT same composition, framing, subject and scene completely unchanged. No added text, no watermark";

for (const [src] of JOBS) {
  execSync(`python3 -c "from PIL import Image; im=Image.open('${BG}/${src}').convert('RGB'); im.resize((1344,768), Image.LANCZOS).save('${IO}/in-${src}', quality=92)"`);
}

const zai = await ZAI.create();
for (const [src, dst, subject] of JOBS) {
  const b64 = fs.readFileSync(`${IO}/in-${src}`).toString("base64");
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
      fs.writeFileSync(`${IO}/${dst}`, buf);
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
