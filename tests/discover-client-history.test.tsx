// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import type { DiscoverHomeData } from "@/lib/discover/home";

vi.mock("next/image", () => ({
  default: ({ alt, src }: { alt?: string; src: string }) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img alt={alt} src={typeof src === "string" ? src : undefined} />
  ),
}));

vi.mock("@/components/ui/toast-provider", () => ({
  useToast: () => ({ error: vi.fn(), info: vi.fn(), success: vi.fn() }),
}));

// useSearchParams reflects the current browser URL so history navigation can be simulated.
let currentSearch = "q=term-0";
vi.mock("next/navigation", () => ({
  usePathname: () => "/discover",
  useSearchParams: () => new URLSearchParams(currentSearch),
}));

class IntersectionObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords() {
    return [];
  }
}

type HistoryState = Record<string, unknown>;

const homeData: DiscoverHomeData = {
  freshPickCount: 0,
  queuedRequestCount: 0,
  readyToPlayCount: 0,
  freshThisWeek: [],
  libraryStatus: "not_configured"
};

type ReleaseSnapshot = {
  query: string;
  filter: "all";
  sort: string;
  results: { artists: unknown[]; albums: unknown[]; singles: unknown[] };
};

const makeSnapshot = (term: number): ReleaseSnapshot => ({
  query: `term-${term}`,
  filter: "all",
  sort: "newest",
  results: {
    artists: [],
    albums: [
      {
        title: `unique-album-term-${term}`,
        artistName: `Artist ${term}`,
        foreignAlbumId: `album-${term}`,
        foreignArtistId: `artist-${term}`,
        releaseDate: "2020-01-01"
      }
    ],
    singles: []
  }
});

function navigateTo(search: string, snapshot: ReleaseSnapshot) {
  currentSearch = search;
  const url = "/discover" + (search ? "?" + search : "");
  window.history.replaceState(
    { discoverSnapshot: snapshot } as HistoryState,
    "",
    url
  );
}

describe("discover snapshot back navigation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("IntersectionObserver", IntersectionObserverStub);
    currentSearch = "q=term-0";
    window.history.replaceState(
      { discoverSnapshot: makeSnapshot(0) } as HistoryState,
      "",
      "/discover?q=term-0"
    );
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("restores a snapshot past the old 20-entry bound from history state", async () => {
    const { DiscoverClient } = await import("@/components/discover-client");
    const { rerender } = render(<DiscoverClient homeData={homeData} />);

    expect(screen.getByText("unique-album-term-0")).toBeInstanceOf(HTMLElement);

    // Push 24 more snapshots, going past the former 20-entry storage bound.
    for (let i = 1; i < 25; i++) {
      currentSearch = `q=term-${i}`;
      window.history.pushState(
        { discoverSnapshot: makeSnapshot(i) } as HistoryState,
        "",
        `/discover?q=term-${i}`
      );
      rerender(<DiscoverClient homeData={homeData} />);
    }

    expect(screen.getByText("unique-album-term-24")).toBeInstanceOf(HTMLElement);

    // Navigate back to the first entry: its snapshot must still restore.
    navigateTo("q=term-0", makeSnapshot(0));
    rerender(<DiscoverClient homeData={homeData} />);

    expect(screen.getByText("unique-album-term-0")).toBeInstanceOf(HTMLElement);
    expect(screen.queryByText("unique-album-term-24")).toBeNull();
  });
});
