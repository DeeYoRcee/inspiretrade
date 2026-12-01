#!/usr/bin/env bash
# P81 §3b — five NEW animated background videos (2 darker ones first).
# Small looping MP4s (10s, 640x360, morphing gradient fields) served from
# client/public/videos like the existing catalog picks.
set -euo pipefail
OUT=/home/z/my-project/client/public/videos
mkdir -p "$OUT"

# 1) Void — DARKEST: near-black blue plasma, very slow
ffmpeg -y -f lavfi -i "gradients=s=640x360:c0=0x030309:c1=0x0a0a1a:c2=0x141a33:nb_colors=3:speed=0.012:type=radial:seed=11:duration=10" \
  -vf "noise=alls=5:allf=t,vignette=PI/4,eq=brightness=-0.04:saturation=0.9" \
  -t 10 -r 24 -c:v libx264 -preset veryfast -crf 30 -pix_fmt yuv420p -movflags +faststart "$OUT/void.mp4"

# 2) Obsidian — DARK: charcoal with ember glow
ffmpeg -y -f lavfi -i "gradients=s=640x360:c0=0x060606:c1=0x1a0f08:c2=0x332012:nb_colors=3:speed=0.015:type=circular:seed=7:duration=10" \
  -vf "noise=alls=6:allf=t,vignette=PI/5,eq=brightness=-0.03:saturation=0.85" \
  -t 10 -r 24 -c:v libx264 -preset veryfast -crf 30 -pix_fmt yuv420p -movflags +faststart "$OUT/obsidian.mp4"

# 3) Pulse — emerald terminal pulse
ffmpeg -y -f lavfi -i "gradients=s=640x360:c0=0x03130a:c1=0x0b3d22:c2=0x146b3a:nb_colors=3:speed=0.03:type=linear:seed=3:duration=10" \
  -vf "noise=alls=4:allf=t,vignette=PI/4" \
  -t 10 -r 24 -c:v libx264 -preset veryfast -crf 30 -pix_fmt yuv420p -movflags +faststart "$OUT/pulse.mp4"

# 4) Vortex — cyan spiral swirl
ffmpeg -y -f lavfi -i "gradients=s=640x360:c0=0x020b14:c1=0x0a2a4a:c2=0x1668a8:nb_colors=3:speed=0.035:type=spiral:seed=5:duration=10" \
  -vf "noise=alls=4:allf=t,vignette=PI/4" \
  -t 10 -r 24 -c:v libx264 -preset veryfast -crf 30 -pix_fmt yuv420p -movflags +faststart "$OUT/vortex.mp4"

# 5) Quantum — magenta/violet plasma
ffmpeg -y -f lavfi -i "gradients=s=640x360:c0=0x0c0316:c1=0x4a1060:c2=0x9b2fa8:nb_colors=3:speed=0.028:type=radial:seed=9:duration=10" \
  -vf "noise=alls=4:allf=t,vignette=PI/4" \
  -t 10 -r 24 -c:v libx264 -preset veryfast -crf 30 -pix_fmt yuv420p -movflags +faststart "$OUT/quantum.mp4"

ls -la "$OUT"/{void,obsidian,pulse,vortex,quantum}.mp4
