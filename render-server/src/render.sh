# Runs in a box started from the snapshot; the project is already unpacked in /work/p.
set -eE
trap 'echo "{\"failed\":\"render line $LINENO\"}" > /result.json' ERR
export HYPERFRAMES_NO_TELEMETRY=1 DO_NOT_TRACK=1 HOME=/root
cpu() { awk '/^cpu /{print $2+$3+$4+$7+$8}' /proc/stat; }
c0=$(cpu); t0=$(date +%s.%N)
part=(); [ -n "${3:-}" ] && part=(--start "$2" --end "$3")
hyperframes render "$1" "${part[@]}" --quality delivery --workers "$(nproc)" -o /work/out.mp4
t1=$(date +%s.%N); c1=$(cpu)
awk -v a=$t0 -v b=$t1 -v c=$c0 -v d=$c1 -v hz="$(getconf CLK_TCK)" -v n="$(nproc)" -v s=$(stat -c %s /work/out.mp4) \
  'BEGIN{printf "{\"render_s\":%.1f,\"cpu_s\":%.1f,\"cores\":%d,\"file_mb\":%.2f}", b-a, (d-c)/hz, n, s/1e6}' > /result.tmp
mv /result.tmp /result.json
