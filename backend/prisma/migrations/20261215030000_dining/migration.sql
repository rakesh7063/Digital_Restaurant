-- CreateTable
CREATE TABLE "RestaurantTable" (
    "id" UUID NOT NULL,
    "restaurantId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "capacity" INTEGER NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "qrCode" VARCHAR(43) NOT NULL,

    CONSTRAINT "RestaurantTable_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TableSession" (
    "id" UUID NOT NULL,
    "restaurantId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "tableId" UUID NOT NULL,
    "digest" CHAR(64) NOT NULL,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "closedAt" TIMESTAMPTZ(3),

    CONSTRAINT "TableSession_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "RestaurantTable_qrCode_key" ON "RestaurantTable"("qrCode");

-- CreateIndex
CREATE UNIQUE INDEX "RestaurantTable_restaurantId_id_key" ON "RestaurantTable"("restaurantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "RestaurantTable_restaurantId_name_key" ON "RestaurantTable"("restaurantId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "TableSession_digest_key" ON "TableSession"("digest");

-- CreateIndex
CREATE INDEX "TableSession_restaurantId_tableId_expiresAt_idx" ON "TableSession"("restaurantId", "tableId", "expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "TableSession_restaurantId_id_key" ON "TableSession"("restaurantId", "id");

-- AddForeignKey
ALTER TABLE "RestaurantTable" ADD CONSTRAINT "RestaurantTable_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TableSession" ADD CONSTRAINT "TableSession_restaurantId_tableId_fkey" FOREIGN KEY ("restaurantId", "tableId") REFERENCES "RestaurantTable"("restaurantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "RestaurantTable" ADD CONSTRAINT "valid_capacity" CHECK ("capacity" BETWEEN 1 AND 100);
CREATE UNIQUE INDEX "one_open_session_per_table" ON "TableSession" ("restaurantId","tableId") WHERE "closedAt" IS NULL;
