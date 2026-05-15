import { getEnv } from "@/env";

/**
 * AmoCRM v1: POST a JSON payload to CRM_WEBHOOK_URL (your receiver / Zapier / n8n).
 * Native Amo OAuth + REST is not implemented here — extend with subdomain + token when needed.
 */
export async function amoWebhookPushLead(payload: {
  client_name: string;
  contact_name: string | null;
  channel: string;
  score: number | null;
  transcript: string;
  tag: "hot" | "warm";
}): Promise<void> {
  const env = getEnv();
  const res = await fetch(env.CRM_WEBHOOK_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      source: "omni-comm",
      crm_type: "amocrm",
      ...payload,
    }),
  });
  if (!res.ok) {
    const t = await res.text();
    throw new Error(`Amo webhook failed: ${res.status} ${t}`);
  }
}
