import { GoogleGenerativeAI } from "@google/generative-ai";
import { getEnv } from "@/env";
import type { FaqConfig } from "@/lib/config-json";
import type { ClientProfile, InterestStage } from "@/lib/session-types";
import { isInterestStage } from "@/lib/interest";

export const AI_CANNOT_ANSWER = "__AI_CANNOT_ANSWER__";

function getModelName(): string {
  return getEnv().GEMINI_MODEL;
}

function faqToContext(faq: FaqConfig): string {
  return faq.faq_items
    .map((i) => `Q: ${i.question}\nA: ${i.answer}`)
    .join("\n\n");
}

export type ChatTurn = { role: "user" | "assistant"; content: string };

function getModel() {
  const env = getEnv();
  const genAI = new GoogleGenerativeAI(env.GOOGLE_GEMINI_API_KEY);
  return genAI.getGenerativeModel({ model: getModelName() });
}

export async function generateAssistantReply(params: {
  history: ChatTurn[];
  latestUserText: string;
  faq: FaqConfig;
  uiLanguage?: string;
  clientProfile?: ClientProfile;
}): Promise<string> {
  const env = getEnv();
  const model = getModel();

  const languageHint =
    env.LANGUAGE === "auto"
      ? params.uiLanguage
        ? `Prefer UI language: ${params.uiLanguage}. Also match the user's latest message language.`
        : "Always respond in the same language as the user's latest message."
      : `Respond in language code: ${env.LANGUAGE}.`;

  const memoryBlock = params.clientProfile
    ? [
        "Client memory (use naturally, do not repeat verbatim):",
        JSON.stringify(params.clientProfile),
      ].join("\n")
    : "";

  const system = [
    `Agent name: ${env.AI_AGENT_NAME}`,
    languageHint,
    `If you truly cannot answer safely, reply with exactly one line: ${AI_CANNOT_ANSWER}`,
    memoryBlock,
    "",
    env.AI_SYSTEM_PROMPT,
    "",
    "FAQ:",
    faqToContext(params.faq),
  ]
    .filter(Boolean)
    .join("\n");

  const historyContent = params.history
    .map((h) => `${h.role === "user" ? "User" : "Assistant"}: ${h.content}`)
    .join("\n");

  const prompt = [
    system,
    "",
    "Conversation:",
    historyContent,
    "",
    `User: ${params.latestUserText}`,
    "",
    "Assistant:",
  ].join("\n");

  const result = await model.generateContent(prompt);
  return result.response.text().trim();
}

export type QualificationResult = {
  name: string | null;
  need: string | null;
  budget_signal: string | null;
  timeline: string | null;
  contact_method: string | null;
  need_clarity: number;
  urgency: number;
  engagement: number;
};

export function scoreFromQualification(q: QualificationResult): number {
  const avg = (q.need_clarity + q.urgency + q.engagement) / 3;
  return Math.round(avg * 100) / 100;
}

export async function runQualification(params: {
  history: ChatTurn[];
  faq: FaqConfig;
}): Promise<QualificationResult> {
  const model = getModel();

  const system = [
    "You extract structured lead data. Reply with JSON ONLY, no markdown.",
    "Schema:",
    JSON.stringify({
      name: "string|null",
      need: "string|null",
      budget_signal: "string|null",
      timeline: "string|null",
      contact_method: "string|null",
      need_clarity: "1-10 integer",
      urgency: "1-10 integer",
      engagement: "1-10 integer",
    }),
    "",
    "Context FAQ (for grounding):",
    faqToContext(params.faq),
  ].join("\n");

  const historyContent = params.history
    .map((h) => `${h.role === "user" ? "User" : "Assistant"}: ${h.content}`)
    .join("\n");

  const prompt = [
    system,
    "",
    "Conversation:",
    historyContent,
    "",
    "Return JSON now:",
  ].join("\n");

  const result = await model.generateContent(prompt);
  const raw = result.response.text().trim();
  const jsonText = raw
    .replace(/^```(?:json)?/i, "")
    .replace(/```$/i, "")
    .trim();
  const parsed = JSON.parse(jsonText) as QualificationResult;
  const clamp = (n: number) => Math.min(10, Math.max(1, Math.round(n)));
  return {
    name: parsed.name ?? null,
    need: parsed.need ?? null,
    budget_signal: parsed.budget_signal ?? null,
    timeline: parsed.timeline ?? null,
    contact_method: parsed.contact_method ?? null,
    need_clarity: clamp(Number(parsed.need_clarity)),
    urgency: clamp(Number(parsed.urgency)),
    engagement: clamp(Number(parsed.engagement)),
  };
}

export type ClientInsight = {
  goals: string[];
  interest_stage: InterestStage;
  summary_line: string;
  equipment?: string | null;
  brand?: string | null;
  urgency?: string | null;
};

export async function extractClientInsight(params: {
  history: ChatTurn[];
  latestUserText: string;
  faq: FaqConfig;
}): Promise<ClientInsight | null> {
  try {
    const model = getModel();
    const system = [
      "Extract client intent. Reply JSON ONLY.",
      JSON.stringify({
        goals: ["string"],
        interest_stage:
          "cold|curious|warm|hot|ready_to_buy",
        summary_line: "one line goal in user's language",
        equipment: "string|null",
        brand: "string|null",
        urgency: "string|null",
      }),
      "",
      faqToContext(params.faq),
    ].join("\n");

    const historyContent = params.history
      .map((h) => `${h.role}: ${h.content}`)
      .join("\n");

    const prompt = [
      system,
      "",
      historyContent,
      `User: ${params.latestUserText}`,
      "",
      "JSON:",
    ].join("\n");

    const result = await model.generateContent(prompt);
    const raw = result.response.text().trim();
    const jsonText = raw
      .replace(/^```(?:json)?/i, "")
      .replace(/```$/i, "")
      .trim();
    const parsed = JSON.parse(jsonText) as ClientInsight;
    const stage = isInterestStage(parsed.interest_stage)
      ? parsed.interest_stage
      : "cold";
    return {
      goals: Array.isArray(parsed.goals) ? parsed.goals.filter(Boolean) : [],
      interest_stage: stage,
      summary_line: parsed.summary_line ?? "",
      equipment: parsed.equipment ?? null,
      brand: parsed.brand ?? null,
      urgency: parsed.urgency ?? null,
    };
  } catch (e) {
    console.error("extractClientInsight failed", e);
    return null;
  }
}
