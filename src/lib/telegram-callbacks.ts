import { t } from "@/lib/copy";
import { menuPromptKey, sendRepeatStart } from "@/lib/onboarding";
import {
  loadSession,
  normalizeUiLanguage,
  updateSession,
} from "@/lib/session-repo";
import type { TelegramCallbackQuery } from "@/lib/telegram-types";
import {
  answerCallbackQuery,
  sendTelegramMessage,
} from "@/lib/telegram";
import { handleClientUserText } from "@/lib/client-handler";

export async function routeTelegramCallback(
  query: TelegramCallbackQuery,
): Promise<void> {
  const data = query.data?.trim() ?? "";
  const chatId = query.message?.chat.id;
  if (!chatId || !data) {
    await answerCallbackQuery(query.id);
    return;
  }

  if (data.startsWith("lang:")) {
    const lang = normalizeUiLanguage(data.split(":")[1] ?? "ru");
    let session = await loadSession(chatId);
    if (!session) {
      await answerCallbackQuery(query.id, t(lang, "language_set"));
      return;
    }
    session = await updateSession(session.id, {
      ui_language: lang,
      onboarding_done: true,
    });
    await sendTelegramMessage(chatId, t(lang, "language_set"));
    await sendRepeatStart(chatId, lang);
    await answerCallbackQuery(query.id);
    return;
  }

  if (data.startsWith("menu:")) {
    const menuId = data.split(":")[1] ?? "consult";
    const session = await loadSession(chatId);
    const lang = session?.ui_language ?? "ru";
    const prompt = t(lang, menuPromptKey(menuId));
    await answerCallbackQuery(query.id);
    const synthetic: import("@/lib/telegram-types").TelegramMessage = {
      message_id: query.message?.message_id ?? 0,
      chat: { id: chatId, type: "private" },
      from: query.from,
      date: Math.floor(Date.now() / 1000),
      text: menuId === "manager" ? "нужен менеджер" : prompt,
    };
    await handleClientUserText(synthetic);
    return;
  }

  await answerCallbackQuery(query.id);
}
