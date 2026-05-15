import { getEnv } from "@/env";

type BitrixResponse<T> = { result?: T; error?: string; error_description?: string };

async function bitrixCall<T>(
  method: string,
  payload: Record<string, unknown>,
): Promise<T> {
  const env = getEnv();
  const base = env.CRM_WEBHOOK_URL.replace(/\/$/, "");
  const url = `${base}/${method}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const json = (await res.json()) as BitrixResponse<T>;
  if (json.error) {
    throw new Error(`${json.error}: ${json.error_description ?? ""}`);
  }
  if (typeof json.result === "undefined") {
    throw new Error("Bitrix: empty result");
  }
  return json.result;
}

export async function bitrixPushLead(params: {
  contactName: string;
  phone?: string | null;
  channel: string;
  transcript: string;
  tag: "hot" | "warm";
  titleSuffix: string;
}): Promise<{ contactId: string; dealId: string }> {
  const env = getEnv();
  const fields: Record<string, unknown> = {
    NAME: params.contactName || env.CLIENT_NAME,
    COMMENTS: `Channel: ${params.channel}\nTag: ${params.tag}`,
  };
  if (params.phone) {
    fields.PHONE = [{ VALUE: params.phone, VALUE_TYPE: "WORK" }];
  }

  const contactId = await bitrixCall<string>("crm.contact.add", {
    fields,
  });

  const dealTitle = `[${params.tag.toUpperCase()}] ${params.titleSuffix}`.slice(
    0,
    255,
  );

  const dealId = await bitrixCall<string>("crm.deal.add", {
    fields: {
      TITLE: dealTitle,
      CONTACT_ID: contactId,
      OPENED: "Y",
      COMMENTS: params.transcript.slice(0, 5000),
    },
  });

  try {
    await bitrixCall("crm.timeline.comment.add", {
      fields: {
        ENTITY_ID: dealId,
        ENTITY_TYPE: "deal",
        COMMENT: params.transcript.slice(0, 10000),
      },
    });
  } catch (e) {
    console.error("Bitrix timeline comment failed", e);
  }

  return { contactId: String(contactId), dealId: String(dealId) };
}
