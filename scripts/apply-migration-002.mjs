/**
 * Applies 002_bot_v2.sql when SUPABASE_DB_URL (postgres URI) is set in .env.local.
 * Otherwise prints SQL path for Supabase SQL Editor.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const envPath = join(root, ".env.local");
let dbUrl = process.env.SUPABASE_DB_URL ?? "";

if (!dbUrl) {
  try {
    const envText = readFileSync(envPath, "utf8");
    for (const line of envText.split("\n")) {
      const t = line.trim();
      if (t.startsWith("SUPABASE_DB_URL=")) {
        dbUrl = t.slice("SUPABASE_DB_URL=".length).replace(/^"|"$/g, "");
      }
    }
  } catch {
    /* no .env.local */
  }
}

const sqlPath = join(root, "supabase", "migrations", "002_bot_v2.sql");
const sql = readFileSync(sqlPath, "utf8");

if (!dbUrl) {
  console.log("Set SUPABASE_DB_URL in .env.local (Project Settings → Database → URI), then re-run.");
  console.log("Or paste in Supabase SQL Editor:", sqlPath);
  process.exit(0);
}

const { default: pg } = await import("pg");
const client = new pg.Client({ connectionString: dbUrl, ssl: { rejectUnauthorized: false } });
await client.connect();
try {
  await client.query(sql);
  console.log("Migration 002_bot_v2 applied.");
} finally {
  await client.end();
}
