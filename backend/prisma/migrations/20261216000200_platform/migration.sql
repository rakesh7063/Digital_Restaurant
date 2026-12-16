ALTER TABLE "Restaurant"
  ADD COLUMN "slug" VARCHAR(63),
  ADD COLUMN "enabled" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "plan" VARCHAR(60) NOT NULL DEFAULT 'Unassigned',
  ADD COLUMN "subscription" VARCHAR(16) NOT NULL DEFAULT 'NONE',
  ADD COLUMN "trialEnd" DATE,
  ADD COLUMN "adminVersion" INTEGER NOT NULL DEFAULT 0;
UPDATE "Restaurant" SET "slug" = "id"::text;
ALTER TABLE "Restaurant" ALTER COLUMN "slug" SET NOT NULL,
  ADD CONSTRAINT "Restaurant_subscription_check" CHECK ("subscription" IN ('NONE','TRIAL','ACTIVE','EXPIRED','CANCELLED')),
  ADD CONSTRAINT "Restaurant_trial_check" CHECK (("subscription" = 'TRIAL') = ("trialEnd" IS NOT NULL));
CREATE UNIQUE INDEX "Restaurant_slug_key" ON "Restaurant"("slug");
