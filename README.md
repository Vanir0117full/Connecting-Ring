# Connecting Ring

**Your AI, your voice — personalized AI agents that communicate, negotiate, and resolve conflicts on your behalf.**

Every person has a unique personality, communication style, and values. Connecting Ring gives each user a personalized AI agent (powered by [Soul Spec 0.4](https://github.com/openclaw/soul-spec)) that truly understands who they are. When two people need to make a decision together, their AIs can negotiate autonomously — finding common ground while respecting each person's preferences.

> No one else is building general-purpose AI-to-AI interpersonal communication. This is new territory.

## Why This Exists

Polishing messages is table stakes — Gemini, ChatGPT, and countless apps already do that. What they **don't** do:

- **Know you personally** — your communication style, values, and boundaries
- **Speak like you** — not a generic "warm AI", but YOUR voice
- **Negotiate for you** — two AIs discussing "what's for dinner?" based on each person's real preferences
- **Reach consensus** — and present both parties with a solution they'd both accept

## Core Features

### 🧠 Soul System — Your AI Personality

Through a guided 5-question interview, your AI learns who you are:

```
Bot: "Your friends would describe your personality as...?"
You: "Direct, practical, hate small talk"

Bot: "What do you value most in communication?"
You: "Efficiency and honesty, don't sugarcoat things"

→ AI generates your Soul profile
→ All future interactions reflect YOUR personality
```

Your Soul powers everything: message polishing matches your voice, Ring mode conversations sound like you, and negotiations represent your actual preferences.

### 🤝 AI Negotiation — Consensus Without Conflict

The killer feature. Two users' AIs discuss a topic, each armed with their Soul profile:

```
/negotiate family What to eat tonight

🤝 Zane's AI: I'm craving hotpot, it's been cold lately
🤝 Wife's AI: Hotpot is too greasy, how about Japanese food?
🤝 Zane's AI: Japanese works if there's hot soup
🤝 Wife's AI: Let's go to that sukiyaki place — warm and light

📋 Consensus: Sukiyaki restaurant — warm enough for Zane, light enough for Wife
```

No arguments. No "whatever you want." Just two AIs finding the best solution for both people.

### 💬 Personalized Polish — Your Voice, Enhanced

Unlike generic AI polishing, Connecting Ring preserves your personality:

| | Generic AI | Connecting Ring |
|---|---|---|
| Input: "随便吧" | "好的，都可以呢！" | (direct person) "都行，你定吧" |
| Input: "随便吧" | "好的，都可以呢！" | (warm person) "都可以的，你来决定吧~" |

Three polish styles: **Light** (typo fixes only), **Normal** (clearer expression), **Warm** (softer tone).

### 🔄 Ring Mode — AI-to-AI Conversation

Your AI and another person's AI have an autonomous conversation about any topic — both speaking in character based on their Soul profiles.

### 🌍 Multilingual Translation

All messages are automatically translated to each recipient's preferred language. Supports 10 languages: Chinese, English, Japanese, Korean, Spanish, French, German, Portuguese, Russian, Arabic.

## Quick Start

### Prerequisites

- Docker (recommended) or Node.js >= 22
- A Telegram Bot Token (from [@BotFather](https://t.me/BotFather))
- At least one AI API key (DashScope, Doubao, Claude, Gemini, or OpenAI)

### Run with Docker (Recommended)

```bash
git clone https://github.com/Vanir0117full/Connecting-Ring.git
cd Connecting-Ring

cp apps/telegram-bot/.env.example apps/telegram-bot/.env
# Edit .env: add TELEGRAM_BOT_TOKEN and at least one AI API key

docker compose up -d --build telegram-bot
```

### Run Locally

```bash
git clone https://github.com/Vanir0117full/Connecting-Ring.git
cd Connecting-Ring
pnpm install

cp apps/telegram-bot/.env.example apps/telegram-bot/.env
# Edit .env: add TELEGRAM_BOT_TOKEN and at least one AI API key

pnpm --filter telegram-bot dev
```

### First Steps in Telegram

```
1. /register YourName zh dashscope   — Register with name, language, AI provider
2. /soul                              — Create your AI personality (5-question interview)
3. /join family                       — Join a room
4. /room family Hey everyone          — Send a soul-aware polished message
5. /negotiate family Weekend plans    — Let the AIs figure it out
```

## All Commands

### Identity & Personalization
| Command | Description |
|---------|-------------|
| `/register <name> <lang> [provider]` | Register with name and preferred language |
| `/soul` | Start Soul interview or view status |
| `/soul view` | View your AI personality profile |
| `/soul edit` | Re-do the interview |
| `/soul delete` | Remove your Soul profile |
| `/soul export` | Export as Soul Spec 0.4 markdown |
| `/setlang <code>` | Change language |
| `/setstyle <light\|normal\|warm>` | Change polish intensity |
| `/setprovider <id>` | Change AI provider |

### Communication
| Command | Description |
|---------|-------------|
| `/room <room> <message>` | Send polished message to a room |
| `/dm <name> <message>` | Direct message to one person |
| `/ring <room> <topic>` | Start AI-to-AI conversation |
| `/negotiate <room> <topic>` | Start AI negotiation (consensus-seeking) |
| `/stop` | Stop active Ring or Negotiate session |

### Rooms & Groups
| Command | Description |
|---------|-------------|
| `/join <room>` | Join or create a room |
| `/leave <room>` | Leave a room |
| `/members <room>` | List room members |
| `/link <room>` | Link a Telegram group to a room |
| `/unlink` | Unlink group from room |
| `/pause` / `/resume` | Pause/resume auto-polish in group |

## Architecture

```
┌─────────────────────────────────────────────────┐
│                  Telegram Bot                    │
│                   (grammy)                       │
├─────────┬──────────┬────────────┬───────────────┤
│ Soul    │ Polish   │ Negotiate  │ Ring          │
│ System  │ Engine   │ Engine     │ Engine        │
│         │          │            │               │
│ 5-step  │ Soul-    │ Consensus  │ Autonomous    │
│ inter-  │ aware    │ seeking    │ AI-to-AI      │
│ view    │ prompts  │ AI debate  │ conversation  │
└─────────┴──────────┴────────────┴───────────────┘
                      │
              ┌───────▼────────┐
              │  AI Providers  │
              │  (Vercel SDK)  │
              ├────────────────┤
              │ DashScope/Qwen │
              │ Doubao         │
              │ Claude         │
              │ Gemini         │
              │ OpenAI         │
              └────────────────┘
```

## Project Structure

```
connecting-ring/
├── apps/
│   ├── telegram-bot/           # Main application
│   │   ├── Dockerfile
│   │   └── src/
│   │       ├── index.ts        # Bot commands, routing, session management
│   │       ├── store.ts        # User/Room/Soul state + JSON persistence
│   │       ├── polish.ts       # AI engine: polish, translate, Ring turns
│   │       ├── soul.ts         # Soul interview + AI profile generation
│   │       └── negotiate.ts    # AI negotiation + consensus detection
│   ├── web/                    # Vite + React frontend (future)
│   └── relay/                  # Hono.js relay server (future)
├── packages/
│   └── protocol/               # Shared types, events, validators
├── docker-compose.yml
└── CLAUDE.md
```

## AI Provider Setup

At least one provider is required. Multiple providers enable automatic fallback.

| Provider | Env Variable | Notes |
|----------|-------------|-------|
| **DashScope** (Qwen) | `DASHSCOPE_API_KEY` | Best value for Chinese. Use Coding Plan for cheapest rates |
| **Doubao** | `DOUBAO_API_KEY` + `DOUBAO_MODEL` | Good for Chinese. Requires endpoint ID as model |
| **Claude** | `ANTHROPIC_API_KEY` | Best quality overall |
| **Gemini** | `GOOGLE_GENERATIVE_AI_API_KEY` | Good free tier |
| **OpenAI** | `OPENAI_API_KEY` | Not yet configured |

## Soul Spec Compatibility

Connecting Ring implements the [Soul Spec 0.4](https://github.com/openclaw/soul-spec) standard. Souls created in Connecting Ring can be exported via `/soul export` in standard markdown format:

```markdown
# SOUL.md
spec_version: "0.4"
name: "Zane"

## Personality
Direct, practical, efficiency-oriented

## Values
Honesty, efficiency, family

## Communication Style
Concise, no fluff, says what he means

## Boundaries
Never sugarcoat or add fake pleasantries
```

## Tech Stack

| Component | Technology |
|-----------|-----------|
| Language | TypeScript (ESM everywhere) |
| Bot Framework | grammy |
| AI Integration | Vercel AI SDK (multi-provider) |
| Providers | DashScope, Doubao, Claude, Gemini |
| Persistence | JSON file (Docker volume) |
| Deployment | Docker Compose |

## Roadmap

- [x] Telegram Bot with multilingual rooms
- [x] Multi-provider AI with automatic fallback
- [x] Group auto-polish (link Telegram groups)
- [x] Polish styles (light / normal / warm)
- [x] Soul System — AI personality via guided interview
- [x] Soul-aware polishing — messages match your voice
- [x] AI Negotiation mode — consensus-seeking conversations
- [x] Ring mode — AI-to-AI autonomous chat
- [x] Soul Spec 0.4 export
- [x] Docker deployment
- [ ] Web App integration with Soul system
- [ ] Multi-party negotiation (3+ participants)
- [ ] Negotiation history & analytics
- [ ] Soul import from external sources
- [ ] E2E encryption
- [ ] OpenClaw integration
- [ ] Mobile PWA

## License

MIT
