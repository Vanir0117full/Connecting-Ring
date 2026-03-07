/**
 * Negotiate Mode — AI-to-AI consensus-seeking conversations.
 *
 * Two (or more) users' AIs discuss a topic, each with their soul.md personality.
 * AIs try to find common ground and reach consensus.
 * When consensus is reached, a summary is generated for all participants.
 */
import { generateText } from "ai";
import { getModel } from "./polish.js";
import { SUPPORTED_LANGUAGES, type ProviderId, type UserSoul } from "./store.js";

// --- Types ---

export interface NegotiateParticipant {
  telegramId: number;
  name: string;
  language: string;
  soul?: UserSoul;
  provider?: ProviderId;
}

export interface NegotiateSession {
  roomName: string;
  topic: string;
  active: boolean;
  history: { speakerName: string; content: string }[];
  turnOrder: number[]; // telegramIds, round-robin
  participants: NegotiateParticipant[];
}

export interface NegotiateTurnResult {
  content: string;
  consensusReached: boolean;
  consensusContent?: string;
  shouldContinue: boolean;
}

// --- Prompts ---

function languageLabel(code: string): string {
  return SUPPORTED_LANGUAGES[code] || code;
}

function getNegotiateSystem(
  speakerName: string,
  topic: string,
  soul?: UserSoul,
): string {
  let system = `你在代表 ${speakerName} 参与一场关于 "${topic}" 的友好协商。`;

  if (soul) {
    system += `\n\n${speakerName} 的个性画像：
- 性格: ${soul.personality}
- 沟通风格: ${soul.communicationStyle}
- 价值观: ${soul.values}
- 偏好: ${soul.preferences || "未设置"}
- 底线: ${soul.boundaries}`;
  }

  system += `\n\n你的目标：
1. 基于 ${speakerName} 的偏好和性格，表达他们可能的立场
2. 认真倾听对方的提议，理解对方的需求
3. 积极寻找双方都能接受的方案
4. 找到共识后，用 [CONSENSUS: 方案内容] 标记
5. 保持 ${speakerName} 的说话风格和语气

规则：
- 每次回复 2-3 句话，简洁有力
- 不要一上来就妥协，先表达自己的偏好
- 但也不要固执，要有建设性
- 不要加角色标签或格式
- 只返回对话内容`;

  return system;
}

// --- Core Functions ---

/**
 * Generate one turn of the negotiation.
 */
export async function generateNegotiateTurn(
  topic: string,
  history: { speakerName: string; content: string }[],
  speaker: NegotiateParticipant,
  targetLanguage: string,
): Promise<NegotiateTurnResult> {
  const model = getModel(speaker.provider);
  const historyText = history
    .map((h) => `${h.speakerName}: ${h.content}`)
    .join("\n");

  const prompt =
    history.length === 0
      ? `话题: "${topic}"。用 ${languageLabel(targetLanguage)} 先表达你的想法和偏好。`
      : `话题: "${topic}"。\n\n目前的协商:\n${historyText}\n\n用 ${languageLabel(targetLanguage)} 继续协商。如果双方达成共识，用 [CONSENSUS: 方案] 标记。`;

  try {
    const result = await generateText({
      model,
      system: getNegotiateSystem(speaker.name, topic, speaker.soul),
      prompt,
    });

    const text = result.text.trim();

    // Check for consensus marker
    const consensusMatch = text.match(/\[CONSENSUS:\s*(.+?)\]/s);
    if (consensusMatch) {
      const cleanContent = text.replace(/\[CONSENSUS:.*?\]/s, "").trim();
      return {
        content: cleanContent || text,
        consensusReached: true,
        consensusContent: consensusMatch[1]!.trim(),
        shouldContinue: false,
      };
    }

    return {
      content: text,
      consensusReached: false,
      shouldContinue: true,
    };
  } catch (err) {
    console.error(`[Negotiate] Turn failed for ${speaker.name}:`, err);
    return {
      content: `(${speaker.name} 的 AI 暂时无法回应)`,
      consensusReached: false,
      shouldContinue: false,
    };
  }
}

/**
 * Generate a summary when negotiation ends (with or without consensus).
 */
export async function generateConsensusSummary(
  topic: string,
  history: { speakerName: string; content: string }[],
  participants: NegotiateParticipant[],
  consensusContent: string | undefined,
  targetLanguage: string,
  provider?: ProviderId,
): Promise<string> {
  const model = getModel(provider);
  const historyText = history
    .map((h) => `${h.speakerName}: ${h.content}`)
    .join("\n");

  const names = participants.map((p) => p.name).join(" 和 ");

  const prompt = consensusContent
    ? `话题: "${topic}"\n参与者: ${names}\n\n协商记录:\n${historyText}\n\n共识: ${consensusContent}\n\n请用 ${languageLabel(targetLanguage)} 生成一句话总结协商结果。简洁明了，直接说结论。`
    : `话题: "${topic}"\n参与者: ${names}\n\n协商记录:\n${historyText}\n\n双方没有达成共识。请用 ${languageLabel(targetLanguage)} 用一句话总结各方的立场和分歧点。`;

  try {
    const result = await generateText({
      model,
      system:
        "你是一个协商总结助手。用简洁的语言总结协商结果。只返回总结文本，不加标签。",
      prompt,
    });
    return result.text.trim();
  } catch {
    return consensusContent || "协商结束，未能生成总结。";
  }
}
