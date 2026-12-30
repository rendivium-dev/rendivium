#!/bin/bash
# usage: ctl.sh build | wake BOX SIZE | quote BOX SIZE PROJECT_DIR | render BOX SIZE PROJECT_DIR [START END] | kilat BOX SIZE PROJECT_DIR | status BOX | file BOX OUT.mp4 [phone] | kill BOX     (SIZE = 12 or 24)
set -e; H=https://render-server.pages.dev/box; D=$(cd "$(dirname "$0")" && pwd)
call() { printf 'header = "authorization: Bearer %s"\n' "$(cat "$D/.token")" | curl -sS --max-time 180 -K - "$@"; }
case $1 in
  build) call -X POST $H/template/build;;
  wake) call -X POST "$H/$2/wake?size=$3";;
  render|quote|kilat) q="size=$3"; [ $1 = kilat ] && q="$q&seconds=$(grep -o 'data-composition-id="[^>]*' "$4/index.html" | head -1 | grep -o 'data-duration="[0-9.]*' | cut -d'"' -f2)"; [ -n "$6" ] && q="$q&start=$5&end=$6"; t=$(mktemp); COPYFILE_DISABLE=1 tar --no-xattrs --exclude out --exclude .hyperframes --exclude '*.log' --exclude node_modules --exclude '*.py' -czf "$t" -C "$4" .; call -X POST --data-binary @"$t" "$H/$2/$1?$q"; rm -f "$t";;
  file) call "$H/$2/file?copy=$4" -o "$3";;
  kill) call -X POST "$H/$2/kill";;
  *) call "$H/$2/status";;
esac
