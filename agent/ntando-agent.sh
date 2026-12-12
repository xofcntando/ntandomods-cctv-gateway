#!/usr/bin/env bash
# NtandoMods push agent - run this ON the car/robot/camera site. Works behind 4G/CGNAT: it only makes
# outbound HTTPS requests, so no public IP or port forwarding is needed. Needs: ffmpeg, curl.
#
#   GATEWAY=https://cctvmods.camdvr.org CAM_ID=abcd1234 KEY=xxxxxxxx SOURCE=/dev/video0 ./ntando-agent.sh
#
# SOURCE can be a USB/Pi camera (/dev/video0) or a local stream (rtsp://192.168.x.x/...).
# Optional: BITRATE=600k WIDTH=640 FPS=15 (used when encoding, keep low on mobile data)
set -u
: "${GATEWAY:?set GATEWAY}"; : "${CAM_ID:?set CAM_ID}"; : "${KEY:?set KEY}"; : "${SOURCE:?set SOURCE}"
BITRATE="${BITRATE:-600k}"; WIDTH="${WIDTH:-640}"; FPS="${FPS:-15}"
OUT="${GATEWAY%/}/api/ingest/${CAM_ID}/${KEY}/index.m3u8"

case "$SOURCE" in
  rtsp*|http*) IN=(-rtsp_transport tcp -i "$SOURCE"); VIDEO=(-c:v copy) ;;      # camera already H.264: no CPU used
  /dev/video*) IN=(-f v4l2 -framerate "$FPS" -i "$SOURCE")
               VIDEO=(-c:v libx264 -preset ultrafast -tune zerolatency -pix_fmt yuv420p -b:v "$BITRATE" -maxrate "$BITRATE" -bufsize "$BITRATE" -g "$FPS" -vf "scale=${WIDTH}:-2") ;;
  *) IN=(-i "$SOURCE"); VIDEO=(-c:v libx264 -preset ultrafast -tune zerolatency -pix_fmt yuv420p -b:v "$BITRATE" -g "$FPS" -vf "scale=${WIDTH}:-2") ;;
esac

while true; do
  echo "[agent] streaming $SOURCE -> $OUT"
  ffmpeg -hide_banner -loglevel warning -nostdin "${IN[@]}" "${VIDEO[@]}" -an \
    -f hls -hls_time 1 -hls_list_size 5 -hls_flags delete_segments+independent_segments \
    -method PUT -http_persistent 1 "$OUT"
  echo "[agent] stopped, retrying in 3s"; sleep 3      # reconnects automatically after signal loss
done
