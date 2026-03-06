/**
 * User and room state management with JSON file persistence.
 */
import { readFileSync, writeFileSync, mkdirSync, renameSync } from "node:fs";
import { dirname, resolve } from "node:path";

// --- Types ---

export interface User {
  telegramId: number;
  name: string;
  language: string;
  registeredAt: number;
}

export interface Room {
  name: string;
  members: number[]; // telegramIds (Set serialized as array)
  createdAt: number;
  createdBy: number;
}

interface StoreData {
  users: Record<string, User>;
  rooms: Record<string, Room>;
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

    console.log(
      `[Store] Loaded ${users.size} users, ${rooms.size} rooms`,
    );
  } catch {
    console.log("[Store] No existing data, starting fresh");
  }
}

export function saveStore(): void {
  const data: StoreData = { users: {}, rooms: {} };
  for (const [, u] of users) {
    data.users[String(u.telegramId)] = u;
  }
  for (const [, r] of rooms) {
    data.rooms[r.name] = r;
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
): User {
  const user: User = {
    telegramId,
    name,
    language,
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
