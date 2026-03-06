# Contributing to Connecting Ring

Thanks for your interest in contributing! This project helps people who struggle with verbal expression communicate better through AI-powered message polishing and translation.

## Development Setup

```bash
# Clone
git clone https://github.com/Vanir0117full/Connecting-Ring.git
cd Connecting-Ring

# Install (requires Node.js >= 22 and pnpm)
npm install -g pnpm
pnpm install

# Telegram Bot
cp apps/telegram-bot/.env.example apps/telegram-bot/.env
# Add TELEGRAM_BOT_TOKEN + at least one AI API key
pnpm --filter telegram-bot dev

# Web + Relay
cp apps/relay/.env.example apps/relay/.env
# Add at least one AI API key
pnpm dev
```

## Project Structure

| Workspace | Purpose |
|-----------|---------|
| `apps/telegram-bot` | Telegram bot — rooms, translation, Ring mode |
| `apps/web` | React frontend for WebSocket chat |
| `apps/relay` | Hono.js WebSocket relay server |
| `packages/protocol` | Shared types, events, validators |

## How to Contribute

### Report Bugs

Open an issue using the Bug Report template. Include steps to reproduce.

### Suggest Features

Open an issue using the Feature Request template. Describe the problem you're solving.

### Submit a PR

1. Fork the repo and create a branch: `feat/my-feature` or `fix/my-bug`
2. Make your changes
3. Run `pnpm --filter <workspace> exec tsc --noEmit` to check types
4. Submit a PR with a clear description

### Add a New Language

1. Edit `apps/telegram-bot/src/store.ts`
2. Add the language code and name to `SUPPORTED_LANGUAGES`
3. The AI handles translation automatically via prompt

### Add a New AI Provider

1. Install the Vercel AI SDK package: `pnpm --filter telegram-bot add @ai-sdk/<provider>`
2. Edit `apps/telegram-bot/src/polish.ts`
3. Add the provider to `getModel()` with API key check
4. Add the key to `.env.example`

## Code Style

- TypeScript strict mode, ESM imports
- Prefer `const` over `let`
- Use `type` imports where applicable
- See `CLAUDE.md` for project-specific conventions

## License

By contributing, you agree that your contributions will be licensed under the MIT License.
