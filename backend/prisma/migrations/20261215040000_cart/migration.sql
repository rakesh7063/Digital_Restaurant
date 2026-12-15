-- CreateTable
CREATE TABLE "CartItem" (
    "id" UUID NOT NULL,
    "restaurantId" UUID NOT NULL,
    "sessionId" UUID NOT NULL,
    "menuItemId" UUID NOT NULL,
    "quantity" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "CartItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CartItem_restaurantId_menuItemId_idx" ON "CartItem"("restaurantId", "menuItemId");

-- CreateIndex
CREATE UNIQUE INDEX "CartItem_restaurantId_sessionId_menuItemId_key" ON "CartItem"("restaurantId", "sessionId", "menuItemId");

-- AddForeignKey
ALTER TABLE "CartItem" ADD CONSTRAINT "CartItem_restaurantId_sessionId_fkey" FOREIGN KEY ("restaurantId", "sessionId") REFERENCES "TableSession"("restaurantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CartItem" ADD CONSTRAINT "CartItem_restaurantId_menuItemId_fkey" FOREIGN KEY ("restaurantId", "menuItemId") REFERENCES "MenuItem"("restaurantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CartItem" ADD CONSTRAINT "cart_quantity" CHECK (quantity BETWEEN 1 AND 99);
