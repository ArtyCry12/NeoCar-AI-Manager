import type { EscalationConfig } from "@/lib/config-json";

const MANAGER_LITERALS = ["менеджер", "звоните", "manager", "managerul"];

export type EscalationReason =
  | "score"
  | "keyword"
  | "manager_request"
  | "after_hours";

export function detectKeywordEscalation(
  text: string,
  cfg: EscalationConfig,
): boolean {
  const lower = text.toLowerCase();
  const buckets = cfg.escalation_triggers;
  for (const phrases of Object.values(buckets)) {
    for (const phrase of phrases) {
      if (lower.includes(phrase.toLowerCase())) return true;
    }
  }
  return false;
}

export function detectManagerLiteral(text: string): boolean {
  const lower = text.toLowerCase();
  return MANAGER_LITERALS.some((w) => lower.includes(w));
}

/** Business HOT LEAD triggers only — never ai_failures. */
export function shouldEscalate(params: {
  text: string;
  leadScore: number | null;
  afterHours: boolean;
  escalationCfg: EscalationConfig;
}): { escalate: boolean; reasons: EscalationReason[] } {
  const reasons: EscalationReason[] = [];
  const score = params.leadScore ?? 0;
  if (score >= 7) reasons.push("score");
  if (detectKeywordEscalation(params.text, params.escalationCfg))
    reasons.push("keyword");
  if (detectManagerLiteral(params.text)) reasons.push("manager_request");
  if (params.afterHours) reasons.push("after_hours");
  return { escalate: reasons.length > 0, reasons };
}

export function shouldTechAlert(consecutiveAiFailures: number): boolean {
  return consecutiveAiFailures >= 2;
}

export function formatEscalationReasons(reasons: EscalationReason[]): string {
  return reasons.join(",");
}
