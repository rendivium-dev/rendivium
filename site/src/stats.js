// The stats page: reads the numbers the agent server counts.
const box = document.querySelector(".stats"), whole = (n) => Math.round(n).toLocaleString("en-US");
const set = (k, v) => (box.querySelector(`[data-n="${k}"]`).textContent = v);
const TOOLS = { video_guide: "Read the guide", create_video: "Start a video", add_files: "Send files", render_video: "Render", video_status: "Check the video", cancel_video: "Stop a render" };
try {
  const r = await fetch(box.dataset.usage); if (!r.ok) throw new Error(r.status);
  const u = await r.json(), most = Math.max(1, ...Object.values(u.tools));
  set("total", whole(u.total)); set("today", whole(u.days.at(-1)?.n ?? 0)); set("rendered", whole(u.videos.rendered)); set("seconds", whole(u.videos.seconds));
  const list = box.querySelector(".calls");
  for (const [name, title] of Object.entries(TOOLS).sort((a, b) => (u.tools[b[0]] ?? 0) - (u.tools[a[0]] ?? 0))) {
    const n = u.tools[name] ?? 0, li = document.createElement("li");
    li.innerHTML = `<span>${title} <code>${name}</code></span><b>${whole(n)}</b><span class="rail"><i style="width:${(n / most) * 100}%"></i></span>`;
    list.append(li);
  }
  set("since", u.since ? `Counted since ${new Date(u.since + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })}. Days are in UTC.` : "Nothing counted yet.");
} catch { for (const k of ["total", "today", "rendered", "seconds"]) set(k, "–"); set("since", "The count did not load. Try again in a minute."); }
