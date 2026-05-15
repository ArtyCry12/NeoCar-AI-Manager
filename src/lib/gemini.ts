import { GoogleGenerativeAI } from "@google/generative-ai";
import { getEnv } from "@/env";
import type { FaqConfig } from "@/lib/config-json";

export const AI_CANNOT_ANSWER = "__AI_CANNOT_ANSWER__";

const MODEL = "gemini-1.5-flash";

function faqToContext(faq: FaqConfig): string {
  return faq.faq_items
    .map((i) => `Q: ${i.question}\nA: ${i.answer}`)
    .join("\n\n");
}

export type ChatTurn = { role: "user" | "assistant"; content: string };

export async function generateAssistantReply(params: {
  history: ChatTurn[];
  latestUserText: string;
  faq: FaqConfig;
}): Promise<string> {
  const env = getEnv();
  const genAI = new GoogleGenerativeAI(env.GOOGLE_GEMINI_API_KEY);
  const model = genAI.getGenerativeModel({ model: MODEL });

  const languageHint =
    env.LANGUAGE === "auto"
      ? "Always respond in the same language as the user's latest message."
      : `Respond in language code: ${env.LANGUAGE}.`;

  const system = [
    `Agent name: ${env.AI_AGENT_NAME}`,
    languageHint,
    `If you truly cannot answer safely, reply with exactly one line: ${AI_CANNOT_ANSWER}`,
    "",
    env.AI_SYSTEM_PROMPT,
    "",
    "FAQ:",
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
    `User: ${params.latestUserText}`,
    "",
    "Assistant:",
  ].join("\n");

  const result = await model.generateContent(prompt);
  const text = result.response.text().trim();
  return text;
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
  const avg =
    (q.need_clarity + q.urgency + q.engagement) / 3;
  return Math.round(avg * 100) / 100;
}

export async function runQualification(params: {
  history: ChatTurn[];
  faq: FaqConfig;
}): Promise<QualificationResult> {
  const env = getEnv();
  const genAI = new GoogleGenerativeAI(env.GOOGLE_GEMINI_API_KEY);
  const model = genAI.getGenerativeModel({ model: MODEL });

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
  const jsonText = raw.replace(/^```(?:json)?/i, "").replace(/```$/i, "").trim();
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
