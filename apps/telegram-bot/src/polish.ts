/**
 * AI module — polish + translate in a single call.
 * Auto-selects whichever AI provider has an API key configured.
 */
import { generateText, type LanguageModelV1 } from "ai";
import { createAnthropic } from "@ai-sdk/anthropic";
import { createGoogleGenerativeAI } from "@ai-sdk/google";

import { SUPPORTED_LANGUAGES } from "./store.js";

// --- System Prompts ---

const POLISH_TRANSLATE_SYSTEM = `You are a communication assistant. Your job:
1. Polish the message to sound warm, clear, and natural — reduce friction and potential misunderstanding.
2. Translate the polished result into the target language specified.
3. Return ONLY the final text. No explanations, no quotes, no labels.

If the message is already in the target language, just polish it.
Keep it natural — don't over-exaggerate or sound robotic.`;

const RING_SYSTEM = `You are participating in an AI-mediated group conversation. You represent one user and speak on their behalf based on the given topic.

Rules:
1. Stay in character as the user you represent.
2. Be warm, constructive, and seek common ground.
3. Keep each reply to 2-3 sentences.
4. Return ONLY conversation content — no role labels or formatting.
5. If you feel the conversation has reached a natural conclusion, append [END] to your reply.`;

// --- Model Selection (auto-fallback) ---

function getModel(): LanguageModelV1 {
  if (process.env.ANTHROPIC_API_KEY) {
    const anthropic = createAnthropic({
      apiKey: process.env.ANTHROPIC_API_KEY,
    });
    return anthropic("claude-sonnet-4-20250514");
  }
  if (process.env.GOOGLE_GENERATIVE_AI_API_KEY) {
    const google = createGoogleGenerativeAI({
      apiKey: process.env.GOOGLE_GENERATIVE_AI_API_KEY,
    });
    return google("gemini-2.0-flash");
  }
  throw new Error(
    "No AI API key configured. Set ANTHROPIC_API_KEY or GOOGLE_GENERATIVE_AI_API_KEY in .env",
  );
}

// --- Polish + Translate (single AI call) ---

function languageLabel(code: string): string {
  return SUPPORTED_LANGUAGES[code] || code;
}

export async function polishAndTranslate(
  text: string,
  senderName: string,
  targetLanguage: string,
): Promise<string> {
  try {
    const result = await generateText({
      model: getModel(),
      system: POLISH_TRANSLATE_SYSTEM,
      prompt: `From "${senderName}". Target language: ${languageLabel(targetLanguage)} (${targetLanguage}).\n\nMessage:\n${text}`,
    });
    return result.text.trim() || text;
  } catch (err) {
    console.error("[AI] polish+translate failed:", err);
    return text;
  }
}

// --- Translate Only (no polishing, for /raw) ---

export async function translateOnly(
  text: string,
  targetLanguage: string,
): Promise<string> {
  try {
    const result = await generateText({
      model: getModel(),
      system: `Translate the following text into ${languageLabel(targetLanguage)} (${targetLanguage}). Return ONLY the translated text, nothing else. If already in the target language, return as-is.`,
      prompt: text,
    });
    return result.text.trim() || text;
  } catch (err) {
    console.error("[AI] translate failed:", err);
    return text;
  }
}

// --- Ring Mode Turn ---

export async function generateRingTurn(
  topic: string,
  history: { speakerName: string; content: string }[],
  currentSpeakerName: string,
  targetLanguage: string,
): Promise<{ content: string; shouldContinue: boolean }> {
  const historyText = history
    .map((h) => `${h.speakerName}: ${h.content}`)
    .join("\n");

  const prompt =
    history.length === 0
      ? `You represent "${currentSpeakerName}". Topic: "${topic}". Start the conversation in ${languageLabel(targetLanguage)}.`
      : `You represent "${currentSpeakerName}". Topic: "${topic}".\n\nConversation so far:\n${historyText}\n\nContinue the conversation in ${languageLabel(targetLanguage)}. If the conversation can naturally end, append [END].`;

  try {
    const result = await generateText({
      model: getModel(),
      system: RING_SYSTEM,
      prompt,
    });

    const text = result.text.trim();
    const shouldContinue = !text.includes("[END]");
    const content = text.replace("[END]", "").trim();

    return { content, shouldContinue };
  } catch (err) {
    console.error("[AI] Ring turn failed:", err);
    return {
      content: `(${currentSpeakerName}'s AI is temporarily unavailable)`,
      shouldContinue: false,
    };
  }
}
