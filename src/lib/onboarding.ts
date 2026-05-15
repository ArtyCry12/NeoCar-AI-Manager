import clientMenu from "../../config/client-menu.json";
import { t } from "@/lib/copy";
import { getPublicAppUrl } from "@/env";
import type { SessionRow, UiLanguage } from "@/lib/session-types";
import { updateSession } from "@/lib/session-repo";
import {
  sendTelegramMessage,
  sendTelegramMessageWithKeyboard,
  sendTelegramPhoto,
  type InlineKeyboardMarkup,
} from "@/lib/telegram";

const MENU_LABELS = {
  consult: "menu_consult",
  rent: "menu_rent",
  service: "menu_service",
  parts: "menu_parts",
  manager: "menu_manager",
} as const;

export function languageKeyboard(): InlineKeyboardMarkup {
  return {
    inline_keyboard: [
      [
        { text: "🇷🇺 RU", callback_data: "lang:ru" },
        { text: "🇷🇴 RO", callback_data: "lang:ro" },
        { text: "🇬🇧 EN", callback_data: "lang:en" },
      ],
    ],
  };
}

export function mainMenuKeyboard(lang: UiLanguage): InlineKeyboardMarkup {
  const rows = clientMenu.buttons.map((b) => [
    {
      text: t(lang, MENU_LABELS[b.id as keyof typeof MENU_LABELS]),
      callback_data: b.callback,
    },
  ]);
  return { inline_keyboard: rows };
}

export async function sendFirstStart(chatId: number): Promise<void> {
  await sendTelegramMessageWithKeyboard(
    chatId,
    t("ru", "welcome_first"),
    languageKeyboard(),
  );
}

export async function sendRepeatStart(
  chatId: number,
  lang: UiLanguage,
): Promise<void> {
  const base = getPublicAppUrl().replace(/\/$/, "");
  const photoUrl = `${base}/bot-assets/onboarding/welcome-menu.png`;
  const caption = t(lang, "welcome_repeat");
  const keyboard = mainMenuKeyboard(lang);
  try {
    await sendTelegramPhoto(chatId, photoUrl, {
      caption,
      reply_markup: keyboard,
    });
  } catch {
    await sendTelegramMessage(chatId, caption);
    await sendTelegramMessageWithKeyboard(
      chatId,
      t(lang, "pick_language"),
      keyboard,
    );
  }
}

export async function handleStartCommand(
  session: SessionRow,
  chatId: number,
): Promise<SessionRow> {
  const nextCount = (session.start_count ?? 0) + 1;
  const updated = await updateSession(session.id, {
    start_count: nextCount,
  });

  if (!updated.onboarding_done) {
    await sendFirstStart(chatId);
    return updated;
  }

  const lang = updated.ui_language ?? "ru";
  await sendRepeatStart(chatId, lang);
  return updated;
}

export async function sendLanguagePicker(chatId: number): Promise<void> {
  await sendTelegramMessageWithKeyboard(
    chatId,
    t("ru", "pick_language"),
    languageKeyboard(),
  );
}

export async function sendHelp(chatId: number, lang: UiLanguage): Promise<void> {
  await sendTelegramMessage(chatId, t(lang, "help"));
}

export async function sendContact(
  chatId: number,
  lang: UiLanguage,
): Promise<void> {
  await sendTelegramMessage(chatId, t(lang, "contact"));
}

export function menuPromptKey(
  menuId: string,
):
  | "menu_prompt_consult"
  | "menu_prompt_rent"
  | "menu_prompt_service"
  | "menu_prompt_parts"
  | "menu_prompt_manager" {
  const map: Record<string, ReturnType<typeof menuPromptKey>> = {
    consult: "menu_prompt_consult",
    rent: "menu_prompt_rent",
    service: "menu_prompt_service",
    parts: "menu_prompt_parts",
    manager: "menu_prompt_manager",
  };
  return map[menuId] ?? "menu_prompt_consult";
}
