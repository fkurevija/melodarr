import { isIP } from "node:net";

const normalizeHostname = (hostname: string): string =>
  hostname.trim().toLowerCase().replace(/^\[(.*)\]$/, "$1").replace(/\.+$/, "");

const isLoopbackIpv4 = (address: string): boolean => {
  const parts = address.split(".");
  if (parts.length !== 4 || parts.some((part) => !/^\d+$/.test(part))) {
    return false;
  }
  const first = Number.parseInt(parts[0], 10);
  // 127.x.x.x loopback, 0.0.0.0, and 169.254.x.x link-local (AWS metadata etc.)
  return first === 127 || first === 0 || (first === 169 && Number.parseInt(parts[1], 10) === 254);
};

const parseIpv6HexGroup = (value: string): number | null => {
  if (!/^[\da-f]{1,4}$/i.test(value)) return null;
  return Number.parseInt(value, 16);
};

const expandIpv6Address = (address: string): number[] | null => {
  const normalized = normalizeHostname(address);
  if (normalized.includes(".")) return null;

  const parts = normalized.split("::");
  if (parts.length > 2) return null;

  const left = parts[0]?.split(":").filter(Boolean) ?? [];
  const right = parts[1]?.split(":").filter(Boolean) ?? [];
  const missingGroups = 8 - (left.length + right.length);

  if ((parts.length === 1 && left.length !== 8) || missingGroups < 0) return null;

  const groups = [
    ...left,
    ...Array(parts.length === 2 ? missingGroups : 0).fill("0"),
    ...right,
  ];

  if (groups.length !== 8) return null;

  const parsedGroups = groups.map((group) => parseIpv6HexGroup(group));
  return parsedGroups.every((group) => group !== null) ? parsedGroups : null;
};

const isExpandedIpv6Loopback = (groups: number[]): boolean =>
  groups.slice(0, 7).every((group) => group === 0) && groups[7] === 1;

const isExpandedIpv6LinkLocal = (groups: number[]): boolean =>
  (groups[0] & 0xffc0) === 0xfe80;

const extractMappedIpv4Address = (address: string): string | null => {
  const normalized = normalizeHostname(address);
  const dottedQuadMatch = normalized.match(/(?:^|:)ffff:(\d+\.\d+\.\d+\.\d+)$/i);
  if (dottedQuadMatch) return dottedQuadMatch[1];

  const groups = expandIpv6Address(normalized);
  if (!groups) return null;

  const isMappedIpv4 =
    groups.slice(0, 5).every((group) => group === 0) && groups[5] === 0xffff;
  if (!isMappedIpv4) return null;

  return [groups[6] >> 8, groups[6] & 0xff, groups[7] >> 8, groups[7] & 0xff].join(".");
};

const isLoopbackIpAddress = (address: string): boolean => {
  const normalized = normalizeHostname(address);
  const family = isIP(normalized);

  if (family === 4) return isLoopbackIpv4(normalized);
  if (family === 6) {
    // ::1 and friends
    const groups = expandIpv6Address(normalized);
    if (groups) {
      if (isExpandedIpv6Loopback(groups) || isExpandedIpv6LinkLocal(groups)) return true;
    }
    // IPv4-mapped IPv6 loopback: ::ffff:127.0.0.1 expands to a hostname with
    // dots, which expandIpv6Address rejects — check the mapped form explicitly.
    const mappedIpv4 = extractMappedIpv4Address(normalized);
    if (mappedIpv4) return isLoopbackIpv4(mappedIpv4);
    return false;
  }

  const mappedIpv4 = extractMappedIpv4Address(normalized);
  return mappedIpv4 ? isLoopbackIpv4(mappedIpv4) : false;
};

export const isUnsafeOutboundHostname = (hostname: string): boolean => {
  const normalized = normalizeHostname(hostname);
  if (!normalized) return true;

  if (
    normalized === "localhost" ||
    normalized.startsWith("localhost.") ||
    normalized.endsWith(".localhost")
  ) {
    return true;
  }

  return isLoopbackIpAddress(normalized);
};

export const validateOutboundUrl = (url: string): { safe: boolean; hostname?: string } => {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return { safe: false };
    }

    const hostname = normalizeHostname(parsed.hostname);
    if (isUnsafeOutboundHostname(hostname)) {
      // Test/development escape hatch for e2e only (playwright.config.ts sets it
      // because the Lidarr mock runs on 127.0.0.1). Never copy this into a
      // production compose/.env — it disables the loopback SSRF guard.
      if (process.env.MELODARR_ALLOW_LOOPBACK_UPSTREAM === "true") {
        return { safe: true, hostname };
      }
      return { safe: false, hostname };
    }

    return { safe: true, hostname };
  } catch {
    return { safe: false };
  }
};
