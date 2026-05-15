import { NextResponse, type NextRequest } from "next/server";
import { getEnv } from "@/env";
import { setAdminBotCommands, setClientBotCommands } from "@/lib/telegram";

export async function POST(req: NextRequest) {
  const env = getEnv();
  const secret = req.headers.get("x-setup-secret");
  if (!env.CRON_SECRET || secret !== env.CRON_SECRET) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  await setClientBotCommands();
  await setAdminBotCommands();
  return NextResponse.json({ ok: true });
}
