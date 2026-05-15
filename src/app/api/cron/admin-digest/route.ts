import { formatInTimeZone, toDate } from "date-fns-tz";
import { NextResponse, type NextRequest } from "next/server";
import { getEnv } from "@/env";
import { assertCronAuthorized } from "@/lib/cron-auth";
import { formatDigestMessage } from "@/lib/digest";
import type { DigestRow } from "@/lib/digest";
import { getSupabase } from "@/lib/session-repo";
import { sendTelegramMessage } from "@/lib/telegram";

export async function GET(req: NextRequest) {
  if (!assertCronAuthorized(req)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const env = getEnv();
  const supabase = getSupabase();
  const tz = env.BUSINESS_TIMEZONE;
  const now = new Date();
  const start = formatInTimeZone(now, tz, "yyyy-MM-dd");
  const startIso = toDate(`${start}T00:00:00`, { timeZone: tz }).toISOString();

  const { data, error } = await supabase
    .from("sessions")
    .select(
      "contact_name, username, telegram_username, lead_score, interest_stage, client_profile",
    )
    .gte("updated_at", startIso)
    .order("lead_score", { ascending: false })
    .limit(40);

  if (error) {
    console.error(error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const rows = (data ?? []) as DigestRow[];
  const mgrId = Number(env.MANAGER_TELEGRAM_ID);
  const message = formatDigestMessage(rows);

  await sendTelegramMessage(mgrId, message, {
    disable_notification: true,
  });

  return NextResponse.json({ ok: true, count: rows.length });
}
