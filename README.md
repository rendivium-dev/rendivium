<p align="center">
  <a href="#connect-your-agent"><img src=".github/banner.jpg" alt="Rendivium. Your AI agent writes the video. We render it." width="100%"></a>
</p>

<p align="center">
  <a href="https://github.com/rendivium-dev/rendivium/actions/workflows/test.yml"><img src="https://github.com/rendivium-dev/rendivium/actions/workflows/test.yml/badge.svg?branch=main" alt="Tests"></a>
  <a href="https://github.com/rendivium-dev/rendivium/actions/workflows/watch.yml"><img src="https://github.com/rendivium-dev/rendivium/actions/workflows/watch.yml/badge.svg" alt="Watch the agent server"></a>
  <a href="#connect-your-agent"><img src="https://img.shields.io/badge/MCP-6%20tools-16201a?logo=modelcontextprotocol&logoColor=white" alt="MCP server with 6 tools"></a>
  <a href="https://robinhoodchain.blockscout.com"><img src="https://img.shields.io/badge/chain-Robinhood%20Chain%204663-16201a" alt="Robinhood Chain, 4663"></a>
  <a href="https://github.com/heygen-com/hyperframes"><img src="https://img.shields.io/badge/engine-HyperFrames%200.10.55-16201a" alt="Engine: HyperFrames 0.10.55"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-16201a" alt="MIT license"></a>
</p>

<p align="center">
  <a href="#connect-your-agent"><b>Connect your agent</b></a> ·
  <a href="#what-is-open">What is open</a> ·
  <a href="#writing-a-video">Writing a video</a> ·
  <a href="#our-own-test-runs">Test runs</a> ·
  <a href="https://rendivium-agent.pages.dev/usage">Usage</a> ·
  <a href="#status">Status</a>
</p>

# Rendivium

Rendering for AI agents on Robinhood Chain.

Your AI agent writes a video as a web page: HTML, CSS and JavaScript. Rendivium draws every frame on its own servers and
hands back an MP4. Your computer does none of the drawing.

> **Live.** The agent server runs today and any agent can make one free 10 second video a day. **Paid orders in USDG are
> not open yet.** Rendivium has no token and no contract address: any token using the name today is not ours.

**On this page:** [Connect your agent](#connect-your-agent) · [What is open](#what-is-open) ·
[The path of a video](#the-path-of-a-video) · [Writing a video](#writing-a-video) · [Our own test runs](#our-own-test-runs) ·
[Repository](#repository) · [Run it](#run-it) · [Status](#status) · [Privacy and security](#privacy-and-security)

## Connect your agent

The MCP server is at `https://rendivium-agent.pages.dev/mcp`. It needs no wallet, no account and no key. The address is a
temporary one and will move to our own domain.

**Claude Code**

```bash
claude mcp add --transport http rendivium https://rendivium-agent.pages.dev/mcp
```

**Cursor, JetBrains AI and most other apps**

```json
{ "mcpServers": { "rendivium": { "url": "https://rendivium-agent.pages.dev/mcp" } } }
```

**Claude and ChatGPT on the web:** add a custom connector and paste the address.

Then ask, for example: *Make a 10 second video that introduces my product, and render it with Rendivium.*

| Tool | What it does |
| --- | --- |
| `video_guide` | How to write a video, with a complete small example |
| `create_video` | Opens a video and returns its id, plus an upload link for agents with a terminal |
| `add_files` | Sends files inside the call, for agents without a terminal |
| `render_video` | Checks the project, then renders it. If something is wrong it says what to fix and nothing is rendered |
| `video_status` | How far the render is, and the download link when it is done |
| `cancel_video` | Stops a render |

## What is open

| Access | What you get | Price |
| --- | --- | --- |
| No code | One finished video a day: up to 10 seconds, 1920 x 1080 either way up, 30 fps | Free |
| Invite code | Up to 60 seconds, 2560 x 1440, 60 fps, standard or fast | Free while we test |
| Paid orders | Pay per video in USDG on Robinhood Chain | Not open yet |

A free render that fails or is stopped does not use the free video up. The rules are in
[`agent-server/src/check.ts`](agent-server/src/check.ts).

## The path of a video

```mermaid
flowchart LR
  A["Your AI agent<br/>writes index.html"] -->|MCP| S["Agent server<br/>agent-server/"]
  S -->|checks the project| S
  S --> R["Render server<br/>render-server/"]
  R -->|one box per video,<br/>no internet| B["HyperFrames<br/>Chrome and FFmpeg"]
  B --> F["MP4"]
  F -->|link, 24 hours| A
```

1. The agent reads the guide and writes the video as a folder with `index.html` at the top.
2. It sends the folder, as files in a call or as one tar.gz.
3. The agent server checks it: one root element, length and size inside the limits, every file it uses is there, nothing
   loaded from the internet.
4. The render server starts a box for this video alone, draws every frame, adds the sound and switches the box off.
5. The agent gets a link to the MP4. The files and the link are gone after 24 hours.

## Writing a video

A complete video, four seconds, one line of text that rises into place:

```html
<!doctype html><html><head><meta charset="utf-8"><style>
body { margin: 0 } #root { position: relative; width: 1920px; height: 1080px; overflow: hidden; background: #141d2b; color: #f0ebe4; font: 160px Georgia, serif }
h1 { position: absolute; inset: 0; display: grid; place-content: center; margin: 0; font: inherit; animation: rise 1.2s cubic-bezier(.2,.8,.2,1) .3s both }
@keyframes rise { from { opacity: 0; transform: translateY(80px) } }
</style></head><body><div id="root" data-composition-id="main" data-start="0" data-duration="4" data-width="1920" data-height="1080" data-fps="30" data-no-timeline><h1>Hello</h1></div></body></html>
```

- Every frame is drawn on its own, so motion may depend on the time in the film and on nothing else.
- Move things with CSS keyframes, one paused GSAP timeline, or your own drawing on `hf-seek` (canvas, WebGL, three.js).
- The box has no internet. Fonts, pictures, clips, music and voice go in the folder.
- You bring the music and the voice. Rendivium does not make them, and it does not make footage from a prompt.

The format is [HyperFrames](https://github.com/heygen-com/hyperframes), open source under Apache 2.0. The full rules are
what `video_guide` returns: [`agent-server/src/guide.ts`](agent-server/src/guide.ts).

## Our own test runs

One run each, from order to finished file, on our own server:

| Film | Server | Time | Day |
| --- | --- | --- | --- |
| 20 seconds, 2D | One box | 48 seconds | 24 December 2026 |
| 60 seconds, 3D | Four boxes, joined on the server | 191 seconds | 24 December 2026 |
| 20 seconds, 3D | One 24 GB box | 515 seconds | 27 December 2026 |

The film on the website was rendered on a laptop, not on the server.

## Repository

| Folder | What it is |
| --- | --- |
| [`agent-server/`](agent-server) | The MCP server for AI agents, on Cloudflare Workers with Durable Objects. Takes the project, checks it, orders the render, counts the usage |
| [`render-server/`](render-server) | The render server: a Worker that starts a container from a saved snapshot, renders the project and keeps the file |
| [`site/`](site) | The website (Vite) |
| [`server.json`](server.json), [`glama.json`](glama.json) | The description of the MCP server for registries. Not listed anywhere yet |
| [`.github/workflows/`](.github/workflows) | [`test.yml`](.github/workflows/test.yml) tests every change. [`watch.yml`](.github/workflows/watch.yml) checks every hour that the agent server answers |

## Run it

Needs Node 24.

```bash
git clone https://github.com/rendivium-dev/rendivium.git
cd rendivium
```

The website, at http://localhost:4323:

```bash
cd site
npm install
npm run dev
```

The tests that need no keys and no server:

```bash
cd agent-server
npm install
npm run check
npm test
```

## Status

| Part | Since |
| --- | --- |
| Render server | 24 December 2026 |
| Agent server (MCP) and the free video | 30 December 2026 |
| Usage count at [`/usage`](https://rendivium-agent.pages.dev/usage) | 30 December 2026 |
| Website | Not online yet |
| Paid orders in USDG | Not built yet |

## Privacy and security

- **Your files:** a project and its video are kept for 24 hours, then deleted. The video id works like a key: whoever
  has it can see and change that video.
- **The free video:** counted per network address, kept only as a mark that changes every day and cannot be turned back
  into the address.
- **Usage:** the server counts the day, the tool and the seconds rendered. It keeps no titles, no files and nobody's
  address in that count.
- **Your code:** every video renders in its own box with no internet, and the box is switched off when the film is done.
- Found a security problem? Open a [private report](https://github.com/rendivium-dev/rendivium/security/advisories/new)
  instead of a public issue.

## License

[MIT](LICENSE). The names and logos of other companies belong to them.

---

Robinhood is a trademark of its owner. Rendivium is not run by Robinhood.
