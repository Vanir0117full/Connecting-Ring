/**
 * Zod validators for all protocol events.
 * Used by Relay to validate incoming messages.
 */
import { z } from "zod";

// Base validators (relaxed for MVP, tighten later)
const pubkeySchema = z.string().min(1).max(256);
const signatureSchema = z.string().min(1);

// Client events
export const authEventSchema = z.object({
  type: z.literal("auth"),
  pubkey: pubkeySchema,
  signature: signatureSchema,
  timestamp: z.number(),
});

export const profileUpdateSchema = z.object({
  type: z.literal("profile:update"),
  displayName: z.string().min(1).max(50),
  aiProvider: z.enum(["claude", "gemini", "openai"]).optional(),
});

export const messageDraftSchema = z.object({
  type: z.literal("message:draft"),
  to: pubkeySchema,
  content: z.string().min(1).max(10000),
});

export const messageSendSchema = z.object({
  type: z.literal("message:send"),
  messageId: z.string(),
  to: pubkeySchema,
  finalContent: z.string().min(1).max(10000),
});

export const ringStartSchema = z.object({
  type: z.literal("ring:start"),
  target: pubkeySchema,
  topic: z.string().max(200).optional(),
  maxTurns: z.number().int().min(2).max(50).optional(),
});

export const ringObserveSchema = z.object({
  type: z.literal("ring:observe"),
  sessionId: z.string(),
});

export const ringStopSchema = z.object({
  type: z.literal("ring:stop"),
  sessionId: z.string(),
});

export const pingSchema = z.object({
  type: z.literal("ping"),
});

export const clientEventSchema = z.discriminatedUnion("type", [
  authEventSchema,
  profileUpdateSchema,
  messageDraftSchema,
  messageSendSchema,
  ringStartSchema,
  ringObserveSchema,
  ringStopSchema,
  pingSchema,
]);

// Agent events
export const agentPolishedSchema = z.object({
  type: z.literal("agent:polished"),
  messageId: z.string(),
  polished: z.string(),
});

export const agentRingTurnSchema = z.object({
  type: z.literal("agent:ring_turn"),
  sessionId: z.string(),
  content: z.string(),
  shouldContinue: z.boolean(),
});

export const agentRegisterSchema = z.object({
  type: z.literal("agent:register"),
  pubkey: pubkeySchema,
  signature: signatureSchema,
  capabilities: z.array(z.enum(["polish", "ring"])),
});

export const agentEventSchema = z.discriminatedUnion("type", [
  agentPolishedSchema,
  agentRingTurnSchema,
  agentRegisterSchema,
]);
