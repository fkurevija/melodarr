import { NextRequest } from "next/server";

import { env } from "@/lib/env";

export const clientIp = (req: NextRequest): string => {
  if (!env.trustedProxy) return "direct";

  const forwarded = req.headers.get("x-forwarded-for");
  if (!forwarded) return "direct";

  // Use the first hop: when behind a trusted proxy, X-Forwarded-For lists the
  // original client first, then each proxy. Taking the last hop would let a
  // client append its own address to evade per-IP rate limits.
  const hops = forwarded.split(",").map((value) => value.trim()).filter(Boolean);
  return hops[0] ?? "direct";
};
