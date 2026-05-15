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
  const nowIso = new Date().toISOString();

  const { data: rows, error } = await supabase
    .from("queued_leads")
    .select("id, session_id, kind")
    .is("processed_at", null)
    .lte("notify_at", nowIso)
    .limit(50);
  if (error) {
    console.error(error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  if (!rows?.length) {
    return NextResponse.json({ ok: true, processed: 0 });
  }

  const lines: string[] = [];
  for (const r of rows) {
    const { data: sess } = await supabase
      .from("sessions")
      .select("telegram_chat_id, contact_name")
      .eq("id", r.session_id)
      .single();
    if (sess) {
      lines.push(
        `- ${sess.contact_name ?? "unknown"} (${sess.telegram_chat_id})`,
      );
    }
  }

  await sendTelegramMessage(
    Number(env.MANAGER_TELEGRAM_ID),
    `Очередь после часов (${rows.length}):\n${lines.join("\n")}`,
  );

  const ids = rows.map((r) => r.id);
  await supabase
    .from("queued_leads")
    .update({ processed_at: nowIso })
    .in("id", ids);

  return NextResponse.json({ ok: true, processed: rows.length });
}
