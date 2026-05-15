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

const base = env.NEXT_PUBLIC_APP_URL ?? "https://neo-car-ai-manager.vercel.app";
const res = await fetch(`${base.replace(/\/$/, "")}/api/telegram/setup`, {
  method: "POST",
  headers: { "x-setup-secret": env.CRON_SECRET },
});
const body = await res.json();
console.log(res.status, body);
if (!res.ok) process.exit(1);
