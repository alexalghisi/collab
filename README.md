# Collab

[Open the live app](https://alexalghisi.github.io/collab)

<p align="center">
  <img src="./assets/demo.gif" alt="Collab application runtime demo" width="800" />
</p>

_Collab runtime: sign in (Continue with Google or email), home dashboard, scheduling with attendee invites, the meeting room with video, chat, files and code, and team chat._

> Cross-platform video conferencing built with React Native, Expo, WebRTC, and a Node.js signaling server. One codebase ships to **macOS, Windows, iOS, and Android**.

<p>
  <a href="https://github.com/alexalghisi/collab/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/alexalghisi/collab/actions/workflows/ci.yml/badge.svg" /></a>
  <a href="https://github.com/alexalghisi/collab/actions/workflows/release.yml"><img alt="Release" src="https://github.com/alexalghisi/collab/actions/workflows/release.yml/badge.svg" /></a>
  <a href="./LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-blue.svg" /></a>
</p>

---

## Use it now (Zoom-style call)

Open the hosted app in a browser. No install.

| What                 | URL                                          |
| -------------------- | -------------------------------------------- |
| **App**              | https://alexalghisi.github.io/collab         |
| **Signaling server** | https://collab-signaling.onrender.com        |
| Server health        | https://collab-signaling.onrender.com/health |

Opening the signaling host in a browser sends you to the app. Talk to `/health` or `/socket.io` on that host; do not expect a page at `/`.

The web app already points at that server (`EXPO_PUBLIC_SIGNALING_URL`). You do not type the server URL into the meeting screen.

**Call someone (for example a child on another phone or laptop):**

1. You open https://alexalghisi.github.io/collab and sign in (email, or Continue with Google once a Google client ID is set).
2. Click **New meeting**. Allow the camera and microphone.
3. Copy the link from the address bar (it looks like `…/collab/?room=abc-defg-hij`) or use **Copy link** in the call.
4. Send that link (WhatsApp, SMS, email). The other person opens it, signs in, and joins the same room.

The first join after the server has been idle can take about a minute — Render’s free instance sleeps. A `200` from `/health` means it is awake.

### Problem catalog

`GET https://collaborare.ro/api/problems` answers **404**. collaborare.ro is a separate site, and this repository cannot publish a route there. The problem list that site shows is a public catalog (the same read its own page uses). This signaling server exposes that catalog as JSON and caches it in memory. The app does not scrape HTML while you are in a call.

| Feed         | URL                                                             |
| ------------ | --------------------------------------------------------------- |
| Problem list | `GET https://collab-signaling.onrender.com/api/problems`        |
| One problem  | `GET https://collab-signaling.onrender.com/api/problems/<slug>` |

A browser may call those routes only from `https://alexalghisi.github.io` or from `http://localhost` (any port). Each problem includes its category, time and memory limits, the test count when the catalog has one, the statement, and examples with input and output. The hosted server serves this after the API is deployed; until then the call shows a link to `https://collaborare.ro/probleme/<slug>`.

During a call, **Problems** opens the catalog beside the editor. Try it at **[alexalghisi.github.io/collab](https://alexalghisi.github.io/collab/)**.

<p align="center">
  <img src="./assets/showcase/hero.png" alt="Collab on desktop and phone: editor, video tiles and the Problems panel" width="100%" />
</p>

<table>
  <tr>
    <td width="58%" valign="top">
      <img src="./assets/showcase/problems-panel.gif" alt="Host picks a problem and the guest follows, Load into editor, Run on examples" width="100%" />
      <p align="center"><sub><b>Live sync</b> · two real browsers in one call. The host picks <b>Suma cifrelor</b>, loads a Python starter, and <b>Run on examples</b> reports 3/3 while the guest's panel follows every change.</sub></p>
    </td>
    <td width="42%" valign="top">
      <img src="./assets/showcase/mobile.png" alt="Problems panel on a 390px-wide phone" width="100%" />
      <p align="center"><sub><b>Phone layout</b> · at 768px and below, <b>Code</b> and <b>Problem</b> become tabs so nothing scrolls sideways.</sub></p>
    </td>
  </tr>
</table>

<p align="center">
  <img src="./assets/showcase/desktop.png" alt="Problems panel beside the editor on desktop" width="100%" />
  <br/><sub><b>Desktop</b> · the problems column sits beside the editor; drag it wider and the width is remembered.</sub>
</p>

<p align="center">
  <img src="./assets/whiteboard.png" alt="Shared whiteboard with drawing, a sticky note, text, shapes and a pasted image" width="100%" />
</p>

Search and the chips use the same categories as [collaborare.ro](https://collaborare.ro) (Vectori, Matrice, Backtracking, Programare dinamică, Grafuri, Subiecte oficiale OJI 2026, and the rest of that list). The host's choice is shared live. **Browsing freely** keeps a local choice until **Follow the host** is turned back on. **Load into editor** inserts a C++ or Python starter and the first example as the program input, after asking when the editor is not empty. **Run on examples** sends that program through the same hosted compiler as **Run** and marks each example. A C++ program is compiled once for all of its examples, and other languages run their examples side by side, so the verdicts take about as long as one **Run**. A busy compiler is asked again before any example is marked as failed. **Submit to collaborare.ro** stays disabled: this app is not signed into that judge and does not invent a score. **Open on collaborare.ro** is the fallback when the catalog cannot be loaded. A refresh restores the problem from the room.

Keyboard: **Alt+→** next problem, **Alt+←** previous, Tab through every control (each has a label and a visible focus state). Statements render collaborare.ro's Markdown (headings, `code`, lists), and **Run on examples** prints the output that differed on a failed example.

On a phone (360, 390 or 768 pixels wide) the Code tab fills the screen. The other person's video shrinks to a thumbnail in the bottom-right corner that you can drag. **A-** and **A+** change the editor size, a pinch does the same, and long lines wrap. The toolbar is one row that scrolls sideways, with **Leave** pinned at the right end so it is always in reach; **More** opens the rest. On a tablet the problems column starts narrower, and the editor's file list folds into a **Files** button so the code keeps its width.

### Video on Wi-Fi and on mobile data

The browser asks the signaling server for ICE servers (`GET /ice`). The server adds a TURN relay, on UDP and on TCP, when Twilio is not configured. The page does not call the TURN host itself: that request is cross-origin and was leaving a phone on 4G with STUN only, which is why the two sides sometimes saw each other and sometimes did not. If the link drops, the call restarts ICE. Each remote tile shows **Good**, **Fair**, **Poor**, or **Reconnecting**.

Check it with two devices. Put the laptop on Wi-Fi and the phone on the same Wi-Fi, then switch the phone to mobile data. Both sides should keep a picture. **Reconnecting** means the call is restarting that link. A live 4G pass still has to be done on a real phone; the automated tests cover the relay list, the ICE restart, and the tile grade.

### Voice

The microphone is opened at 48 kHz, mono, with echo cancellation, noise suppression and auto gain. In Chrome the outgoing voice also goes through RNNoise (`@shiguredo/noise-suppression`). The **Denoise** button turns that extra filter on and off, and a notice says what changed. Opus is asked for 64 kbps, in-band FEC, no discontinuous transmission, and mono. Your own tile stays muted, and the meter does not play the microphone back, so the room is not fed into itself.

A green border on a tile means that person is speaking. **Speaker** / **Headphones** on the toolbar switches the playback device.

---

## Table of contents

- [Use it now (Zoom-style call)](#use-it-now-zoom-style-call)
- [Problem catalog](#problem-catalog)
- [Download & run](#download--run)
- [Features](#features)
- [Architecture](#architecture)
- [Call setup flow](#call-setup-flow)
- [Project structure](#project-structure)
- [Local development](#local-development)
- [Building release binaries](#building-release-binaries)
- [Running on iOS](#running-on-ios)
- [Quality gates](#quality-gates)

---

## Download & run

Prebuilt binaries are published automatically for every tagged release. The current release is **[v1.4.6](https://github.com/alexalghisi/collab/releases/tag/v1.4.6)**. The same app is already running at **[alexalghisi.github.io/collab](https://alexalghisi.github.io/collab)** — open that if you do not want to install anything. The loop above is what you get after sign-in.

1. Open the **[Releases](https://github.com/alexalghisi/collab/releases/latest)** tab of this repository.
2. Expand **Assets** on the latest release and download the file for your platform:

| Platform              | Asset                                                                                                                                         | How to run                                                                                 |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Android               | [`Collab-1.4.6-android.apk`](https://github.com/alexalghisi/collab/releases/download/v1.4.6/Collab-1.4.6-android.apk)                         | Copy to an Android device and open it. Allow "install from unknown sources" when prompted. |
| iOS                   | [`Collab-1.4.6-ios-unsigned.ipa`](https://github.com/alexalghisi/collab/releases/download/v1.4.6/Collab-1.4.6-ios-unsigned.ipa)               | Unsigned build — install by sideloading (AltStore / Sideloadly) or use TestFlight (below). |
| Windows               | [`Collab-1.4.6-windows-setup.exe`](https://github.com/alexalghisi/collab/releases/download/v1.4.6/Collab-1.4.6-windows-setup.exe)             | Run the installer and launch **Collab** from the Start menu.                               |
| macOS (Apple Silicon) | [`Collab-1.4.6-macos-apple-silicon.dmg`](https://github.com/alexalghisi/collab/releases/download/v1.4.6/Collab-1.4.6-macos-apple-silicon.dmg) | Open the `.dmg`, drag **Collab** into Applications, then launch it.                        |
| macOS (Intel)         | [`Collab-1.4.6-macos-intel.dmg`](https://github.com/alexalghisi/collab/releases/download/v1.4.6/Collab-1.4.6-macos-intel.dmg)                 | Open the `.dmg`, drag **Collab** into Applications, then launch it.                        |
| Linux (AppImage)      | [`Collab-1.4.6-linux-x86_64.AppImage`](https://github.com/alexalghisi/collab/releases/download/v1.4.6/Collab-1.4.6-linux-x86_64.AppImage)     | `chmod +x` the file, then run it. Works on most distributions.                             |
| Linux (Debian/Ubuntu) | [`Collab-1.4.6-linux-amd64.deb`](https://github.com/alexalghisi/collab/releases/download/v1.4.6/Collab-1.4.6-linux-amd64.deb)                 | Install with `sudo dpkg -i Collab-1.4.6-linux-amd64.deb`, then launch **Collab**.          |

> The macOS and Windows builds are unsigned. On macOS, right-click the app and choose **Open** the first time to bypass Gatekeeper. On Windows, choose **More info -> Run anyway** on the SmartScreen prompt.

**On iPhone right now:** open https://alexalghisi.github.io/collab in Safari, tap **Share → Add to Home Screen**. Collab gets its own icon and opens full screen, like an installed app.

iOS ships as an **unsigned** `.ipa`. Apple does not allow installing a downloaded `.ipa` directly, so it must be sideloaded (AltStore / Sideloadly) or, for the signed route, installed via TestFlight. Waiting for a tagged release is not required either — see [Running on iOS](#running-on-ios) for the builds you can make straight from a checkout.

---

## Features

- Multi-party video and voice calls over a mesh of WebRTC peer connections. Meetings start with the camera and microphone; turn the camera off from the call toolbar when you want audio only, without renegotiation.
- **Call quality above a phone messenger**: 720p/30 fps capture, up to 2.5 Mbit/s of video (4 Mbit/s for a shared screen), and 64 kbit/s fullband Opus with echo cancellation, noise suppression, voice isolation and packet-loss recovery — see [Call quality](#call-quality).
- In-call controls: mute, camera on/off, screen sharing (web), raise hand, emoji reactions, participants list with live status, and meeting chat.
- Shareable invite links (`?room=…`) with meeting IDs named after the host, such as `alghisi-raluca-481937`. The ID is yours to write when scheduling — type `sedinta-de-luni` if that is easier to say out loud, or shuffle for another generated one. From a live meeting a phone number opens **WhatsApp** with the invite already written (the host presses send); an email goes out through the signaling server (Resend). Scheduled email reminders use the same server.
- Collaboration inside the call: a shared **whiteboard** (pen, highlighter and eraser, text, sticky notes, rectangles, ellipses, lines and arrows; paste or drop text, images, PDFs and other files straight onto it; everything can be selected, moved, resized, edited, duplicated and deleted, and every change is live for the whole room and kept for late joiners), **shared files** (images, PDFs and documents in the Files panel, visible to everyone in the room), and **live captions** — each participant's speech becomes a turn on a shared transcript (Web Speech API on web; phones see the room's log but cannot contribute until a hosted recognizer is wired in). Anyone in the room can put the whiteboard or the code editor in front of everyone. The waiting room and breakout rooms stay with the host.
- **Embedded editor**: a shared code document (Monaco on web and desktop, live read-only on phones). The first person into an empty room gets a small program that prints, in the language selected, and switching language carries that starter with it until somebody writes their own. Every participant's cursor and selection has its own colour, and a **Run** button sends the room's code — JavaScript, TypeScript, Python, Go or C++ — to a hosted compiler (Wandbox) from the browser, so GitHub Pages does not depend on the signaling sandbox. Stdin, stdout and stderr from that run appear for every participant. The input and output sit in a console under the editor: drag its top edge to make it taller, drag the bar between input and output to share the width, and clear the output with the bin button. The chat and other side panels and the Problems column resize the same way, by dragging their edge, and every size is remembered on that device.
- **Meeting assistant**: an in-call panel that answers questions from the live transcript and chat, and a **Search** view on the dashboard that retrieves passages from past meetings. OpenAI, Claude and Gemini are interchangeable via `ASSISTANT_PROVIDER`; with no key the panel reports that the assistant is not enabled.
- **Host tools**: a **waiting room** (admit or deny each newcomer), mute one participant or everyone, remove a participant, and **breakout rooms** — the host spreads participants over N side rooms and brings everyone back with one click.
- **Team chat channels** outside of meetings (Firestore-backed; shared by everyone signed in to the same deployment).
- Home dashboard with one-click **New meeting**, **Join** and **Schedule**; scheduled meetings show up in a monthly **calendar** and an upcoming/past list, and can be added to **Google Calendar** or downloaded as **.ics**. Pick people by name from the local account directory when scheduling, so the calendar shows who and when. Next to **Start**, **Invite** emails guests and queues a reminder 15 or 30 minutes before. Connect Google Calendar on the calendar screen to pull existing events in (and push Collab meetings back). Meetings are stored per user in Firestore (or locally in the browser when Firebase is not configured).
- Optional Google / Facebook sign-in on every platform (Firebase on web, Expo AuthSession on mobile), with a guest-lobby fallback when unconfigured.
- Pluggable signaling behind one typed contract: **Firestore** on web (serverless, no backend to host) or the bundled **Socket.IO** server.
- Single TypeScript codebase for mobile (iOS/Android), web, and desktop (macOS/Windows via Electron).
- Automated multi-platform release pipeline that publishes installable binaries to GitHub Releases.
- Strict CI quality gates: Prettier, ESLint, and TypeScript.

---

## Architecture

Collab uses a **mesh topology**: each participant holds a direct `RTCPeerConnection` with every other participant. Signaling never touches media — it only relays SDP and ICE metadata to bootstrap the peer connections.

Signaling is a small interface (`SignalingChannel`) with two transports:

- **Firestore** (web, when Firebase is configured) — rooms, participants, per-peer signal inboxes, chat, whiteboard strokes, captions, room settings and the waiting list live in Firestore, so the deployed web app needs no server at all. Host commands (mute / remove / move) travel through the same per-peer inboxes as SDP and ICE.
- **Socket.IO** (mobile, desktop, and web without Firebase) — the bundled Node.js server in `server/`, which also keeps each room's whiteboard, captions, settings and waiting list in memory while the room is occupied, and only honours host commands coming from the current host.

### Call quality

Media quality is set in two places, and both are best effort: a stack that does
not implement a constraint or an SDP parameter ignores it, so nothing here can
fail a call.

**Capture** (`src/webrtc/media.ts`) asks the device for a picture and a voice
worth sending:

| Track         | Asked for                                                                                                                          |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Camera        | 1280×720 ideal (up to 1920×1080), 30 fps, front camera.                                                                            |
| Microphone    | Echo cancellation, noise suppression, automatic gain control, voice isolation, mono, 48 kHz — the full band, not telephone-narrow. |
| Shared screen | 1920×1080 ideal (up to 2560×1440) at 15 fps, no tab audio.                                                                         |

Each track also carries a `contentHint` (`speech`, `motion`, `detail`) so the
encoder knows whether it is looking at a face or at text.

**Transport** (`src/webrtc/quality.ts`) is applied to every peer connection as
it is created, and again whenever the outgoing video is swapped:

- Bitrate ceilings of 2.5 Mbit/s for the camera, 4 Mbit/s for a shared screen
  and 64 kbit/s for voice, instead of the conservative defaults.
- Voice is sent at `networkPriority: 'high'`: a meeting survives a blurry
  picture, not a broken one.
- What degrades first depends on the content. A face keeps its frame rate
  (`maintain-framerate`), a shared screen keeps its resolution
  (`maintain-resolution`) so text stays legible.
- Opus is asked for fullband mono speech with in-band forward error correction
  and no discontinuous transmission, which is what otherwise clips the first
  word after a pause. Those parameters are written into **our own** offer or
  answer, because they are receive preferences — tuning our description is what
  commits the other side to sending us clean audio.

A shared screen is displayed with `object-fit: contain` rather than `cover`, so
no part of it is cropped away.

### Leaving the app is not leaving the call

Reading a message in another app used to end the call for everyone else: a
phone takes the camera and the microphone from whatever is not on screen, and
another app that wants the microphone takes it even from the app in front.
Neither hands anything back — the track ends, or goes silent for good — so the
room heard nothing from that person until they rejoined. Only hanging up should
stop capture.

- **iOS** declares the `audio` background mode, so the call keeps running while
  the app is off screen instead of being suspended at the door.
- **Returning** goes through `src/webrtc/captureWatch.ts`. It watches the local
  tracks for `ended` and `mute`, and re-checks them whenever the app comes back
  (`src/webrtc/appFocus.ts`: `AppState` on a phone, `visibilitychange` on the
  web). A track that ended is reopened at once; one that only went quiet is
  given `MUTE_GRACE_MS` to recover on its own first, since a notification chime
  borrowing the microphone does give it back. The fresh track is handed to
  every peer connection with `replaceTrack`, so there is no renegotiation and
  nobody else sees a blip.
- **It restores, it does not decide.** A device is only reopened when its track
  is already in the local stream, so somebody who joined without a microphone
  is never asked for one behind their back, a participant who muted themselves
  gets their microphone back still muted, and a camera that its owner turned
  off stays off. Nothing is reopened while the screen is being shared, and
  reopening is not retried more often than `REOPEN_INTERVAL_MS`, so a messenger
  still holding the microphone is not fought in a loop.
- **The other voices** are started again too (`resumePlayback`). A phone pauses
  every media element when something else takes the audio session and hands it
  back without resuming anything, which is why the room went quiet in both
  directions.

Android keeps capture for an app in the background only behind a foreground
service, which this app does not run: there, the microphone comes back on
return rather than never stopping.

### Live captions

Spoken turns travel over the same `SignalingChannel` as chat (`transcript:segment`).
The browser's speech recognizer (Web Speech API) is the first caption source;
`createSpeechCapture` is the swap point for a hosted recognizer later. The
server stamps the speaker from the socket, so a client cannot put someone
else's name on a turn. A participant the host removed cannot keep sending
them. Late joiners get the log the same way they get whiteboard strokes:

- **Socket.IO** — the room holds the turns in memory and includes them in
  `room:joined`, then drops them when the room empties.
- **Firestore** — turns are appended to `rooms/{id}/transcript` and streamed
  to a joiner in start order.

Phones have no Web Speech API, so they show the room's transcript but do not
start a recognizer. That tradeoff is deliberate: a silent gap is worse than
a documented one.

### Meeting search index

Transcripts and chat are chunked and embedded behind one
`VectorStore` interface with three backends, chosen by `VECTOR_STORE` the
same way signaling is chosen:

| Value              | Store                                                                                             |
| ------------------ | ------------------------------------------------------------------------------------------------- |
| _unset_ / `memory` | In-process. Default for local development and CI.                                                 |
| `postgres`         | Self-hosted Postgres with [pgvector](https://github.com/pgvector/pgvector). Needs `DATABASE_URL`. |
| `pinecone`         | [Pinecone](https://www.pinecone.io). Needs `PINECONE_API_KEY` and `PINECONE_INDEX`.               |

The embedder is a local hashing vector when no key is set, and OpenAI
`text-embedding-3-small` when `OPENAI_API_KEY` is present. Callers only see
`Embedder`; swapping the model does not touch the store.

### Meeting assistant

The in-call assistant and the dashboard search share that index. A question
is `assistant:ask` on the signaling channel (or `POST /assistant` on the
Firestore path, the same split as code execution). The reply is streamed to
the whole room as `assistant:token` / `assistant:done`, or `assistant:error`
when the model is missing or refuses. Structured actions (action items,
decisions) come back as schema-checked JSON; conversational answers stay
plain text.

`ASSISTANT_PROVIDER` selects OpenAI, Claude or Gemini. The calling code
imports none of those packages — only `AssistantModel`. A removed
participant cannot keep asking. The eval harness in `src/assistant/evals/`
runs in CI against a fixed transcript fixture and the properties a good
summary of that fixture must have.

### Shared code document

The collaborative editor is a [Yjs](https://yjs.dev) document that travels over
the same `SignalingChannel` as everything else — there is no `y-websocket`
server to deploy. Two message types carry it: `code:update` for document
updates and `code:awareness` for cursors and selections, both base64-encoded
because both transports are JSON.

Remote carets are drawn over code somebody is reading, so everything except the
caret stroke itself is see-through: the selection is a 13% tint of the author's
colour, and the name badge above the caret is their colour at 60% alpha, faded
further to 70% opacity, instead of a solid sticker over the line above. Neither
takes the pointer, so a click lands on the code. The caret stroke is paid for
with a negative margin on both sides, so it does not shift the characters under
it. `src/code/remoteCursorStyle.ts` holds those rules.

Late joiners are served the same way whiteboard strokes are, per transport:

- **Socket.IO** — the server merges updates into one `Y.Doc` per room and hands
  the merged state to a joiner in `room:joined`, then drops it when the room
  empties. Awareness is relayed and never stored.
- **Firestore** — updates are appended to `rooms/{id}/codeUpdates` and replayed
  to a joiner in order; the host squashes the log into a single update once it
  grows past a threshold, which bounds both storage and replay cost. Awareness
  rides on the author's participant document. A move after a pause goes out at
  once; a continuous drag is held to one write per tick.

### Running code

Running a submission goes to a remote compiler (Wandbox), not `g++` or Node on
your laptop. GitHub Pages rooms call that service from the browser. A laptop
`npm run server` does the same. Override `EXECUTION_BACKEND` only if you really
want another sandbox:

| Value    | Sandbox                                                                                                                                           |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| _unset_  | Wandbox. Default for local development, CI, Pages, and Render.                                                                                    |
| `cloud`  | Same as unset.                                                                                                                                    |
| `local`  | Host compilers on that process. The child does not inherit server secrets. Do not use this on a laptop.                                           |
| `piston` | A [Piston](https://github.com/engineer-man/piston) instance. Set `EXECUTION_PISTON_URL` to your own; the public `emkc.org` API is whitelist-only. |
| `docker` | One throwaway container per run, for a host that can reach a Docker daemon.                                                                       |
| `off`    | Same as unset. A stale dashboard value cannot disable Run.                                                                                        |

The Docker sandbox runs each submission with no network (`--network none`), a
read-only root filesystem, capped memory, swap, CPU and process count, all
capabilities dropped, no privilege escalation, as an unprivileged user, and a
wall clock it cannot outlive — the container is killed by name on timeout. The
code is copied into a throwaway volume and named as the program to run rather
than interpolated into a command, so there is no shell to escape. Output is truncated
past 128 KB so a runaway loop cannot fill the room's screens. Runs are rate
limited per room and per participant on the server, and a participant the host
removed cannot run anything at all.

JavaScript, TypeScript and Python run on the stock `node:22-alpine` and
`python:3.12-alpine` images. Go and C++ each need one image built up front.
Go, because a cold `go run` compiles the standard library and spends about 50
seconds doing it; C++, because `g++` has to compile then run without putting
the submission through a shell:

```bash
docker build -f server/sandbox/go.Dockerfile -t collab-sandbox-go server/sandbox
docker build -f server/sandbox/cpp.Dockerfile -t collab-sandbox-cpp server/sandbox
```

The Go image ships a populated build cache, which each run gets as its own
throwaway copy — around three seconds for a Go submission instead of a minute.
The C++ image ships `g++` and a tiny wrapper that writes the binary to `/tmp`
and execs it.

Run always calls that hosted compiler from the browser. `GET /execute` on the
signaling process is leftover for older clients and is not required for Pages.

```mermaid
flowchart LR
  subgraph Clients
    A["Mobile app<br/>(Expo / React Native)"]
    B["Desktop app<br/>(Electron + web build)"]
    C["Web app<br/>(Expo Web)"]
  end

  S["Signaling server<br/>(Node.js · Socket.IO)"]
  F["Firestore<br/>(serverless signaling)"]

  A -- "SDP / ICE" --> S
  B -- "SDP / ICE" --> S
  C -- "SDP / ICE" --> F

  A <== "Media (SRTP / WebRTC)" ==> B
  B <== "Media (SRTP / WebRTC)" ==> C
  A <== "Media (SRTP / WebRTC)" ==> C
```

The reusable core is deliberately platform-agnostic. It is written against the standard W3C WebRTC API; on native platforms `react-native-webrtc` registers the same globals via `registerGlobals()`, so the exact same negotiation logic runs everywhere.

```mermaid
flowchart TD
  UI["App.tsx / VideoTile"] --> Hook["useCollabSession"]
  Hook --> Manager["PeerConnectionManager"]
  Hook --> Channel["SignalingChannel"]
  Manager --> RTC["RTCPeerConnection (W3C API)"]
  Manager --> Channel
  Channel --> Sock["SocketSignaling → Node server"]
  Channel --> Fire["FirestoreSignaling → Firestore"]
```

---

## Call setup flow

For every pair of peers exactly one side sends the offer: the one that joined
later (ties broken by peer id). This keeps negotiation glare-free on both
transports without any extra round trip.

```mermaid
sequenceDiagram
  participant N as Newcomer
  participant S as Signaling (Firestore or server)
  participant P as Existing peer

  N->>S: join { roomId, displayName }
  S-->>N: room:joined { selfPeerId, hostPeerId, peers[] }
  S-->>P: peer:joined { peerId, displayName, joinedAt }
  N->>N: createOffer + setLocalDescription
  N->>S: signal:offer { targetPeerId }
  S-->>P: signal:offer { fromPeerId }
  P->>P: setRemoteDescription + createAnswer
  P->>S: signal:answer { targetPeerId }
  S-->>N: signal:answer { fromPeerId }
  N-)S: signal:ice (trickle)
  S-)P: signal:ice
  P-)S: signal:ice (trickle)
  S-)N: signal:ice
  N<<->>P: Encrypted media (SRTP)
```

---

## Project structure

```
Collab/
├── App.tsx                     # Root component: auth gate, app shell, meeting screen
├── index.ts                    # Expo entry point; registers WebRTC globals
├── app.json                    # Expo configuration
├── app.config.js               # Applies the GitHub Pages sub-path only when WEB_BASE_URL is set
├── src/
│   ├── components/
│   │   ├── shell/              # Sidebar / tab-bar navigation
│   │   ├── home/               # Dashboard (new / join / schedule, up next)
│   │   ├── meetings/           # Upcoming & past lists, schedule form
│   │   ├── calendar/           # Monthly calendar
│   │   ├── meeting/            # In-call screen: toolbar, participants + host tools, chat, whiteboard, waiting room
│   │   ├── chat/               # Team channels screen and the shared message thread
│   │   └── ui/                 # Shared buttons and icon types
│   ├── chat/                   # Team chat channels (Firestore) and its hook
│   ├── firebase/               # Single Firebase app / Auth / Firestore instance (web)
│   ├── hooks/                  # useCollabSession orchestration hook
│   ├── meeting/                # Meeting model, store (Firestore / local), calendar + .ics helpers, invite links / email / WhatsApp
│   ├── signaling/              # Event contract, SignalingChannel, Socket.IO + Firestore transports
│   ├── transcript/             # Live captions: segment contract and the speech-recognizer adapter
│   ├── search/                 # VectorStore (memory / pgvector / Pinecone) and meeting chunking
│   ├── assistant/              # Meeting assistant tools, providers, and the CI eval harness
│   └── webrtc/                 # RTC configuration, PeerConnectionManager, media capture and quality tuning
├── server/
│   └── src/                    # Express + Socket.IO signaling server
├── firestore.rules             # Security rules for signaling rooms, channels and per-user meetings
├── desktop/                    # Electron shell + electron-builder config (.dmg / .exe)
├── scripts/                    # Build helpers
└── .github/                    # CI, release workflow, issue & PR templates
```

---

## Local development

### Prerequisites

- Node.js 20+
- For native builds: Android Studio (Android) and Xcode (iOS)

### 1. Install dependencies

```bash
npm install
```

### 2. Start the signaling server

```bash
npm run server
```

The server listens on `http://localhost:4000` and exposes `GET /health`. After
`npm run export:web` it also serves that build, so opening `http://localhost:4000`
loads the app and the socket from the same origin — one port, one tunnel.

Skip this step on web if Firebase is configured (see below): the web app then
signals through Firestore. Publish [`firestore.rules`](firestore.rules) in the
Firebase console once (Firestore Database → Rules).

### 3. Start the app

```bash
npm start        # Expo dev server (choose a target)
npm run web      # Web
npm run android  # Android device / emulator
npm run ios      # iOS simulator
```

`react-native-webrtc` is native code, so Expo Go cannot run the phone build.
`npm run ios` / `npm run android` compile it locally, and
[Running on iOS](#running-on-ios) covers the device builds that need no Mac and
no release.

With no `EXPO_PUBLIC_SIGNALING_URL`, the client dials the page's own host on
port 4000 (and `http://localhost:4000` from a loopback preview). A phone on
the LAN therefore reaches the desktop running the server instead of its own
loopback. Override the URL when the server lives somewhere else.

### Sign in (Google or email)

An account is required to start or join a meeting. **Continue with Google**
is the fastest path for students; email and password remain available on the
same screen.

Copy [`.env.example`](.env.example) to `.env` and set a Web OAuth client ID:

- `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` — baked into the web app (also add it as
  the GitHub Actions variable of the same name so Pages can sign in)
- `GOOGLE_CLIENT_ID` — same value on the signaling server (Render dashboard),
  so the server will accept the Google credential

In Google Cloud Console → APIs & Services → Credentials, create an OAuth 2.0
**Web application** client. Authorized JavaScript origins:

- `http://localhost:8081` (Expo web)
- `https://<user>.github.io` (GitHub Pages)

Authorized redirect URIs can match those origins. Enable the People API if
Google asks for it. Calendar sync uses the same Web client. The Calendar screen
opens the **Google Calendar API** library page for that client when Google
answers `accessNotConfigured`; press Enable, then click anywhere on the page. The first Google
prompt may say the app is unverified — Continue is expected while the OAuth
client is in testing.

Facebook and Firebase remain optional:

- **Web Facebook** uses Firebase:
  - `EXPO_PUBLIC_FIREBASE_API_KEY`
  - `EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN`
  - `EXPO_PUBLIC_FIREBASE_PROJECT_ID`
  - `EXPO_PUBLIC_FIREBASE_APP_ID`
- **Mobile (iOS / Android)** also reads:
  - `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID`, `EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID`
  - `EXPO_PUBLIC_FACEBOOK_APP_ID`

A phone needs the OAuth client Google issued for that platform; the Web one is
refused. Without it the Google button is left off the sign-in screen rather
than opening a browser Google will turn away — see
[Continue with Google on a phone](#continue-with-google-on-a-phone).

Redirects on device come back to the app's bundle identifier, which the native
builds register as a URL scheme alongside the `collab` scheme from `app.json`.

### 4. Run the desktop shell locally

```bash
npm run export:web      # produce the static web build in dist-web/
npm run desktop:web     # stage it into desktop/web/
cd desktop && npm install && npm start
```

---

## Deploying the web app

`.github/workflows/pages.yml` exports the web build and publishes it to GitHub
Pages. The export is static, so it carries no signaling backend of its own — the
deployed app has to be told at build time how rooms are coordinated. Pick one:

**Firestore (no server).** Add the Firebase web config as repository secrets
(_Settings → Secrets and variables → Actions → Secrets_) and publish
[`firestore.rules`](firestore.rules) in the Firebase console:

`EXPO_PUBLIC_FIREBASE_API_KEY`, `EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN`,
`EXPO_PUBLIC_FIREBASE_PROJECT_ID`, `EXPO_PUBLIC_FIREBASE_APP_ID`

**Socket.IO server.** Deploy [`server/`](server) anywhere that can run a Node
process and hold a WebSocket open. [`render.yaml`](render.yaml) is a Render
blueprint for exactly that (_New → Blueprint_, point it at this repository); it
builds [`server/Dockerfile`](server/Dockerfile) and health-checks `/health`.
The live service is **https://collab-signaling.onrender.com**; the Pages build
already uses it via the repository variable `EXPO_PUBLIC_SIGNALING_URL`. Restrict
the server to your own origin with the `CORS_ORIGIN` environment variable; it
defaults to `*`. For **Continue with
Google**, set the repository variable `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` and
the Render environment variable `GOOGLE_CLIENT_ID` to the same Web client ID.

In-call **email invites** go through that same server. Set Resend
(`RESEND_API_KEY`, `RESEND_FROM`) for mail. A phone number opens WhatsApp on
the host's device and is not sent by the server. `PUBLIC_APP_URL` is the join
link written into the message — use the public site, not `localhost`, or the
recipient cannot open it. Optional Twilio credentials (`TWILIO_ACCOUNT_SID`,
`TWILIO_AUTH_TOKEN`) are only for the call relay on `/ice`.

With neither configured, the build falls back to `http://localhost:4000` and
joining a meeting fails with `Unable to reach the signaling service at
http://localhost:4000.` — the error names the URL it tried so a missing
deployment variable is obvious.

> Render's free instances sleep when idle, so the first join after a quiet
> period waits for a cold start.

---

## Building release binaries

Releases are fully automated. Bumping `version` in `package.json` (plus `app.json` and `desktop/package.json`) and merging to `main` makes `.github/workflows/release.yml` build every platform in parallel and publish them as GitHub Release `v<version>`. Merges that keep an already-released version skip the build. Pushing a `v*` tag still works too.

| Job     | Runner           | Output                                       |
| ------- | ---------------- | -------------------------------------------- |
| Android | `ubuntu-latest`  | `.apk` via `expo prebuild` + Gradle          |
| Windows | `windows-latest` | `.exe` installer via Electron Builder (NSIS) |
| macOS   | `macos-latest`   | `.dmg` (arm64 + x64) via Electron Builder    |
| Linux   | `ubuntu-latest`  | `.AppImage` and `.deb` via Electron Builder  |

> The Android job signs the release APK with the debug keystore for a zero-config demo. For production, add a release keystore and configure `android/app/build.gradle` signing plus repository secrets.

---

## Running on iOS

Every route below produces a working app from the current checkout. None of
them needs a tagged release, and only the last one needs the App Store.

[`eas.json`](eas.json) carries four build profiles. All of them point the app at
the hosted signaling server, because a phone has no `localhost:4000` to fall
back on:

| Profile       | Distribution    | What you get                                                                          |
| ------------- | --------------- | ------------------------------------------------------------------------------------- |
| `simulator`   | none (download) | A `.app` for the iOS Simulator. No Apple account at all.                              |
| `development` | internal        | A dev build that loads JavaScript from `npm start`, so edits land without rebuilding. |
| `preview`     | internal        | The real app, ad-hoc signed, for people who should just use it.                       |
| `production`  | store           | The TestFlight / App Store binary.                                                    |

### On a Mac, in the Simulator

```bash
npm run ios
```

Xcode builds and launches it locally. Without Xcode, build it on Expo's
machines instead and drag the result onto a running simulator:

```bash
npx eas-cli build --platform ios --profile simulator
```

### On your own iPhone

Installing on a physical device means Apple has to trust the build, which takes
a paid **Apple Developer Program** membership. After that it is over the air —
no release, no App Store review:

```bash
npx eas-cli login
npx eas-cli init                 # links the repo to an EAS project, once
npx eas-cli device:create        # registers the iPhone, once
npx eas-cli build --platform ios --profile development
```

EAS prints a QR code at the end. Open it on the phone, install, then trust the
developer under _Settings → General → VPN & Device Management_. Run
`npm start` on the same network and the phone picks the bundle up live. Swap in
`--profile preview` for a build without the developer menu.

### On an iPhone without a developer account

The Releases tab carries an **unsigned** `Collab-unsigned.ipa` built by CI;
sideload it with [AltStore](https://altstore.io) or
[Sideloadly](https://sideloadly.io), which re-sign it with a free Apple ID (the
signature lasts seven days). To do the same from this checkout rather than from
a release, generate the native project and run it from Xcode on a connected
phone with your personal team selected:

```bash
npx expo prebuild --platform ios
open ios/Collab.xcworkspace
```

### Continue with Google on a phone

Google issues a separate OAuth client per platform and turns away a Web client
when the redirect comes back into an app, so the Google button only appears
once `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` (or `EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID`)
is set; email and password work either way. Create the client in Google Cloud
Console → _APIs & Services → Credentials → Create credentials → OAuth client ID
→ iOS_ with bundle ID `com.alexalghisi.collab`. The redirect Expo sends is that
same bundle identifier, which the iOS build already registers as a URL scheme.

### TestFlight

For a signed build anyone can install from the App Store's testing track,
distribute through Expo Application Services (EAS). This also requires a paid
**Apple Developer Program** membership.

#### One-time setup (local)

```bash
npm install -g eas-cli
eas login
eas init                 # links the repo to an EAS project (writes extra.eas.projectId)

# Configure Apple signing credentials on EAS (distribution cert + provisioning profile)
eas credentials

# Store the App Store Connect API key EAS uses to submit non-interactively
eas submit --platform ios --profile production   # run once, choose "API Key" and save it
```

#### Build and submit

Locally:

```bash
eas build --platform ios --profile production --auto-submit
```

Or from CI: run the **iOS TestFlight** workflow (`.github/workflows/ios-testflight.yml`) via _Actions → iOS TestFlight → Run workflow_. It builds the signed binary on EAS and submits it to TestFlight automatically. Add one repository secret first:

| Secret       | Where to get it                                        |
| ------------ | ------------------------------------------------------ |
| `EXPO_TOKEN` | [expo.dev](https://expo.dev) → Account → Access tokens |

The workflow is manual-only (`workflow_dispatch`), so it never runs — and never fails CI — until you trigger it. Once the build finishes processing in App Store Connect, invite reviewers as TestFlight testers. See the [EAS Build docs](https://docs.expo.dev/build/introduction/) for details.

---

## Quality gates

Every push and pull request runs `.github/workflows/ci.yml`:

```bash
npm run format      # Prettier (check)
npm run lint        # ESLint
npm run type-check  # TypeScript (strict, no emit)
npm test            # Vitest: unit (Node) + components (react-native-web in jsdom)
npm run e2e:build   # export the web app against a local server
npm run e2e         # Playwright: two browsers in one call
```

`npm run e2e` starts `e2e/stack.mjs` (a stand-in for the collaborare.ro catalog, the real signaling server, and the exported app) and drives a host and a guest: the host picks a problem and the guest sees it, Alt+arrows, Load into editor (with the overwrite prompt), Run on examples (pass and fail), free browsing, a refresh, and no console errors.

Tests run on Node against the real modules — the signaling suite starts the
Socket.IO server on an ephemeral port and drives it through the client
transport, so transport behaviour (host hand-over, waiting room, late-join
state) is covered end to end rather than mocked. `npm run test:watch` reruns on
change.

Run `npm run format:fix` and `npm run lint:fix` locally to apply automatic fixes.

---

## License

[MIT](./LICENSE) © Alex Alghisi
