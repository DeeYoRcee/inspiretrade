#!/bin/bash
# P139-1 — AI-enhance the three wallpapers (super-resolution style cleanup),
# then post-process to 3840x2160 and swap into client/public/backgrounds/.
set -e
OUT=/tmp/p139ai
mkdir -p "$OUT"
UP="/home/z/my-project/upload"
BG="/home/z/my-project/client/public/backgrounds"

PROMPT_COMMON="Ultra-detailed professional enhancement: sharpen and upscale this artwork to crisp 4K quality, refine fine details and textures, rich cinematic contrast, clean noise-free gradients, keep the EXACT same composition, subject, colors and mood completely unchanged, no added text, no watermark, no border"

echo "== fallen-crown =="
z-ai image-edit -p "Dark medieval knight king with fallen golden crown artwork, $PROMPT_COMMON" -i "$UP/fallen crown.jfif" -o "$OUT/fallen-crown.png" -s 1344x768

echo "== crimson-moon =="
z-ai image-edit -p "Fierce warrior under a giant crimson blood-red moon artwork, $PROMPT_COMMON" -i "$UP/Без названия (2).jfif" -o "$OUT/crimson-moon.png" -s 1344x768

echo "== gt3-rs =="
z-ai image-edit -p "Porsche 911 GT3 RS racing car artwork, $PROMPT_COMMON" -i "$UP/Без названия (3).jfif" -o "$OUT/gt3-rs.png" -s 1344x768

ls -la "$OUT"
