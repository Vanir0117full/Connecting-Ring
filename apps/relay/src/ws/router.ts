import type { WSContext } from "hono/ws";
import type { UserProfile, ServerEvent } from "@connecting-ring/protocol";
import { nanoid } from "nanoid";
import { LiteEngine } from "../ai/lite-engine.js";
import { RingCoordinator } from "./ring-coordinator.js";

interface ConnectedUser {
  pubkey: string;
  ws: WSContext;
  profile: UserProfile;
}

interface ConnectedAgent {
  ownerPubkey: string;
  ws: WSContext;
  capabilities: ("polish" | "ring")[];
}

interface PendingDraft {
  messageId: string;
  senderPubkey: string;
  recipientPubkey: string;
  rawContent: string;
  senderWs: WSContext;
}

export class ConnectionManager {
  private users = new Map<string, ConnectedUser>(); // pubkey -> user
  private wsToUser = new Map<WSContext, string>(); // ws -> pubkey
  private agents = new Map<string, ConnectedAgent>(); // ownerPubkey -> agent
  private pendingDrafts = new Map<string, PendingDraft>(); // messageId -> draft
  private liteEngine = new LiteEngine();
  private ringCoordinator = new RingCoordinator(this);

  register(pubkey: string, ws: WSContext) {
    const existing = this.users.get(pubkey);
    const profile: UserProfile = existing?.profile ?? {
      pubkey,
      displayName: `User-${pubkey.slice(0, 8)}`,
      mode: "lite", // default to lite until an agent registers
      createdAt: Date.now(),
    };

    this.users.set(pubkey, { pubkey, ws, profile });
    this.wsToUser.set(ws, pubkey);
    console.log(`[Relay] User registered: ${profile.displayName} (${pubkey.slice(0, 8)}...)`);
  }

  disconnect(ws: WSContext) {
    const pubkey = this.wsToUser.get(ws);
    if (pubkey) {
      this.users.delete(pubkey);
      this.wsToUser.delete(ws);
      this.broadcastUserList();
      console.log(`[Relay] User disconnected: ${pubkey.slice(0, 8)}...`);
    }
  }

  updateProfile(ws: WSContext, displayName: string, aiProvider?: string) {
    const pubkey = this.wsToUser.get(ws);
    if (!pubkey) return;
    const user = this.users.get(pubkey);
    if (!user) return;

    user.profile.displayName = displayName;
    if (aiProvider) {
      user.profile.aiProvider = aiProvider as UserProfile["aiProvider"];
    }
    this.broadcastUserList();
  }

  getPubkey(ws: WSContext): string | undefined {
    return this.wsToUser.get(ws);
  }

  getProfile(pubkey: string): UserProfile {
    return this.users.get(pubkey)?.profile ?? {
      pubkey,
      displayName: `User-${pubkey.slice(0, 8)}`,
      mode: "lite",
      createdAt: Date.now(),
    };
  }

  // Agent management
  registerAgent(ownerPubkey: string, ws: WSContext, capabilities: ("polish" | "ring")[]) {
    this.agents.set(ownerPubkey, { ownerPubkey, ws, capabilities });

    // Upgrade user to "full" mode
    const user = this.users.get(ownerPubkey);
    if (user) {
      user.profile.mode = "full";
    }
    console.log(`[Relay] Agent registered for ${ownerPubkey.slice(0, 8)}... capabilities: ${capabilities.join(", ")}`);
  }

  // Message drafting
  handleDraft(senderPubkey: string, recipientPubkey: string, content: string, senderWs: WSContext) {
    const messageId = nanoid();
    const draft: PendingDraft = {
      messageId,
      senderPubkey,
      recipientPubkey,
      rawContent: content,
      senderWs,
    };
    this.pendingDrafts.set(messageId, draft);

    // Check if sender has an agent (Full mode)
    const agent = this.agents.get(senderPubkey);
    if (agent && agent.capabilities.includes("polish")) {
      // Route to agent for polishing
      this.sendToWs(agent.ws, {
        type: "message:polished", // Reusing event as a request to agent
        messageId,
        raw: content,
        polished: "", // Agent will fill this
      });
    } else {
      // Lite mode: use server-side AI
      this.liteEngine.polish(content, senderPubkey, recipientPubkey, this).then((polished) => {
        this.sendToWs(senderWs, {
          type: "message:polished",
          messageId,
          raw: content,
          polished,
        });
      }).catch((err) => {
        console.error("[Relay] Lite polish error:", err);
        // Fallback: send raw content as polished
        this.sendToWs(senderWs, {
          type: "message:polished",
          messageId,
          raw: content,
          polished: content,
        });
      });
    }
  }

  // Agent polished result
  handleAgentPolished(messageId: string, polished: string) {
    const draft = this.pendingDrafts.get(messageId);
    if (!draft) return;

    this.sendToWs(draft.senderWs, {
      type: "message:polished",
      messageId,
      raw: draft.rawContent,
      polished,
    });
  }

  // Send confirmed message
  handleSend(senderPubkey: string, recipientPubkey: string, messageId: string, finalContent: string) {
    const sender = this.users.get(senderPubkey);
    const recipient = this.users.get(recipientPubkey);

    if (recipient) {
      this.sendToWs(recipient.ws, {
        type: "message:received",
        messageId,
        from: senderPubkey,
        fromName: sender?.profile.displayName ?? "Unknown",
        content: finalContent,
        timestamp: Date.now(),
      });
    }

    // Confirm delivery to sender
    if (sender) {
      this.sendToWs(sender.ws, {
        type: "message:delivered",
        messageId,
      });
    }

    // Clean up draft
    this.pendingDrafts.delete(messageId);
  }

  // Ring mode
  handleRingStart(initiatorPubkey: string, targetPubkey: string, topic?: string, maxTurns?: number) {
    this.ringCoordinator.start(initiatorPubkey, targetPubkey, topic, maxTurns);
  }

  handleRingStop(sessionId: string) {
    this.ringCoordinator.stop(sessionId);
  }

  handleAgentRingTurn(sessionId: string, content: string, shouldContinue: boolean) {
    this.ringCoordinator.handleTurn(sessionId, content, shouldContinue);
  }

  // Broadcasting
  broadcastUserList() {
    const userList = Array.from(this.users.values()).map((u) => ({
      pubkey: u.pubkey,
      displayName: u.profile.displayName,
      status: "online" as const,
    }));

    const event: ServerEvent = { type: "users:list", users: userList };
    for (const user of this.users.values()) {
      this.sendToWs(user.ws, event);
    }
  }

  // Send to specific user by pubkey
  sendToUser(pubkey: string, event: ServerEvent) {
    const user = this.users.get(pubkey);
    if (user) {
      this.sendToWs(user.ws, event);
    }
  }

  // Get agent for a user
  getAgent(pubkey: string): ConnectedAgent | undefined {
    return this.agents.get(pubkey);
  }

  // Check if user is online
  isOnline(pubkey: string): boolean {
    return this.users.has(pubkey);
  }

  private sendToWs(ws: WSContext, event: ServerEvent) {
    try {
      ws.send(JSON.stringify(event));
    } catch (err) {
      console.error("[Relay] Failed to send:", err);
    }
  }
}
