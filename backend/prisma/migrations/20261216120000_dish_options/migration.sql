BEGIN;
ALTER TABLE "MenuItem" ADD COLUMN sizes JSONB NOT NULL DEFAULT '[]', ADD COLUMN extras JSONB NOT NULL DEFAULT '[]';
ALTER TABLE "CartItem" ADD COLUMN variant TEXT NOT NULL DEFAULT '';
ALTER TABLE "OrderItem" ADD COLUMN variant TEXT NOT NULL DEFAULT '';
DROP INDEX "CartItem_restaurantId_sessionId_menuItemId_key";
DROP INDEX "OrderItem_restaurantId_orderId_menuItemId_key";
CREATE UNIQUE INDEX "CartItem_restaurantId_sessionId_menuItemId_variant_key" ON "CartItem"("restaurantId","sessionId","menuItemId",variant);
CREATE UNIQUE INDEX "OrderItem_restaurantId_orderId_menuItemId_variant_key" ON "OrderItem"("restaurantId","orderId","menuItemId",variant);
COMMIT;
