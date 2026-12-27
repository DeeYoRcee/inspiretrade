import ZAI from 'z-ai-web-dev-sdk';
import fs from 'fs';
const zai = await ZAI.create();
const r = await zai.images.generations.create({
  prompt: "Ultra-sharp photorealistic cinematic 3D render of a luxury trading room at night, EXACT composition: huge professional trading desk on the LEFT with THREE ENORMOUS glowing monitors dominating the left half, screens showing large crisp green candlestick charts and market data panels, black ergonomic gaming chair in front, floor-to-ceiling futuristic windows on the RIGHT with a photorealistic planet Earth with visible white cloud swirls and atmospheric rim glow, realistic decorated Christmas tree with warm golden fairy lights and a gold star on the FAR RIGHT, elegant wrapped gift boxes with emerald ribbons under the tree, sharp textures, crisp reflections on dark floor, deep black and charcoal environment, soft emerald ambient lighting, tack-sharp focus, high dynamic range, no text, no people",
  size: '2048x1152'
});
fs.writeFileSync('client/public/img/trading-room-2k.png', Buffer.from(r.data[0].base64, 'base64'));
console.log('saved 2048x1152');
