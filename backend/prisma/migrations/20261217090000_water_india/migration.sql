BEGIN;
ALTER TABLE "RestaurantSettings" ADD COLUMN "waterPrice" DECIMAL(10,2) NOT NULL DEFAULT 0 CHECK ("waterPrice" >= 0),
 ALTER COLUMN "timeZone" SET DEFAULT 'Asia/Kolkata';
UPDATE "RestaurantSettings" SET "timeZone"='Asia/Kolkata' WHERE "timeZone" <> 'Asia/Kolkata';
ALTER TABLE "ServiceRequest" ADD COLUMN "waterPrice" DECIMAL(10,2) NOT NULL DEFAULT 0 CHECK ("waterPrice" >= 0 AND (kind = 'WATER' OR "waterPrice" = 0));
ALTER TABLE "OrderItem" ALTER COLUMN "menuItemId" DROP NOT NULL,
 ADD CONSTRAINT "OrderItem_water_only" CHECK ("menuItemId" IS NOT NULL OR (variant = 'water' AND name = 'Water' AND quantity = 1));
COMMIT;
