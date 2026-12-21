-- Close the residual TOCTOU race for the album name-fallback path.
--
-- The 20261220000000 migration added partial unique indexes on foreignArtistId
-- and foreignAlbumId, but those columns are nullable: SQL unique indexes permit
-- multiple NULLs, so two concurrent requests that fall back to matching on
-- (artistName, albumTitle) with foreignAlbumId IS NULL can both pass the
-- pre-check and both insert.
--
-- This index makes the name-fallback insert atomic. Scoped by requestType and
-- the ACTIVE statuses so artist/album rows never collide and terminal
-- requests (FAILED/COMPLETED/REJECTED) don't block legitimate retries.
--
-- Matches the existing hasDuplicateAlbumRequest fallback semantics
-- (artistName + albumTitle) exactly; Prisma cannot express partial indexes, so
-- this lives in a raw migration applied via `prisma migrate deploy`.

CREATE UNIQUE INDEX IF NOT EXISTS request_active_album_name_uq
  ON "Request" ("artistName", "albumTitle")
  WHERE "requestType" = 'ALBUM'
    AND "foreignAlbumId" IS NULL
    AND "status" IN ('PENDING', 'APPROVED', 'SUBMITTED', 'ALREADY_EXISTS');