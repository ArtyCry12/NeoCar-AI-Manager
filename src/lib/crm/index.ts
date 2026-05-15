import { getEnv } from "@/env";
import { amoWebhookPushLead } from "@/lib/crm/amocrm";
import { bitrixPushLead } from "@/lib/crm/bitrix";

export async function pushLeadToCrm(params: {
  contactName: string;
  phone?: string | null;
  channel: string;
  transcript: string;
  score: number | null;
}): Promise<{ contactId?: string; dealId?: string }> {
  const env = getEnv();
  const tag: "hot" | "warm" =
    params.score !== null && params.score >= 7 ? "hot" : "warm";
  const titleSuffix = `${env.CLIENT_NAME} | ${params.contactName || "Lead"}`;

  if (env.CRM_TYPE === "bitrix24") {
    const ids = await bitrixPushLead({
      contactName: params.contactName || env.CLIENT_NAME,
      phone: params.phone,
      channel: params.channel,
      transcript: params.transcript,
      tag,
      titleSuffix,
    });
    return ids;
  }

  await amoWebhookPushLead({
    client_name: env.CLIENT_NAME,
    contact_name: params.contactName,
    channel: params.channel,
    score: params.score,
    transcript: params.transcript,
    tag,
  });
  return {};
}
