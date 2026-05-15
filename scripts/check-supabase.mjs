import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";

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

const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});

const { error: e1 } = await supabase.from("sessions").select("id").limit(1);
if (e1) {
  console.error("Supabase check failed:", e1.message);
  if (e1.message.includes("does not exist")) {
    console.error("Run supabase/migrations/001_omni_comm.sql in SQL Editor.");
  }
  process.exit(1);
}

const { error: e2 } = await supabase
  .from("sessions")
  .select("onboarding_done, interest_stage, client_profile")
  .limit(1);
if (e2) {
  console.error("Migration 002 not applied:", e2.message);
  console.error("Run supabase/migrations/002_bot_v2.sql in Supabase SQL Editor.");
  process.exit(1);
}

const { error: e3 } = await supabase
  .from("admin_notifications")
  .select("id")
  .limit(1);
if (e3) {
  console.error("admin_notifications table missing:", e3.message);
  console.error("Run supabase/migrations/002_bot_v2.sql in Supabase SQL Editor.");
  process.exit(1);
}

console.log("Supabase OK: v1 + v2 schema reachable.");
