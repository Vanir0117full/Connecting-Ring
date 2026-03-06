/**
 * Connecting Ring Protocol - WebSocket Event Definitions
 *
 * THE core contract for the entire system.
 * All communication between Web Frontend, Relay, and AI Agents
 * flows through these event types.
 */

// ============================================================
// Identity
// ============================================================

export interface UserProfile {
  pubkey: string;
  displayName: string;
  aiProvider?: "claude" | "gemini" | "openai";
  mode: "full" | "lite";
  createdAt: number;
}

// ============================================================
// Client → Relay Events
// ============================================================

/** Authenticate with public key + signed challenge */
export interface AuthEvent {
  type: "auth";
  pubkey: string;
  signature: string;
  timestamp: number;
}

/** Register/update user profile */
export interface ProfileUpdateEvent {
  type: "profile:update";
  displayName: string;
  aiProvider?: "claude" | "gemini" | "openai";
}

/** Request AI to polish a message before sending */
export interface MessageDraftEvent {
  type: "message:draft";
  to: string; // recipient pubkey
  content: string;
}

/** Confirm and send the polished (or edited) message */
export interface MessageSendEvent {
  type: "message:send";
  messageId: string;
  to: string;
  finalContent: string;
}

/** Start a Ring mode session */
export interface RingStartEvent {
  type: "ring:start";
  target: string; // target user pubkey
  topic?: string;
  maxTurns?: number;
}

/** Observe a Ring session in real-time */
export interface RingObserveEvent {
  type: "ring:observe";
  sessionId: string;
}

/** Stop a Ring session */
export interface RingStopEvent {
  type: "ring:stop";
  sessionId: string;
}

/** Keepalive ping */
export interface PingEvent {
  type: "ping";
}

export type ClientEvent =
  | AuthEvent
  | ProfileUpdateEvent
  | MessageDraftEvent
  | MessageSendEvent
  | RingStartEvent
  | RingObserveEvent
  | RingStopEvent
  | PingEvent;

// ============================================================
// Relay → Client Events
// ============================================================

/** Authentication successful */
export interface AuthOkEvent {
  type: "auth:ok";
  profile: UserProfile;
  challenge?: string; // for initial auth flow
}

/** Authentication challenge (sent before auth:ok) */
export interface AuthChallengeEvent {
  type: "auth:challenge";
  challenge: string;
}

/** AI has polished a draft message */
export interface MessagePolishedEvent {
  type: "message:polished";
  messageId: string;
  raw: string;
  polished: string;
}

/** Incoming message from another user */
export interface MessageReceivedEvent {
  type: "message:received";
  messageId: string;
  from: string; // sender pubkey
  fromName: string;
  content: string;
  timestamp: number;
}

/** Message delivery confirmation */
export interface MessageDeliveredEvent {
  type: "message:delivered";
  messageId: string;
}

/** A turn in a Ring session */
export interface RingTurnEvent {
  type: "ring:turn";
  sessionId: string;
  speaker: string; // pubkey of the AI's owner
  speakerName: string;
  content: string;
  turnNum: number;
  totalTurns: number;
}

/** Ring session completed */
export interface RingCompleteEvent {
  type: "ring:complete";
  sessionId: string;
  summary: string;
  totalTurns: number;
}

/** Ring session error */
export interface RingErrorEvent {
  type: "ring:error";
  sessionId: string;
  error: string;
}

/** User presence update */
export interface PresenceUpdateEvent {
  type: "presence:update";
  pubkey: string;
  displayName: string;
  status: "online" | "offline";
}

/** List of online users */
export interface UsersListEvent {
  type: "users:list";
  users: Array<{ pubkey: string; displayName: string; status: "online" | "offline" }>;
}

/** Keepalive pong */
export interface PongEvent {
  type: "pong";
}

/** Error from relay */
export interface ErrorEvent {
  type: "error";
  code: string;
  message: string;
}

export type ServerEvent =
  | AuthOkEvent
  | AuthChallengeEvent
  | MessagePolishedEvent
  | MessageReceivedEvent
  | MessageDeliveredEvent
  | RingTurnEvent
  | RingCompleteEvent
  | RingErrorEvent
  | PresenceUpdateEvent
  | UsersListEvent
  | PongEvent
  | ErrorEvent;

// ============================================================
// Agent (openclaw extension) → Relay Events
// ============================================================

/** Agent has polished a message */
export interface AgentPolishedEvent {
  type: "agent:polished";
  messageId: string;
  polished: string;
}

/** Agent generates a Ring turn */
export interface AgentRingTurnEvent {
  type: "agent:ring_turn";
  sessionId: string;
  content: string;
  shouldContinue: boolean;
}

/** Agent registers itself for a user */
export interface AgentRegisterEvent {
  type: "agent:register";
  pubkey: string; // owner's pubkey
  signature: string;
  capabilities: ("polish" | "ring")[];
}

export type AgentEvent =
  | AgentPolishedEvent
  | AgentRingTurnEvent
  | AgentRegisterEvent;

// ============================================================
// All Events (for routing)
// ============================================================

export type AnyEvent = ClientEvent | ServerEvent | AgentEvent;
