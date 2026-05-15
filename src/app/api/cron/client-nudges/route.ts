import { NextResponse, type NextRequest } from "next/server";
import { assertCronAuthorized } from "@/lib/cron-auth";
import { t } from "@/lib/copy";
import { getSupabase, updateSession } from "@/lib/session-repo";
import type { UiLanguage } from "@/lib/session-types";
import { sendTelegramMessage } from "@/lib/telegram";

export async function GET(req: NextRequest) {
  if (!assertCronAuthorized(req)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const supabase = getSupabase();
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

  const { data, error } = await supabase
    .from("sessions")
    .select("id, telegram_chat_id, ui_language, interest_stage, last_client_nudge_at, updated_at")
    .eq("interest_stage", "cold")
    .lt("updated_at", since)
    .limit(50);

  if (error) {
    console.error(error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  let sent = 0;
  for (const row of data ?? []) {
    if (row.last_client_nudge_at) {
      const last = new Date(row.last_client_nudge_at).getTime();
      if (Date.now() - last < 24 * 60 * 60 * 1000) continue;
    }
    const lang = (row.ui_language ?? "ru") as UiLanguage;
    try {
      await sendTelegramMessage(row.telegram_chat_id, t(lang, "nudge_cold"));
      await updateSession(row.id, {
        last_client_nudge_at: new Date().toISOString(),
      });
      sent += 1;
    } catch (e) {
      console.error("nudge failed", row.id, e);
    }
  }

  return NextResponse.json({ ok: true, sent });
}
