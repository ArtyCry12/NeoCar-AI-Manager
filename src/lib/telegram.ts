import { getEnv } from "@/env";
import type { TelegramMessage } from "@/lib/telegram-types";

const TG = "https://api.telegram.org";

export async function telegramApi<T>(
  token: string,
  method: string,
  body: Record<string, unknown>,
): Promise<T> {
  const res = await fetch(`${TG}/bot${token}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = (await res.json()) as {
    ok: boolean;
    description?: string;
    result?: T;
  };
  if (!json.ok) {
    throw new Error(json.description ?? "Telegram API error");
  }
  return json.result as T;
}

export async function sendTelegramMessage(
  chatId: number,
  text: string,
  options?: {
    parse_mode?: "HTML" | "MarkdownV2";
    disable_notification?: boolean;
    reply_to_message_id?: number;
  },
): Promise<void> {
  const env = getEnv();
  await telegramApi(env.TELEGRAM_BOT_TOKEN, "sendMessage", {
    chat_id: chatId,
    text,
    ...(options?.parse_mode ? { parse_mode: options.parse_mode } : {}),
    ...(options?.disable_notification != null
      ? { disable_notification: options.disable_notification }
      : {}),
    ...(options?.reply_to_message_id != null
      ? { reply_to_message_id: options.reply_to_message_id }
      : {}),
  });
}

export type InlineKeyboardMarkup = {
  inline_keyboard: Array<Array<{ text: string; callback_data: string }>>;
};

export async function sendTelegramPhoto(
  chatId: number,
  photoUrl: string,
  options?: {
    caption?: string;
    disable_notification?: boolean;
    reply_to_message_id?: number;
    reply_markup?: InlineKeyboardMarkup;
  },
): Promise<void> {
  const env = getEnv();
  await telegramApi(env.TELEGRAM_BOT_TOKEN, "sendPhoto", {
    chat_id: chatId,
    photo: photoUrl,
    ...(options?.caption ? { caption: options.caption } : {}),
    ...(options?.disable_notification != null
      ? { disable_notification: options.disable_notification }
      : {}),
    ...(options?.reply_to_message_id != null
      ? { reply_to_message_id: options.reply_to_message_id }
      : {}),
    ...(options?.reply_markup ? { reply_markup: options.reply_markup } : {}),
  });
}

export async function sendTelegramMessageWithKeyboard(
  chatId: number,
  text: string,
  reply_markup: InlineKeyboardMarkup,
): Promise<void> {
  const env = getEnv();
  await telegramApi(env.TELEGRAM_BOT_TOKEN, "sendMessage", {
    chat_id: chatId,
    text,
    reply_markup,
  });
}

export async function answerCallbackQuery(
  callbackQueryId: string,
  text?: string,
): Promise<void> {
  const env = getEnv();
  await telegramApi(env.TELEGRAM_BOT_TOKEN, "answerCallbackQuery", {
    callback_query_id: callbackQueryId,
    ...(text ? { text } : {}),
  });
}

export async function getBotUsername(): Promise<string> {
  const env = getEnv();
  if (env.TELEGRAM_BOT_USERNAME?.trim()) {
    return env.TELEGRAM_BOT_USERNAME.trim();
  }
  const res = await fetch(`${TG}/bot${env.TELEGRAM_BOT_TOKEN}/getMe`);
  const json = (await res.json()) as {
    ok: boolean;
    result?: { username?: string };
    description?: string;
  };
  if (!json.ok || !json.result?.username) {
    throw new Error(json.description ?? "getMe failed");
  }
  return json.result.username;
}

export function chatLinkForManager(username: string, chatId: number): string {
  return `https://t.me/${username}?start=chat_${chatId}`;
}

export async function setClientBotCommands(): Promise<void> {
  const env = getEnv();
  await telegramApi(env.TELEGRAM_BOT_TOKEN, "setMyCommands", {
    commands: [
      { command: "help", description: "Help / commands" },
      { command: "menu", description: "Main menu" },
      { command: "language", description: "Change language" },
      { command: "contact", description: "Contact NeoCar" },
    ],
    scope: { type: "default" },
  });
}

export async function setAdminBotCommands(): Promise<void> {
  const env = getEnv();
  const mgrId = Number(env.MANAGER_TELEGRAM_ID);
  await telegramApi(env.TELEGRAM_BOT_TOKEN, "setMyCommands", {
    commands: [
      { command: "leads", description: "Today's leads summary" },
      { command: "hot", description: "Hot leads (score ≥ 7)" },
      { command: "reply", description: "Reply: /reply <nameOrId> <text>" },
      { command: "pause", description: "Pause AI: /pause <nameOrId>" },
      { command: "resume", description: "Resume AI: /resume <nameOrId>" },
      { command: "stats", description: "Weekly stats" },
      { command: "digest", description: "Daily digest" },
    ],
    scope: { type: "chat", chat_id: mgrId },
  });
}

/** @deprecated Use setClientBotCommands + setAdminBotCommands */
export async function setBotCommands(): Promise<void> {
  await setClientBotCommands();
  await setAdminBotCommands();
}

export function extractCommand(text: string): {
  command: string;
  rest: string;
} | null {
  if (!text.startsWith("/")) return null;
  const line = text.split("\n")[0] ?? text;
  const parts = line.trim().split(/\s+/);
  const cmd = parts[0]?.replace(/^\//, "").split("@")[0]?.toLowerCase();
  if (!cmd) return null;
  const rest = parts.slice(1).join(" ").trim();
  return { command: cmd, rest };
}

export function isUserMessage(msg: TelegramMessage): boolean {
  return Boolean(msg.from && !msg.from.is_bot && msg.text);
}
