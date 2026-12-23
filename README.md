<div align="center">

<a href="https://pixelbattle.fun">
  <img alt="PixelBattle logo" src="./docs/images/logotype.png">
</a>

<br><br>

[![Tests](https://github.com/pixelate-it/pixelbattle-frontend/actions/workflows/test.yml/badge.svg)](https://github.com/pixelate-it/pixelbattle-frontend/actions/workflows/test.yml)
![Discord](https://img.shields.io/discord/969933616090075216?label=discord&color=5865F2)
![License](https://img.shields.io/github/license/pixelate-it/pixelbattle-frontend)
![pnpm](https://img.shields.io/badge/pnpm-required-orange)

<h3>A shared canvas. Hundreds of hands. One pixel at a time.</h3>

<a href="https://pixelbattle.fun"><strong>Play</strong></a> ·
<a href="https://discord.gg/XBPyGUv3DT">Discord</a> ·
<a href="https://www.youtube.com/@pixelate-it">YouTube</a> ·
<a href="https://help.pixelbattle.fun/">Help</a>

<br>

![desktop](./docs/images/screenshots/desktop.jpg)

</div>

## What is this

PixelBattle is a real-time, collaborative pixel-art canvas — an r/place-style game. Anyone can drop in, claim a pixel, and watch the shared artwork evolve live as everyone else does the same.

This repository is the **frontend**: a [Preact](https://preactjs.com) single-page app that renders a huge shared canvas at speed, streams state over a binary WebSocket protocol, and gates placement behind a proof-of-work challenge — no CAPTCHAs, no accounts required to spectate.

<div align="center">
<img alt="mobile" src="./docs/images/screenshots/mobile.jpg" width="320">
</div>

## Under the hood

|              |                                                                                                                                            |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------ |
| **UI**       | [Preact](https://preactjs.com) (React-shaped JSX via `preact/compat`) + [preact-iso](https://github.com/preactjs/preact-iso) for routing   |
| **Canvas**   | [Planar](https://github.com/pixelate-it/planar) or [Pixi.js](https://pixijs.com) with pixi-viewport, selected at build time |
| **Realtime** | Raw WebSocket, [protobuf](https://github.com/bufbuild/protobuf-es)-encoded messages, proof-of-work handshake solved in a Web Worker        |
| **State**    | [Zustand](https://github.com/pmndrs/zustand), one store per concern                                                                        |
| **Build**    | [Vite](https://vitejs.dev), `lightningcss` for CSS Modules                                                                                 |
| **Tooling**  | [pnpm](https://pnpm.io) · [Vitest](https://vitest.dev) · TypeScript · Prettier                                                             |

A few things that make this app less ordinary than it looks:

- **The canvas can grow mid-season.** Expansions shift the origin, not the artwork — every stored coordinate is canonical and converted to screen space at the render boundary, so shared links and saved stencils keep pointing at the same pixel after an expansion.
- **The URL is the share button.** Camera position and time-travel state live in the query string (`?x=&y=&zoom=&ts=`), debounced into `history.replaceState` — no dedicated "share" UI needed.
- **Placement costs compute, not friction.** New connections solve a proof-of-work challenge off the main thread before they're allowed to place, instead of a CAPTCHA or a rate-limit wall the player has to think about.
- **Reconnects are strike-aware.** The backend locks out an IP after repeated protocol violations, so the client is careful about _which_ close codes it's willing to retry on wake-up — a frozen tab shouldn't burn its owner's strikes.

## Canvas renderer

Initialize the pinned source with `git submodule update --init -- proto shared i18n planar`.
Vite and TypeScript resolve `@pixelate-it/planar` directly from that checkout.
No separate package installation or library build is required.

1. Run `VITE_RENDERER=planar pnpm dev` for WebGL 2 or `VITE_RENDERER=pixi pnpm dev` for the default renderer.
2. Restart Vite to change engines. Production builds use the same switch with `pnpm build`.
3. Check `dist/renderer.json` for the actual renderer and list of JavaScript assets.

Each build includes one engine. The Planar build requires WebGL 2. Pixi remains
available for A/B testing and devices outside that target. See the
[benchmark and local PNG demo](./benchmark/README.md) for standalone testing.

Planar draws only when the scene changes. After 15 seconds without input,
it groups live updates into at most 10 frames per second. A visible window
that loses focus drops to at most 5. Input or focus restores normal rendering
immediately. A hidden tab keeps applying edits to the CPU image and resumes
drawing when visible. A static board needs no timer.

## How a pixel gets placed

```
 browser                          AppWebSocket                        backend
┌──────────┐   connect            ┌─────────────┐    upgrade          ┌─────────┐
│          │ ───────────────────► │             │ ───────────────────►│         │
│          │   { challenge, }     │             │                     │         │
│          │ ◄─────────────────── │             │ ◄────────────────── │         │
│          │   difficulty         │  solvePoW   │   JSON challenge    │         │
│          │        Web Worker    │   worker    │                     │         │
│          │        (main thread  │             │                     │         │
│          │         stays free)  │             │                     │         │
│          │   { nonce }          │             │                     │         │
│          │ ───────────────────► │             │ ───────────────────►│         │
│          │                      │  "solved" — │     socket usable   │         │
│          │                      │  now binary │                     │         │
│  click ─►│   ui:place_pixel     │  Envelope   │                     │         │
│          │ ───────────────────► │  (protobuf) │ ───────────────────►│         │
│          │                      │  op: pixel  │       validate,     │         │
│          │                      │             │       broadcast     │         │
│          │ ◄─────────────────── │             │ ◄────────────────── │         │
│          │   socket:pixel       │             │   op: pixel (fanout │         │
│  paint ◄─│   → usePlaceStore    │             │   to every client)  │         │
└──────────┘                      └─────────────┘                     └─────────┘
```

One socket, one solved handshake, then a stream of typed binary ops in both
directions — placements go up, everyone's placements come back down. See
`AppWebSocket` (`src/classes/AppWebSocket.ts`) for the reconnect/re-auth rules
that keep a dropped tab from burning its owner's strikes.

## Getting started

Use Node 26, pnpm 11.25 and the Buf CLI on PATH. The source bundle contains `proto/`, `shared/`, `i18n/` and `planar/`. In a development checkout with a .gitmodules file run `git submodule update --init --recursive` first.

```bash
pnpm install --frozen-lockfile
cp -n .env.example .env
pnpm proto:generate
pnpm dev
```

Open `http://localhost:9001`. Set the backend's `FRONTEND_URL` to that exact origin. The sample uses the API on port 8080 and the WebSocket on port 4080. With no OAuth provider configured the canvas is available to spectators. Players need an OAuth provider configured on the backend. Administrative game controls remain available to administrators independently of the optional staff list.

The `proto/` submodule pins the shared schemas and close codes. `@protocol` imports the close codes. `@proto` exports generated bindings through `src/proto/index.ts`. Edit schemas in pixelbattle-protocol, pin the same commit in both apps and regenerate both bindings. From the sibling backend, run `bun run proto:check` to verify both pins and working trees.

### Environment

- Set `FRONTEND_PORT` once for both Vite dev and preview. It defaults to 9001. For sibling checkouts you can source the backend's `workspace.env.example` in each terminal to share the public addresses. Keep OAuth secrets in the backend alone.

- Set `VITE_BACKEND` to the HTTP or HTTPS API origin.
- Set `VITE_SOCKET` to the HTTP or HTTPS origin serving `/socket`. Omit it for a shared origin.
- Supply `VITE_HELP_URL` for your own rules, privacy policy and terms. Omit the trailing slash.
- Vite embeds these public settings in the bundle. Keep secrets on the server.

For production run `pnpm typecheck`, `pnpm test`, then `pnpm build`. Serve `dist/` over HTTPS with an index.html fallback for SPA routes including `/login` and `/admin`. Forward the API and socket to the backend and preserve upgrades. Use same-site origins for authenticated requests. When API and socket hosts differ, configure a trusted shared cookie domain on the backend.

### Scripts

| Command                         | What it does                                                                                   |
| ------------------------------- | ---------------------------------------------------------------------------------------------- |
| `pnpm dev` / `pnpm dev:open`    | Dev server (the `:open` variant binds `0.0.0.0`, handy for testing on a phone on the same LAN) |
| `pnpm build`                    | Production build → `dist/`                                                                     |
| `pnpm preview`                  | Serve a production build locally                                                               |
| `pnpm test` / `pnpm test:watch` | Vitest                                                                                         |
| `pnpm typecheck`                | `tsc -b`, no emit                                                                              |
| `pnpm proto:generate`           | Regenerate `src/proto/generated/**` from `proto/` via `buf`                                |
| `pnpm clear`                    | Remove `dist/`                                                                                 |

## Related repositories

- [`pixelbattle-backend`](https://github.com/pixelate-it/pixelbattle-backend) — Fastify + Bun API and WebSocket server this app talks to
- [`pixelbattle-protocol`](https://github.com/pixelate-it/pixelbattle-protocol) — the wire protocol shared by both sides
- [`pixelbattle-shared`](https://github.com/pixelate-it/pixelbattle-shared) — TypeScript shared between frontend and backend

## License

The frontend source code is available under the [Mozilla Public License 2.0](LICENSE).
The [protocol](proto/LICENSE) and [shared utilities](shared/LICENSE) use MIT.
The [translations](i18n/LICENSE) use CC0-1.0. Third-party assets retain their
own terms, including [Bootstrap Icons](https://github.com/twbs/icons/blob/main/LICENSE)
and the Montserrat font. [Additional notices](THIRD_PARTY_NOTICES.txt)
cover protobuf and idb-keyval.

When distributing a build, make its corresponding source available to recipients.
Set `VITE_SOURCE_URL` to a public source archive or repository at the deployed
revision. It appears in the Open Source dialog and in `dist/licenses.txt`.
Keep that file and the generated `dist/dependencies.txt` with the deployed site.
