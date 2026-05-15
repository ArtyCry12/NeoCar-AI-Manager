import { formatInTimeZone, toDate } from "date-fns-tz";
import { getEnv } from "@/env";
import { parseEscalationJson, parseFaqJson } from "@/lib/config-json";
import {
  formatEscalationReasons,
  shouldEscalate,
} from "@/lib/escalation";
import { pushLeadToCrm } from "@/lib/crm/index";
import {
  AI_CANNOT_ANSWER,
  generateAssistantReply,
  runQualification,
  scoreFromQualification,
  type ChatTurn,
} from "@/lib/gemini";
import { getSupabaseAdmin } from "@/lib/supabase";
import {
  chatLinkForManager,
  extractCommand,
  getBotUsername,
  sendTelegramMessage,
} from "@/lib/telegram";
import type { TelegramMessage } from "@/lib/telegram-types";
import {
  isWithinWorkingHours,
  nextWorkingHoursOpen,
} from "@/lib/working-hours";

type SessionRow = {
  id: string;
  telegram_chat_id: number;
  contact_name: string | null;
  username: string | null;
  ai_paused: boolean;
  user_message_count: number;
  lead_score: number | null;
  qualification: unknown | null;
  qualification_done: boolean;
  consecutive_ai_failures: number;
  crm_deal_id: string | null;
  crm_contact_id: string | null;
  crm_pushed_at: string | null;
};

async function loadSession(
  supabase: ReturnType<typeof getSupabaseAdmin>,
  chatId: number,
): Promise<SessionRow | null> {
  const { data, error } = await supabase
    .from("sessions")
    .select("*")
    .eq("telegram_chat_id", chatId)
    .maybeSingle();
  if (error) throw error;
  return data as SessionRow | null;
}

async function upsertSession(
  supabase: ReturnType<typeof getSupabaseAdmin>,
  msg: TelegramMessage,
): Promise<SessionRow> {
  const chatId = msg.chat.id;
  const patch = {
    telegram_chat_id: chatId,
    contact_name: msg.from?.first_name ?? null,
    username: msg.from?.username ?? null,
    channel: "telegram",
    updated_at: new Date().toISOString(),
  };
  const { data, error } = await supabase
    .from("sessions")
    .upsert(patch, { onConflict: "telegram_chat_id" })
    .select("*")
    .single();
  if (error) throw error;
  return data as SessionRow;
}

async function insertMessage(
  supabase: ReturnType<typeof getSupabaseAdmin>,
  sessionId: string,
  role: "user" | "assistant" | "system",
  content: string,
): Promise<void> {
  const { error } = await supabase.from("messages").insert({
    session_id: sessionId,
    role,
    content,
  });
  if (error) throw error;
}

async function loadHistory(
  supabase: ReturnType<typeof getSupabaseAdmin>,
  sessionId: string,
  limit = 40,
): Promise<ChatTurn[]> {
  const { data, error } = await supabase
    .from("messages")
    .select("role, content, created_at")
    .eq("session_id", sessionId)
    .order("created_at", { ascending: true })
    .limit(limit);
  if (error) throw error;
  const turns: ChatTurn[] = [];
  for (const row of data ?? []) {
    if (row.role === "user" || row.role === "assistant") {
      turns.push({ role: row.role, content: row.content });
    }
  }
  return turns;
}

function transcriptFromHistory(history: ChatTurn[]): string {
  return history.map((h) => `${h.role}: ${h.content}`).join("\n");
}

async function getOpenEscalation(
  supabase: ReturnType<typeof getSupabaseAdmin>,
  sessionId: string,
) {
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
  supabase: ReturnType<typeof getSupabaseAdmin>;
  session: SessionRow;
  score: number | null;
  reason: string;
}): Promise<void> {
  const existing = await getOpenEscalation(params.supabase, params.session.id);
  if (existing) return;
  const { error } = await params.supabase.from("escalations").insert({
    session_id: params.session.id,
    score_at_escalation: params.score,
    reason: params.reason,
  });
  if (error) throw error;
}

async function notifyManager(params: {
  session: SessionRow;
  score: number | null;
  need: string | null;
  reasons: string;
  username: string;
}): Promise<void> {
  const env = getEnv();
  const mgrId = Number(env.MANAGER_TELEGRAM_ID);
  const link = chatLinkForManager(params.username, params.session.telegram_chat_id);
  const text = [
    "🔥 HOT LEAD",
    `Score: ${params.score ?? "n/a"}`,
    `Name: ${params.session.contact_name ?? "unknown"}`,
    `Need: ${params.need ?? "n/a"}`,
    `Reasons: ${params.reasons}`,
    `Chat: ${link}`,
  ].join("\n");
  await sendTelegramMessage(mgrId, text);
}

async function maybePushCrm(params: {
  supabase: ReturnType<typeof getSupabaseAdmin>;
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
  const { data, error } = await params.supabase
    .from("sessions")
    .update({
      crm_deal_id: ids.dealId ?? params.session.crm_deal_id,
      crm_contact_id: ids.contactId ?? params.session.crm_contact_id,
      crm_pushed_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", params.session.id)
    .select("*")
    .single();
  if (error) throw error;
  return data as SessionRow;
}

async function incrementUserMessageCount(
  supabase: ReturnType<typeof getSupabaseAdmin>,
  sessionId: string,
): Promise<number> {
  const { data: row, error: e1 } = await supabase
    .from("sessions")
    .select("user_message_count")
    .eq("id", sessionId)
    .single();
  if (e1) throw e1;
  const next = (row?.user_message_count ?? 0) + 1;
  const { error: e2 } = await supabase
    .from("sessions")
    .update({ user_message_count: next, updated_at: new Date().toISOString() })
    .eq("id", sessionId);
  if (e2) throw e2;
  return next;
}

export async function handleUserMessage(msg: TelegramMessage): Promise<void> {
  const env = getEnv();
  const supabase = getSupabaseAdmin();
  const text = msg.text?.trim() ?? "";
  if (!text) return;

  const faq = parseFaqJson(env.FAQ_TEXT);
  const escalationCfg = parseEscalationJson(env.ESCALATION_KEYWORDS);

  let session = await upsertSession(supabase, msg);
  await insertMessage(supabase, session.id, "user", text);
  const userCount = await incrementUserMessageCount(supabase, session.id);
  session = (await loadSession(supabase, msg.chat.id)) as SessionRow;

  let history = await loadHistory(supabase, session.id);

  if (userCount >= 2) {
    try {
      const qual = await runQualification({ history, faq });
      const score = scoreFromQualification(qual);
      const { data: updated, error } = await supabase
        .from("sessions")
        .update({
          lead_score: score,
          qualification: qual as unknown as Record<string, unknown>,
          qualification_done: true,
          updated_at: new Date().toISOString(),
        })
        .eq("id", session.id)
        .select("*")
        .single();
      if (!error && updated) {
        session = updated as SessionRow;
        history = await loadHistory(supabase, session.id);
        try {
          session = await maybePushCrm({
            supabase,
            session,
            history,
            score: session.lead_score,
          });
        } catch (e) {
          console.error("CRM push (qualification) failed", e);
        }
      }
    } catch (e) {
      console.error("Qualification failed", e);
    }
  }

  const afterHours = !isWithinWorkingHours(
    new Date(),
    env.BUSINESS_TIMEZONE,
    env.WORKING_HOURS,
  );

  if (afterHours) {
    await sendTelegramMessage(msg.chat.id, env.AFTER_HOURS_MESSAGE);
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
  }

  const { escalate, reasons } = shouldEscalate({
    text,
    leadScore: session.lead_score,
    consecutiveAiFailures: session.consecutive_ai_failures,
    afterHours,
    escalationCfg,
  });

  const pauseForEscalation =
    escalate &&
    !(reasons.length === 1 && reasons[0] === "after_hours");

  if (escalate) {
    const reasonStr = formatEscalationReasons(reasons);
    await ensureEscalation({
      supabase,
      session,
      score: session.lead_score,
      reason: reasonStr,
    });
    if (pauseForEscalation) {
      await supabase
        .from("sessions")
        .update({ ai_paused: true, updated_at: new Date().toISOString() })
        .eq("id", session.id);
      session.ai_paused = true;
    }
    const botUser = await getBotUsername();
    const need =
      (session.qualification as { need?: string } | null)?.need ?? null;
    await notifyManager({
      session,
      score: session.lead_score,
      need,
      reasons: reasonStr,
      username: botUser,
    });
    try {
      if (!session.crm_deal_id && !session.crm_pushed_at) {
        session = await maybePushCrm({
          supabase,
          session,
          history,
          score: session.lead_score,
        });
      }
    } catch (e) {
      console.error("CRM push (escalation) failed", e);
    }
  }

  if (afterHours || session.ai_paused || pauseForEscalation) {
    return;
  }

  let reply: string;
  try {
    reply = await generateAssistantReply({
      history,
      latestUserText: text,
      faq,
    });
  } catch (e) {
    console.error("Gemini failed", e);
    await supabase
      .from("sessions")
      .update({
        consecutive_ai_failures: session.consecutive_ai_failures + 1,
        updated_at: new Date().toISOString(),
      })
      .eq("id", session.id);
    return;
  }

  const cannot = reply.includes(AI_CANNOT_ANSWER);
  const failures = cannot ? session.consecutive_ai_failures + 1 : 0;
  await supabase
    .from("sessions")
    .update({
      consecutive_ai_failures: failures,
      updated_at: new Date().toISOString(),
    })
    .eq("id", session.id);
  session.consecutive_ai_failures = failures;

  const outText = cannot
    ? "Я передам ваш вопрос коллеге и вернусь с ответом чуть позже."
    : reply;

  await insertMessage(supabase, session.id, "assistant", outText);
  await sendTelegramMessage(msg.chat.id, outText);

  history = await loadHistory(supabase, session.id);

  const post = shouldEscalate({
    text,
    leadScore: session.lead_score,
    consecutiveAiFailures: session.consecutive_ai_failures,
    afterHours: false,
    escalationCfg,
  });

  if (post.escalate && !escalate) {
    const reasonStr = formatEscalationReasons(post.reasons);
    await ensureEscalation({
      supabase,
      session,
      score: session.lead_score,
      reason: reasonStr,
    });
    const pausePost =
      post.escalate &&
      !(post.reasons.length === 1 && post.reasons[0] === "after_hours");
    if (pausePost) {
      await supabase
        .from("sessions")
        .update({ ai_paused: true, updated_at: new Date().toISOString() })
        .eq("id", session.id);
    }
    const botUser = await getBotUsername();
    const need =
      (session.qualification as { need?: string } | null)?.need ?? null;
    await notifyManager({
      session,
      score: session.lead_score,
      need,
      reasons: reasonStr,
      username: botUser,
    });
    try {
      if (!session.crm_deal_id && !session.crm_pushed_at) {
        await maybePushCrm({
          supabase,
          session,
          history,
          score: session.lead_score,
        });
      }
    } catch (e) {
      console.error("CRM push (post-AI escalation) failed", e);
    }
  }
}

export async function handleManagerMessage(msg: TelegramMessage): Promise<void> {
  const env = getEnv();
  const supabase = getSupabaseAdmin();
  const text = msg.text?.trim() ?? "";
  const parsed = extractCommand(text);
  if (!parsed) {
    await sendTelegramMessage(msg.chat.id, "Команда не распознана.");
    return;
  }

  const tz = env.BUSINESS_TIMEZONE;
  const now = new Date();

  if (parsed.command === "leads") {
    const start = formatInTimeZone(now, tz, "yyyy-MM-dd");
    const startIso = toDate(`${start}T00:00:00`, { timeZone: tz }).toISOString();
    const { data, error } = await supabase
      .from("sessions")
      .select("id, lead_score, created_at")
      .gte("created_at", startIso);
    if (error) throw error;
    const rows = data ?? [];
    const hot = rows.filter((r) => (r.lead_score ?? 0) >= 7).length;
    const warm = rows.length - hot;
    await sendTelegramMessage(
      msg.chat.id,
      `Today's leads: ${rows.length} | Hot: ${hot} | Warm: ${warm}`,
    );
    return;
  }

  if (parsed.command === "hot") {
    const { data, error } = await supabase
      .from("sessions")
      .select("telegram_chat_id, contact_name, lead_score")
      .gte("lead_score", 7)
      .order("updated_at", { ascending: false })
      .limit(20);
    if (error) throw error;
    const lines = (data ?? []).map(
      (r) =>
        `- ${r.contact_name ?? "unknown"} | score ${r.lead_score} | chat ${r.telegram_chat_id}`,
    );
    await sendTelegramMessage(
      msg.chat.id,
      lines.length ? lines.join("\n") : "No hot leads.",
    );
    return;
  }

  if (parsed.command === "reply") {
    const rest = parsed.rest.trim();
    const spaceIdx = rest.indexOf(" ");
    if (spaceIdx === -1) {
      await sendTelegramMessage(
        msg.chat.id,
        "Usage: /reply <nameOrChatId> <message>",
      );
      return;
    }
    const key = rest.slice(0, spaceIdx).trim();
    const body = rest.slice(spaceIdx + 1).trim();
    const chatIdNum = /^\d+$/.test(key) ? Number(key) : null;
    let targetChat: number | null = chatIdNum;
    if (targetChat === null) {
      const { data, error } = await supabase
        .from("sessions")
        .select("telegram_chat_id")
        .ilike("contact_name", `%${key}%`)
        .order("updated_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      targetChat = data?.telegram_chat_id ?? null;
    }
    if (!targetChat) {
      await sendTelegramMessage(msg.chat.id, "Session not found.");
      return;
    }
    await sendTelegramMessage(targetChat, body);
    const { data: sess } = await supabase
      .from("sessions")
      .select("id")
      .eq("telegram_chat_id", targetChat)
      .single();
    if (sess) {
      await insertMessage(supabase, sess.id, "assistant", `[manager] ${body}`);
      const { data: openEsc } = await supabase
        .from("escalations")
        .select("id")
        .eq("session_id", sess.id)
        .is("manager_last_reply_at", null)
        .order("escalated_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (openEsc) {
        await supabase
          .from("escalations")
          .update({ manager_last_reply_at: new Date().toISOString() })
          .eq("id", openEsc.id);
      }
    }
    await sendTelegramMessage(msg.chat.id, "Sent.");
    return;
  }

  if (parsed.command === "pause" || parsed.command === "resume") {
    const key = parsed.rest.trim();
    if (!key) {
      await sendTelegramMessage(
        msg.chat.id,
        `Usage: /${parsed.command} <nameOrChatId>`,
      );
      return;
    }
    const paused = parsed.command === "pause";
    let q = supabase.from("sessions").update({
      ai_paused: paused,
      updated_at: new Date().toISOString(),
    });
    if (/^\d+$/.test(key)) {
      q = q.eq("telegram_chat_id", Number(key));
    } else {
      q = q.ilike("contact_name", `%${key}%`);
    }
    const { error } = await q;
    if (error) throw error;
    await sendTelegramMessage(msg.chat.id, "Updated.");
    return;
  }

  if (parsed.command === "stats") {
    const since = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();
    const { count: leads, error: e1 } = await supabase
      .from("sessions")
      .select("*", { count: "exact", head: true })
      .gte("created_at", since);
    if (e1) throw e1;
    const { count: converted, error: e2 } = await supabase
      .from("sessions")
      .select("*", { count: "exact", head: true })
      .gte("created_at", since)
      .not("crm_deal_id", "is", null);
    if (e2) throw e2;
    const { data: esc, error: e3 } = await supabase
      .from("escalations")
      .select("escalated_at, manager_last_reply_at")
      .gte("escalated_at", since)
      .not("manager_last_reply_at", "is", null);
    if (e3) throw e3;
    let avgMin = 0;
    if (esc?.length) {
      const deltas = esc.map((r) => {
        const a = new Date(r.escalated_at).getTime();
        const b = new Date(r.manager_last_reply_at as string).getTime();
        return (b - a) / 60000;
      });
      avgMin = Math.round(
        deltas.reduce((s, x) => s + x, 0) / deltas.length,
      );
    }
    await sendTelegramMessage(
      msg.chat.id,
      `This week: ${leads ?? 0} leads | ${converted ?? 0} converted | Response avg: ${avgMin}min`,
    );
    return;
  }

  await sendTelegramMessage(msg.chat.id, "Unknown command.");
}

export async function routeTelegramMessage(msg: TelegramMessage): Promise<void> {
  const env = getEnv();
  if (!msg.from || msg.from.is_bot) return;
  if (String(msg.from.id) === env.MANAGER_TELEGRAM_ID) {
    await handleManagerMessage(msg);
    return;
  }
  await handleUserMessage(msg);
}
