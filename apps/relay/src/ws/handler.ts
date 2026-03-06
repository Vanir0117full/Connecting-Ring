import type { WSContext } from "hono/ws";
import type { Context } from "hono";
import { clientEventSchema, agentEventSchema } from "@connecting-ring/protocol";
import { ConnectionManager } from "./router.js";

const connections = new ConnectionManager();

export function handleWebSocket(c: Context) {
  return {
    onOpen(evt: Event, ws: WSContext) {
      console.log("[Relay] New connection");
    },

    onMessage(evt: MessageEvent, ws: WSContext) {
      try {
        const data = JSON.parse(String(evt.data));

        // Try parsing as client event first
        const clientResult = clientEventSchema.safeParse(data);
        if (clientResult.success) {
          handleClientEvent(clientResult.data, ws);
          return;
        }

        // Try parsing as agent event
        const agentResult = agentEventSchema.safeParse(data);
        if (agentResult.success) {
          handleAgentEvent(agentResult.data, ws);
          return;
        }

        // Unknown event
        ws.send(JSON.stringify({
          type: "error",
          code: "INVALID_EVENT",
          message: "Unknown or invalid event type",
        }));
      } catch {
        ws.send(JSON.stringify({
          type: "error",
          code: "PARSE_ERROR",
          message: "Failed to parse message as JSON",
        }));
      }
    },

    onClose(evt: CloseEvent, ws: WSContext) {
      connections.disconnect(ws);
      console.log("[Relay] Connection closed");
    },

    onError(evt: Event, ws: WSContext) {
      console.error("[Relay] WebSocket error:", evt);
      connections.disconnect(ws);
    },
  };
}

function handleClientEvent(event: ReturnType<typeof clientEventSchema.parse>, ws: WSContext) {
  switch (event.type) {
    case "auth":
      // Simplified auth for MVP: just register the pubkey
      connections.register(event.pubkey, ws);
      ws.send(JSON.stringify({
        type: "auth:ok",
        profile: connections.getProfile(event.pubkey),
      }));
      // Broadcast updated user list
      connections.broadcastUserList();
      break;

    case "profile:update":
      connections.updateProfile(ws, event.displayName, event.aiProvider);
      break;

    case "message:draft": {
      // Route to user's AI agent (or Lite engine)
      const senderPubkey = connections.getPubkey(ws);
      if (!senderPubkey) {
        ws.send(JSON.stringify({ type: "error", code: "NOT_AUTHED", message: "Not authenticated" }));
        return;
      }
      connections.handleDraft(senderPubkey, event.to, event.content, ws);
      break;
    }

    case "message:send": {
      const sender = connections.getPubkey(ws);
      if (!sender) {
        ws.send(JSON.stringify({ type: "error", code: "NOT_AUTHED", message: "Not authenticated" }));
        return;
      }
      connections.handleSend(sender, event.to, event.messageId, event.finalContent);
      break;
    }

    case "ring:start": {
      const initiator = connections.getPubkey(ws);
      if (!initiator) {
        ws.send(JSON.stringify({ type: "error", code: "NOT_AUTHED", message: "Not authenticated" }));
        return;
      }
      connections.handleRingStart(initiator, event.target, event.topic, event.maxTurns);
      break;
    }

    case "ring:stop": {
      connections.handleRingStop(event.sessionId);
      break;
    }

    case "ping":
      ws.send(JSON.stringify({ type: "pong" }));
      break;

    default:
      break;
  }
}

function handleAgentEvent(event: ReturnType<typeof agentEventSchema.parse>, ws: WSContext) {
  switch (event.type) {
    case "agent:register":
      connections.registerAgent(event.pubkey, ws, event.capabilities);
      break;

    case "agent:polished":
      connections.handleAgentPolished(event.messageId, event.polished);
      break;

    case "agent:ring_turn":
      connections.handleAgentRingTurn(event.sessionId, event.content, event.shouldContinue);
      break;
  }
}
