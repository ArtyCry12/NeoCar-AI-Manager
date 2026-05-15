import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const envText = readFileSync(join(root, ".env.local"), "utf8");
const env = {};
for (const line of envText.split("\n")) {
  const t = line.trim();
  if (!t || t.startsWith("#")) continue;
  const i = t.indexOf("=");
  if (i === -1) continue;
  env[t.slice(0, i)] = t.slice(i + 1).replace(/^"|"$/g, "");
}

const base = (env.NEXT_PUBLIC_APP_URL ?? "https://neo-car-ai-manager.vercel.app").replace(
  /\/$/,
  "",
);
const url = `${base}/api/telegram/webhook`;
const body = {
  url,
  allowed_updates: ["message", "callback_query"],
  ...(env.TELEGRAM_WEBHOOK_SECRET
    ? { secret_token: env.TELEGRAM_WEBHOOK_SECRET }
    : {}),
};

const res = await fetch(
  `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/setWebhook`,
  {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  },
);
const json = await res.json();
console.log(json);
if (!json.ok) process.exit(1);
