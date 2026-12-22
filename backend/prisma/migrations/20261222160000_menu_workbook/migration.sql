ALTER TABLE "MenuItem"
 ADD COLUMN "itemCode" VARCHAR(64),
 ADD COLUMN "preparationMinutes" INTEGER CHECK ("preparationMinutes" BETWEEN 0 AND 1440),
 ADD COLUMN "displayOrder" INTEGER NOT NULL DEFAULT 0 CHECK ("displayOrder" BETWEEN 0 AND 999999);
UPDATE "MenuItem" SET "itemCode" = upper(id::text);
ALTER TABLE "MenuItem" ALTER COLUMN "itemCode" SET NOT NULL,
 ALTER COLUMN "itemCode" SET DEFAULT upper(gen_random_uuid()::text),
 ADD CONSTRAINT "MenuItem_code_format" CHECK ("itemCode" ~ '^[A-Z0-9][A-Z0-9._-]{0,63}$');
CREATE UNIQUE INDEX "MenuItem_restaurantId_itemCode_key" ON "MenuItem"("restaurantId","itemCode");
CREATE INDEX "MenuItem_restaurantId_categoryId_displayOrder_idx" ON "MenuItem"("restaurantId","categoryId","displayOrder");
