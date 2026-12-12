import { NextRequest } from "next/server";

import { env } from "@/lib/env";

export const clientIp = (req: NextRequest): string => {
  // When behind an untrusted proxy, fall back to direct connection IP
  // via header or connection info; for now, allow the rate limit to apply
  // using a placeholder that triggers IP-based limiting.
  const forwarded = req.headers.get("x-forwarded-for");
  if (!forwarded) return "direct";
  const hops = forwarded.split(",").map((value) => value.trim()).filter(Boolean);
  return hops.at(-1) || "direct";
};
