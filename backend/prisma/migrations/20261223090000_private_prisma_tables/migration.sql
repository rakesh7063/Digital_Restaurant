-- Direct PostgreSQL only. No API policies, no ownership changes, no row writes.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL search_path = pg_catalog;
DO $secure$
DECLARE
  relation_name text;
  grantee_sql text;
  object_kind text;
  target regclass;
  -- Fixed inventory avoids modifying extensions and unrelated hosted objects.
  inventory constant text[] := ARRAY[
    'Restaurant','RestaurantSettings','Role','User','UserRole','RefreshToken',
    'StaffProfile','MenuCategory','MenuItem','RestaurantTable','TableSession',
    'CartItem','Order','OrderItem','KitchenTicket','KitchenTicketItem','Bill',
    'BillItem','Payment','ServiceRequest','Notification','AuditLog','DemoEnquiry',
    'VisitRating','DishRating','_prisma_migrations'
  ];
BEGIN
  FOREACH relation_name IN ARRAY inventory LOOP
    target := to_regclass(format('public.%I', relation_name));
    IF target IS NULL AND relation_name = '_prisma_migrations' THEN
      CONTINUE; -- Prisma shadow database
    END IF;
    IF target IS NULL OR NOT EXISTS (
      SELECT FROM pg_class WHERE oid = target AND relkind = 'r'
        AND relowner = current_user::regrole
    ) THEN
      RAISE EXCEPTION 'Expected public.% owned by the migration role', relation_name;
    END IF;
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', relation_name);
    IF EXISTS (SELECT FROM pg_policy WHERE polrelid = target) THEN
      RAISE EXCEPTION 'Review existing policies on public.% before migration', relation_name;
    END IF;
    -- PostgreSQL table revocation also removes corresponding column grants.
    EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE public.%I FROM PUBLIC', relation_name);
    FOR grantee_sql IN SELECT quote_ident(rolname) FROM pg_roles
      WHERE rolname IN ('anon','authenticated','service_role')
    LOOP
      EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE public.%I FROM %s', relation_name, grantee_sql);
      IF has_table_privilege(grantee_sql, target, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
         OR has_any_column_privilege(grantee_sql, target, 'SELECT,INSERT,UPDATE,REFERENCES') THEN
        RAISE EXCEPTION 'Review inherited privileges for % on public.%', grantee_sql, relation_name;
      END IF;
    END LOOP;
  END LOOP;
  -- Only future objects of the deploying creator in public. Never change other owners.
  FOR grantee_sql IN SELECT 'PUBLIC' UNION ALL SELECT quote_ident(rolname)
    FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role')
  LOOP
    FOREACH object_kind IN ARRAY ARRAY['TABLES','SEQUENCES','FUNCTIONS'] LOOP
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON %s FROM %s',
                     object_kind, grantee_sql);
    END LOOP;
  END LOOP;
END
$secure$;
COMMIT;
