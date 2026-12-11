import { describe, expect, it } from "vitest";

import { validateOutboundUrl } from "../lib/http/outbound-url";

describe("validateOutboundUrl", () => {
  const cases: Array<[string, boolean]> = [
    // Safe public URLs
    ["https://lidarr.example.com:8686", true],
    ["http://192.168.1.50:8686", true],
    ["http://10.0.0.5:8686", true],
    ["http://my-lidarr.lan:8686", true],
    ["https://jellyfin.example.com:8096", true],

    // Loopback IPv4
    ["http://127.0.0.1:8686", false],
    ["http://127.0.0.1/", false],
    ["http://0.0.0.0:8686", false],

    // Link-local
    ["http://169.254.169.254/latest/meta-data/", false],

    // Localhost by name
    ["http://localhost:8686", false],
    ["http://localhost.localdomain:8686", false],

    // IPv6 loopback
    ["http://[::1]:8686", false],
    ["http://[0:0:0:0:0:0:0:1]:8686", false],

    // IPv4-mapped IPv6 loopback
    ["http://[::ffff:127.0.0.1]:8686", false],
    ["http://[::FFFF:127.0.0.1]:8686", false],
    ["http://[0:0:0:0:0:ffff:7f00:1]:8686", false],
    ["http://[::ffff:7f00:0001]:8686", false],

    // Link-local IPv6
    ["http://[fe80::1]:8686", false],
    ["http://[fe80:1234::1]:8686", false],
    ["http://[feab::1]:8686", false],
    ["http://[febf:ffff::1]:8686", false],

    // Non-HTTP schemes
    ["ftp://127.0.0.1/", false],
    ["file:///etc/passwd", false],

    // Invalid URLs
    ["not-a-url", false],
    ["", false],
  ];

  it.each(cases)("treats %s as %s", (url, expected) => {
    expect(validateOutboundUrl(url).safe).toBe(expected);
  });

  it("honours the test-only loopback bypass", () => {
    delete process.env.MELODARR_ALLOW_LOOPBACK_UPSTREAM;
    process.env.MELODARR_ALLOW_LOOPBACK_UPSTREAM = "true";
    expect(validateOutboundUrl("http://127.0.0.1:8686").safe).toBe(true);
    delete process.env.MELODARR_ALLOW_LOOPBACK_UPSTREAM;
  });

  it("rejects non-http schemes even with bypass", () => {
    delete process.env.MELODARR_ALLOW_LOOPBACK_UPSTREAM;
    process.env.MELODARR_ALLOW_LOOPBACK_UPSTREAM = "true";
    expect(validateOutboundUrl("file:///etc/passwd").safe).toBe(false);
    delete process.env.MELODARR_ALLOW_LOOPBACK_UPSTREAM;
  });
});
