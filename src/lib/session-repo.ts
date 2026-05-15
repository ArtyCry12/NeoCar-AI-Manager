import type { TelegramMessage } from "@/lib/telegram-types";
import type {
  ClientProfile,
  InterestStage,
  SessionRow,
  UiLanguage,
} from "@/lib/session-types";
import { getSupabaseAdmin } from "@/lib/supabase";
import type { ChatTurn } from "@/lib/gemini";

export function getSupabase() {
  return getSupabaseAdmin();
}

export async function loadSession(chatId: number): Promise<SessionRow | null> {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from("sessions")
    .select("*")
    .eq("telegram_chat_id", chatId)
    .maybeSingle();
  if (error) throw error;
  return data as SessionRow | null;
}

export async function upsertSession(msg: TelegramMessage): Promise<SessionRow> {
  const supabase = getSupabase();
  const chatId = msg.chat.id;
  const patch = {
    telegram_chat_id: chatId,
    contact_name: msg.from?.first_name ?? null,
    username: msg.from?.username ?? null,
    telegram_username: msg.from?.username ?? null,
    channel: "telegram",
    updated_at: new Date().toISOString(),
  };
  const { data, error } = await supabase
    .from("sessions")
    .upsert(patch, { onConflict: "telegram_chat_id" })
    .select("*")
    .single();
  if (error) throw error;
  return data as SessionRow;
}

export async function updateSession(
  sessionId: string,
  patch: Record<string, unknown>,
): Promise<SessionRow> {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from("sessions")
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq("id", sessionId)
    .select("*")
    .single();
  if (error) throw error;
  return data as SessionRow;
}

export async function insertMessage(
  sessionId: string,
  role: "user" | "assistant" | "system",
  content: string,
  telegramMessageId?: number,
): Promise<void> {
  const supabase = getSupabase();
  const { error } = await supabase.from("messages").insert({
    session_id: sessionId,
    role,
    content,
    ...(telegramMessageId != null
      ? { telegram_message_id: telegramMessageId }
      : {}),
  });
  if (error) throw error;
}

export async function loadHistory(
  sessionId: string,
  limit = 40,
): Promise<ChatTurn[]> {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from("messages")
    .select("role, content, created_at")
    .eq("session_id", sessionId)
    .order("created_at", { ascending: true })
    .limit(limit);
  if (error) throw error;
  const turns: ChatTurn[] = [];
  for (const row of data ?? []) {
    if (row.role === "user" || row.role === "assistant") {
      turns.push({ role: row.role, content: row.content });
    }
  }
  return turns;
}

export function transcriptFromHistory(history: ChatTurn[]): string {
  return history.map((h) => `${h.role}: ${h.content}`).join("\n");
}

export async function incrementUserMessageCount(
  sessionId: string,
): Promise<number> {
  const supabase = getSupabase();
  const { data: row, error: e1 } = await supabase
    .from("sessions")
    .select("user_message_count")
    .eq("id", sessionId)
    .single();
  if (e1) throw e1;
  const next = (row?.user_message_count ?? 0) + 1;
  const { error: e2 } = await supabase
    .from("sessions")
    .update({ user_message_count: next, updated_at: new Date().toISOString() })
    .eq("id", sessionId);
  if (e2) throw e2;
  return next;
}

export function displayName(session: SessionRow): string {
  const handle = session.telegram_username ?? session.username;
  const at = handle ? `@${handle}` : null;
  const name = session.contact_name;
  if (at && name) return `${at} (${name})`;
  if (at) return at;
  return name ?? "unknown";
}

export function mergeClientProfile(
  prev: ClientProfile,
  next: Partial<ClientProfile>,
): ClientProfile {
  return { ...prev, ...next };
}

export function normalizeUiLanguage(v: string): UiLanguage {
  if (v === "ro" || v === "en") return v;
  return "ru";
}

export function normalizeInterestStage(v: string): InterestStage {
  const allowed: InterestStage[] = [
    "cold",
    "curious",
    "warm",
    "hot",
    "ready_to_buy",
  ];
  return (allowed as string[]).includes(v) ? (v as InterestStage) : "cold";
}
