import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";

describe("discover landing state", () => {
  it("does not import or render the onboarding empty state", async () => {
    const source = await readFile(
      new URL("../components/discover-client.tsx", import.meta.url),
      "utf8"
    );

    expect(source).not.toContain('import { EmptyDiscoverState }');
    expect(source).not.toContain("<EmptyDiscoverState />");
  });

  it("keeps release search titles wrapping instead of forcing one-line truncation", async () => {
    const source = await readFile(
      new URL("../components/discover-client.tsx", import.meta.url),
      "utf8"
    );

    expect(source).toContain("line-clamp-3 break-words");
    expect(source).not.toContain("truncate text-base font-medium tracking-tight");
  });

  it("keeps the freshly added coverflow circular instead of a flat stack", async () => {
    const source = await readFile(
      new URL("../components/discover-client.tsx", import.meta.url),
      "utf8"
    );

    expect(source).toContain("getCircularCoverflowOffset");
    expect(source).toContain("COVERFLOW_EDGE_TUCK_PX");
    expect(source).toContain("getCoverflowLayer(offset)");
    expect(source).not.toContain("zIndex: 20 - distance");
  });

  it("only renders the discover empty-state helper copy when the library is disconnected", async () => {
    const source = await readFile(
      new URL("../components/discover-client.tsx", import.meta.url),
      "utf8"
    );

    expect(source).toContain('{homeData.libraryStatus === "connected" ? "No recent library additions yet." : statusLabel}');
    expect(source).toContain('{homeData.libraryStatus !== "connected" ? (');
    expect(source).toContain("{getDiscoverHomeEmptyCopy(homeData.libraryStatus)}");
  });

  it("keeps discover snapshots in a single owner (history state)", async () => {
    const source = await readFile(
      new URL("../components/discover-client.tsx", import.meta.url),
      "utf8"
    );

    expect(source).not.toContain("sessionStorage");
    expect(source).not.toContain("cachedSnapshots");
    expect(source).not.toContain("MAX_STORED_DISCOVER_SNAPSHOTS");
    expect(source).toContain("const snapshot = historyState?.discoverSnapshot;");
  });

  it("writes every discover snapshot into history state instead of a side cache", async () => {
    const source = await readFile(
      new URL("../components/discover-client.tsx", import.meta.url),
      "utf8"
    );

    expect(source).toContain('writeDiscoverHistory("push", nextHref, nextSnapshot);');
    expect(source).toContain("window.history.pushState");
    expect(source).not.toContain("storeDiscoverSnapshot");
  });
});
