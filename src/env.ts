import { z } from "zod";

const crmType = z.enum(["bitrix24", "amocrm"]);

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).optional(),
  CLIENT_NAME: z.string().min(1),
  TELEGRAM_BOT_TOKEN: z.string().min(1),
  GOOGLE_GEMINI_API_KEY: z.string().min(1),
  CRM_TYPE: crmType,
  CRM_WEBHOOK_URL: z.string().url(),
  MANAGER_TELEGRAM_ID: z.string().regex(/^\d+$/),
  AI_AGENT_NAME: z.string().min(1),
  AI_SYSTEM_PROMPT: z.string().min(1),
  FAQ_TEXT: z.string().min(2),
  WORKING_HOURS: z.string().regex(/^\d{2}:\d{2}-\d{2}:\d{2}$/),
  LANGUAGE: z.string().min(1),
  ESCALATION_KEYWORDS: z.string().min(2),
  SUPABASE_URL: z.string().url(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),
  NEXT_PUBLIC_APP_URL: z.string().url().optional(),
  TELEGRAM_WEBHOOK_SECRET: z.string().optional(),
  CRON_SECRET: z.string().optional(),
  BUSINESS_TIMEZONE: z
    .string()
    .optional()
    .transform((v) => (v && v.trim().length > 0 ? v : "Europe/Chisinau")),
  AFTER_HOURS_MESSAGE: z
    .string()
    .optional()
    .default(
      "Спасибо за сообщение! Наша команда ответит завтра в 9:00.",
    ),
  TELEGRAM_BOT_USERNAME: z.string().optional(),
  GEMINI_MODEL: z
    .string()
    .optional()
    .transform((v) =>
      v && v.trim().length > 0 ? v.trim() : "gemini-2.0-flash",
    ),
  APP_PUBLIC_URL: z.string().url().optional(),
});

export function getPublicAppUrl(env: Env = getEnv()): string {
  return (
    env.APP_PUBLIC_URL ??
    env.NEXT_PUBLIC_APP_URL ??
    "http://localhost:3000"
  );
}

export type Env = z.infer<typeof envSchema>;

let cached: Env | null = null;

export function getEnv(): Env {
  if (cached) {
    return cached;
  }
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    console.error(parsed.error.flatten().fieldErrors);
    throw new Error("Invalid environment variables");
  }
  cached = parsed.data;
  return cached;
}

