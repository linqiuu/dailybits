-- Preserve IDs, subscriptions, cache keys and delivery history during the cutover.
BEGIN;
ALTER TABLE "DigestSubscription" ALTER COLUMN "digestType" TYPE TEXT USING "digestType"::text;
ALTER TABLE "DigestCache" ALTER COLUMN "digestType" TYPE TEXT USING "digestType"::text;
ALTER TABLE "DigestPushLog" ALTER COLUMN "digestType" TYPE TEXT USING "digestType"::text;
DROP TYPE "DigestType";
CREATE TABLE "DigestChannel" (
  "id" TEXT PRIMARY KEY,
  "title" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "repository" TEXT NOT NULL,
  "position" INTEGER NOT NULL,
  "active" BOOLEAN NOT NULL DEFAULT TRUE
);
COMMIT;
