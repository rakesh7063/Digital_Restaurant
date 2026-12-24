BEGIN;
CREATE TABLE "DishPhoto" (
  "id" UUID PRIMARY KEY,
  "restaurantId" UUID NOT NULL REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "bytes" BYTEA NOT NULL CHECK (octet_length("bytes") BETWEEN 1 AND 512000),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "DishPhoto_restaurantId_createdAt_idx" ON "DishPhoto"("restaurantId","createdAt");
ALTER TABLE "DishPhoto" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "DishPhoto" FROM PUBLIC;
DO $acl$
DECLARE r text;
BEGIN
 FOR r IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role') LOOP
 EXECUTE format('REVOKE ALL ON TABLE public."DishPhoto" FROM %I', r);
 END LOOP;
END
$acl$;
COMMIT;
