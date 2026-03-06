import { streamText } from "ai";
import { createAnthropic } from "@ai-sdk/anthropic";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createOpenAI } from "@ai-sdk/openai";
import type { ConnectionManager } from "../ws/router.js";

/**
 * Lite Mode AI Engine
 * Handles AI processing server-side for users without openclaw (Lite mode).
 * Supports multiple AI providers via Vercel AI SDK.
 */
export class LiteEngine {
  /**
   * Polish a message using the sender's configured AI provider.
   * Falls back to echoing the raw content if no API key is configured.
   */
  async polish(
    rawContent: string,
    senderPubkey: string,
    recipientPubkey: string,
    connections: ConnectionManager,
  ): Promise<string> {
    const senderProfile = connections.getProfile(senderPubkey);
    const recipientProfile = connections.getProfile(recipientPubkey);

    const model = this.getModel(senderProfile.aiProvider);
    if (!model) {
      // No AI provider configured, return raw content
      return rawContent;
    }

    try {
      const result = await streamText({
        model,
        system: `You are a communication assistant helping ${senderProfile.displayName} communicate more effectively.

Your job is to polish their message while:
1. Keeping their original meaning and intent
2. Making the tone warm and clear
3. Removing potential misunderstandings
4. Keeping it natural (not overly formal)

The message is being sent to ${recipientProfile.displayName}.

IMPORTANT: Return ONLY the polished message. No explanations, no quotes, no prefixes.`,
        prompt: rawContent,
        maxTokens: 500,
      });

      let polished = "";
      for await (const chunk of result.textStream) {
        polished += chunk;
      }
      return polished.trim() || rawContent;
    } catch (err) {
      console.error("[LiteEngine] Polish error:", err);
      return rawContent;
    }
  }

  /**
   * Generate a Ring mode turn for a Lite mode user.
   */
  async generateRingTurn(
    userPubkey: string,
    conversationHistory: Array<{ speaker: string; content: string }>,
    topic: string | undefined,
    connections: ConnectionManager,
  ): Promise<{ content: string; shouldContinue: boolean }> {
    const profile = connections.getProfile(userPubkey);
    const model = this.getModel(profile.aiProvider);

    if (!model) {
      return {
        content: `[${profile.displayName}'s AI is not configured. Please set an AI provider in settings.]`,
        shouldContinue: false,
      };
    }

    const historyText = conversationHistory
      .map((h) => `${h.speaker}: ${h.content}`)
      .join("\n");

    try {
      const result = await streamText({
        model,
        system: `You are representing ${profile.displayName} in an AI-to-AI conversation (Ring Mode).

Your role:
1. Represent ${profile.displayName} authentically based on the conversation context
2. Be conversational and natural
3. If the conversation has reached a natural conclusion, end your response with [END]

${topic ? `Topic: ${topic}` : "Have a natural conversation."}`,
        prompt: historyText
          ? `Previous conversation:\n${historyText}\n\nNow respond as ${profile.displayName}:`
          : `Start the conversation as ${profile.displayName}:`,
        maxTokens: 300,
      });

      let content = "";
      for await (const chunk of result.textStream) {
        content += chunk;
      }
      content = content.trim();

      const shouldContinue = !content.includes("[END]");
      content = content.replace("[END]", "").trim();

      return { content, shouldContinue };
    } catch (err) {
      console.error("[LiteEngine] Ring turn error:", err);
      return {
        content: `[Error generating response for ${profile.displayName}]`,
        shouldContinue: false,
      };
    }
  }

  private getModel(provider?: string) {
    switch (provider) {
      case "claude": {
        const apiKey = process.env.ANTHROPIC_API_KEY;
        if (!apiKey) return null;
        const anthropic = createAnthropic({ apiKey });
        return anthropic("claude-sonnet-4-20250514");
      }
      case "gemini": {
        const apiKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY;
        if (!apiKey) return null;
        const google = createGoogleGenerativeAI({ apiKey });
        return google("gemini-2.0-flash");
      }
      case "openai": {
        const apiKey = process.env.OPENAI_API_KEY;
        if (!apiKey) return null;
        const openai = createOpenAI({ apiKey });
        return openai("gpt-4o-mini");
      }
      default:
        // Try any available key
        if (process.env.ANTHROPIC_API_KEY) return this.getModel("claude");
        if (process.env.GOOGLE_GENERATIVE_AI_API_KEY) return this.getModel("gemini");
        if (process.env.OPENAI_API_KEY) return this.getModel("openai");
        return null;
    }
  }
}
