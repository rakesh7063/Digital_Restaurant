-- Disposable cluster only, after rls-fixture.sql. Run with psql as the test administrator.
CREATE ROLE pilot_creator NOLOGIN NOSUPERUSER NOBYPASSRLS;
CREATE DATABASE pilot_upgrade OWNER pilot_creator;
\connect pilot_upgrade
SET ROLE pilot_creator;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO authenticated;
-- psql uses the working directory containing the migration tree.
\i prisma/migrations/20261215000000_foundation/migration.sql
\i prisma/migrations/20261215010000_auth/migration.sql
\i prisma/migrations/20261215020000_management/migration.sql
\i prisma/migrations/20261215030000_dining/migration.sql
\i prisma/migrations/20261215040000_cart/migration.sql
\i prisma/migrations/20261215050000_operations/migration.sql
\i prisma/migrations/20261215060000_staff_service/migration.sql
\i prisma/migrations/20261215080000_cashier/migration.sql
\i prisma/migrations/20261216000100_owner/migration.sql
\i prisma/migrations/20261216000200_platform/migration.sql
\i prisma/migrations/20261216090000_demo_readiness/migration.sql
\i prisma/migrations/20261216120000_dish_options/migration.sql
\i prisma/migrations/20261216153000_password_recovery/migration.sql
\i prisma/migrations/20261217090000_water_india/migration.sql
\i prisma/migrations/20261221090000_ratings/migration.sql
\i prisma/migrations/20261222090000_account_contacts/migration.sql
\i prisma/migrations/20261222105000_private_visit_comment/migration.sql
\i prisma/migrations/20261222160000_menu_workbook/migration.sql
INSERT INTO public."Restaurant" (id,name,slug,"updatedAt")
VALUES (gen_random_uuid(),'Preserved','upgrade-test',now());
CREATE TEMP TABLE before_upgrade AS SELECT * FROM public."Restaurant";
GRANT SELECT (name) ON public."Restaurant" TO anon;
\i prisma/migrations/20261223090000_private_prisma_tables/migration.sql
DO $verify$
BEGIN
  IF EXISTS (TABLE before_upgrade EXCEPT TABLE public."Restaurant")
     OR (SELECT count(*) FROM public."Restaurant") <> 1
     OR has_any_column_privilege('anon','public."Restaurant"','SELECT')
     OR has_table_privilege('authenticated','public."Restaurant"','SELECT') THEN
    RAISE EXCEPTION 'Upgrade did not preserve records or revoke access';
  END IF;
END
$verify$;
UPDATE public."Restaurant" SET name='Owner write' WHERE slug='upgrade-test';
