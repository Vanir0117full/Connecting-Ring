/**
 * AI module — polish + translate in a single call.
 * Supports: DashScope (Qwen), Doubao, Gemini, Claude, OpenAI.
 * Features: auto-fallback between providers, startup validation.
 */
import { generateText, type LanguageModelV1 } from "ai";
import { createAnthropic } from "@ai-sdk/anthropic";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";

import { SUPPORTED_LANGUAGES, type ProviderId, type PolishStyle, type UserSoul } from "./store.js";

// --- System Prompts ---

const POLISH_SYSTEM_BASE = `你是一个家庭/朋友间的沟通助手。你的任务是微调消息，让沟通更顺畅。

核心原则：
- 保留原文的语气和长度。短消息保持短，随意的保持随意。
- 绝对不要添加原文没有的称呼（如"亲爱的"、"宝贝"）。
- 不要把口语变成书面语。"早上吃啥" 就是随意问句，不需要变成"请问早上想吃什么呢？"
- 不要加语气词、感叹号或 emoji，除非原文有。
- 如果原文已经足够清晰自然，直接返回原文即可。

翻译规则：
- 翻译成指定的目标语言。
- 如果消息已经是目标语言，只需要润色。
- 返回且只返回最终文本。不要加解释、引号或标签。`;

const STYLE_INSTRUCTIONS: Record<PolishStyle, string> = {
  light: `润色强度：轻微
- 只修正明显的错别字和语法错误
- 几乎不改变原文的措辞和风格
- 如果没有错误，直接返回原文`,

  normal: `润色强度：适中
- 让表达更清晰自然，减少可能的误解
- 如果语气偏生硬，稍微软化一下
- 保持原文的长度和风格，不要过度修饰
- 举例："你到底干嘛呢" → "你在忙什么呢"
- 举例："早上吃啥" → "早上吃啥"（已经够自然，不改）
- 举例："随便吧" → "都行，你决定吧"（稍微温和一点）`,

  warm: `润色强度：温暖
- 让语气更温和友善，减少摩擦
- 可以适当加一些温暖的表达，但不要过度
- 不要加"亲爱的"这种称呼
- 举例："你到底干嘛呢" → "你在忙什么呀？"
- 举例："随便吧" → "都可以的，你来决定吧～"
- 举例："早上吃啥" → "早上想吃点什么？"`,
};

function getPolishSystem(style: PolishStyle = "normal", soul?: UserSoul): string {
  let system = POLISH_SYSTEM_BASE;

  if (soul) {
    system += `\n\n--- 发送者的个性画像 ---
这位用户的沟通特征如下，请让润色后的文字尽量符合他们的风格：
- 性格: ${soul.personality}
- 沟通风格: ${soul.communicationStyle}
- 价值观: ${soul.values}
- 底线: ${soul.boundaries}

重要：润色要像这个人自己在说话，而不是变成一个"标准温暖人设"。
如果这个人说话直接，润色后也应该直接。不要强加与他们风格不符的语气。`;
  }

  system += `\n\n${STYLE_INSTRUCTIONS[style]}`;
  return system;
}

function getRingSystem(speakerName: string, soul?: UserSoul): string {
  let system = `你在参与一场 AI 代理的群聊。你代表 ${speakerName}，以他们的身份发言。`;

  if (soul) {
    system += `\n\n${speakerName} 的个性画像：
- 性格: ${soul.personality}
- 沟通风格: ${soul.communicationStyle}
- 价值观: ${soul.values}
- 偏好: ${soul.preferences || "未设置"}

你要像 ${speakerName} 本人一样说话。用他们的语气、风格和习惯。`;
  }

  system += `\n\n规则：
1. 保持 ${speakerName} 的身份和风格。
2. 积极友善，寻找共同点。
3. 每次回复 2-3 句话。
4. 只返回对话内容，不要加角色标签或格式。
5. 如果对话可以自然结束，在回复末尾加 [END]。`;

  return system;
}

// --- Model Selection ---

function createDashScopeModel(): LanguageModelV1 | null {
  const apiKey = process.env.DASHSCOPE_API_KEY;
  if (!apiKey) return null;
  const provider = createOpenAICompatible({
    name: "dashscope",
    baseURL: process.env.DASHSCOPE_BASE_URL || "https://dashscope.aliyuncs.com/compatible-mode/v1",
    apiKey,
  });
  return provider(process.env.DASHSCOPE_MODEL || "qwen-plus");
}

function createDoubaoModel(): LanguageModelV1 | null {
  const apiKey = process.env.DOUBAO_API_KEY;
  const model = process.env.DOUBAO_MODEL;
  if (!apiKey || !model) return null;
  const provider = createOpenAICompatible({
    name: "doubao",
    baseURL: process.env.DOUBAO_BASE_URL || "https://ark.cn-beijing.volces.com/api/coding/v3",
    apiKey,
  });
  return provider(model);
}

function createGeminiModel(): LanguageModelV1 | null {
  const apiKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY;
  if (!apiKey) return null;
  const google = createGoogleGenerativeAI({ apiKey });
  return google("gemini-2.0-flash");
}

function createClaudeModel(): LanguageModelV1 | null {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) return null;
  const anthropic = createAnthropic({ apiKey });
  return anthropic("claude-sonnet-4-20250514");
}

const PROVIDER_IDS: ProviderId[] = ["dashscope", "doubao", "gemini", "claude", "openai"];

const MODEL_FACTORIES: Record<ProviderId, () => LanguageModelV1 | null> = {
  dashscope: createDashScopeModel,
  doubao: createDoubaoModel,
  gemini: createGeminiModel,
  claude: createClaudeModel,
  openai: () => null, // not configured yet
};

// Track providers that failed at runtime (invalid key, etc.)
const disabledProviders = new Set<ProviderId>();

/**
 * Get model for a specific provider, or fall back to first available.
 */
export function getModel(preferred?: ProviderId): LanguageModelV1 {
  // Try preferred provider first
  if (preferred && !disabledProviders.has(preferred)) {
    const model = MODEL_FACTORIES[preferred]?.();
    if (model) return model;
  }

  // Fall back to any available (skip disabled ones)
  for (const id of PROVIDER_IDS) {
    if (disabledProviders.has(id)) continue;
    const model = MODEL_FACTORIES[id]();
    if (model) return model;
  }

  throw new Error(
    "No AI API key configured. Set at least one in .env (DASHSCOPE_API_KEY, DOUBAO_API_KEY, etc.)",
  );
}

/**
 * Get all available provider IDs (configured + not disabled).
 */
function getAvailableProviders(preferred?: ProviderId): ProviderId[] {
  const result: ProviderId[] = [];

  // Preferred first
  if (preferred && !disabledProviders.has(preferred)) {
    const model = MODEL_FACTORIES[preferred]?.();
    if (model) result.push(preferred);
  }

  // Then others
  for (const id of PROVIDER_IDS) {
    if (id === preferred) continue;
    if (disabledProviders.has(id)) continue;
    const model = MODEL_FACTORIES[id]();
    if (model) result.push(id);
  }

  return result;
}

/**
 * Extract a short error message from an AI API error.
 */
function shortErrorMessage(err: unknown): string {
  if (err instanceof Error) {
    // Extract the core message, not the full stack
    const msg = err.message;
    if (msg.includes("Incorrect API key")) return "API key 无效";
    if (msg.includes("401")) return "认证失败 (401)";
    if (msg.includes("429")) return "请求太频繁 (429)";
    if (msg.includes("500")) return "服务器错误 (500)";
    if (msg.includes("timeout")) return "请求超时";
    if (msg.includes("ECONNREFUSED")) return "连接被拒绝";
    return msg.slice(0, 80);
  }
  return String(err).slice(0, 80);
}

// --- AI Call with Fallback ---

interface GenerateOptions {
  system: string;
  prompt: string;
  provider?: ProviderId;
}

/**
 * Call AI with automatic fallback between providers.
 * Tries preferred provider first, then falls back to others.
 * Throws PolishError if ALL providers fail.
 */
async function generateWithFallback(opts: GenerateOptions): Promise<string> {
  const providers = getAvailableProviders(opts.provider);

  if (providers.length === 0) {
    throw new PolishError("没有可用的 AI 服务。请检查 .env 配置。", "no_provider");
  }

  let lastError: unknown;

  for (const providerId of providers) {
    try {
      const model = MODEL_FACTORIES[providerId]()!;
      const result = await generateText({
        model,
        system: opts.system,
        prompt: opts.prompt,
      });
      return result.text.trim();
    } catch (err) {
      lastError = err;
      const errMsg = shortErrorMessage(err);
      console.error(`[AI] ${providerId} failed: ${errMsg}`);

      // If auth error, disable this provider for future calls
      const isAuthError =
        err instanceof Error &&
        (err.message.includes("401") ||
          err.message.includes("Incorrect API key") ||
          err.message.includes("invalid_api_key"));

      if (isAuthError) {
        disabledProviders.add(providerId);
        console.warn(`[AI] ⚠️ ${providerId} disabled due to auth error. Fix API key and restart.`);
      }

      // Try next provider
      if (providers.indexOf(providerId) < providers.length - 1) {
        const nextProvider = providers[providers.indexOf(providerId) + 1];
        console.log(`[AI] Falling back to ${nextProvider}...`);
      }
    }
  }

  // All providers failed
  throw new PolishError(
    `所有 AI 服务都失败了。最后错误: ${shortErrorMessage(lastError)}`,
    "all_failed",
  );
}

/**
 * Custom error class so callers can distinguish AI errors.
 */
export class PolishError extends Error {
  constructor(
    message: string,
    public readonly code: "no_provider" | "all_failed",
  ) {
    super(message);
    this.name = "PolishError";
  }
}

// --- Polish + Translate ---

function languageLabel(code: string): string {
  return SUPPORTED_LANGUAGES[code] || code;
}

export async function polishAndTranslate(
  text: string,
  senderName: string,
  targetLanguage: string,
  provider?: ProviderId,
  style?: PolishStyle,
  soul?: UserSoul,
): Promise<string> {
  const result = await generateWithFallback({
    system: getPolishSystem(style || "normal", soul),
    prompt: `发送者: ${senderName}\n目标语言: ${languageLabel(targetLanguage)} (${targetLanguage})\n\n原始消息:\n${text}`,
    provider,
  });
  return result || text;
}

// --- Translate Only ---

export async function translateOnly(
  text: string,
  targetLanguage: string,
  provider?: ProviderId,
): Promise<string> {
  const result = await generateWithFallback({
    system: `Translate the following text into ${languageLabel(targetLanguage)} (${targetLanguage}). Return ONLY the translated text, nothing else. If already in the target language, return as-is.`,
    prompt: text,
    provider,
  });
  return result || text;
}

// --- Ring Mode Turn ---

export async function generateRingTurn(
  topic: string,
  history: { speakerName: string; content: string }[],
  currentSpeakerName: string,
  targetLanguage: string,
  provider?: ProviderId,
  soul?: UserSoul,
): Promise<{ content: string; shouldContinue: boolean }> {
  const historyText = history
    .map((h) => `${h.speakerName}: ${h.content}`)
    .join("\n");

  const prompt =
    history.length === 0
      ? `你代表 "${currentSpeakerName}"。话题: "${topic}"。用 ${languageLabel(targetLanguage)} 开始对话。`
      : `你代表 "${currentSpeakerName}"。话题: "${topic}"。\n\n目前的对话:\n${historyText}\n\n用 ${languageLabel(targetLanguage)} 继续对话。如果对话可以自然结束，在末尾加 [END]。`;

  try {
    const result = await generateWithFallback({
      system: getRingSystem(currentSpeakerName, soul),
      prompt,
      provider,
    });

    const shouldContinue = !result.includes("[END]");
    const content = result.replace("[END]", "").trim();

    return { content, shouldContinue };
  } catch (err) {
    console.error("[AI] Ring turn failed:", err);
    return {
      content: `(${currentSpeakerName}'s AI is temporarily unavailable)`,
      shouldContinue: false,
    };
  }
}

// --- Startup Validation ---

/**
 * Validate all configured API keys on startup.
 * Returns a record of provider → valid/invalid status.
 */
export async function validateProviders(): Promise<Record<string, boolean>> {
  const results: Record<string, boolean> = {};

  for (const id of PROVIDER_IDS) {
    const model = MODEL_FACTORIES[id]();
    if (!model) {
      // Not configured — skip
      continue;
    }

    try {
      await generateText({
        model,
        system: "Reply with exactly: ok",
        prompt: "test",
        maxTokens: 5,
      });
      results[id] = true;
    } catch (err) {
      results[id] = false;
      disabledProviders.add(id);
      console.error(`[AI] ⚠️ ${id} validation failed: ${shortErrorMessage(err)}`);
    }
  }

  return results;
}
