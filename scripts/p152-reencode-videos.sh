#!/bin/bash
# P152 — owner: "hamma videolar xira qilib qo'shilgan — tiniqlashtirib chiq".
# Re-encode ALL 12 owner-supplied clips at 1080p (source-capped), crf 21,
# slow preset, no audio, faststart. Fallback to crf 24 if a file exceeds 8MB.
set -e
cd /home/z/my-project
enc() {
  local src="$1" out="$2"
  local tmp="/tmp/vc_$out"
  ffmpeg -y -v error -i "upload/$src" -vf "scale=-2:min(1080\,ih)" -c:v libx264 -crf 21 -preset slow -an -movflags +faststart "$tmp" 2>/dev/null || ffmpeg -y -v error -i "upload/$src" -vf "scale=-2:min(1080\,ih)" -c:v libx264 -crf 24 -preset slow -an -movflags +faststart "$tmp"
  local size=$(stat -c%s "$tmp")
  if [ "$size" -gt 8388608 ]; then
    ffmpeg -y -v error -i "upload/$src" -vf "scale=-2:min(1080\,ih)" -c:v libx264 -crf 24 -preset slow -an -movflags +faststart "$tmp"
    size=$(stat -c%s "$tmp")
  fi
  mv "$tmp" "client/public/videos/$out"
  echo "$out  $(numfmt --to=iec $size)"
}
enc "vanquished-knight-dark-souls-hd-live.mp4" "knight.mp4"
enc "anime-girl-sword-blue-eyes-live-wallpaper-wallsflow-com.mp4" "sword.mp4"
enc "rain-in-the-heavy-traffic-pixel-wallsflow-com.mp4" "rain-traffic.mp4"
enc "silver-surfer-space-stars-enhanced-wallsflow-com.mp4" "silver-surfer.mp4"
enc "porsche-reflections-wallsflow-com.mp4" "porsche-rs.mp4"
enc "2b-blindfold-nier-automata-live-wallpaper-wallsflow-com.mp4" "blindfold.mp4"
enc "cs2-nuke-snowy-night-wallsflow-com.mp4" "cs2-nuke.mp4"
enc "liquid-silver-cosmic-statue-live-wallpaper-wallsflow-com.mp4" "liquid.mp4"
enc "seamless.mp4" "seamless.mp4"
enc "misty-lake-live-wallpaper-bright-wallsflow-com.mp4" "lake.mp4"
enc "rxaop6mewb-neon-queen-live-wallpaper-wallsflow-com.mp4" "queen.mp4"
enc "ocean_and_moonlight_4k-wallsflow-com.mp4" "moonlight.mp4"
echo "ALL 12 DONE"
