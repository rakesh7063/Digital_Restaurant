-- Run privately before and after an approved release. Catalog metadata only.
BEGIN READ ONLY;
SELECT current_database(), current_user, current_setting('server_version');
SELECT c.relname, c.relkind, pg_get_userbyid(c.relowner) AS owner,
       c.relrowsecurity, c.relforcerowsecurity, c.relacl, c.reloptions
FROM pg_class c WHERE c.relnamespace='public'::regnamespace
  AND c.relkind IN ('r','p','v','m','S','f') ORDER BY 1;
SELECT tablename,policyname,roles,cmd,permissive,qual,with_check
FROM pg_policies WHERE schemaname='public';
-- Includes inherited privileges and column-only grants.
SELECT r.rolname,c.relname FROM pg_roles r CROSS JOIN pg_class c
WHERE r.rolname IN ('anon','authenticated','service_role')
AND c.relnamespace='public'::regnamespace AND c.relkind IN ('r','p','v','m','f')
AND (has_table_privilege(r.oid,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
 OR has_any_column_privilege(r.oid,c.oid,'SELECT,INSERT,UPDATE,REFERENCES'));
SELECT table_name,column_name,grantee,privilege_type FROM information_schema.column_privileges
WHERE table_schema='public' AND grantee IN ('PUBLIC','anon','authenticated','service_role');
SELECT pg_get_userbyid(d.defaclrole) AS creator,
 coalesce(n.nspname,'(global)') AS scope,d.defaclobjtype,d.defaclacl
FROM pg_default_acl d LEFT JOIN pg_namespace n ON n.oid=d.defaclnamespace
WHERE n.nspname='public' OR d.defaclnamespace=0;
SELECT p.oid::regprocedure AS routine,p.prosecdef,p.proconfig,p.proacl,r.rolname,
 has_function_privilege(r.oid,p.oid,'EXECUTE') AS executable
FROM pg_proc p CROSS JOIN pg_roles r
WHERE p.pronamespace='public'::regnamespace AND r.rolname IN ('anon','authenticated','service_role');
SELECT rolname,rolsuper,rolbypassrls,rolcreaterole,rolcreatedb,rolinherit,
 has_schema_privilege(oid,'public','CREATE') AS schema_create,
 pg_has_role(oid,current_user,'MEMBER') AS member_of_current_role
FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role',current_user);
SELECT view_name,table_schema,table_name FROM information_schema.view_table_usage
 WHERE view_schema='public';
ROLLBACK;
