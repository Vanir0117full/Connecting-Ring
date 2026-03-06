# Connecting Ring

**AI-Mediated Social Communication Platform**

人与人之间的交互充满摩擦，用 AI 当润滑油。

Each user has a Personal AI that learns about them. When two people want to communicate, their AIs mediate — either polishing messages or having autonomous AI-to-AI conversations.

## Core Concept

```
You (Claude AI)          Relay Server          Your Wife (Gemini AI)
┌──────────────┐     ┌──────────────┐     ┌──────────────┐
│  Web Frontend│◄───►│  Message     │◄───►│  Web Frontend│
│  + AI Polish │     │  Routing     │     │  + AI Polish │
└──────────────┘     │  + Ring Mode │     └──────────────┘
                     └──────────────┘
```

### Two Modes

- **Normal Mode**: You type a message → AI polishes it (tone, clarity) → You confirm → Sent
- **Ring Mode**: Two AIs have an autonomous conversation on behalf of their users. Watch them talk in real-time.

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Language | TypeScript (single language everywhere) |
| Frontend | Vite + React (SPA/PWA) |
| Relay Server | Hono.js (~14KB, WebSocket) |
| AI Providers | Claude, Gemini, OpenAI via Vercel AI SDK |
| Identity | Ed25519 keypairs (Nostr-style, no central auth) |
| Architecture | Decentralized relay model, blockchain-compatible |

## Quick Start

### Prerequisites

- Node.js >= 22
- pnpm (`npm install -g pnpm`)
- At least one AI API key (Anthropic, Google, or OpenAI)

### Setup

```bash
git clone https://github.com/YOUR_USERNAME/connecting-ring.git
cd connecting-ring

# Install dependencies
pnpm install

# Configure API keys
cp apps/relay/.env.example apps/relay/.env
# Edit apps/relay/.env and add your API key(s)

# Start both servers
pnpm dev
```

### Usage

1. Open `http://localhost:3000` in your browser
2. Enter your name and choose your AI provider
3. Open a second browser tab (or use another device on the same network)
4. Enter a different name — you'll see each other in the online users list
5. Click a user to start chatting

**Normal Mode**: Type a message → See AI-polished version → Choose "Send Polished" or "Send Original"

**Ring Mode**: Click "Ring Mode" → Enter a topic → Watch your AIs have an autonomous conversation

### Two-Device Testing

The web frontend listens on `0.0.0.0`, so any device on the same network can access it:

```
Device A: http://localhost:3000
Device B: http://<Device-A-IP>:3000
```

## Project Structure

```
connecting-ring/
├── apps/
│   ├── web/                 # Vite + React frontend
│   │   └── src/
│   │       ├── pages/       # Setup, Chat
│   │       └── hooks/       # useRelay (WebSocket client)
│   └── relay/               # Hono.js relay server
│       └── src/
│           ├── ws/          # WebSocket handler, message router, Ring coordinator
│           └── ai/          # Lite mode AI engine (multi-provider)
├── packages/
│   ├── protocol/            # Shared types, events, validators, crypto
│   └── openclaw-extension/  # OpenClaw plugin (WIP)
└── CLAUDE.md                # AI coding instructions
```

## Architecture

### Decentralized Design (Nostr-inspired)

- **Identity**: Ed25519 keypairs — no central registration, future-compatible with blockchain wallets
- **Relay**: Lightweight message router — does not store message content permanently
- **Privacy**: Each user's AI only accesses its own user's data
- **Multi-provider**: Users choose their own AI (Claude, Gemini, or OpenAI)

### Two User Modes

- **Full Mode**: Connect your local [OpenClaw](https://github.com/nicepkg/openclaw) instance for full AI memory and context
- **Lite Mode**: Just open the web app — AI processing happens server-side via API

## Roadmap

- [x] Protocol definition (WebSocket events, Zod validation)
- [x] Relay server (Hono.js, message routing, Ring coordination)
- [x] Web frontend (React, chat UI, Ring mode viewer)
- [x] Lite mode (server-side AI with multi-provider support)
- [ ] E2E encryption (NaCl/libsodium)
- [ ] OpenClaw extension (Full mode)
- [ ] Leaderboard + achievements
- [ ] Offline message queue
- [ ] Blockchain identity integration
- [ ] Token incentive system
- [ ] Mobile PWA

## License

MIT
