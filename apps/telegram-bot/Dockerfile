FROM node:22-slim

RUN npm install -g pnpm@10

WORKDIR /app

# Copy workspace root files
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml tsconfig.base.json ./

# Copy telegram-bot package
COPY apps/telegram-bot/ apps/telegram-bot/

# Install dependencies
RUN pnpm install --filter telegram-bot --frozen-lockfile

# Data directory for persistence
RUN mkdir -p /app/data
VOLUME /app/data

CMD ["pnpm", "--filter", "telegram-bot", "start"]
