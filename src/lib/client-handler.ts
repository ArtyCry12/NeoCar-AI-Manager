import { getEnv } from "@/env";
import { parseEscalationJson, parseFaqJson } from "@/lib/config-json";
import {
  formatEscalationReasons,
  shouldEscalate,
  shouldTechAlert,
} from "@/lib/escalation";
import { pushLeadToCrm } from "@/lib/crm/index";
import {
  AI_CANNOT_ANSWER,
  extractClientInsight,
  generateAssistantReply,
  runQualification,
  scoreFromQualification,
  type ChatTurn,
} from "@/lib/gemini";
import {
  notifyHotLead,
  notifyInterestStage,
  notifyTechAlert,
} from "@/lib/admin-notify";
import { t } from "@/lib/copy";
import { shouldNotifyStageChange } from "@/lib/interest";
import {
  handleStartCommand,
  sendContact,
  sendHelp,
  sendLanguagePicker,
  sendRepeatStart,
} from "@/lib/onboarding";
import {
  getSupabase,
  incrementUserMessageCount,
  insertMessage,
  loadHistory,
  loadSession,
  mergeClientProfile,
  normalizeInterestStage,
  normalizeUiLanguage,
  transcriptFromHistory,
  updateSession,
  upsertSession,
} from "@/lib/session-repo";
import type { SessionRow, UiLanguage } from "@/lib/session-types";
import { extractCommand, sendTelegramMessage } from "@/lib/telegram";
import type { TelegramMessage } from "@/lib/telegram-types";
import {
  isWithinWorkingHours,
  nextWorkingHoursOpen,
} from "@/lib/working-hours";

async function getOpenEscalation(sessionId: string) {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from("escalations")
    .select("id")
    .eq("session_id", sessionId)
    .is("manager_last_reply_at", null)
    .order("escalated_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data as { id: string } | null;
}

async function ensureEscalation(params: {
  session: SessionRow;
  score: number | null;
  reason: string;
}): Promise<boolean> {
  const existing = await getOpenEscalation(params.session.id);
  if (existing) return false;
  const supabase = getSupabase();
  const { error } = await supabase.from("escalations").insert({
    session_id: params.session.id,
    score_at_escalation: params.score,
    reason: params.reason,
  });
  if (error) throw error;
  return true;
}

async function maybePushCrm(params: {
  session: SessionRow;
  history: ChatTurn[];
  score: number | null;
}): Promise<SessionRow> {
  if (params.session.crm_deal_id || params.session.crm_pushed_at) {
    return params.session;
  }
  const q = params.session.qualification as {
    contact_method?: string | null;
    name?: string | null;
  } | null;
  const phone =
    typeof q?.contact_method === "string" && q.contact_method.match(/\+?\d/)
      ? q.contact_method
      : null;
  const contactName =
    (q?.name as string | undefined) ||
    params.session.contact_name ||
    "Telegram lead";
  const ids = await pushLeadToCrm({
    contactName,
    phone,
    channel: "telegram",
    transcript: transcriptFromHistory(params.history),
    score: params.score,
  });
  return updateSession(params.session.id, {
    crm_deal_id: ids.dealId ?? params.session.crm_deal_id,
    crm_contact_id: ids.contactId ?? params.session.crm_contact_id,
    crm_pushed_at: new Date().toISOString(),
  });
}

function sessionLang(session: SessionRow): UiLanguage {
  return normalizeUiLanguage(session.ui_language ?? "ru");
}

function goalFromSession(session: SessionRow): string | null {
  const profile = session.client_profile ?? {};
  if (profile.last_goal) return profile.last_goal;
  const goals = session.detected_goals ?? [];
  if (goals.length) return goals[goals.length - 1] ?? null;
  const q = session.qualification as { need?: string } | null;
  return q?.need ?? null;
}

function shouldPauseForReasons(
  reasons: ReturnType<typeof shouldEscalate>["reasons"],
): boolean {
  return reasons.some(
    (r) => r === "score" || r === "keyword" || r === "manager_request",
  );
}

async function runBusinessEscalation(params: {
  session: SessionRow;
  text: string;
  history: ChatTurn[];
  afterHours: boolean;
  escalationCfg: ReturnType<typeof parseEscalationJson>;
  scoreJustUpdated?: boolean;
}): Promise<SessionRow> {
  let session = params.session;
  const { escalate, reasons } = shouldEscalate({
    text: params.text,
    leadScore: session.lead_score,
    afterHours: params.afterHours,
    escalationCfg: params.escalationCfg,
  });

  if (!escalate) return session;

  const hotReasons = reasons.filter((r) => r !== "after_hours");
  const reasonStr = formatEscalationReasons(reasons);
  const created = await ensureEscalation({
    session,
    score: session.lead_score,
    reason: reasonStr,
  });

  if (shouldPauseForReasons(reasons)) {
    session = await updateSession(session.id, { ai_paused: true });
  }

  const shouldNotifyHot =
    hotReasons.length > 0 &&
    (created || (params.scoreJustUpdated && hotReasons.includes("score")));

  if (shouldNotifyHot) {
    await notifyHotLead({
      session,
      score: session.lead_score,
      goal: goalFromSession(session),
      reasons: formatEscalationReasons(hotReasons),
    });
    try {
      if (!session.crm_deal_id && !session.crm_pushed_at) {
        session = await maybePushCrm({
          session,
          history: params.history,
          score: session.lead_score,
        });
      }
    } catch (e) {
      console.error("CRM push (escalation) failed", e);
    }
  }

  return session;
}

async function applyClientInsight(params: {
  session: SessionRow;
  history: ChatTurn[];
  text: string;
  faq: ReturnType<typeof parseFaqJson>;
}): Promise<SessionRow> {
  const insight = await extractClientInsight({
    history: params.history,
    latestUserText: params.text,
    faq: params.faq,
  });
  if (!insight) return params.session;

  const prevStage = normalizeInterestStage(
    params.session.interest_stage ?? "cold",
  );
  const nextStage = insight.interest_stage;
  const profile = mergeClientProfile(params.session.client_profile ?? {}, {
    equipment: insight.equipment,
    brand: insight.brand,
    urgency: insight.urgency,
    last_goal: insight.summary_line || insight.goals[0] || null,
    summary: insight.summary_line,
  });

  const session = await updateSession(params.session.id, {
    interest_stage: nextStage,
    client_profile: profile,
    detected_goals: insight.goals,
  });

  const goal = insight.summary_line || insight.goals[0] || null;
  if (
    shouldNotifyStageChange(prevStage, nextStage) ||
    nextStage === "hot" ||
    nextStage === "ready_to_buy"
  ) {
    await notifyInterestStage({
      session,
      stage: nextStage,
      goal,
      score: session.lead_score,
      forceLoud: nextStage === "hot" || nextStage === "ready_to_buy",
    });
  }

  return session;
}

export async function handleClientUserText(msg: TelegramMessage): Promise<void> {
  const env = getEnv();
  const supabase = getSupabase();
  const text = msg.text?.trim() ?? "";
  if (!text) return;

  const faq = parseFaqJson(env.FAQ_TEXT);
  const escalationCfg = parseEscalationJson(env.ESCALATION_KEYWORDS);

  let session = await upsertSession(msg);

  if (!session.onboarding_done) {
    await handleStartCommand(session, msg.chat.id);
    return;
  }

  await insertMessage(session.id, "user", text, msg.message_id);
  await updateSession(session.id, {
    last_client_message_id: msg.message_id,
  });
  const userCount = await incrementUserMessageCount(session.id);
  session = (await loadSession(msg.chat.id)) as SessionRow;

  let history = await loadHistory(session.id);
  let scoreJustUpdated = false;
  const scoreBefore = session.lead_score;

  if (userCount >= 2) {
    try {
      const qual = await runQualification({ history, faq });
      const score = scoreFromQualification(qual);
      scoreJustUpdated = score !== scoreBefore;
      session = await updateSession(session.id, {
        lead_score: score,
        qualification: qual as unknown as Record<string, unknown>,
        qualification_done: true,
      });
      history = await loadHistory(session.id);
      try {
        session = await maybePushCrm({
          session,
          history,
          score: session.lead_score,
        });
      } catch (e) {
        console.error("CRM push (qualification) failed", e);
      }
    } catch (e) {
      console.error("Qualification failed", e);
    }
  }

  try {
    session = await applyClientInsight({ session, history, text, faq });
    history = await loadHistory(session.id);
  } catch (e) {
    console.error("applyClientInsight failed", e);
  }

  const afterHours = !isWithinWorkingHours(
    new Date(),
    env.BUSINESS_TIMEZONE,
    env.WORKING_HOURS,
  );

  if (afterHours) {
    const ui = sessionLang(session);
    await sendTelegramMessage(
      msg.chat.id,
      env.AFTER_HOURS_MESSAGE || t(ui, "after_hours"),
    );
    const notifyAt = nextWorkingHoursOpen(
      new Date(),
      env.BUSINESS_TIMEZONE,
      env.WORKING_HOURS,
    );
    await supabase.from("queued_leads").insert({
      session_id: session.id,
      notify_at: notifyAt.toISOString(),
      kind: "after_hours",
    });
    await runBusinessEscalation({
      session,
      text,
      history,
      afterHours: true,
      escalationCfg,
    });
    return;
  }

  session = await runBusinessEscalation({
    session,
    text,
    history,
    afterHours: false,
    escalationCfg,
    scoreJustUpdated,
  });

  const failures = session.consecutive_ai_failures ?? 0;
  if (shouldTechAlert(failures)) {
    await notifyTechAlert({ session, failures });
  }

  if (session.ai_paused) {
    return;
  }

  const uiLang = sessionLang(session);
  let reply: string;
  try {
    reply = await generateAssistantReply({
      history,
      latestUserText: text,
      faq,
      uiLanguage: uiLang,
      clientProfile: session.client_profile,
    });
    await updateSession(session.id, { consecutive_ai_failures: 0 });
    session.consecutive_ai_failures = 0;
  } catch (e) {
    console.error("Gemini failed", e);
    const nextFailures = failures + 1;
    session = await updateSession(session.id, {
      consecutive_ai_failures: nextFailures,
    });
    if (shouldTechAlert(nextFailures)) {
      await notifyTechAlert({ session, failures: nextFailures });
    }
    await sendTelegramMessage(msg.chat.id, t(uiLang, "ai_fallback"));
    return;
  }

  const cannot = reply.includes(AI_CANNOT_ANSWER);
  const outText = cannot ? t(uiLang, "ai_cannot") : reply;

  await insertMessage(session.id, "assistant", outText);
  await sendTelegramMessage(msg.chat.id, outText);
}

export async function handleUserMessage(msg: TelegramMessage): Promise<void> {
  const text = msg.text?.trim() ?? "";
  if (!text) return;

  const session = await upsertSession(msg);
  const cmd = extractCommand(text);

  if (cmd?.command === "start") {
    await handleStartCommand(session, msg.chat.id);
    return;
  }

  if (cmd?.command === "help") {
    await sendHelp(msg.chat.id, sessionLang(session));
    return;
  }
  if (cmd?.command === "menu") {
    await sendRepeatStart(msg.chat.id, sessionLang(session));
    return;
  }
  if (cmd?.command === "language") {
    await sendLanguagePicker(msg.chat.id);
    return;
  }
  if (cmd?.command === "contact") {
    await sendContact(msg.chat.id, sessionLang(session));
    return;
  }

  await handleClientUserText(msg);
}
