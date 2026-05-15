import { NextResponse, type NextRequest } from "next/server";
import { getEnv } from "@/env";
import { assertCronAuthorized } from "@/lib/cron-auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import { sendTelegramMessage } from "@/lib/telegram";

export async function GET(req: NextRequest) {
  if (!assertCronAuthorized(req)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const env = getEnv();
  const supabase = getSupabaseAdmin();
  const now = new Date().toISOString();

  const { data: esc, error } = await supabase
    .from("escalations")
    .select("id, session_id, escalated_at, manager_reminder_24h_sent_at, user_followup_48h_sent_at, manager_last_reply_at")
    .is("manager_last_reply_at", null);
  if (error) {
    console.error(error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  let reminders = 0;
  let userFollowups = 0;

  for (const row of esc ?? []) {
    const { data: sess, error: se } = await supabase
      .from("sessions")
      .select("telegram_chat_id")
      .eq("id", row.session_id)
      .single();
    if (se || !sess) continue;

    const t0 = new Date(row.escalated_at).getTime();
    const ageH = (Date.now() - t0) / (3600 * 1000);

    if (ageH >= 48 && !row.user_followup_48h_sent_at) {
      await sendTelegramMessage(
        sess.telegram_chat_id,
        "Спасибо за интерес, наша команда ответит завтра",
      );
      await supabase
        .from("escalations")
        .update({ user_followup_48h_sent_at: now })
        .eq("id", row.id);
      userFollowups += 1;
      continue;
    }

    if (ageH >= 24 && !row.manager_reminder_24h_sent_at) {
      await sendTelegramMessage(
        Number(env.MANAGER_TELEGRAM_ID),
        `Напоминание: открытая эскалация без ответа >24ч. Session ${row.session_id}`,
      );
      await supabase
        .from("escalations")
        .update({ manager_reminder_24h_sent_at: now })
        .eq("id", row.id);
      reminders += 1;
    }
  }

  return NextResponse.json({ ok: true, reminders, userFollowups });
}
