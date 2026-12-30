# Joins the rendered parts in /work/parts into one video: picture copied as it is, sound decoded, cut to the exact
# picture length, glued, brought to one loudness and encoded once. Also makes a small copy for phones and chats.
set -eE
trap 'echo "{\"failed\":\"join line $LINENO\"}" > /result.json' ERR
cd /work/parts
cpu() { awk '/^cpu /{print $2+$3+$4+$7+$8}' /proc/stat; }
c0=$(cpu); t0=$(date +%s.%N); : > v.txt; : > a.txt; sound=yes
for f in $(ls [0-9]*.mp4 | sort -n); do
  len=$(ffprobe -v error -select_streams v -show_entries stream=duration -of csv=p=0 "$f"); echo "file '$PWD/$f'" >> v.txt
  if [ -z "$(ffprobe -v error -select_streams a -show_entries stream=index -of csv=p=0 "$f")" ]; then sound=no; continue; fi
  ffmpeg -v error -y -i "$f" -vn -af "aresample=48000,apad=whole_dur=$len,atrim=0:$len" -ac 2 "$f.wav"; echo "file '$PWD/$f.wav'" >> a.txt
done
if [ $sound = yes ]; then
  ffmpeg -v error -y -f concat -safe 0 -i a.txt -c copy all.wav
  ffmpeg -hide_banner -i all.wav -af loudnorm=I=-15:TP=-2:LRA=9:print_format=json -f null - 2> m.txt
  m() { grep "\"$1\"" m.txt | grep -oE -- '-?[0-9.]+|-inf' | head -1; }
  if [ "$(m input_i)" = "-inf" ]; then af=anull; else af="loudnorm=I=-15:TP=-2:LRA=9:measured_I=$(m input_i):measured_TP=$(m input_tp):measured_LRA=$(m input_lra):measured_thresh=$(m input_thresh):offset=$(m target_offset),alimiter=limit=0.84:level=false"; fi
  ffmpeg -v error -y -f concat -safe 0 -i v.txt -i all.wav -map 0:v -map 1:a -c:v copy -af "$af,aresample=48000" -c:a aac -b:a 256k -movflags +faststart /work/out.mp4
else
  ffmpeg -v error -y -f concat -safe 0 -i v.txt -map 0:v -c copy -movflags +faststart /work/out.mp4
fi
t1=$(date +%s.%N)
ffmpeg -v error -y -i /work/out.mp4 -c:v libx264 -preset veryfast -crf 21 -maxrate 3M -bufsize 6M -pix_fmt yuv420p -c:a copy -movflags +faststart /work/phone.mp4
awk -v a=$t0 -v b=$t1 -v e=$(date +%s.%N) -v c=$c0 -v d=$(cpu) -v hz="$(getconf CLK_TCK)" -v s=$(stat -c %s /work/out.mp4) -v p=$(stat -c %s /work/phone.mp4) \
  'BEGIN{printf "{\"join_s\":%.1f,\"phone_s\":%.1f,\"cpu_s\":%.1f,\"file_mb\":%.2f,\"phone_mb\":%.2f}", b-a, e-b, (d-c)/hz, s/1e6, p/1e6}' > /result.tmp
mv /result.tmp /result.json
