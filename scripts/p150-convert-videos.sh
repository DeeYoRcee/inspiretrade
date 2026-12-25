#!/bin/bash
# P150 prep — compress the 4 owner-supplied live wallpapers to the site's
# video-theme profile (h264 720p, no audio, faststart) like knight/liquid etc.
set -e
cd /home/z/my-project
conv() {
  local src="$1" out="$2" crf="$3"
  ffmpeg -y -v error -i "upload/$src" -vf "scale=-2:720" -c:v libx264 -crf "$crf" -preset veryslow -an -movflags +faststart "client/public/videos/$out"
  ls -la "client/public/videos/$out"
}
conv "seamless.mp4" "seamless.mp4" 30
conv "misty-lake-live-wallpaper-bright-wallsflow-com.mp4" "lake.mp4" 30
conv "rxaop6mewb-neon-queen-live-wallpaper-wallsflow-com.mp4" "queen.mp4" 30
conv "ocean_and_moonlight_4k-wallsflow-com.mp4" "moonlight.mp4" 32
echo "ALL DONE"
