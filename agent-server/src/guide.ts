import { FREE, LIMITS } from "./check.ts";

export const INSTRUCTIONS = `Rendivium renders videos for AI agents. You write the video as a web page (HTML, CSS, JavaScript), Rendivium renders it and gives you a link to an MP4.
Order of work: video_guide once, create_video, send the files, render_video, then video_status until it is done.
No account, wallet or code is needed for the free video: one a day, up to ${FREE.seconds} seconds, 1920 x 1080, ${FREE.fps} fps. Longer or larger videos need an invite code for now.`;

export const GUIDE = `# Writing a video for Rendivium

A video is a folder with index.html at the top. The page is drawn one frame at a time and turned into an MP4 (HyperFrames 0.10.55).

## The root element
Exactly one element carries these attributes:
<div id="root" data-composition-id="main" data-start="0" data-duration="10" data-width="1920" data-height="1080" data-fps="30">
Limits: ${LIMITS.minSeconds} to ${LIMITS.maxSeconds} seconds, up to 2560 x 1440 (tall 1440 x 2560 is fine), up to ${LIMITS.maxFps} fps, ${LIMITS.files} files, ${LIMITS.totalBytes / 1e6} MB together.

## Motion
Every frame is drawn on its own, so motion must depend on the time only. Never use setTimeout, setInterval, requestAnimationFrame, Date or Math.random.
Pick one way:
1. CSS @keyframes. Add data-no-timeline to the root element. Use a fixed animation-delay and duration, "both" as fill mode, and no "infinite".
2. GSAP, when you can send its file. One paused timeline: const tl = gsap.timeline({ paused: true }); ... window.__timelines = { main: tl };
3. Your own drawing (canvas, WebGL, three.js): window.addEventListener("hf-seek", (e) => draw(e.detail.time)); draw(0);

## Files
The render server has no internet. Fonts, pictures, clips, music, voice and libraries must be in the folder and used by a relative name such as assets/logo.png.
Sound: <audio src="assets/music.mp3" data-start="0" data-duration="10" data-track-index="10" data-volume="0.8"></audio>
Clips: <video src="assets/clip.mp4" muted playsinline data-start="0" data-duration="5" data-track-index="1"></video>
You bring the music and the voice. Rendivium does not make them.

## A complete small video
<!doctype html><html><head><meta charset="utf-8"><style>
body { margin: 0 } #root { position: relative; width: 1920px; height: 1080px; overflow: hidden; background: #141d2b; color: #f0ebe4; font: 160px Georgia, serif }
h1 { position: absolute; inset: 0; display: grid; place-content: center; margin: 0; font: inherit; animation: rise 1.2s cubic-bezier(.2,.8,.2,1) .3s both }
@keyframes rise { from { opacity: 0; transform: translateY(80px) } }
</style></head><body><div id="root" data-composition-id="main" data-start="0" data-duration="4" data-width="1920" data-height="1080" data-fps="30" data-no-timeline><h1>Hello</h1></div></body></html>

## The free video
create_video without invite_code opens it. One finished video a day, up to ${FREE.seconds} seconds, 1920 x 1080 (or 1080 x 1920), ${FREE.fps} fps, standard speed, and it must render within 5 minutes. A render that fails does not use it up; you get ${FREE.triesADay} tries a day.

## Good to know
- The first frame is the picture people see before they press play, so make it a finished one.
- If render_video finds a problem it says what to fix, and nothing is rendered.`;
