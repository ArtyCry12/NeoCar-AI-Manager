import { getEnv } from "@/env";
import { getInterestAsset, interestPhotoUrl } from "@/lib/interest";
import {
  displayName,
  getSupabase,
  updateSession,
} from "@/lib/session-repo";
import type { InterestStage, SessionRow } from "@/lib/session-types";
import {
  chatLinkForManager,
  getBotUsername,
  sendTelegramMessage,
  sendTelegramPhoto,
} from "@/lib/telegram";

const NOTIFY_COOLDOWN_MS = 15 * 60 * 1000;
const TECH_ALERT_COOLDOWN_MS = 4 * 60 * 60 * 1000;

function managerChatId(): number {
  return Number(getEnv().MANAGER_TELEGRAM_ID);
}

export async function notifyHotLead(params: {
  session: SessionRow;
  score: number | null;
  goal: string | null;
  reasons: string;
}): Promise<void> {
  const botUser = await getBotUsername();
  const link = chatLinkForManager(
    botUser,
    params.session.telegram_chat_id,
  );
  const text = [
    "🔥 HOT LEAD",
    `Score: ${params.score ?? "n/a"}`,
    `Name: ${displayName(params.session)}`,
    `Цель: ${params.goal ?? "n/a"}`,
    `Reasons: ${params.reasons}`,
    `Chat: ${link}`,
  ].join("\n");
  await sendTelegramMessage(managerChatId(), text);
}

export async function notifyTechAlert(params: {
  session: SessionRow;
  failures: number;
}): Promise<void> {
  const last = params.session.last_tech_alert_at
    ? new Date(params.session.last_tech_alert_at).getTime()
    : 0;
  if (Date.now() - last < TECH_ALERT_COOLDOWN_MS) return;

  const botUser = await getBotUsername();
  const link = chatLinkForManager(
    botUser,
    params.session.telegram_chat_id,
  );
  const text = [
    "⚙️ TECH_ALERT",
    `AI failures: ${params.failures}`,
    `Client: ${displayName(params.session)}`,
    `Chat: ${link}`,
  ].join("\n");
  await sendTelegramMessage(managerChatId(), text, {
    disable_notification: true,
  });
  await updateSession(params.session.id, {
    last_tech_alert_at: new Date().toISOString(),
  });
}

export async function notifyInterestStage(params: {
  session: SessionRow;
  stage: InterestStage;
  goal: string | null;
  score: number | null;
  forceLoud?: boolean;
}): Promise<void> {
  const asset = getInterestAsset(params.stage);
  const loud = params.forceLoud || !asset.silent;
  const last = params.session.last_admin_notify_at
    ? new Date(params.session.last_admin_notify_at).getTime()
    : 0;
  if (!loud && Date.now() - last < NOTIFY_COOLDOWN_MS) return;

  const botUser = await getBotUsername();
  const link = chatLinkForManager(
    botUser,
    params.session.telegram_chat_id,
  );
  const caption = [
    `📊 ${asset.label}`,
    `Name: ${displayName(params.session)}`,
    `Цель: ${params.goal ?? "—"}`,
    `Score: ${params.score ?? "n/a"}`,
    `Chat: ${link}`,
  ].join("\n");

  const photoUrl = interestPhotoUrl(params.stage);

  try {
    await sendTelegramPhoto(managerChatId(), photoUrl, {
      caption,
      disable_notification: !loud,
    });
  } catch (e) {
    console.error("sendPhoto failed, fallback to text", e);
    await sendTelegramMessage(managerChatId(), caption, {
      disable_notification: !loud,
    });
  }

  await updateSession(params.session.id, {
    last_admin_notify_at: new Date().toISOString(),
  });

  const supabase = getSupabase();
  await supabase.from("admin_notifications").insert({
    session_id: params.session.id,
    kind: "interest_stage",
    interest_stage: params.stage,
    payload: { goal: params.goal, score: params.score },
  });
}
