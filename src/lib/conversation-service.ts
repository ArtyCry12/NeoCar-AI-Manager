import { getEnv } from "@/env";
import { handleManagerMessage } from "@/lib/admin-handler";
import { handleUserMessage } from "@/lib/client-handler";
import type { TelegramMessage } from "@/lib/telegram-types";

export { handleUserMessage, handleManagerMessage };

export async function routeTelegramMessage(msg: TelegramMessage): Promise<void> {
  const env = getEnv();
  if (!msg.from || msg.from.is_bot) return;
  if (String(msg.from.id) === env.MANAGER_TELEGRAM_ID) {
    await handleManagerMessage(msg);
    return;
  }
  await handleUserMessage(msg);
}
