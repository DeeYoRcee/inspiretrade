// P184 R2 (owner) — remove the leftover shoulder/cloak from the skywalker
// background via the image-edit SDK (base64 input).
import ZAI from "z-ai-web-dev-sdk";
import fs from "fs";

const src = "client/public/backgrounds/skywalker.jpg";
const b64 = fs.readFileSync(src).toString("base64");
const zai = await ZAI.create();
const res = await zai.images.generations.edit({
  prompt: "Remove the dark cloak and shoulder at the bottom and lower-left of the image entirely. Keep ONLY the man's head with curly hair on a plain dark black background. Keep the head, face and hair exactly as they are — same pose, same red cinematic lighting, same framing.",
  images: [{ url: `data:image/jpeg;base64,${b64}` }],
  size: "864x1152",
});
const out = res?.data?.[0]?.base64;
if (!out) throw new Error("no image returned: " + JSON.stringify(res).slice(0, 300));
fs.writeFileSync("/tmp/render/skywalker-edit.png", Buffer.from(out, "base64"));
console.log("saved /tmp/render/skywalker-edit.png");
