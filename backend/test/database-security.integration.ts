import { Prisma, PrismaClient } from '@prisma/client';

const db = new PrismaClient();
afterAll(async () => {
  await db.$disconnect();
});

test('every public application table and migration history is private by default', async () => {
  const rows = await db.$queryRaw<
    { name: string; protected: boolean; exposed: boolean }[]
  >`
SELECT c.relname::text AS name,
 c.relrowsecurity AND NOT EXISTS (SELECT FROM pg_policy p WHERE p.polrelid=c.oid) AS protected,
 EXISTS(SELECT FROM aclexplode(c.relacl) acl WHERE acl.grantee=0)
 OR EXISTS(SELECT FROM pg_attribute a CROSS JOIN LATERAL aclexplode(a.attacl) acl
    WHERE a.attrelid=c.oid AND acl.grantee=0)
 OR EXISTS(SELECT FROM pg_roles r WHERE r.rolname IN ('anon','authenticated','service_role')
   AND (has_table_privilege(r.oid,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
     OR has_any_column_privilege(r.oid,c.oid,'SELECT,INSERT,UPDATE,REFERENCES'))) AS exposed
FROM pg_class c WHERE c.relnamespace='public'::regnamespace AND c.relkind IN ('r','p')`;
  const expected = Prisma.dmmf.datamodel.models.map((m) => m.dbName ?? m.name);
  expect(rows.map((r) => r.name)).toEqual(
    expect.arrayContaining([...expected, '_prisma_migrations']),
  );
  expect(rows.filter((r) => !r.protected || r.exposed)).toEqual([]);
});

test('new public views, sequences and application routines require a security review', async () => {
  const objects = await db.$queryRaw`
SELECT c.relname::text AS name FROM pg_class c
WHERE c.relnamespace='public'::regnamespace AND c.relkind IN ('v','m','f','S')
UNION ALL
SELECT p.proname::text FROM pg_proc p
WHERE p.pronamespace='public'::regnamespace AND NOT EXISTS(
SELECT FROM pg_depend d WHERE d.classid='pg_proc'::regclass AND d.objid=p.oid AND d.deptype='e')`;
  expect(objects).toEqual([]);
});
