-- Partial unique indexes close the TOCTOU race in request creation: two
-- concurrent requests can both pass the pre-check in lib/requests/service.ts
-- and both insert. These make the database reject the second ACTIVE request
-- for the same artist/album, which the service surfaces as an existing
-- duplicate instead of a 500.
--
-- Scoped by requestType so artist and album rows never collide, and by the
-- ACTIVE statuses so terminal requests (FAILED/COMPLETED/REJECTED) don't block
-- legitimate retries. Prisma cannot express partial indexes in schema.prisma,
-- so this lives in a raw migration; deploys use `prisma migrate deploy`
-- (not `db push`), which applies it without drift.

CREATE UNIQUE INDEX IF NOT EXISTS request_active_artist_uq
  ON "Request" ("foreignArtistId")
  WHERE "requestType" = 'ARTIST'
    AND "foreignArtistId" IS NOT NULL
    AND "status" IN ('PENDING', 'APPROVED', 'SUBMITTED', 'ALREADY_EXISTS');

CREATE UNIQUE INDEX IF NOT EXISTS request_active_album_uq
  ON "Request" ("foreignAlbumId")
  WHERE "requestType" = 'ALBUM'
    AND "foreignAlbumId" IS NOT NULL
    AND "status" IN ('PENDING', 'APPROVED', 'SUBMITTED', 'ALREADY_EXISTS');