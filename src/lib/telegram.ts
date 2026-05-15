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
  const json = (await res.json()) as { ok: boolean; description?: string; result?: T };
  if (!json.ok) {
    throw new Error(json.description ?? "Telegram API error");
  }
  return json.result as T;
}

export async function sendTelegramMessage(
  chatId: number,
  text: string,
  options?: { parse_mode?: "HTML" | "MarkdownV2" },
): Promise<void> {
  const env = getEnv();
  await telegramApi(env.TELEGRAM_BOT_TOKEN, "sendMessage", {
    chat_id: chatId,
    text,
    ...(options?.parse_mode ? { parse_mode: options.parse_mode } : {}),
  });
}

export async function getBotUsername(): Promise<string> {
  const env = getEnv();
  if (env.TELEGRAM_BOT_USERNAME?.trim()) {
    return env.TELEGRAM_BOT_USERNAME.trim();
  }
  const res = await fetch(
    `${TG}/bot${env.TELEGRAM_BOT_TOKEN}/getMe`,
  );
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

export async function setBotCommands(): Promise<void> {
  const env = getEnv();
  await telegramApi(env.TELEGRAM_BOT_TOKEN, "setMyCommands", {
    commands: [
      { command: "leads", description: "Today's leads summary" },
      { command: "hot", description: "Hot leads (score ≥ 7)" },
      { command: "reply", description: "Reply: /reply <nameOrId> <text>" },
      { command: "pause", description: "Pause AI: /pause <nameOrId>" },
      { command: "resume", description: "Resume AI: /resume <nameOrId>" },
      { command: "stats", description: "Weekly stats" },
    ],
  });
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
