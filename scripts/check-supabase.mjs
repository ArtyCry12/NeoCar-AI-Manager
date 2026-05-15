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

const { error } = await supabase.from("sessions").select("id").limit(1);
if (error) {
  console.error("Supabase check failed:", error.message);
  if (error.message.includes("does not exist")) {
    console.error("Run supabase/migrations/001_omni_comm.sql in SQL Editor.");
  }
  process.exit(1);
}
console.log("Supabase OK: sessions table reachable.");
