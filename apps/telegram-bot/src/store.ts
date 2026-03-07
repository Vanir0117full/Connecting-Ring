/**
 * User and room state management with JSON file persistence.
 */
import { readFileSync, writeFileSync, mkdirSync, renameSync } from "node:fs";
import { dirname, resolve } from "node:path";

// --- Types ---

export type ProviderId = "dashscope" | "doubao" | "gemini" | "claude" | "openai";

export const SUPPORTED_PROVIDERS: Record<ProviderId, string> = {
  dashscope: "阿里百炼 (Qwen)",
  doubao: "字节豆包 (Doubao)",
  gemini: "Google Gemini",
  claude: "Anthropic Claude",
  openai: "OpenAI",
};

export function isValidProvider(p: string): p is ProviderId {
  return p in SUPPORTED_PROVIDERS;
}

export type PolishStyle = "light" | "normal" | "warm";

export const SUPPORTED_STYLES: Record<PolishStyle, string> = {
  light: "轻微 — 只修错别字和语法",
  normal: "适中 — 让表达更清晰自然（默认）",
  warm: "温暖 — 让语气更温和友好",
};

export function isValidStyle(s: string): s is PolishStyle {
  return s in SUPPORTED_STYLES;
}

export interface UserSoul {
  personality: string;        // "直爽、务实"
  values: string;             // "效率、真诚、家庭"
  communicationStyle: string; // "言简意赅，不绕弯子"
  boundaries: string;         // "不说违心的话"
  preferences?: string;       // "喜欢日料，周末爱宅家"
  createdAt: number;
  version: number;
}

export interface User {
  telegramId: number;
  name: string;
  language: string;
  provider?: ProviderId;
  polishStyle?: PolishStyle;
  soul?: UserSoul;
  registeredAt: number;
}

export interface Room {
  name: string;
  members: number[]; // telegramIds (Set serialized as array)
  createdAt: number;
  createdBy: number;
}

export interface GroupLink {
  telegramGroupId: number;
  roomName: string;
  paused: boolean;
  linkedAt: number;
}

interface StoreData {
  users: Record<string, User>;
  rooms: Record<string, Room>;
  groupLinks?: Record<string, GroupLink>;
}

// --- Supported Languages ---

export const SUPPORTED_LANGUAGES: Record<string, string> = {
  zh: "中文",
  en: "English",
  ja: "日本語",
  ko: "한국어",
  es: "Español",
  fr: "Français",
  de: "Deutsch",
  pt: "Português",
  ru: "Русский",
  ar: "العربية",
};

export function isValidLanguage(lang: string): boolean {
  return lang in SUPPORTED_LANGUAGES;
}

// --- State ---

const users = new Map<number, User>();
const rooms = new Map<string, Room>();
const groupLinks = new Map<number, GroupLink>();

const DATA_DIR = process.env.DATA_DIR || resolve(process.cwd(), "data");
const STORE_FILE = resolve(DATA_DIR, "telegram-bot-store.json");

// --- Persistence ---

export function loadStore(): void {
  try {
    const raw = readFileSync(STORE_FILE, "utf-8");
    const data: StoreData = JSON.parse(raw);

    users.clear();
    for (const u of Object.values(data.users)) {
      users.set(u.telegramId, u);
    }

    rooms.clear();
    for (const r of Object.values(data.rooms)) {
      rooms.set(r.name.toLowerCase(), r);
    }

    groupLinks.clear();
    if (data.groupLinks) {
      for (const gl of Object.values(data.groupLinks)) {
        groupLinks.set(gl.telegramGroupId, gl);
      }
    }

    console.log(
      `[Store] Loaded ${users.size} users, ${rooms.size} rooms, ${groupLinks.size} group links`,
    );
  } catch {
    console.log("[Store] No existing data, starting fresh");
  }
}

export function saveStore(): void {
  const data: StoreData = { users: {}, rooms: {}, groupLinks: {} };
  for (const [, u] of users) {
    data.users[String(u.telegramId)] = u;
  }
  for (const [, r] of rooms) {
    data.rooms[r.name] = r;
  }
  for (const [, gl] of groupLinks) {
    data.groupLinks![String(gl.telegramGroupId)] = gl;
  }

  mkdirSync(dirname(STORE_FILE), { recursive: true });
  const tmp = STORE_FILE + ".tmp";
  writeFileSync(tmp, JSON.stringify(data, null, 2));
  renameSync(tmp, STORE_FILE);
}

// --- User Operations ---

export function getUser(telegramId: number): User | undefined {
  return users.get(telegramId);
}

export function registerUser(
  telegramId: number,
  name: string,
  language: string,
  provider?: ProviderId,
): User {
  const user: User = {
    telegramId,
    name,
    language,
    provider,
    registeredAt: Date.now(),
  };
  users.set(telegramId, user);
  saveStore();
  return user;
}

export function updateLanguage(
  telegramId: number,
  language: string,
): boolean {
  const user = users.get(telegramId);
  if (!user) return false;
  user.language = language;
  saveStore();
  return true;
}

export function updatePolishStyle(
  telegramId: number,
  style: PolishStyle,
): boolean {
  const user = users.get(telegramId);
  if (!user) return false;
  user.polishStyle = style;
  saveStore();
  return true;
}

// --- Soul Operations ---

export function updateSoul(telegramId: number, soul: UserSoul): boolean {
  const user = users.get(telegramId);
  if (!user) return false;
  user.soul = soul;
  saveStore();
  return true;
}

export function getSoul(telegramId: number): UserSoul | undefined {
  return users.get(telegramId)?.soul;
}

export function deleteSoul(telegramId: number): boolean {
  const user = users.get(telegramId);
  if (!user || !user.soul) return false;
  delete user.soul;
  saveStore();
  return true;
}

export function findUserByName(name: string): User | undefined {
  const lower = name.toLowerCase();
  for (const [, u] of users) {
    if (u.name.toLowerCase() === lower) return u;
  }
  return undefined;
}

export function isNameTaken(name: string): boolean {
  return findUserByName(name) !== undefined;
}

// --- Room Operations ---

export function getRoom(name: string): Room | undefined {
  return rooms.get(name.toLowerCase());
}

export function joinRoom(roomName: string, telegramId: number): Room {
  const key = roomName.toLowerCase();
  let room = rooms.get(key);

  if (!room) {
    room = {
      name: roomName,
      members: [telegramId],
      createdAt: Date.now(),
      createdBy: telegramId,
    };
    rooms.set(key, room);
  } else if (!room.members.includes(telegramId)) {
    room.members.push(telegramId);
  }

  saveStore();
  return room;
}

export function leaveRoom(roomName: string, telegramId: number): boolean {
  const room = rooms.get(roomName.toLowerCase());
  if (!room) return false;

  const idx = room.members.indexOf(telegramId);
  if (idx === -1) return false;

  room.members.splice(idx, 1);

  // Delete room if empty
  if (room.members.length === 0) {
    rooms.delete(roomName.toLowerCase());
  }

  saveStore();
  return true;
}

export function getUserRooms(telegramId: number): Room[] {
  const result: Room[] = [];
  for (const [, r] of rooms) {
    if (r.members.includes(telegramId)) {
      result.push(r);
    }
  }
  return result;
}

export function getRoomMembers(roomName: string): User[] {
  const room = rooms.get(roomName.toLowerCase());
  if (!room) return [];
  return room.members
    .map((id) => users.get(id))
    .filter((u): u is User => u !== undefined);
}

// --- Group Link Operations ---

export function linkGroupToRoom(
  telegramGroupId: number,
  roomName: string,
): GroupLink {
  // Ensure the room exists (create if needed)
  const key = roomName.toLowerCase();
  if (!rooms.has(key)) {
    rooms.set(key, {
      name: roomName,
      members: [],
      createdAt: Date.now(),
      createdBy: 0, // system-created
    });
  }

  const link: GroupLink = {
    telegramGroupId,
    roomName,
    paused: false,
    linkedAt: Date.now(),
  };
  groupLinks.set(telegramGroupId, link);
  saveStore();
  return link;
}

export function getRoomByGroupId(groupId: number): Room | undefined {
  const link = groupLinks.get(groupId);
  if (!link) return undefined;
  return rooms.get(link.roomName.toLowerCase());
}

export function getGroupLink(groupId: number): GroupLink | undefined {
  return groupLinks.get(groupId);
}

export function unlinkGroup(groupId: number): boolean {
  const existed = groupLinks.delete(groupId);
  if (existed) saveStore();
  return existed;
}

export function setGroupPaused(groupId: number, paused: boolean): boolean {
  const link = groupLinks.get(groupId);
  if (!link) return false;
  link.paused = paused;
  saveStore();
  return true;
}

/**
 * Ensure a user is a member of the room linked to this group.
 * Auto-joins them if not already a member.
 */
export function ensureGroupMember(groupId: number, telegramId: number): void {
  const link = groupLinks.get(groupId);
  if (!link) return;
  const room = rooms.get(link.roomName.toLowerCase());
  if (!room) return;
  if (!room.members.includes(telegramId)) {
    room.members.push(telegramId);
    saveStore();
  }
}
