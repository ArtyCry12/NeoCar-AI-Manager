import type { NextRequest } from "next/server";
import { getEnv } from "@/env";

export function assertCronAuthorized(req: NextRequest): boolean {
  const env = getEnv();
  if (!env.CRON_SECRET) {
    return process.env.NODE_ENV === "development";
  }
  const secret = env.CRON_SECRET;
  const auth = req.headers.get("authorization");
  if (auth === `Bearer ${secret}`) return true;
  if (req.headers.get("x-cron-secret") === secret) return true;
  if (req.nextUrl.searchParams.get("secret") === secret) return true;
  return false;
}
