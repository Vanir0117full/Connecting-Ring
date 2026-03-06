/**
 * Connecting Ring — Telegram Bot
 *
 * AI-powered communication proxy: polish, translate, and mediate.
 *
 * Users register with /register, join rooms with /join,
 * and send messages via /room or /dm. Every message is
 * AI-polished and translated into the recipient's language.
 */
import "dotenv/config";
import { Bot } from "grammy";
import { polishAndTranslate, translateOnly, generateRingTurn } from "./polish.js";
import {
  loadStore,
  getUser,
  registerUser,
  updateLanguage,
  findUserByName,
  isNameTaken,
  isValidLanguage,
  getRoom,
  joinRoom,
  leaveRoom,
  getUserRooms,
  getRoomMembers,
  SUPPORTED_LANGUAGES,
} from "./store.js";

// --- Config ---

const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
if (!BOT_TOKEN) {
  console.error("Missing TELEGRAM_BOT_TOKEN in .env");
  process.exit(1);
}

const bot = new Bot(BOT_TOKEN);

// --- Ring Mode State ---

interface RingSession {
  roomName: string;
  topic: string;
  active: boolean;
  history: { speakerName: string; content: string }[];
  turnOrder: number[]; // telegramIds, round-robin
  currentIndex: number;
}

let ringSession: RingSession | null = null;

// --- Initialize ---

loadStore();

// --- Helpers ---

const langList = Object.entries(SUPPORTED_LANGUAGES)
  .map(([code, name]) => `  ${code} — ${name}`)
  .join("\n");

function requireRegistered(
  userId: number,
): ReturnType<typeof getUser> | null {
  return getUser(userId) ?? null;
}

// --- /start ---

bot.command("start", async (ctx) => {
  const user = getUser(ctx.from?.id ?? 0);
  if (user) {
    await ctx.reply(
      `Welcome back, ${user.name}! (${SUPPORTED_LANGUAGES[user.language]})\n\n` +
        `Commands:\n` +
        `/room <name> <msg> — Send to a room\n` +
        `/dm <user> <msg> — Direct message\n` +
        `/join <room> — Join/create a room\n` +
        `/rooms — List your rooms\n` +
        `/ring <room> [topic] — AI-to-AI conversation\n` +
        `/setlang <code> — Change language\n` +
        `/help — All commands`,
    );
  } else {
    await ctx.reply(
      `Welcome to Connecting Ring!\n\n` +
        `Register to get started:\n` +
        `/register <name> <language>\n\n` +
        `Example: /register Alice en\n\n` +
        `Supported languages:\n${langList}`,
    );
  }
});

// --- /id ---

bot.command("id", async (ctx) => {
  await ctx.reply(`Your Telegram ID: ${ctx.from?.id}`);
});

// --- /help ---

bot.command("help", async (ctx) => {
  await ctx.reply(
    `Connecting Ring Commands:\n\n` +
      `Registration:\n` +
      `  /register <name> <lang> — Register\n` +
      `  /setlang <lang> — Change language\n` +
      `  /id — Show your Telegram ID\n\n` +
      `Rooms:\n` +
      `  /join <room> — Join or create a room\n` +
      `  /leave <room> — Leave a room\n` +
      `  /rooms — List your rooms\n` +
      `  /members <room> — Room members\n\n` +
      `Messaging:\n` +
      `  /room <room> <message> — Send (polish + translate)\n` +
      `  /dm <name> <message> — Direct message\n` +
      `  /raw <room> <message> — Translate only (no polish)\n\n` +
      `Ring Mode:\n` +
      `  /ring <room> [topic] — Start AI conversation\n` +
      `  /stop — Stop Ring mode\n\n` +
      `Languages:\n${langList}`,
  );
});

// --- /register ---

bot.command("register", async (ctx) => {
  const userId = ctx.from?.id ?? 0;
  if (getUser(userId)) {
    await ctx.reply("You're already registered. Use /setlang to change language.");
    return;
  }

  const parts = (ctx.match || "").trim().split(/\s+/);
  if (parts.length < 2) {
    await ctx.reply("Usage: /register <name> <language>\nExample: /register Alice en");
    return;
  }

  const name = parts[0]!;
  const lang = parts[1]!.toLowerCase();

  if (!isValidLanguage(lang)) {
    await ctx.reply(`Unknown language "${lang}". Supported:\n${langList}`);
    return;
  }

  if (isNameTaken(name)) {
    await ctx.reply(`Name "${name}" is already taken. Choose another.`);
    return;
  }

  registerUser(userId, name, lang);
  await ctx.reply(
    `Registered as ${name} (${SUPPORTED_LANGUAGES[lang]})\n\n` +
      `Next: /join <room> to join or create a chat room.`,
  );
});

// --- /setlang ---

bot.command("setlang", async (ctx) => {
  const user = requireRegistered(ctx.from?.id ?? 0);
  if (!user) {
    await ctx.reply("Please /register first.");
    return;
  }

  const lang = (ctx.match || "").trim().toLowerCase();
  if (!lang || !isValidLanguage(lang)) {
    await ctx.reply(`Usage: /setlang <language>\nSupported:\n${langList}`);
    return;
  }

  updateLanguage(user.telegramId, lang);
  await ctx.reply(`Language updated to ${SUPPORTED_LANGUAGES[lang]}`);
});

// --- /join ---

bot.command("join", async (ctx) => {
  const user = requireRegistered(ctx.from?.id ?? 0);
  if (!user) {
    await ctx.reply("Please /register first.");
    return;
  }

  const roomName = (ctx.match || "").trim();
  if (!roomName) {
    await ctx.reply("Usage: /join <room-name>\nExample: /join family");
    return;
  }

  const room = joinRoom(roomName, user.telegramId);
  await ctx.reply(
    `Joined room "${room.name}" (${room.members.length} members)`,
  );
});

// --- /leave ---

bot.command("leave", async (ctx) => {
  const user = requireRegistered(ctx.from?.id ?? 0);
  if (!user) {
    await ctx.reply("Please /register first.");
    return;
  }

  const roomName = (ctx.match || "").trim();
  if (!roomName) {
    await ctx.reply("Usage: /leave <room-name>");
    return;
  }

  if (leaveRoom(roomName, user.telegramId)) {
    await ctx.reply(`Left room "${roomName}"`);
  } else {
    await ctx.reply(`You're not in room "${roomName}"`);
  }
});

// --- /rooms ---

bot.command("rooms", async (ctx) => {
  const user = requireRegistered(ctx.from?.id ?? 0);
  if (!user) {
    await ctx.reply("Please /register first.");
    return;
  }

  const myRooms = getUserRooms(user.telegramId);
  if (myRooms.length === 0) {
    await ctx.reply("You haven't joined any rooms. Use /join <room> to create or join one.");
    return;
  }

  const lines = myRooms.map(
    (r) => `  ${r.name} (${r.members.length} members)`,
  );
  await ctx.reply(`Your rooms:\n${lines.join("\n")}`);
});

// --- /members ---

bot.command("members", async (ctx) => {
  const user = requireRegistered(ctx.from?.id ?? 0);
  if (!user) {
    await ctx.reply("Please /register first.");
    return;
  }

  const roomName = (ctx.match || "").trim();
  if (!roomName) {
    await ctx.reply("Usage: /members <room-name>");
    return;
  }

  const members = getRoomMembers(roomName);
  if (members.length === 0) {
    await ctx.reply(`Room "${roomName}" not found or empty.`);
    return;
  }

  const lines = members.map(
    (m) => `  ${m.name} (${SUPPORTED_LANGUAGES[m.language]})`,
  );
  await ctx.reply(`Members of "${roomName}":\n${lines.join("\n")}`);
});

// --- /room (core: polish + translate + broadcast) ---

bot.command("room", async (ctx) => {
  const user = requireRegistered(ctx.from?.id ?? 0);
  if (!user) {
    await ctx.reply("Please /register first.");
    return;
  }

  if (ringSession?.active) {
    await ctx.reply("Ring mode in progress. Use /stop to end it first.");
    return;
  }

  const match = (ctx.match || "").trim();
  const spaceIdx = match.indexOf(" ");
  if (spaceIdx === -1) {
    await ctx.reply("Usage: /room <room-name> <message>\nExample: /room family dinner at 7");
    return;
  }

  const roomName = match.slice(0, spaceIdx);
  const message = match.slice(spaceIdx + 1).trim();

  const room = getRoom(roomName);
  if (!room || !room.members.includes(user.telegramId)) {
    await ctx.reply(`You're not in room "${roomName}". Use /join ${roomName} first.`);
    return;
  }

  const recipients = getRoomMembers(roomName).filter(
    (m) => m.telegramId !== user.telegramId,
  );

  if (recipients.length === 0) {
    await ctx.reply("No other members in this room yet.");
    return;
  }

  // Polish + translate for each recipient in parallel
  const sends = recipients.map(async (recipient) => {
    const translated = await polishAndTranslate(
      message,
      user.name,
      recipient.language,
    );
    await bot.api.sendMessage(
      recipient.telegramId,
      `[${roomName}] ${user.name}: ${translated}`,
    );
  });

  await Promise.all(sends);
  await ctx.reply(`Sent to ${roomName} (${recipients.length} recipients) ✓`);
});

// --- /dm ---

bot.command("dm", async (ctx) => {
  const user = requireRegistered(ctx.from?.id ?? 0);
  if (!user) {
    await ctx.reply("Please /register first.");
    return;
  }

  const match = (ctx.match || "").trim();
  const spaceIdx = match.indexOf(" ");
  if (spaceIdx === -1) {
    await ctx.reply("Usage: /dm <name> <message>\nExample: /dm Bob hey there");
    return;
  }

  const targetName = match.slice(0, spaceIdx);
  const message = match.slice(spaceIdx + 1).trim();

  const target = findUserByName(targetName);
  if (!target) {
    await ctx.reply(`User "${targetName}" not found.`);
    return;
  }

  const translated = await polishAndTranslate(
    message,
    user.name,
    target.language,
  );

  await bot.api.sendMessage(
    target.telegramId,
    `[DM] ${user.name}: ${translated}`,
  );
  await ctx.reply(`Sent to ${target.name} ✓`);
});

// --- /raw (translate only, no polishing) ---

bot.command("raw", async (ctx) => {
  const user = requireRegistered(ctx.from?.id ?? 0);
  if (!user) {
    await ctx.reply("Please /register first.");
    return;
  }

  const match = (ctx.match || "").trim();
  const spaceIdx = match.indexOf(" ");
  if (spaceIdx === -1) {
    await ctx.reply("Usage: /raw <room-name> <message>");
    return;
  }

  const roomName = match.slice(0, spaceIdx);
  const message = match.slice(spaceIdx + 1).trim();

  const room = getRoom(roomName);
  if (!room || !room.members.includes(user.telegramId)) {
    await ctx.reply(`You're not in room "${roomName}".`);
    return;
  }

  const recipients = getRoomMembers(roomName).filter(
    (m) => m.telegramId !== user.telegramId,
  );

  const sends = recipients.map(async (recipient) => {
    const translated = await translateOnly(message, recipient.language);
    await bot.api.sendMessage(
      recipient.telegramId,
      `[${roomName}] ${user.name}: ${translated}`,
    );
  });

  await Promise.all(sends);
  await ctx.reply(`Sent raw to ${roomName} (${recipients.length} recipients) ✓`);
});

// --- /ring ---

bot.command("ring", async (ctx) => {
  const user = requireRegistered(ctx.from?.id ?? 0);
  if (!user) {
    await ctx.reply("Please /register first.");
    return;
  }

  if (ringSession?.active) {
    await ctx.reply("Ring mode already in progress. Use /stop to end it.");
    return;
  }

  const match = (ctx.match || "").trim();
  const spaceIdx = match.indexOf(" ");
  const roomName = spaceIdx === -1 ? match : match.slice(0, spaceIdx);
  const topic = spaceIdx === -1 ? "general chat" : match.slice(spaceIdx + 1).trim();

  if (!roomName) {
    await ctx.reply("Usage: /ring <room> [topic]\nExample: /ring family weekend plans");
    return;
  }

  const room = getRoom(roomName);
  if (!room || !room.members.includes(user.telegramId)) {
    await ctx.reply(`You're not in room "${roomName}".`);
    return;
  }

  if (room.members.length < 2) {
    await ctx.reply("Need at least 2 members for Ring mode.");
    return;
  }

  ringSession = {
    roomName,
    topic,
    active: true,
    history: [],
    turnOrder: [...room.members],
    currentIndex: 0,
  };

  // Notify all members
  const members = getRoomMembers(roomName);
  const header = `🔔 Ring Mode started in "${roomName}"!\nTopic: ${topic}\n\nAI agents will now talk on behalf of all members...`;
  await Promise.all(
    members.map((m) => bot.api.sendMessage(m.telegramId, header)),
  );

  // Run Ring
  runRing().catch((err) => console.error("[Ring] error:", err));
});

// --- /stop ---

bot.command("stop", async (ctx) => {
  if (ringSession?.active) {
    ringSession.active = false;
    await ctx.reply("Ring mode stopped.");
  } else {
    await ctx.reply("No active Ring session.");
  }
});

// --- Ring Mode Logic ---

async function runRing() {
  if (!ringSession) return;

  const maxTurns = 10;
  const members = getRoomMembers(ringSession.roomName);

  for (let turn = 0; turn < maxTurns; turn++) {
    if (!ringSession?.active) break;

    const speakerId =
      ringSession.turnOrder[turn % ringSession.turnOrder.length]!;
    const speaker = getUser(speakerId);
    if (!speaker) continue;

    // Generate turn in speaker's language
    const { content, shouldContinue } = await generateRingTurn(
      ringSession.topic,
      ringSession.history,
      speaker.name,
      speaker.language,
    );

    if (!ringSession?.active) break;

    ringSession.history.push({ speakerName: speaker.name, content });

    // Send to each member, translated to their language
    const sends = members.map(async (m) => {
      let text = content;
      if (m.language !== speaker.language) {
        text = await translateOnly(content, m.language);
      }
      await bot.api.sendMessage(
        m.telegramId,
        `💬 ${speaker.name}'s AI: ${text}`,
      );
    });
    await Promise.all(sends);

    if (!shouldContinue) break;
    await new Promise((r) => setTimeout(r, 2000));
  }

  // Ring complete
  if (ringSession) {
    const totalTurns = ringSession.history.length;
    ringSession.active = false;
    const footer = `🔔 Ring Mode ended. ${totalTurns} turns.`;
    await Promise.all(
      members.map((m) => bot.api.sendMessage(m.telegramId, footer)),
    );
    ringSession = null;
  }
}

// --- Plain text handler ---

bot.on("message:text", async (ctx) => {
  const user = getUser(ctx.from?.id ?? 0);
  if (!user) {
    await ctx.reply(
      `Welcome! Register first:\n/register <name> <language>\n\nExample: /register Alice en`,
    );
    return;
  }

  if (ringSession?.active) {
    await ctx.reply("Ring mode in progress. Use /stop to end it first.");
    return;
  }

  await ctx.reply(
    `Use commands to send messages:\n` +
      `/room <room> <message> — Send to a room\n` +
      `/dm <name> <message> — Direct message\n\n` +
      `Type /help for all commands.`,
  );
});

// --- Start Bot ---

bot.start({
  onStart: (info) => {
    console.log(`🤖 Connecting Ring Bot: @${info.username}`);
    console.log(`   Claude: ${process.env.ANTHROPIC_API_KEY ? "✓" : "✗"}`);
    console.log(`   Gemini: ${process.env.GOOGLE_GENERATIVE_AI_API_KEY ? "✓" : "✗"}`);
    console.log(`   OpenAI: ${process.env.OPENAI_API_KEY ? "✓" : "✗"}`);
  },
});

process.on("SIGINT", () => bot.stop());
process.on("SIGTERM", () => bot.stop());
