CREATE TYPE "Dietary" AS ENUM ('UNKNOWN','VEGETARIAN','NON_VEGETARIAN');
ALTER TABLE "MenuItem" ADD COLUMN "dietary" "Dietary" NOT NULL DEFAULT 'UNKNOWN';
ALTER TABLE "Restaurant" ADD CONSTRAINT "Restaurant_slug_format" CHECK (
  slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND slug NOT IN ('admin','api','app','assets','auth','billing','book-demo','dashboard','demo','dining','docs','guest','health','kitchen','login','logout','menu','notifications','orders','owner','platform','privacy','public','r','register','reports','root','settings','signup','socket','staff','support','tables','terms','www')
);
CREATE TABLE "DemoEnquiry" (
  "id" UUID PRIMARY KEY,
  "name" VARCHAR(100) NOT NULL,
  "restaurantName" VARCHAR(100) NOT NULL,
  "contact" VARCHAR(254) NOT NULL,
  "city" VARCHAR(100) NOT NULL,
  "message" VARCHAR(400) NOT NULL,
  "consentedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "notifiedAt" TIMESTAMP(3),
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "nextAttempt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "DemoEnquiry_notifiedAt_nextAttempt_idx" ON "DemoEnquiry"("notifiedAt","nextAttempt");
