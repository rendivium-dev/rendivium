# Runs once, in the box that becomes the saved snapshot.
set -eE
trap 'echo "{\"failed\":\"setup line $LINENO\"}" > /result.json' ERR
export DEBIAN_FRONTEND=noninteractive HYPERFRAMES_NO_TELEMETRY=1 DO_NOT_TRACK=1 HOME=/root
t0=$(date +%s.%N)
apt-get update -qq && apt-get install -y -qq chromium ffmpeg ca-certificates curl procps unzip >/dev/null
npm i -g --silent --no-audit --no-fund hyperframes@0.10.55
chown root:root / && chmod go-w /  # the image ships "/" owned by another id; HyperFrames refuses to install a browser under it
hyperframes browser ensure
mkdir -p /opt/smoke
cat > /opt/smoke/index.html <<'H'
<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0}#root{position:relative;width:1920px;height:1080px;background:#fff}#t{position:absolute;left:200px;top:400px;font:120px sans-serif}</style></head>
<body><div id="root" data-composition-id="main" data-start="0" data-duration="1" data-width="1920" data-height="1080"><div id="t" class="clip" data-start="0" data-duration="1" data-track-index="0">ready</div></div>
<script>window.__timelines={main:{duration:()=>1,time:()=>0,seek(){},pause(){},play(){},totalTime(){},getChildren:()=>[]}}</script></body></html>
H
hyperframes render /opt/smoke --quality delivery --workers 1 -o /tmp/smoke.mp4
ffprobe -v error -show_entries stream=width,height,nb_frames -of csv=p=0 /tmp/smoke.mp4
rm -rf /tmp/smoke.mp4 /var/lib/apt/lists/* /var/cache/apt/archives/*.deb /root/.npm/_cacache
mkdir -p /work && sync
awk -v a=$t0 -v b=$(date +%s.%N) -v disk="$(du -sxm / 2>/dev/null | cut -f1)" -v v="$(hyperframes --version 2>/dev/null | tail -1)" \
  'BEGIN{printf "{\"setup_s\":%.1f,\"disk_mb\":%d,\"hyperframes\":\"%s\"}", b-a, disk, v}' > /setup.json
cp /setup.json /result.json
