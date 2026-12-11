#!/bin/bash
# P146 — compress the owner's uploaded live wallpapers into the site's
# /public/videos loops (720p, no audio, faststart, <=~4MB each).
# Fixes: 4 theme files were referenced but NEVER shipped (rain-traffic,
# sword, silver-surfer, porsche-rs -> 404 black backdrops), the knight loop
# carried the WRONG content, and the base rain/snow loops were missing too.
set -u
SRC=/home/z/my-project/upload
OUT=/home/z/my-project/client/public/videos
enc () { # src out seconds
  local in="$SRC/$1" out="$OUT/$2" t="$3"
  ffmpeg -y -v error -t "$t" -i "$in" -vf "scale=-2:720" -r 24 \
    -c:v libx264 -crf 30 -preset medium -profile:v high -pix_fmt yuv420p \
    -movflags +faststart -an "$out"
  printf "%-22s %s\n" "$2" "$(du -h "$out" | cut -f1)"
}
enc rain-in-the-heavy-traffic-pixel-wallsflow-com.mp4   rain-traffic.mp4  12
enc rain-in-the-heavy-traffic-pixel-wallsflow-com.mp4   rain.mp4          10
enc cs2-nuke-snowy-night-wallsflow-com.mp4              snow.mp4          10
enc vanquished-knight-dark-souls-hd-live.mp4            knight.mp4        16
enc anime-girl-sword-blue-eyes-live-wallpaper-wallsflow-com.mp4 sword.mp4 11
enc silver-surfer-space-stars-enhanced-wallsflow-com.mp4 silver-surfer.mp4 14
enc porsche-reflections-wallsflow-com.mp4               porsche-rs.mp4    11
enc 2b-blindfold-nier-automata-live-wallpaper-wallsflow-com.mp4 blindfold.mp4 14
enc cs2-nuke-snowy-night-wallsflow-com.mp4              cs2-nuke.mp4      14
enc liquid-silver-cosmic-statue-live-wallpaper-wallsflow-com.mp4 liquid.mp4 16
echo "--- all done ---"
for f in "$OUT"/*.mp4; do printf "%-24s %8s  " "$(basename "$f")" "$(du -h "$f" | cut -f1)"; ffprobe -v quiet -show_entries format=duration -of csv=p=0 "$f" | head -1; done
