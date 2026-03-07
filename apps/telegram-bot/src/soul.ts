/**
 * Soul Interview System — guide users through creating their AI personality.
 *
 * Flow: 5-step interview → AI generates structured UserSoul → user confirms → save.
 * State managed via in-memory Map (same pattern as ringSession in index.ts).
 */
import { generateText } from "ai";
import { getModel } from "./polish.js";
import { type UserSoul, type ProviderId, SUPPORTED_LANGUAGES } from "./store.js";

// --- Interview State ---

type InterviewStep =
  | "personality"
  | "values"
  | "communication"
  | "boundaries"
  | "preferences"
  | "confirm";

const STEP_ORDER: InterviewStep[] = [
  "personality",
  "values",
  "communication",
  "boundaries",
  "preferences",
  "confirm",
];

const INTERVIEW_QUESTIONS: Record<Exclude<InterviewStep, "confirm">, string> = {
  personality:
    "1/5 你的朋友/家人会怎么形容你的性格？\n（例：直爽、温柔、爱操心、理性、话少但很靠谱...）",
  values:
    "2/5 你最看重什么？沟通中最在意什么？\n（例：效率、真诚、不伤害感情、尊重...）",
  communication:
    "3/5 你平时和家人/朋友说话的风格是什么样的？\n（例：简短直接、喜欢开玩笑、经常用语气词、很少废话...）",
  boundaries:
    "4/5 有什么是你的 AI 绝对不应该替你说的？\n（例：不要加太多客套话、不要太甜腻、不要说违心的话...）",
  preferences:
    "5/5（可选）说说你的偏好，方便 AI 在讨论/协商中代表你\n（例：喜欢日料和火锅，周末爱宅家，预算敏感，不爱逛街...）\n\n发送 /skip 跳过这步",
};

interface SoulInterview {
  userId: number;
  step: InterviewStep;
  answers: Partial<Record<InterviewStep, string>>;
  startedAt: number;
}

const activeInterviews = new Map<number, SoulInterview>();

// --- Interview Lifecycle ---

export function startInterview(userId: number): string {
  const interview: SoulInterview = {
    userId,
    step: "personality",
    answers: {},
    startedAt: Date.now(),
  };
  activeInterviews.set(userId, interview);
  return (
    "🧠 开始创建你的 AI 个性画像！\n\n" +
    "我会问你 5 个问题，帮你的 AI 了解你是什么样的人。\n" +
    "之后 AI 润色消息和参与协商时，会像你本人一样说话。\n\n" +
    "随时发送 /cancel 取消。\n\n" +
    "——————————————\n\n" +
    INTERVIEW_QUESTIONS.personality
  );
}

export function isInInterview(userId: number): boolean {
  return activeInterviews.has(userId);
}

export function cancelInterview(userId: number): boolean {
  return activeInterviews.delete(userId);
}

export interface InterviewResult {
  done: boolean;
  nextQuestion?: string;
  generatedSoul?: UserSoul;
  soulPreview?: string;
}

export async function handleInterviewAnswer(
  userId: number,
  text: string,
  provider?: ProviderId,
): Promise<InterviewResult> {
  const interview = activeInterviews.get(userId);
  if (!interview) {
    return { done: true };
  }

  // Handle /skip for preferences step
  if (text.toLowerCase() === "/skip" && interview.step === "preferences") {
    interview.answers.preferences = "";
  } else if (interview.step !== "confirm") {
    // Save the answer
    interview.answers[interview.step] = text;
  }

  // Handle confirmation step
  if (interview.step === "confirm") {
    if (text === "是" || text.toLowerCase() === "yes" || text === "确认") {
      // User confirmed — generate and return
      const soul = await generateSoulFromAnswers(
        interview.answers as Record<string, string>,
        provider,
      );
      activeInterviews.delete(userId);
      return { done: true, generatedSoul: soul };
    } else if (text === "重来" || text.toLowerCase() === "redo") {
      // Restart interview
      interview.step = "personality";
      interview.answers = {};
      return {
        done: false,
        nextQuestion:
          "好的，重新开始！\n\n" + INTERVIEW_QUESTIONS.personality,
      };
    } else {
      return {
        done: false,
        nextQuestion: '回复 "是" 确认保存，或 "重来" 重新开始。',
      };
    }
  }

  // Move to next step
  const currentIdx = STEP_ORDER.indexOf(interview.step);
  const nextStep = STEP_ORDER[currentIdx + 1]!;
  interview.step = nextStep;

  // If next is confirm, generate preview
  if (nextStep === "confirm") {
    try {
      const soul = await generateSoulFromAnswers(
        interview.answers as Record<string, string>,
        provider,
      );
      const preview = formatSoulPreview(soul);
      return {
        done: false,
        generatedSoul: soul,
        soulPreview: preview,
        nextQuestion:
          preview + '\n\n回复 "是" 确认保存，"重来" 重新开始。',
      };
    } catch (err) {
      console.error("[Soul] Generation failed:", err);
      activeInterviews.delete(userId);
      return {
        done: true,
        nextQuestion: "⚠️ AI 生成失败，请稍后重试。",
      };
    }
  }

  // Regular next question
  return {
    done: false,
    nextQuestion: INTERVIEW_QUESTIONS[nextStep as Exclude<InterviewStep, "confirm">],
  };
}

// --- Soul Generation (AI-powered) ---

async function generateSoulFromAnswers(
  answers: Record<string, string>,
  provider?: ProviderId,
): Promise<UserSoul> {
  const model = getModel(provider);

  const result = await generateText({
    model,
    system: `你是一个个性分析师。根据用户的回答，生成结构化的用户画像 JSON。
每个字段用简洁的中文描述（1-2句话）。不要修改用户原意，只做结构化整理。
如果某个字段用户没有明确回答，根据其他回答合理推断，但保持保守。

返回格式（纯 JSON，不加 markdown 代码块）：
{"personality":"...","values":"...","communicationStyle":"...","boundaries":"...","preferences":"..."}`,
    prompt: `用户的回答：
- 性格描述：${answers.personality || "未回答"}
- 价值观：${answers.values || "未回答"}
- 沟通风格：${answers.communication || "未回答"}
- AI 底线：${answers.boundaries || "未回答"}
- 个人偏好：${answers.preferences || "未设置"}

请生成结构化画像 JSON：`,
  });

  try {
    // Extract JSON from response (handle possible markdown wrapping)
    let jsonStr = result.text.trim();
    const jsonMatch = jsonStr.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      jsonStr = jsonMatch[0];
    }
    const parsed = JSON.parse(jsonStr);

    return {
      personality: parsed.personality || answers.personality || "",
      values: parsed.values || answers.values || "",
      communicationStyle: parsed.communicationStyle || answers.communication || "",
      boundaries: parsed.boundaries || answers.boundaries || "",
      preferences: parsed.preferences || answers.preferences || undefined,
      createdAt: Date.now(),
      version: 1,
    };
  } catch {
    // Fallback: use raw answers if AI JSON parsing fails
    console.warn("[Soul] JSON parse failed, using raw answers");
    return {
      personality: answers.personality || "",
      values: answers.values || "",
      communicationStyle: answers.communication || "",
      boundaries: answers.boundaries || "",
      preferences: answers.preferences || undefined,
      createdAt: Date.now(),
      version: 1,
    };
  }
}

// --- Display ---

function formatSoulPreview(soul: UserSoul): string {
  const lines = [
    "🧠 你的 AI 个性画像：",
    "",
    `性格：${soul.personality}`,
    `价值观：${soul.values}`,
    `沟通风格：${soul.communicationStyle}`,
    `底线：${soul.boundaries}`,
  ];
  if (soul.preferences) {
    lines.push(`偏好：${soul.preferences}`);
  }
  return lines.join("\n");
}

export function formatSoulDisplay(soul: UserSoul): string {
  return formatSoulPreview(soul);
}

// --- Soul Spec 0.4 Export ---

export function soulToMarkdown(soul: UserSoul, userName: string): string {
  const lines = [
    "# SOUL.md",
    "",
    `spec_version: "0.4"`,
    `name: "${userName}"`,
    "",
    "## Personality",
    soul.personality,
    "",
    "## Values",
    soul.values,
    "",
    "## Communication Style",
    soul.communicationStyle,
    "",
    "## Boundaries",
    soul.boundaries,
  ];

  if (soul.preferences) {
    lines.push("", "## Preferences", soul.preferences);
  }

  lines.push(
    "",
    "---",
    `Generated by Connecting Ring at ${new Date(soul.createdAt).toISOString()}`,
    `Version: ${soul.version}`,
  );

  return lines.join("\n");
}
