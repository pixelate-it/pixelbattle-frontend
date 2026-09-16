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

This repository is the **frontend**: a [Preact](https://preactjs.com) + [Pixi.js](https://pixijs.com) single-page app that renders a huge shared canvas at speed, streams state over a binary WebSocket protocol, and gates placement behind a proof-of-work challenge — no CAPTCHAs, no accounts required to spectate.

<div align="center">
<img alt="mobile" src="./docs/images/screenshots/mobile.jpg" width="320">
</div>

## Under the hood

|              |                                                                                                                                            |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------ |
| **UI**       | [Preact](https://preactjs.com) (React-shaped JSX via `preact/compat`) + [preact-iso](https://github.com/preactjs/preact-iso) for routing   |
| **Canvas**   | [Pixi.js](https://pixijs.com) + [pixi-viewport](https://github.com/davidfig/pixi-viewport), driven imperatively outside the component tree |
| **Realtime** | Raw WebSocket, [protobuf](https://github.com/bufbuild/protobuf-es)-encoded messages, proof-of-work handshake solved in a Web Worker        |
| **State**    | [Zustand](https://github.com/pmndrs/zustand), one store per concern                                                                        |
| **Build**    | [Vite](https://vitejs.dev), `lightningcss` for CSS Modules                                                                                 |
| **Tooling**  | [pnpm](https://pnpm.io) · [Vitest](https://vitest.dev) · TypeScript · Prettier                                                             |

A few things that make this app less ordinary than it looks:

- **The canvas can grow mid-season.** Expansions shift the origin, not the artwork — every stored coordinate is canonical and converted to screen space at the render boundary, so shared links and saved stencils keep pointing at the same pixel after an expansion.
- **The URL is the share button.** Camera position and time-travel state live in the query string (`?x=&y=&zoom=&ts=`), debounced into `history.replaceState` — no dedicated "share" UI needed.
- **Placement costs compute, not friction.** New connections solve a proof-of-work challenge off the main thread before they're allowed to place, instead of a CAPTCHA or a rate-limit wall the player has to think about.
- **Reconnects are strike-aware.** The backend locks out an IP after repeated protocol violations, so the client is careful about _which_ close codes it's willing to retry on wake-up — a frozen tab shouldn't burn its owner's strikes.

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

```bash
pnpm install                # install deps (Node 26, see .nvmrc)
cp .env.example .env        # point at your backend, see below
pnpm dev                    # start the Vite dev server
```

Then open the printed `localhost` URL. Sign-in happens against whatever backend `VITE_BACKEND` points at — spin up [`pixelbattle-backend`](https://github.com/pixelate-it/pixelbattle-backend) locally, or point at a hosted instance.

### Environment

| Variable       | Required | Purpose                                                                                                  |
| -------------- | -------- | -------------------------------------------------------------------------------------------------------- |
| `VITE_BACKEND` | yes      | Base URL of the REST API                                                                                 |
| `VITE_SOCKET`  | no       | Base URL of the WebSocket endpoint, if it's served separately from the API. Falls back to `VITE_BACKEND` |

### Scripts

| Command                         | What it does                                                                                   |
| ------------------------------- | ---------------------------------------------------------------------------------------------- |
| `pnpm dev` / `pnpm dev:open`    | Dev server (the `:open` variant binds `0.0.0.0`, handy for testing on a phone on the same LAN) |
| `pnpm build`                    | Production build → `dist/`                                                                     |
| `pnpm preview`                  | Serve a production build locally                                                               |
| `pnpm test` / `pnpm test:watch` | Vitest                                                                                         |
| `pnpm typecheck`                | `tsc -b`, no emit                                                                              |
| `pnpm proto:generate`           | Regenerate `src/proto/**` from the `proto/` submodule via `buf`                                |
| `pnpm clear`                    | Remove `dist/`                                                                                 |

### Submodules

Two directories are git submodules and won't show up until initialized:

```bash
git submodule update --init --recursive
```

- **`proto/`** → protobuf schema for the WebSocket protocol, compiled by `pnpm proto:generate`.
- **`shared/`** → TypeScript shared with the backend (Snowflake IDs, badge encoding) — imported via `@shared`.

## Related repositories

- [`pixelbattle-backend`](https://github.com/pixelate-it/pixelbattle-backend) — Fastify + Bun API and WebSocket server this app talks to
- [`pixelbattle-protobuf`](https://github.com/pixelate-it/pixelbattle-protobuf) — the wire protocol shared by both sides
- [`pixelbattle-shared`](https://github.com/pixelate-it/pixelbattle-shared) — TypeScript shared between frontend and backend
