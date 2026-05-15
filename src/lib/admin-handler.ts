import { formatInTimeZone, toDate } from "date-fns-tz";
import { getEnv } from "@/env";
import { insertMessage, getSupabase } from "@/lib/session-repo";
import { extractCommand, sendTelegramMessage } from "@/lib/telegram";
import type { TelegramMessage } from "@/lib/telegram-types";
import { formatDigestMessage } from "@/lib/digest";
import type { DigestRow } from "@/lib/digest";

export async function handleManagerMessage(msg: TelegramMessage): Promise<void> {
  const env = getEnv();
  const supabase = getSupabase();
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
      .select("telegram_chat_id, contact_name, username, telegram_username, lead_score, interest_stage")
      .gte("lead_score", 7)
      .order("updated_at", { ascending: false })
      .limit(20);
    if (error) throw error;
    const lines = (data ?? []).map((r) => {
      const name =
        r.telegram_username || r.username
          ? `@${r.telegram_username ?? r.username}`
          : (r.contact_name ?? "unknown");
      return `- ${name} | score ${r.lead_score} | ${r.interest_stage ?? "cold"}`;
    });
    await sendTelegramMessage(
      msg.chat.id,
      lines.length ? lines.join("\n") : "No hot leads.",
    );
    return;
  }

  if (parsed.command === "digest") {
    const start = formatInTimeZone(now, tz, "yyyy-MM-dd");
    const startIso = toDate(`${start}T00:00:00`, { timeZone: tz }).toISOString();
    const { data, error } = await supabase
      .from("sessions")
      .select(
        "contact_name, username, telegram_username, lead_score, interest_stage, client_profile",
      )
      .gte("updated_at", startIso)
      .order("lead_score", { ascending: false })
      .limit(30);
    if (error) throw error;
    await sendTelegramMessage(
      msg.chat.id,
      formatDigestMessage((data ?? []) as DigestRow[]),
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
        .or(`contact_name.ilike.%${key}%,username.ilike.%${key}%,telegram_username.ilike.%${key}%`)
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
      await insertMessage(sess.id, "assistant", `[manager] ${body}`);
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
      q = q.or(
        `contact_name.ilike.%${key}%,username.ilike.%${key}%,telegram_username.ilike.%${key}%`,
      );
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
      avgMin = Math.round(deltas.reduce((s, x) => s + x, 0) / deltas.length);
    }
    await sendTelegramMessage(
      msg.chat.id,
      `This week: ${leads ?? 0} leads | ${converted ?? 0} converted | Response avg: ${avgMin}min`,
    );
    return;
  }

  await sendTelegramMessage(msg.chat.id, "Unknown command.");
}
