BEGIN;
-- CreateEnum
CREATE TYPE "VerificationStatus" AS ENUM ('DRAFT', 'PENDING', 'APPROVED', 'REJECTED', 'EXPIRED');

-- AlterTable
ALTER TABLE "Restaurant" ADD COLUMN     "approvalMinutes" INTEGER NOT NULL DEFAULT 3;

-- CreateTable
CREATE TABLE "PendingOrderRequest" (
    "id" UUID NOT NULL,
    "restaurantId" UUID NOT NULL,
    "tableId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "submittedAt" TIMESTAMPTZ(3),
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "reviewedAt" TIMESTAMPTZ(3),
    "reviewerId" UUID,
    "status" "VerificationStatus" NOT NULL DEFAULT 'DRAFT',
    "reference" VARCHAR(10) NOT NULL,
    "digest" CHAR(64) NOT NULL,
    "browser" CHAR(64) NOT NULL,
    "sessionDigest" CHAR(64) NOT NULL,
    "qrDigest" CHAR(64) NOT NULL,
    "items" JSONB NOT NULL DEFAULT '[]',
    "notes" VARCHAR(300),
    "quote" CHAR(64),
    "total" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "requestId" UUID,
    "reason" VARCHAR(200),
    "joining" BOOLEAN NOT NULL DEFAULT false,
    "sessionId" UUID,
    "orderId" UUID,

    CONSTRAINT "PendingOrderRequest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PendingOrderRequest_digest_key" ON "PendingOrderRequest"("digest");

-- CreateIndex
CREATE UNIQUE INDEX "PendingOrderRequest_sessionDigest_key" ON "PendingOrderRequest"("sessionDigest");

-- CreateIndex
CREATE INDEX "PendingOrderRequest_restaurantId_status_submittedAt_idx" ON "PendingOrderRequest"("restaurantId", "status", "submittedAt");

-- CreateIndex
CREATE INDEX "PendingOrderRequest_restaurantId_tableId_status_idx" ON "PendingOrderRequest"("restaurantId", "tableId", "status");

-- CreateIndex
CREATE INDEX "PendingOrderRequest_restaurantId_sessionId_idx" ON "PendingOrderRequest"("restaurantId", "sessionId");

-- CreateIndex
CREATE INDEX "PendingOrderRequest_restaurantId_reviewerId_idx" ON "PendingOrderRequest"("restaurantId", "reviewerId");

-- CreateIndex
CREATE INDEX "PendingOrderRequest_restaurantId_browser_createdAt_idx" ON "PendingOrderRequest"("restaurantId", "browser", "createdAt");

-- CreateIndex
CREATE INDEX "PendingOrderRequest_status_expiresAt_idx" ON "PendingOrderRequest"("status", "expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "PendingOrderRequest_restaurantId_id_key" ON "PendingOrderRequest"("restaurantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "PendingOrderRequest_restaurantId_reference_key" ON "PendingOrderRequest"("restaurantId", "reference");

-- CreateIndex
CREATE UNIQUE INDEX "PendingOrderRequest_restaurantId_browser_requestId_key" ON "PendingOrderRequest"("restaurantId", "browser", "requestId");

-- CreateIndex
CREATE UNIQUE INDEX "PendingOrderRequest_restaurantId_orderId_key" ON "PendingOrderRequest"("restaurantId", "orderId");

-- AddForeignKey
ALTER TABLE "PendingOrderRequest" ADD CONSTRAINT "PendingOrderRequest_restaurantId_tableId_fkey" FOREIGN KEY ("restaurantId", "tableId") REFERENCES "RestaurantTable"("restaurantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PendingOrderRequest" ADD CONSTRAINT "PendingOrderRequest_restaurantId_reviewerId_fkey" FOREIGN KEY ("restaurantId", "reviewerId") REFERENCES "User"("restaurantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PendingOrderRequest" ADD CONSTRAINT "PendingOrderRequest_restaurantId_sessionId_fkey" FOREIGN KEY ("restaurantId", "sessionId") REFERENCES "TableSession"("restaurantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PendingOrderRequest" ADD CONSTRAINT "PendingOrderRequest_restaurantId_orderId_fkey" FOREIGN KEY ("restaurantId", "orderId") REFERENCES "Order"("restaurantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Restaurant" ADD CONSTRAINT approval_range CHECK ("approvalMinutes" BETWEEN 1 AND 15);
ALTER TABLE "PendingOrderRequest" ADD CONSTRAINT request_state CHECK (
  (NOT joining OR ("sessionId" IS NOT NULL AND "orderId" IS NULL))
  AND (status <> 'APPROVED' OR ("sessionId" IS NOT NULL AND "reviewerId" IS NOT NULL AND (joining OR "orderId" IS NOT NULL)))
);
ALTER TABLE "PendingOrderRequest" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "PendingOrderRequest" FROM PUBLIC;
DO $acl$
DECLARE api_role text;
BEGIN
  FOR api_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role') LOOP
    EXECUTE format('REVOKE ALL ON TABLE public."PendingOrderRequest" FROM %I',api_role);
  END LOOP;
END
$acl$;
COMMIT;
