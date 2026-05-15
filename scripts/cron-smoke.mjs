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
const secret = env.CRON_SECRET;
const paths = [
  "/api/cron/admin-digest",
  "/api/cron/client-nudges",
];

for (const path of paths) {
  const res = await fetch(`${base}${path}`, {
    headers: { Authorization: `Bearer ${secret}` },
  });
  const body = await res.json();
  console.log(path, res.status, body);
}
