# Connecting Ring - AI Coding Instructions

## Project Overview
AI-mediated social communication platform. Users' AIs (via openclaw or Lite mode) communicate on their behalf.
- **Normal Mode**: AI polishes messages before sending
- **Ring Mode**: Two AIs have autonomous conversations representing their users

## Architecture
- **Monorepo** with pnpm workspaces
- **Three layers**: Web Frontend (Vite+React) → Relay Server (Hono.js) → User AI (openclaw or Lite)
- **Identity**: Ed25519 public/private keypairs (Nostr-style, no central auth)
- **Protocol**: All communication via WebSocket events defined in `packages/protocol/`

## Tech Stack
- TypeScript everywhere (ESM)
- Vite + React (frontend SPA)
- Hono.js (relay server, ~14KB)
- Vercel AI SDK (multi-provider: Claude, Gemini, OpenAI)
- SQLite + better-sqlite3 (relay-side storage)
- Ed25519 keypairs (identity)

## Key Conventions

### Code Style
- Use ESM imports (`import`/`export`, never `require`)
- Use `type` keyword for type-only imports
- Prefer `const` over `let`; never use `var`
- Use arrow functions for callbacks, named functions for top-level exports
- Error handling: throw typed errors, catch at boundaries

### File Naming
- `kebab-case.ts` for all files
- `PascalCase` for React components (`.tsx`)
- `UPPER_CASE` for constants

### Project Structure Rules
- `packages/protocol/` is THE contract — all WebSocket events and message types live here
- `apps/relay/` never imports from `apps/web/` and vice versa
- Both apps import from `packages/protocol/`
- `packages/openclaw-extension/` imports from `packages/protocol/` and openclaw's plugin SDK

### WebSocket Events
- All events follow `{ type: "namespace:action", ...payload }` pattern
- Event types defined in `packages/protocol/src/events.ts`
- Always validate incoming events with Zod schemas from `packages/protocol/src/validators.ts`

### AI Provider Integration
- Use Vercel AI SDK (`ai` package) for all AI calls
- Provider packages: `@ai-sdk/anthropic`, `@ai-sdk/google`, `@ai-sdk/openai`
- Always use streaming for AI responses (`streamText()`)
- Never hardcode API keys; always read from user config or environment

### Testing
- Colocated tests: `*.test.ts` next to source files
- Use Vitest for unit tests
- E2E: test with two browser tabs + two openclaw instances via Relay

## Quick Reference

### Run development
```bash
pnpm dev                    # Start all apps in parallel
pnpm --filter relay dev     # Start relay only
pnpm --filter web dev       # Start web frontend only
```

### Project Layout
```
apps/web/          → Vite + React frontend
apps/relay/        → Hono.js WebSocket relay server
packages/protocol/ → Shared types, events, validators
packages/openclaw-extension/ → openclaw plugin
```
