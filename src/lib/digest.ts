import { getInterestAsset } from "@/lib/interest";
import type { InterestStage } from "@/lib/session-types";

export type DigestRow = {
  contact_name: string | null;
  username: string | null;
  telegram_username: string | null;
  lead_score: number | null;
  interest_stage: string | null;
  client_profile: unknown;
};

export function formatDigestLines(rows: DigestRow[]): string[] {
  return rows.map((r) => {
    const stage = (r.interest_stage ?? "cold") as InterestStage;
    const label = getInterestAsset(stage).label;
    const goal = (r.client_profile as { last_goal?: string })?.last_goal ?? "—";
    const handle = r.telegram_username ?? r.username;
    const name = handle ? `@${handle}` : (r.contact_name ?? "unknown");
    return `• ${name} | ${label} | score ${r.lead_score ?? "—"} | ${goal}`;
  });
}

export function formatDigestMessage(rows: DigestRow[]): string {
  if (!rows.length) {
    return "Daily digest: no activity today.";
  }
  return `📋 Daily digest (${rows.length})\n\n${formatDigestLines(rows).join("\n")}`;
}
