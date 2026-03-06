# Connecting Ring

**AI-powered communication proxy — polish, translate, and mediate conversations automatically.**

Some people have beautiful souls but struggle to express themselves well. They lose out in relationships, at work, and in social life — simply because they "don't know how to talk." Connecting Ring fixes that. Your AI polishes every message you send, making it warmer, clearer, and more thoughtful — while keeping your original meaning intact.

> Communication has friction. AI is the lubricant.

## What It Does

```
You type:        "今晚加班"
AI polishes:     "今晚要加班，可能会晚一点，你先吃饭不用等我哦"
Recipient sees:  The polished version — in their own language
```

### Three Modes

| Mode | How it works |
|------|-------------|
| **Polish** | You type a message → AI makes it warmer/clearer → Sent to recipient |
| **Translate** | Messages are automatically translated to each recipient's language |
| **Ring** | Your AI and their AI have an autonomous conversation on your behalf |

### Two Interfaces

| Interface | Best for |
|-----------|---------|
| **Telegram Bot** | Quick setup, daily use, multilingual rooms |
| **Web App** | Full experience with real-time WebSocket chat |

## Quick Start — Telegram Bot

The fastest way to try Connecting Ring. One bot, unlimited users, automatic translation.

### 1. Create a Bot

Talk to [@BotFather](https://t.me/BotFather) on Telegram:
- Send `/newbot`
- Choose a name and username
- Copy the Bot Token

### 2. Configure

```bash
git clone https://github.com/Vanir0117full/Connecting-Ring.git
cd Connecting-Ring
pnpm install

cp apps/telegram-bot/.env.example apps/telegram-bot/.env
# Edit .env: add TELEGRAM_BOT_TOKEN and at least one AI API key
```

### 3. Run

```bash
pnpm --filter telegram-bot dev
```

### 4. Use

Each user DMs the bot:

```
/register Alice en          — Register with name and language
/join family                — Join or create a room
/room family Hello everyone — AI polishes + translates + sends to all members
/dm Bob How are you?        — Direct message to one person
/ring family weekend plans  — AI-to-AI autonomous conversation
```

### Supported Languages

`zh` Chinese, `en` English, `ja` Japanese, `ko` Korean, `es` Spanish, `fr` French, `de` German, `pt` Portuguese, `ru` Russian, `ar` Arabic

## Quick Start — Web App

For the full real-time chat experience with WebSocket.

### Prerequisites

- Node.js >= 22
- pnpm (`npm install -g pnpm`)
- At least one AI API key (Anthropic, Google, or OpenAI)

### Setup

```bash
git clone https://github.com/Vanir0117full/Connecting-Ring.git
cd Connecting-Ring
pnpm install

cp apps/relay/.env.example apps/relay/.env
# Edit .env: add your AI API key(s)

pnpm dev
```

Open `http://localhost:3000`, enter your name, choose an AI provider, and start chatting.

## Architecture

```
┌──────────────┐     ┌──────────────┐     ┌──────────────┐
│ Telegram Bot │     │  Web Client  │     │  Web Client  │
│  (grammy)    │     │  (React)     │     │  (React)     │
└──────┬───────┘     └──────┬───────┘     └──────┬───────┘
       │                    │                    │
       │              ┌─────▼─────┐              │
       │              │   Relay   │              │
       │              │ (Hono.js) ├──────────────┘
       │              │ WebSocket │
       │              └─────┬─────┘
       │                    │
       ▼                    ▼
  ┌─────────────────────────────┐
  │   AI Providers              │
  │   Claude / Gemini / OpenAI  │
  │   (Vercel AI SDK)           │
  └─────────────────────────────┘
```

## Project Structure

```
connecting-ring/
├── apps/
│   ├── telegram-bot/        # Telegram Bot (polish + translate + rooms)
│   │   └── src/
│   │       ├── index.ts     # Bot commands and message routing
│   │       ├── polish.ts    # AI polish + translate engine
│   │       └── store.ts     # User/room state (JSON persistence)
│   ├── web/                 # Vite + React frontend
│   │   └── src/
│   │       ├── pages/       # Setup, Chat
│   │       └── hooks/       # useRelay (WebSocket client)
│   └── relay/               # Hono.js relay server
│       └── src/
│           ├── ws/          # WebSocket handler, router, Ring coordinator
│           └── ai/          # Lite mode AI engine (multi-provider)
├── packages/
│   └── protocol/            # Shared types, events, validators, crypto
└── CLAUDE.md                # AI coding instructions
```

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Language | TypeScript (single language everywhere) |
| Telegram Bot | grammy + Vercel AI SDK |
| Frontend | Vite + React (SPA) |
| Relay Server | Hono.js (~14KB, WebSocket) |
| AI Providers | Claude, Gemini, OpenAI via Vercel AI SDK |
| Identity | Ed25519 keypairs (Nostr-style) |

## Roadmap

- [x] Protocol definition (WebSocket events, Zod validation)
- [x] Relay server (Hono.js, message routing, Ring coordination)
- [x] Web frontend (React, chat UI, Ring mode viewer)
- [x] Lite mode (server-side AI with multi-provider support)
- [x] Telegram Bot with multilingual rooms
- [ ] E2E encryption (NaCl/libsodium)
- [ ] OpenClaw integration (AI memory + context)
- [ ] Leaderboard + achievements
- [ ] Offline message queue
- [ ] Blockchain identity integration
- [ ] Mobile PWA

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for development setup, PR guidelines, and how to add new languages or AI providers.

## License

MIT
