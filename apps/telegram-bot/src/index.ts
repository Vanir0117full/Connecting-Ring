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
import { polishAndTranslate, translateOnly, generateRingTurn, validateProviders, PolishError } from "./polish.js";
import {
  loadStore,
  getUser,
  registerUser,
  updateLanguage,
  updatePolishStyle,
  updateSoul,
  deleteSoul,
  findUserByName,
  isNameTaken,
  isValidLanguage,
  isValidProvider,
  isValidStyle,
  getRoom,
  joinRoom,
  leaveRoom,
  getUserRooms,
  getRoomMembers,
  linkGroupToRoom,
  getRoomByGroupId,
  getGroupLink,
  unlinkGroup,
  setGroupPaused,
  ensureGroupMember,
  SUPPORTED_LANGUAGES,
  SUPPORTED_PROVIDERS,
  SUPPORTED_STYLES,
} from "./store.js";
import {
  startInterview,
  isInInterview,
  cancelInterview,
  handleInterviewAnswer,
  formatSoulDisplay,
  soulToMarkdown,
} from "./soul.js";
import {
  generateNegotiateTurn,
  generateConsensusSummary,
  type NegotiateSession,
  type NegotiateParticipant,
} from "./negotiate.js";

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
let negotiateSession: NegotiateSession | null = null;

// --- Initialize ---

loadStore();

// --- Helpers ---

const langList = Object.entries(SUPPORTED_LANGUAGES)
  .map(([code, name]) => `  ${code} — ${name}`)
  .join("\n");

const providerList = Object.entries(SUPPORTED_PROVIDERS)
  .map(([id, name]) => `  ${id} — ${name}`)
  .join("\n");

const styleList = Object.entries(SUPPORTED_STYLES)
  .map(([id, desc]) => `  ${id} — ${desc}`)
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
        `/setstyle <style> — 润色风格 (light/normal/warm)\n` +
        `/help — All commands`,
    );
  } else {
    await ctx.reply(
      `Welcome to Connecting Ring!\n\n` +
        `Register to get started:\n` +
        `/register <name> <language> [provider]\n\n` +
        `Example: /register Alice en dashscope\n\n` +
        `Languages:\n${langList}\n\n` +
        `AI Providers (optional):\n${providerList}`,
    );
  }
});

// --- /id ---

bot.command("id", async (ctx) => {
  await ctx.reply(`Your Telegram ID: ${ctx.from?.id}`);
});

// --- /help ---

bot.command("help", async (ctx) => {
  const isGroup = ctx.chat.type === "group" || ctx.chat.type === "supergroup";

  if (isGroup) {
    await ctx.reply(
      `Connecting Ring 群组命令:\n\n` +
        `  /link <room> — 绑定群到房间\n` +
        `  /unlink — 解除绑定\n` +
        `  /status — 查看群状态\n` +
        `  /pause — 暂停自动润色\n` +
        `  /resume — 恢复自动润色\n\n` +
        `群成员需要先私聊 Bot 注册：\n` +
        `  /register <name> <lang> [provider]\n\n` +
        `注册后在群里直接打字，AI 自动润色！`,
    );
  } else {
    await ctx.reply(
      `Connecting Ring Commands:\n\n` +
        `Registration:\n` +
        `  /register <name> <lang> — Register\n` +
        `  /setlang <lang> — Change language\n` +
        `  /setstyle <style> — 润色风格 (light/normal/warm)\n` +
        `  /id — Show your Telegram ID\n\n` +
        `Rooms (private chat):\n` +
        `  /join <room> — Join or create a room\n` +
        `  /leave <room> — Leave a room\n` +
        `  /rooms — List your rooms\n` +
        `  /members <room> — Room members\n\n` +
        `Messaging (private chat):\n` +
        `  /room <room> <message> — Send (polish + translate)\n` +
        `  /dm <name> <message> — Direct message\n` +
        `  /raw <room> <message> — Translate only (no polish)\n\n` +
        `Group Mode:\n` +
        `  Add me to a group → set as admin → chat naturally!\n` +
        `  AI auto-polishes every message.\n\n` +
        `Soul (AI 个性画像):\n` +
        `  /soul — 创建/查看个性画像\n` +
        `  /soul view — 查看画像\n` +
        `  /soul edit — 重新创建\n` +
        `  /soul delete — 删除画像\n` +
        `  /soul export — 导出 Soul Spec\n\n` +
        `Ring Mode:\n` +
        `  /ring <room> [topic] — AI-to-AI conversation\n` +
        `  /negotiate <room> <topic> — AI 协商达成共识\n` +
        `  /stop — Stop Ring/Negotiate mode\n\n` +
        `Languages:\n${langList}`,
    );
  }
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
    await ctx.reply(
      "Usage: /register <name> <language> [provider]\n" +
        "Example: /register Alice en dashscope\n\n" +
        `Languages:\n${langList}\n\nProviders:\n${providerList}`,
    );
    return;
  }

  const name = parts[0]!;
  const lang = parts[1]!.toLowerCase();
  const providerArg = parts[2]?.toLowerCase();

  if (!isValidLanguage(lang)) {
    await ctx.reply(`Unknown language "${lang}". Supported:\n${langList}`);
    return;
  }

  if (providerArg && !isValidProvider(providerArg)) {
    await ctx.reply(`Unknown provider "${providerArg}". Supported:\n${providerList}`);
    return;
  }

  if (isNameTaken(name)) {
    await ctx.reply(`Name "${name}" is already taken. Choose another.`);
    return;
  }

  const provider = providerArg && isValidProvider(providerArg) ? providerArg : undefined;
  registerUser(userId, name, lang, provider);
  const providerLabel = provider ? ` | ${SUPPORTED_PROVIDERS[provider]}` : "";
  await ctx.reply(
    `Registered as ${name} (${SUPPORTED_LANGUAGES[lang]}${providerLabel})\n\n` +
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

// --- /setstyle ---

bot.command("setstyle", async (ctx) => {
  const user = requireRegistered(ctx.from?.id ?? 0);
  if (!user) {
    await ctx.reply("Please /register first.");
    return;
  }

  const style = (ctx.match || "").trim().toLowerCase();
  if (!style || !isValidStyle(style)) {
    const currentStyle = user.polishStyle || "normal";
    await ctx.reply(
      `当前润色风格: ${currentStyle}\n\n` +
        `Usage: /setstyle <style>\n\n` +
        `可选风格:\n${styleList}`,
    );
    return;
  }

  updatePolishStyle(user.telegramId, style);
  await ctx.reply(`✅ 润色风格已设为: ${style} — ${SUPPORTED_STYLES[style]}`);
});

// --- /soul (create/view/edit/delete/export) ---

bot.command("soul", async (ctx) => {
  const user = requireRegistered(ctx.from?.id ?? 0);
  if (!user) {
    await ctx.reply("Please /register first.");
    return;
  }

  const subcommand = (ctx.match || "").trim().toLowerCase();

  if (subcommand === "view") {
    if (!user.soul) {
      await ctx.reply("你还没有创建个性画像。发送 /soul 开始创建。");
      return;
    }
    await ctx.reply(formatSoulDisplay(user.soul));
    return;
  }

  if (subcommand === "edit") {
    // Start a new interview (will overwrite existing soul)
    const firstQuestion = startInterview(user.telegramId);
    await ctx.reply(firstQuestion);
    return;
  }

  if (subcommand === "delete") {
    if (deleteSoul(user.telegramId)) {
      await ctx.reply("🗑 个性画像已删除。AI 将使用通用润色模式。");
    } else {
      await ctx.reply("你没有个性画像可以删除。");
    }
    return;
  }

  if (subcommand === "export") {
    if (!user.soul) {
      await ctx.reply("你还没有创建个性画像。发送 /soul 开始创建。");
      return;
    }
    const markdown = soulToMarkdown(user.soul, user.name);
    await ctx.reply(`Soul Spec 0.4 导出：\n\n\`\`\`\n${markdown}\n\`\`\``);
    return;
  }

  // Default: show status or start creating
  if (user.soul) {
    await ctx.reply(
      formatSoulDisplay(user.soul) +
        "\n\n命令：\n" +
        "  /soul view — 查看画像\n" +
        "  /soul edit — 重新创建\n" +
        "  /soul delete — 删除画像\n" +
        "  /soul export — 导出 Soul Spec",
    );
  } else {
    const firstQuestion = startInterview(user.telegramId);
    await ctx.reply(firstQuestion);
  }
});

bot.command("cancel", async (ctx) => {
  const userId = ctx.from?.id ?? 0;
  if (cancelInterview(userId)) {
    await ctx.reply("❌ 已取消个性画像创建。");
  }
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
  let polishFailed = false;
  let failReason = "";

  const sends = recipients.map(async (recipient) => {
    let textToSend = message;
    try {
      textToSend = await polishAndTranslate(
        message,
        user.name,
        recipient.language,
        user.provider,
        user.polishStyle,
        user.soul,
      );
    } catch (err) {
      polishFailed = true;
      failReason = err instanceof PolishError ? err.message : "AI 服务异常";
      // Still send the raw message so it's not lost
    }
    await bot.api.sendMessage(
      recipient.telegramId,
      `[${roomName}] ${user.name}: ${textToSend}`,
    );
  });

  await Promise.all(sends);

  if (polishFailed) {
    await ctx.reply(
      `⚠️ AI润色失败，已发送原文。\n原因: ${failReason}\n\n` +
        `消息已送达 ${recipients.length} 人。`,
    );
  } else {
    await ctx.reply(`Sent to ${roomName} (${recipients.length} recipients) ✓`);
  }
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

  let textToSend = message;
  let polishFailed = false;
  let failReason = "";

  try {
    textToSend = await polishAndTranslate(
      message,
      user.name,
      target.language,
      user.provider,
      user.polishStyle,
      user.soul,
    );
  } catch (err) {
    polishFailed = true;
    failReason = err instanceof PolishError ? err.message : "AI 服务异常";
  }

  await bot.api.sendMessage(
    target.telegramId,
    `[DM] ${user.name}: ${textToSend}`,
  );

  if (polishFailed) {
    await ctx.reply(`⚠️ AI润色失败，已发送原文给 ${target.name}。\n原因: ${failReason}`);
  } else {
    await ctx.reply(`Sent to ${target.name} ✓`);
  }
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

  let translateFailed = false;
  let failReason = "";

  const sends = recipients.map(async (recipient) => {
    let textToSend = message;
    try {
      textToSend = await translateOnly(message, recipient.language, user.provider);
    } catch (err) {
      translateFailed = true;
      failReason = err instanceof PolishError ? err.message : "AI 服务异常";
    }
    await bot.api.sendMessage(
      recipient.telegramId,
      `[${roomName}] ${user.name}: ${textToSend}`,
    );
  });

  await Promise.all(sends);

  if (translateFailed) {
    await ctx.reply(
      `⚠️ 翻译失败，已发送原文。\n原因: ${failReason}\n\n` +
        `消息已送达 ${recipients.length} 人。`,
    );
  } else {
    await ctx.reply(`Sent raw to ${roomName} (${recipients.length} recipients) ✓`);
  }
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

// --- /negotiate ---

bot.command("negotiate", async (ctx) => {
  const user = requireRegistered(ctx.from?.id ?? 0);
  if (!user) {
    await ctx.reply("Please /register first.");
    return;
  }

  if (ringSession?.active || negotiateSession?.active) {
    await ctx.reply("有会话正在进行中。用 /stop 先结束。");
    return;
  }

  const match = (ctx.match || "").trim();
  const spaceIdx = match.indexOf(" ");
  if (spaceIdx === -1 || !match) {
    await ctx.reply(
      "Usage: /negotiate <room> <topic>\n" +
        "Example: /negotiate family 今晚吃啥\n\n" +
        "你的 AI 和房间其他成员的 AI 将会协商这个话题，寻找共识。\n" +
        "提示：先用 /soul 创建个性画像，AI 协商效果更好！",
    );
    return;
  }

  const roomName = match.slice(0, spaceIdx);
  const topic = match.slice(spaceIdx + 1).trim();

  const room = getRoom(roomName);
  if (!room || !room.members.includes(user.telegramId)) {
    await ctx.reply(`You're not in room "${roomName}".`);
    return;
  }

  if (room.members.length < 2) {
    await ctx.reply("协商至少需要 2 个成员。");
    return;
  }

  // Build participants list
  const participants: NegotiateParticipant[] = room.members
    .map((id) => getUser(id))
    .filter((u): u is NonNullable<typeof u> => u !== undefined)
    .map((u) => ({
      telegramId: u.telegramId,
      name: u.name,
      language: u.language,
      soul: u.soul,
      provider: u.provider,
    }));

  negotiateSession = {
    roomName,
    topic,
    active: true,
    history: [],
    turnOrder: [...room.members],
    participants,
  };

  // Notify all members
  const members = getRoomMembers(roomName);
  const soulStatus = participants
    .map((p) => `  ${p.name}: ${p.soul ? "🧠 有画像" : "⚪ 通用"}`)
    .join("\n");

  const header =
    `🤝 协商模式启动！\n\n` +
    `话题: ${topic}\n` +
    `房间: ${roomName}\n\n` +
    `参与者:\n${soulStatus}\n\n` +
    `AI 代理将代表各方协商，寻找共识...`;

  await Promise.all(
    members.map((m) => bot.api.sendMessage(m.telegramId, header)),
  );

  // Run Negotiate
  runNegotiate().catch((err) => console.error("[Negotiate] error:", err));
});

// --- /stop ---

bot.command("stop", async (ctx) => {
  if (negotiateSession?.active) {
    negotiateSession.active = false;
    await ctx.reply("协商已停止。");
  } else if (ringSession?.active) {
    ringSession.active = false;
    await ctx.reply("Ring mode stopped.");
  } else {
    await ctx.reply("No active session.");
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

    // Generate turn in speaker's language (with soul for personalized voice)
    const { content, shouldContinue } = await generateRingTurn(
      ringSession.topic,
      ringSession.history,
      speaker.name,
      speaker.language,
      speaker.provider,
      speaker.soul,
    );

    if (!ringSession?.active) break;

    ringSession.history.push({ speakerName: speaker.name, content });

    // Send to each member, translated to their language
    const sends = members.map(async (m) => {
      let text = content;
      if (m.language !== speaker.language) {
        text = await translateOnly(content, m.language, speaker.provider);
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

// --- Negotiate Mode Logic ---

async function runNegotiate() {
  if (!negotiateSession) return;

  const maxTurns = 8;
  const members = getRoomMembers(negotiateSession.roomName);
  let lastConsensus: string | undefined;

  for (let turn = 0; turn < maxTurns; turn++) {
    if (!negotiateSession?.active) break;

    const speakerId =
      negotiateSession.turnOrder[turn % negotiateSession.turnOrder.length]!;
    const participant = negotiateSession.participants.find(
      (p) => p.telegramId === speakerId,
    );
    if (!participant) continue;

    // Generate negotiate turn
    const result = await generateNegotiateTurn(
      negotiateSession.topic,
      negotiateSession.history,
      participant,
      participant.language,
    );

    if (!negotiateSession?.active) break;

    negotiateSession.history.push({
      speakerName: participant.name,
      content: result.content,
    });

    // Send to each member, translated if needed
    const sends = members.map(async (m) => {
      let text = result.content;
      if (m.language !== participant.language) {
        text = await translateOnly(text, m.language, participant.provider);
      }
      await bot.api.sendMessage(
        m.telegramId,
        `🤝 ${participant.name}: ${text}`,
      );
    });
    await Promise.all(sends);

    // Check for consensus
    if (result.consensusReached) {
      lastConsensus = result.consensusContent;
      break;
    }

    if (!result.shouldContinue) break;
    await new Promise((r) => setTimeout(r, 2500));
  }

  // Negotiate complete — generate summary
  if (negotiateSession) {
    const totalTurns = negotiateSession.history.length;
    negotiateSession.active = false;

    // Generate summary
    const firstParticipant = negotiateSession.participants[0];
    const summary = await generateConsensusSummary(
      negotiateSession.topic,
      negotiateSession.history,
      negotiateSession.participants,
      lastConsensus,
      firstParticipant?.language || "zh",
      firstParticipant?.provider,
    );

    const icon = lastConsensus ? "✅" : "⚠️";
    const statusText = lastConsensus ? "共识达成" : "未达成共识";

    const footer =
      `\n${icon} ${statusText}（${totalTurns} 轮协商）\n\n` +
      `📋 ${summary}`;

    await Promise.all(
      members.map((m) => bot.api.sendMessage(m.telegramId, footer)),
    );

    negotiateSession = null;
  }
}

// ============================================================
// GROUP MODE — Auto-polish messages in Telegram groups
// ============================================================

// --- Bot added/removed from group ---

bot.on("my_chat_member", async (ctx) => {
  const chat = ctx.myChatMember.chat;
  const newStatus = ctx.myChatMember.new_chat_member.status;

  // Only handle group/supergroup events
  if (chat.type !== "group" && chat.type !== "supergroup") return;

  if (newStatus === "administrator" || newStatus === "member") {
    // Bot was added to a group
    const groupName = chat.title || `group-${chat.id}`;
    const existing = getGroupLink(chat.id);

    if (!existing) {
      linkGroupToRoom(chat.id, groupName);
      console.log(`[Group] Linked to "${groupName}" (${chat.id})`);
    }

    const isAdmin = newStatus === "administrator";
    await bot.api.sendMessage(
      chat.id,
      `🔗 Connecting Ring 已激活！\n\n` +
        (isAdmin
          ? `✅ Bot 是管理员，群内消息将自动润色。\n` +
            `所有群成员需要先私聊 @${(await bot.api.getMe()).username} 注册：\n` +
            `/register <名字> <语言> [AI]\n\n` +
            `注册后在群里直接打字即可，AI 自动润色！`
          : `⚠️ Bot 不是管理员，无法删除原消息。\n` +
            `请将 Bot 设为管理员以获得最佳体验。\n\n` +
            `当前模式：润色后的消息将以回复形式展示。`),
    );
  }

  if (newStatus === "left" || newStatus === "kicked") {
    // Bot was removed from group
    unlinkGroup(chat.id);
    console.log(`[Group] Unlinked from group ${chat.id}`);
  }
});

// --- /link (group command) ---

bot.command("link", async (ctx) => {
  if (ctx.chat.type !== "group" && ctx.chat.type !== "supergroup") {
    await ctx.reply("This command only works in groups.");
    return;
  }

  const roomName = (ctx.match || "").trim();
  if (!roomName) {
    await ctx.reply("Usage: /link <room-name>\nExample: /link family");
    return;
  }

  linkGroupToRoom(ctx.chat.id, roomName);
  await ctx.reply(`✅ 群已绑定到房间 "${roomName}"。群内消息将自动润色。`);
});

// --- /unlink (group command) ---

bot.command("unlink", async (ctx) => {
  if (ctx.chat.type !== "group" && ctx.chat.type !== "supergroup") {
    await ctx.reply("This command only works in groups.");
    return;
  }

  if (unlinkGroup(ctx.chat.id)) {
    await ctx.reply("❌ 自动润色已关闭。Bot 不再处理群内消息。");
  } else {
    await ctx.reply("This group is not linked.");
  }
});

// --- /pause & /resume (group commands) ---

bot.command("pause", async (ctx) => {
  if (ctx.chat.type !== "group" && ctx.chat.type !== "supergroup") {
    await ctx.reply("This command only works in groups.");
    return;
  }

  if (setGroupPaused(ctx.chat.id, true)) {
    await ctx.reply("⏸ 自动润色已暂停。直接打字不会被处理。");
  } else {
    await ctx.reply("This group is not linked. Use /link first.");
  }
});

bot.command("resume", async (ctx) => {
  if (ctx.chat.type !== "group" && ctx.chat.type !== "supergroup") {
    await ctx.reply("This command only works in groups.");
    return;
  }

  if (setGroupPaused(ctx.chat.id, false)) {
    await ctx.reply("▶️ 自动润色已恢复！");
  } else {
    await ctx.reply("This group is not linked. Use /link first.");
  }
});

// --- /status (group command) ---

bot.command("status", async (ctx) => {
  if (ctx.chat.type !== "group" && ctx.chat.type !== "supergroup") {
    await ctx.reply("This command only works in groups.");
    return;
  }

  const link = getGroupLink(ctx.chat.id);
  if (!link) {
    await ctx.reply("❌ 群未绑定。使用 /link <房间名> 绑定。");
    return;
  }

  const room = getRoomByGroupId(ctx.chat.id);
  const members = room ? getRoomMembers(room.name) : [];
  const memberLines = members.map(
    (m) => `  ${m.name} (${SUPPORTED_LANGUAGES[m.language]}${m.provider ? ` | ${m.provider}` : ""})`,
  );

  await ctx.reply(
    `📊 群组状态\n\n` +
      `房间: ${link.roomName}\n` +
      `状态: ${link.paused ? "⏸ 已暂停" : "▶️ 运行中"}\n` +
      `已注册成员 (${members.length}):\n${memberLines.join("\n") || "  (无)"}`,
  );
});

// --- Group message handler (auto-polish) ---

bot.chatType(["group", "supergroup"]).on("message:text", async (ctx) => {
  const groupId = ctx.chat.id;
  const message = ctx.message.text;

  // Skip commands
  if (message.startsWith("/")) return;

  // Check if group is linked and active
  const link = getGroupLink(groupId);
  if (!link || link.paused) return;

  // Check if sender is registered
  const user = getUser(ctx.from.id);
  if (!user) return; // Unregistered users' messages pass through untouched

  // Auto-join the user to the linked room
  ensureGroupMember(groupId, user.telegramId);

  try {
    // Polish the message (with soul for personalized voice)
    const polished = await polishAndTranslate(
      message,
      user.name,
      user.language, // Polish in sender's language (group sees one language)
      user.provider,
      user.polishStyle,
      user.soul,
    );

    // Try to delete original message (requires admin permission)
    try {
      await ctx.deleteMessage();
    } catch {
      // Not admin — can't delete, will reply instead
    }

    // Send polished version to group
    await bot.api.sendMessage(groupId, `🔄 ${user.name}: ${polished}`);

  } catch (err) {
    // Polish failed — leave original message, log error
    console.error("[Group] polish failed:", err);
    // Don't spam the group with error messages
  }
});

// --- Private chat plain text handler ---

bot.chatType("private").on("message:text", async (ctx) => {
  const userId = ctx.from?.id ?? 0;
  const user = getUser(userId);

  if (!user) {
    await ctx.reply(
      `Welcome! Register first:\n/register <name> <language>\n\nExample: /register Alice en`,
    );
    return;
  }

  // Soul interview interception
  if (isInInterview(userId)) {
    const text = ctx.message.text;

    // Handle cancel
    if (text === "/cancel") {
      cancelInterview(userId);
      await ctx.reply("❌ 已取消个性画像创建。");
      return;
    }

    try {
      const result = await handleInterviewAnswer(userId, text, user.provider);

      if (result.done && result.generatedSoul) {
        // Save the soul
        updateSoul(userId, result.generatedSoul);
        await ctx.reply(
          formatSoulDisplay(result.generatedSoul) +
            "\n\n✅ 个性画像已保存！AI 现在会以你的风格润色消息。",
        );
      } else if (result.nextQuestion) {
        await ctx.reply(result.nextQuestion);
      }
    } catch (err) {
      console.error("[Soul] Interview error:", err);
      cancelInterview(userId);
      await ctx.reply("⚠️ 出了点问题，面试已取消。请稍后用 /soul 重试。");
    }
    return;
  }

  if (ringSession?.active) {
    await ctx.reply("Ring mode in progress. Use /stop to end it first.");
    return;
  }

  await ctx.reply(
    `Use commands to send messages:\n` +
      `/room <room> <message> — Send to a room\n` +
      `/dm <name> <message> — Direct message\n` +
      `/soul — 创建你的 AI 个性画像\n\n` +
      `Or add me to a group for auto-polish! Type /help for all commands.`,
  );
});

// --- Start Bot ---

async function startBot() {
  // Validate API keys before starting
  console.log("🔑 Validating AI providers...");
  const validation = await validateProviders();

  const providerStatus: Record<string, string> = {
    dashscope: process.env.DASHSCOPE_API_KEY ? "?" : "✗ (no key)",
    doubao: process.env.DOUBAO_API_KEY && process.env.DOUBAO_MODEL ? "?" : "✗ (no key)",
    claude: process.env.ANTHROPIC_API_KEY ? "?" : "✗ (no key)",
    gemini: process.env.GOOGLE_GENERATIVE_AI_API_KEY ? "?" : "✗ (no key)",
    openai: process.env.OPENAI_API_KEY ? "?" : "✗ (no key)",
  };

  // Update status with validation results
  for (const [id, valid] of Object.entries(validation)) {
    providerStatus[id] = valid ? "✓" : "✗ (key invalid)";
  }

  const validCount = Object.values(validation).filter(Boolean).length;
  if (validCount === 0) {
    console.warn("⚠️  No valid AI providers! Messages will fail. Check your API keys.");
  }

  // Start the bot
  bot.start({
    onStart: (info) => {
      console.log(`🤖 Connecting Ring Bot: @${info.username}`);
      console.log(`   DashScope (Qwen): ${providerStatus.dashscope}`);
      console.log(`   Doubao: ${providerStatus.doubao}`);
      console.log(`   Claude: ${providerStatus.claude}`);
      console.log(`   Gemini: ${providerStatus.gemini}`);
      console.log(`   OpenAI: ${providerStatus.openai}`);
      if (validCount > 0) {
        console.log(`\n   ✅ ${validCount} provider(s) ready`);
      }
    },
  });
}

startBot().catch((err) => {
  console.error("Failed to start bot:", err);
  process.exit(1);
});

process.on("SIGINT", () => bot.stop());
process.on("SIGTERM", () => bot.stop());
