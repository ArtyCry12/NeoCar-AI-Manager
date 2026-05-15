import { NextResponse, type NextRequest } from "next/server";
import { getEnv } from "@/env";
import { routeTelegramMessage } from "@/lib/conversation-service";
import { routeTelegramCallback } from "@/lib/telegram-callbacks";
import type { TelegramUpdate } from "@/lib/telegram-types";

export async function POST(req: NextRequest) {
  const env = getEnv();
  if (env.TELEGRAM_WEBHOOK_SECRET) {
    const token = req.headers.get("x-telegram-bot-api-secret-token");
    if (token !== env.TELEGRAM_WEBHOOK_SECRET) {
      return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    }
  }

  const update = (await req.json()) as TelegramUpdate;
  try {
    if (update.callback_query) {
      await routeTelegramCallback(update.callback_query);
    } else if (update.message) {
      await routeTelegramMessage(update.message);
    }
  } catch (e) {
    console.error(e);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
