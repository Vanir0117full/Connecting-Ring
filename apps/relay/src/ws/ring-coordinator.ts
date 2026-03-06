import { nanoid } from "nanoid";
import type { ConnectionManager } from "./router.js";
import { LiteEngine } from "../ai/lite-engine.js";

interface RingSession {
  id: string;
  initiatorPubkey: string;
  targetPubkey: string;
  topic?: string;
  maxTurns: number;
  currentTurn: number;
  turns: Array<{ speaker: string; content: string }>;
  status: "active" | "completed" | "cancelled";
  currentSpeaker: string; // pubkey of whose AI should speak next
}

/**
 * Coordinates Ring Mode sessions between two users' AIs.
 * Handles both Full mode (via openclaw agents) and Lite mode (server-side AI).
 */
export class RingCoordinator {
  private sessions = new Map<string, RingSession>();
  private liteEngine = new LiteEngine();

  constructor(private connections: ConnectionManager) {}

  async start(
    initiatorPubkey: string,
    targetPubkey: string,
    topic?: string,
    maxTurns?: number,
  ) {
    const sessionId = nanoid();
    const session: RingSession = {
      id: sessionId,
      initiatorPubkey,
      targetPubkey,
      topic,
      maxTurns: maxTurns ?? 10,
      currentTurn: 0,
      turns: [],
      status: "active",
      currentSpeaker: initiatorPubkey, // initiator's AI goes first
    };

    this.sessions.set(sessionId, session);

    // Notify both users the ring has started
    const initiatorName = this.connections.getProfile(initiatorPubkey).displayName;
    const targetName = this.connections.getProfile(targetPubkey).displayName;

    console.log(`[Ring] Session ${sessionId} started: ${initiatorName} ↔ ${targetName}${topic ? ` (${topic})` : ""}`);

    // Generate first turn
    await this.generateNextTurn(session);
  }

  async handleTurn(sessionId: string, content: string, shouldContinue: boolean) {
    const session = this.sessions.get(sessionId);
    if (!session || session.status !== "active") return;

    this.processTurn(session, content, shouldContinue);
  }

  stop(sessionId: string) {
    const session = this.sessions.get(sessionId);
    if (!session) return;

    session.status = "cancelled";
    this.completeSession(session, "Session stopped by user");
  }

  private async generateNextTurn(session: RingSession) {
    if (session.status !== "active") return;

    const agent = this.connections.getAgent(session.currentSpeaker);

    if (agent && agent.capabilities.includes("ring")) {
      // Full mode: request turn from openclaw agent
      // The agent will respond with agent:ring_turn event
      try {
        agent.ws.send(JSON.stringify({
          type: "ring:turn", // Signal to agent to generate a turn
          sessionId: session.id,
          speaker: session.currentSpeaker,
          speakerName: this.connections.getProfile(session.currentSpeaker).displayName,
          content: "", // Agent fills this
          turnNum: session.currentTurn + 1,
          totalTurns: session.maxTurns,
        }));
      } catch {
        // Agent disconnected, fall back to lite
        await this.generateLiteTurn(session);
      }
    } else {
      // Lite mode: generate turn server-side
      await this.generateLiteTurn(session);
    }
  }

  private async generateLiteTurn(session: RingSession) {
    const result = await this.liteEngine.generateRingTurn(
      session.currentSpeaker,
      session.turns,
      session.topic,
      this.connections,
    );

    this.processTurn(session, result.content, result.shouldContinue);
  }

  private processTurn(session: RingSession, content: string, shouldContinue: boolean) {
    session.currentTurn++;
    const speakerName = this.connections.getProfile(session.currentSpeaker).displayName;

    session.turns.push({
      speaker: speakerName,
      content,
    });

    // Broadcast turn to both users
    const turnEvent = {
      type: "ring:turn" as const,
      sessionId: session.id,
      speaker: session.currentSpeaker,
      speakerName,
      content,
      turnNum: session.currentTurn,
      totalTurns: session.maxTurns,
    };

    this.connections.sendToUser(session.initiatorPubkey, turnEvent);
    this.connections.sendToUser(session.targetPubkey, turnEvent);

    // Check if we should continue
    if (!shouldContinue || session.currentTurn >= session.maxTurns) {
      session.status = "completed";
      this.completeSession(session, this.generateSummary(session));
      return;
    }

    // Swap speaker and generate next turn
    session.currentSpeaker = session.currentSpeaker === session.initiatorPubkey
      ? session.targetPubkey
      : session.initiatorPubkey;

    // Small delay between turns for readability
    setTimeout(() => this.generateNextTurn(session), 1000);
  }

  private completeSession(session: RingSession, summary: string) {
    const completeEvent = {
      type: "ring:complete" as const,
      sessionId: session.id,
      summary,
      totalTurns: session.currentTurn,
    };

    this.connections.sendToUser(session.initiatorPubkey, completeEvent);
    this.connections.sendToUser(session.targetPubkey, completeEvent);

    console.log(`[Ring] Session ${session.id} completed after ${session.currentTurn} turns`);

    // Clean up after a delay
    setTimeout(() => this.sessions.delete(session.id), 60000);
  }

  private generateSummary(session: RingSession): string {
    const initiatorName = this.connections.getProfile(session.initiatorPubkey).displayName;
    const targetName = this.connections.getProfile(session.targetPubkey).displayName;

    return `Ring session between ${initiatorName} and ${targetName}${session.topic ? ` about "${session.topic}"` : ""} completed after ${session.currentTurn} turns.`;
  }
}
