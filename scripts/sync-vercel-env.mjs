import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const envPath = join(root, ".env.local");

function parseEnv(path) {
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

const env = parseEnv(envPath);
const targets = ["production", "preview", "development"];

for (const [key, value] of Object.entries(env)) {
  for (const target of targets) {
    const r = spawnSync(
      "npx.cmd",
      ["vercel", "env", "add", key, target, "--force", "--yes"],
      {
        cwd: root,
        input: value,
        encoding: "utf8",
        stdio: ["pipe", "pipe", "pipe"],
        shell: true,
      },
    );
    if (r.status !== 0) {
      const err = (r.stderr || r.stdout || "").toString();
      if (!err.includes("already exists") && !err.includes("Updated")) {
        console.warn(`WARN ${key}@${target}:`, err.slice(0, 200));
      }
    } else {
      console.log(`OK ${key}@${target}`);
    }
  }
}

console.log("Env sync done.");
