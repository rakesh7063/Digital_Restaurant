-- AlterTable
ALTER TABLE "Restaurant" ADD COLUMN     "googleReviewUrl" VARCHAR(512),
ADD COLUMN     "minRatings" INTEGER NOT NULL DEFAULT 5;

-- CreateTable
CREATE TABLE "VisitRating" (
    "restaurantId" UUID NOT NULL,
    "billId" UUID NOT NULL,
    "stars" INTEGER NOT NULL,
    "status" VARCHAR(16) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "VisitRating_pkey" PRIMARY KEY ("restaurantId","billId")
);

-- CreateTable
CREATE TABLE "DishRating" (
    "restaurantId" UUID NOT NULL,
    "billId" UUID NOT NULL,
    "menuItemId" UUID NOT NULL,
    "stars" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DishRating_pkey" PRIMARY KEY ("restaurantId","billId","menuItemId")
);

-- CreateIndex
CREATE INDEX "VisitRating_restaurantId_status_createdAt_idx" ON "VisitRating"("restaurantId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "DishRating_restaurantId_menuItemId_idx" ON "DishRating"("restaurantId", "menuItemId");

-- AddForeignKey
ALTER TABLE "VisitRating" ADD CONSTRAINT "VisitRating_restaurantId_billId_fkey" FOREIGN KEY ("restaurantId", "billId") REFERENCES "Payment"("restaurantId", "billId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DishRating" ADD CONSTRAINT "DishRating_restaurantId_billId_fkey" FOREIGN KEY ("restaurantId", "billId") REFERENCES "VisitRating"("restaurantId", "billId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DishRating" ADD CONSTRAINT "DishRating_restaurantId_menuItemId_fkey" FOREIGN KEY ("restaurantId", "menuItemId") REFERENCES "MenuItem"("restaurantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Restaurant" ADD CONSTRAINT "rating_threshold" CHECK ("minRatings" BETWEEN 1 AND 10000);
ALTER TABLE "DishRating" ADD CONSTRAINT "dish_score" CHECK ("stars" BETWEEN 1 AND 5);
ALTER TABLE "VisitRating" ADD CONSTRAINT "visit_score" CHECK (("stars" IN (1,2) AND "status" IN ('OPEN','ACKNOWLEDGED','INVESTIGATING','RESOLVED')) OR ("stars"=3 AND "status"='REVIEW') OR ("stars" IN (4,5) AND "status"='POSITIVE'));
