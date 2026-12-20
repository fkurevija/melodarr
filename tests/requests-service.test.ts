import { beforeEach, describe, expect, it, vi } from "vitest";
import { RequestStatus, RequestType } from "@prisma/client";

const prismaRequest = {
  findFirst: vi.fn(),
  findMany: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  updateMany: vi.fn(),
  findUnique: vi.fn()
};

const getRuntimeConfig = vi.fn();

const clientInstance = {
  getExistingArtistByForeignId: vi.fn(),
  getEffectiveAddDefaults: vi.fn(),
  getExistingAlbumByForeignId: vi.fn(),
  addArtist: vi.fn(),
  getAlbumsByArtistId: vi.fn(),
  getAlbumsByArtistForeignId: vi.fn(),
  getAlbumById: vi.fn(),
  isAlbumFullyAvailable: vi.fn(),
  setAlbumsMonitored: vi.fn(),
  triggerAlbumSearch: vi.fn(),
  addAlbum: vi.fn()
};

const LidarrClient = vi.fn(function LidarrClientMock() {
  return clientInstance;
});

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    request: prismaRequest
  }
}));

vi.mock("@/lib/settings/store", () => ({
  getRuntimeConfig
}));

vi.mock("@/lib/lidarr/client", () => ({
  LidarrClient
}));

describe("request service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("adds the artist shell, then monitors and searches only the selected release", async () => {
    prismaRequest.findFirst.mockResolvedValue(null);
    prismaRequest.create
      .mockResolvedValueOnce({
        id: "request-1",
        requestType: RequestType.ALBUM,
        artistName: "U2",
        albumTitle: "War",
        status: RequestStatus.APPROVED
      });
    prismaRequest.update.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
      id: "request-1",
      requestType: RequestType.ALBUM,
      artistName: "U2",
      albumTitle: "War",
      ...data
    }));

    getRuntimeConfig.mockResolvedValue({
      lidarrUrl: "http://lidarr",
      lidarrApiKey: "test-key",
      lidarrRootFolder: "/music",
      lidarrQualityProfileId: 7,
      lidarrMetadataProfileId: 3,
      requestAutoApprove: true
    });

    clientInstance.getExistingArtistByForeignId.mockResolvedValue(null);
    clientInstance.getEffectiveAddDefaults.mockResolvedValue({
      rootFolderPath: "/music",
      qualityProfileId: 7,
      metadataProfileId: 3
    });
    clientInstance.getExistingAlbumByForeignId.mockResolvedValue(null);
    clientInstance.addArtist.mockResolvedValue({
      id: 41,
      artistName: "U2",
      foreignArtistId: "artist-u2",
      qualityProfileId: 7,
      metadataProfileId: 3,
      rootFolderPath: "/music"
    });
    clientInstance.getAlbumsByArtistId.mockResolvedValue([
      {
        id: 99,
        title: "War",
        foreignAlbumId: "album-war",
        artistName: "U2",
        foreignArtistId: "artist-u2"
      }
    ]);
    clientInstance.getAlbumById.mockResolvedValue({
      id: 99,
      title: "War",
      foreignAlbumId: "album-war",
      artist: {
        artistName: "U2",
        foreignArtistId: "artist-u2"
      }
    });
    clientInstance.setAlbumsMonitored.mockResolvedValue(undefined);
    clientInstance.triggerAlbumSearch.mockResolvedValue(undefined);

    const { createAlbumRequest } = await import("../lib/requests/service");
    const result = await createAlbumRequest({
      requestedById: "user-1",
      artistName: "U2",
      albumTitle: "War",
      foreignArtistId: "artist-u2",
      foreignAlbumId: "album-war"
    });

    expect(clientInstance.addArtist).toHaveBeenCalledWith(
      expect.objectContaining({
        artistName: "U2",
        foreignArtistId: "artist-u2",
        monitorMode: "none",
        monitored: false,
        searchForMissingAlbums: false
      })
    );
    expect(clientInstance.setAlbumsMonitored).toHaveBeenCalledWith([99], true);
    expect(clientInstance.triggerAlbumSearch).toHaveBeenCalledWith([99]);
    expect(clientInstance.addAlbum).not.toHaveBeenCalled();
    expect(result.request).toMatchObject({
      status: RequestStatus.SUBMITTED,
      lidarrArtistId: 41,
      lidarrAlbumId: 99
    });
  });

  it("monitors existing unmonitored albums and marks request as SUBMITTED, not ALREADY_EXISTS", async () => {
    prismaRequest.findFirst.mockResolvedValue(null);
    prismaRequest.create.mockResolvedValueOnce({
      id: "request-2",
      requestType: RequestType.ALBUM,
      artistName: "U2",
      albumTitle: "War",
      status: RequestStatus.APPROVED
    });
    prismaRequest.update.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
      id: "request-2",
      requestType: RequestType.ALBUM,
      ...data
    }));

    getRuntimeConfig.mockResolvedValue({
      lidarrUrl: "http://lidarr",
      lidarrApiKey: "test-key",
      requestAutoApprove: true
    });

    clientInstance.getExistingArtistByForeignId.mockResolvedValue({
      id: 41,
      artistName: "U2",
      foreignArtistId: "artist-u2"
    });

    clientInstance.getEffectiveAddDefaults.mockResolvedValue({
      rootFolderPath: "/music",
      qualityProfileId: 7,
      metadataProfileId: 3
    });

    clientInstance.getExistingAlbumByForeignId.mockResolvedValue({
      id: 99,
      title: "War",
      foreignAlbumId: "album-war",
      monitored: false
    });

    clientInstance.setAlbumsMonitored.mockResolvedValue(undefined);
    clientInstance.triggerAlbumSearch.mockResolvedValue(undefined);

    const { createAlbumRequest } = await import("../lib/requests/service");
    const result = await createAlbumRequest({
      requestedById: "user-1",
      artistName: "U2",
      albumTitle: "War",
      foreignArtistId: "artist-u2",
      foreignAlbumId: "album-war"
    });

    // We shouldn't add an artist because getExistingAlbumByForeignId succeeds and returns early
    expect(clientInstance.addArtist).not.toHaveBeenCalled();
    expect(clientInstance.setAlbumsMonitored).toHaveBeenCalledWith([99], true);
    expect(clientInstance.triggerAlbumSearch).toHaveBeenCalledWith([99]);
    expect(result.request).toMatchObject({
      status: RequestStatus.SUBMITTED,
      lidarrArtistId: 41,
      lidarrAlbumId: 99
    });
  });

  it("marks submitted album requests as COMPLETED when Lidarr reports full availability", async () => {
    prismaRequest.findMany.mockResolvedValue([
      {
        id: "request-3",
        requestType: RequestType.ALBUM,
        status: RequestStatus.SUBMITTED,
        lidarrAlbumId: 99
      }
    ]);
    prismaRequest.updateMany.mockResolvedValue({ count: 1 });

    getRuntimeConfig.mockResolvedValue({
      lidarrUrl: "http://lidarr",
      lidarrApiKey: "test-key"
    });

    clientInstance.getAlbumById.mockResolvedValue({
      id: 99,
      title: "1984",
      statistics: {
        trackFileCount: 10,
        trackCount: 10
      }
    });
    clientInstance.isAlbumFullyAvailable.mockReturnValue(true);

    const { syncSubmittedAlbumRequests } = await import("../lib/requests/service");
    const result = await syncSubmittedAlbumRequests();

    expect(clientInstance.getAlbumById).toHaveBeenCalledWith(99);
    expect(clientInstance.isAlbumFullyAvailable).toHaveBeenCalledWith(
      expect.objectContaining({ id: 99 })
    );
    expect(prismaRequest.updateMany).toHaveBeenCalledWith({
      where: { id: "request-3", status: RequestStatus.SUBMITTED },
      data: {
        status: RequestStatus.COMPLETED,
        failureReason: null
      }
    });
    expect(result).toEqual(["request-3"]);
  });

  it("leaves submitted album requests as SUBMITTED when Lidarr does not report full availability", async () => {
    prismaRequest.findMany.mockResolvedValue([
      {
        id: "request-4",
        requestType: RequestType.ALBUM,
        status: RequestStatus.SUBMITTED,
        lidarrAlbumId: 44
      }
    ]);

    getRuntimeConfig.mockResolvedValue({
      lidarrUrl: "http://lidarr",
      lidarrApiKey: "test-key"
    });

    clientInstance.getAlbumById.mockResolvedValue({
      id: 44,
      title: "1984",
      statistics: {
        trackFileCount: 1,
        trackCount: 10
      }
    });
    clientInstance.isAlbumFullyAvailable.mockReturnValue(false);

    const { syncSubmittedAlbumRequests } = await import("../lib/requests/service");
    const result = await syncSubmittedAlbumRequests();

    expect(prismaRequest.update).not.toHaveBeenCalled();
    expect(result).toEqual([]);
  });

  it("returns the existing request when a concurrent insert loses the unique race (P2002)", async () => {
    // Pre-check finds nothing, but the insert hits the partial unique index
    // because a concurrent request committed first; the service must re-query
    // and return that request as a duplicate instead of throwing a 500.
    const existing = {
      id: "request-existing",
      requestType: RequestType.ALBUM,
      artistName: "U2",
      albumTitle: "War",
      status: RequestStatus.SUBMITTED
    };

    prismaRequest.findFirst
      .mockResolvedValueOnce(null) // initial pre-check: no duplicate
      .mockResolvedValueOnce(existing); // re-query after P2002: found it

    prismaRequest.create.mockRejectedValueOnce(
      Object.assign(new Error("Unique constraint failed"), { code: "P2002" })
    );

    getRuntimeConfig.mockResolvedValue({ requestAutoApprove: false });

    const { createAlbumRequest } = await import("../lib/requests/service");
    const result = await createAlbumRequest({
      requestedById: "user-1",
      artistName: "U2",
      albumTitle: "War",
      foreignArtistId: "artist-u2",
      foreignAlbumId: "album-war"
    });

    expect(result.duplicate).toBe(true);
    expect(result.request).toMatchObject({ id: "request-existing" });
    // The losing insert must not have been submitted to Lidarr.
    expect(prismaRequest.create).toHaveBeenCalledTimes(1);
  });

  it("returns the existing artist request when a concurrent insert loses the unique race (P2002)", async () => {
    const existing = {
      id: "request-artist-existing",
      requestType: RequestType.ARTIST,
      artistName: "U2",
      status: RequestStatus.PENDING
    };

    prismaRequest.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(existing);

    prismaRequest.create.mockRejectedValueOnce(
      Object.assign(new Error("Unique constraint failed"), { code: "P2002" })
    );

    getRuntimeConfig.mockResolvedValue({ requestAutoApprove: false });

    const { createArtistRequest } = await import("../lib/requests/service");
    const result = await createArtistRequest({
      requestedById: "user-1",
      artistName: "U2",
      foreignArtistId: "artist-u2"
    });

    expect(result.duplicate).toBe(true);
    expect(result.request).toMatchObject({ id: "request-artist-existing" });
    expect(prismaRequest.create).toHaveBeenCalledTimes(1);
  });

  it("returns the existing request when a concurrent name-fallback insert loses the unique race (P2002)", async () => {
    // No foreignAlbumId -> the album matches on (artistName, albumTitle).
    // The partial unique index request_active_album_name_uq should reject the
    // second concurrent insert; the service must re-query and return it.
    const existing = {
      id: "request-name-existing",
      requestType: RequestType.ALBUM,
      artistName: "U2",
      albumTitle: "War",
      status: RequestStatus.SUBMITTED
    };

    prismaRequest.findFirst
      .mockResolvedValueOnce(null) // initial pre-check: no duplicate
      .mockResolvedValueOnce(existing); // re-query after P2002: found it by name

    prismaRequest.create.mockRejectedValueOnce(
      Object.assign(new Error("Unique constraint failed"), { code: "P2002" })
    );

    getRuntimeConfig.mockResolvedValue({ requestAutoApprove: false });

    const { createAlbumRequest } = await import("../lib/requests/service");
    const result = await createAlbumRequest({
      requestedById: "user-1",
      artistName: "U2",
      albumTitle: "War"
      // deliberately no foreignAlbumId / foreignArtistId
    });

    expect(result.duplicate).toBe(true);
    expect(result.request).toMatchObject({ id: "request-name-existing" });
    expect(prismaRequest.create).toHaveBeenCalledTimes(1);
  });
});