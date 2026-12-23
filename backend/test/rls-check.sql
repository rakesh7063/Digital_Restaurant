-- Requires rls-fixture.sql on a disposable CI cluster. All probes roll back.
BEGIN;
CREATE TABLE public.rls_default_probe (id integer);
CREATE SEQUENCE public.rls_sequence_probe;
DO $check$
DECLARE
  api_role text;
BEGIN
  FOREACH api_role IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
    IF has_table_privilege(api_role, 'public.rls_default_probe', 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
       OR has_sequence_privilege(api_role, 'public.rls_sequence_probe', 'SELECT,UPDATE,USAGE') THEN
      RAISE EXCEPTION 'Exposed creator defaults for %', api_role;
    END IF;
    EXECUTE format('SET LOCAL ROLE %I', api_role);
    BEGIN
      PERFORM 1 FROM public."User" LIMIT 1;
      RAISE EXCEPTION 'Unexpected direct access for %', api_role;
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
    RESET ROLE;
  END LOOP;
  IF NOT EXISTS (SELECT FROM public."Role") THEN RAISE EXCEPTION 'Missing seeded roles'; END IF;
END
$check$;

-- Even if ordinary grants accidentally return, RLS must still protect rows.
GRANT SELECT, INSERT ON public."Role" TO anon;
SET LOCAL ROLE anon;
DO $isolation$
BEGIN
  IF EXISTS (SELECT FROM public."Role") THEN RAISE EXCEPTION 'Unexpected RLS visibility'; END IF;
  BEGIN
    INSERT INTO public."Role" DEFAULT VALUES;
    RAISE EXCEPTION 'Unexpected RLS write';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END
$isolation$;
ROLLBACK;
