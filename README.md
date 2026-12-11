# Real-Time Collaborative Code Editor

A full-stack real-time collaborative code editor and multi-language workspace built with **React**, **TypeScript**, **CodeMirror 6**, **Yjs (CRDT)**, **WebSockets (`ws`)**, and **LevelDB (`y-leveldb`)**, containerized with **Docker** and **Caddy**, with the frontend deployed on **Cloudflare Pages**.

---

## Key Features

* **Conflict-Free Real-Time Editing (Yjs CRDT):** Synchronizes document edits across connected peers over WebSockets without merge overwrites.
* **Multi-File Workspace (`Y.Map<Y.Text>('files')`):** Create, rename, switch, and delete files collaboratively with automatic language detection by file extension.
* **Live Presence, Click-to-Jump & Follow Mode:** View active collaborators, jump directly to a teammate's cursor position, or follow their active editing view.
* **Version History Snapshots (`Y.Array('snapshots')`):** Save named checkpoints of the active file and restore earlier versions anytime.
* **Room Chat & Spectator Mode:** Real-time room chat synced over `Y.Doc`, plus shareable read-only spectator links (`?mode=view`) enforced both in the editor and at the WebSocket layer.
* **Room Access Control & Workspace Templates:** Create/join rooms, set optional room passwords, sign edit/view room tokens with `ROOM_SECRET`, and spin up starter templates.
* **Code Execution & Live Preview:** Run JavaScript in a sandboxed browser Web Worker, preview HTML/CSS/JS live, and execute backend code via `/api/execute` with input (`stdin`) and rate limiting.
* **AI Pair Programmer (`/api/ai`):** Get code assistance using your active file, prompt, and recent output while keeping API keys safely on the server.
* **Durable Persistence (`y-leveldb` + `rooms-meta.json`):** Persists CRDT document state and room metadata across reloads and container restarts.

---

## Tech Stack

* **Frontend (`client/`):** React, TypeScript, Vite, CodeMirror 6, Yjs (`yjs`, `y-websocket`, `y-protocols`)
* **Backend (`server/`):** Node.js, `ws`, `y-websocket`, `y-leveldb`, built-in HTTP & child-process tooling
* **Containerization & Reverse Proxy:** Docker (`server/Dockerfile`), Docker Compose (`docker-compose.yml`), Caddy (`Caddyfile`)
* **Frontend Hosting:** Cloudflare Pages (`client/` root, `npm run build`, `dist/`)

---

## Project Structure

```text
CollaborativeEditor/
├── client/                 # React + TypeScript + Vite + CodeMirror 6 frontend
│   ├── src/
│   └── package.json
├── server/                 # Node.js WebSocket + Yjs + LevelDB backend
│   ├── server.mjs
│   ├── Dockerfile
│   ├── rooms-meta.json
│   └── package.json
├── docker-compose.yml      # Backend container + persistent volume config
├── Caddyfile               # Reverse proxy config for HTTPS / WSS
├── .gitignore
└── README.md
```

---

## Environment Variables

> **Security Note:** Never commit real API keys or `.env` files to Git. Keep secrets in local `.env` files (ignored by `.gitignore`) or in your hosting provider's environment variables.

### Backend (`server/.env` or Backend Host Environment)

| Variable | Description | Example |
| :--- | :--- | :--- |
| `PORT` | Backend HTTP & WebSocket port | `1234` |
| `ROOM_SECRET` | Secret key used to sign room/access tokens | `replace-with-a-strong-random-secret` |
| `OPENAI_API_KEY` | API key for your OpenAI-compatible AI endpoint | `your-api-key` |
| `OPENAI_BASE_URL` | Base URL for the AI provider | `https://generativelanguage.googleapis.com/v1beta/openai` |
| `OPENAI_MODEL` | Model identifier for AI requests | `gemini-3.8-flash` |
| `USE_DOCKER` | Whether `/api/execute` uses Docker (`false` in standard containers) | `false` |

### Frontend (`client/.env` Locally / Cloudflare Pages Variables in Production)

| Variable | Description | Example |
| :--- | :--- | :--- |
| `VITE_WS_URL` | WebSocket URL pointing to the backend server | Local: `ws://localhost:1234`<br>Prod: `wss://your-backend-domain` |

---

## Local Development

### 1. Start the Backend (`server/`)

```bash
cd server
npm install
node --env-file=.env server.mjs
```

### 2. Start the Frontend (`client/`)

In a second terminal:

```bash
cd client
npm install
npm run dev
```

Set `VITE_WS_URL=ws://localhost:1234` in `client/.env`, open the local Vite URL in two browser tabs on the same room, and verify real-time syncing and persistence.

---

## Running Backend With Docker & Caddy

### Docker Compose

From the project root:

```bash
docker compose up -d --build
```

This builds `./server`, exposes port `1234`, and mounts persistent storage for `/app/yjs-storage` and `server/rooms-meta.json`.

### Caddy Reverse Proxy (`Caddyfile`)

Configure your backend domain in `Caddyfile` so Caddy handles TLS and forwards WebSocket (`wss://`) and HTTP traffic to port `1234`:

```caddyfile
api.your-domain.com {
    reverse_proxy collab-server:1234
}
```

---

## Deploying Frontend on Cloudflare Pages

1. Create a **Pages** project in the Cloudflare dashboard connected to this GitHub repository.
2. Configure the build settings:
   * **Root directory:** `client`
   * **Build command:** `npm install && npm run build` (or `npm run build`)
   * **Build output directory:** `dist`
3. Add `VITE_WS_URL=wss://your-backend-domain` under **Settings -> Variables and Secrets**.
4. Deploy (or redeploy after updating `VITE_WS_URL`) and test live sync, room persistence, code execution, and spectator mode across tabs.
