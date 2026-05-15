import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const envPath = join(root, ".env.local");

function loadDotEnv(path) {
  const text = readFileSync(path, "utf8");
  const env = {};
  for (const line of text.split("\n")) {
    const t = line.trim();
    if (!t || t.startsWith("#")) continue;
    const i = t.indexOf("=");
    if (i === -1) continue;
    const key = t.slice(0, i);
    let val = t.slice(i + 1);
    if (val.startsWith('"') && val.endsWith('"')) {
      val = val
        .slice(1, -1)
        .replace(/\\n/g, "\n")
        .replace(/\\"/g, '"')
        .replace(/\\\\/g, "\\");
    }
    env[key] = val;
  }
  return env;
}

const env = loadDotEnv(envPath);
const required = [
  "CLIENT_NAME",
  "TELEGRAM_BOT_TOKEN",
  "GOOGLE_GEMINI_API_KEY",
  "CRM_TYPE",
  "CRM_WEBHOOK_URL",
  "MANAGER_TELEGRAM_ID",
  "AI_AGENT_NAME",
  "AI_SYSTEM_PROMPT",
  "FAQ_TEXT",
  "WORKING_HOURS",
  "LANGUAGE",
  "ESCALATION_KEYWORDS",
  "SUPABASE_URL",
  "SUPABASE_SERVICE_ROLE_KEY",
];

const placeholders = /REPLACE|your-|xxxx/i;
let ok = true;

for (const key of required) {
  if (!env[key]?.trim()) {
    console.error(`Missing: ${key}`);
    ok = false;
  } else if (placeholders.test(env[key])) {
    console.warn(`Placeholder (replace before prod): ${key}`);
  }
}

try {
  JSON.parse(env.FAQ_TEXT);
  JSON.parse(env.ESCALATION_KEYWORDS);
} catch (e) {
  console.error("Invalid JSON in FAQ_TEXT or ESCALATION_KEYWORDS", e);
  ok = false;
}

if (!/^\d{2}:\d{2}-\d{2}:\d{2}$/.test(env.WORKING_HOURS ?? "")) {
  console.error("WORKING_HOURS must be HH:mm-HH:mm");
  ok = false;
}

if (!env.CRON_SECRET?.trim()) {
  console.warn("CRON_SECRET missing — Vercel crons will return 401 in production.");
}
if (!env.TELEGRAM_WEBHOOK_SECRET?.trim()) {
  console.warn("TELEGRAM_WEBHOOK_SECRET missing — webhook is not secret-protected.");
}
if (!env.NEXT_PUBLIC_APP_URL?.trim() && !env.APP_PUBLIC_URL?.trim()) {
  console.warn("Set NEXT_PUBLIC_APP_URL or APP_PUBLIC_URL for Telegram photo URLs.");
}

if (ok) {
  console.log("Env structure OK (check placeholder warnings for production).");
  process.exit(0);
}
process.exit(1);
