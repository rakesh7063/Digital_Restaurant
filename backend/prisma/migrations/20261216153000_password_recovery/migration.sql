ALTER TABLE "User" ADD COLUMN "resetDigest" VARCHAR(64), ADD COLUMN "resetExpiresAt" TIMESTAMPTZ(3);
CREATE UNIQUE INDEX "User_resetDigest_key" ON "User"("resetDigest");
