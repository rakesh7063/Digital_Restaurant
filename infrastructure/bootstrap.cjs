// Run inside the API container. Receive the first operator email and password on stdin.
const { PrismaClient } = require('@prisma/client');
const { hash } = require('argon2');
const { isEmail } = require('class-validator');
const { readFileSync } = require('node:fs');
const db = new PrismaClient();
async function main() {
  const [email,password] = readFileSync(0,'utf8').split(/\r?\n/);
  if (!isEmail(email || '') || !password?.trim() || password.length < 16 || password.length > 256)
    throw Error('Invalid credentials');
  const passwordHash = await hash(password);
  await db.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(3940521)`;
    if (await tx.userRole.count({where:{role:{name:'SUPER_ADMIN'}}}))
      throw Error('Already initialized');
    await tx.restaurant.create({data:{
      name:'Platform operations',settings:{create:{}},
      users:{create:{email:email.toLowerCase(),passwordHash,
        roles:{create:{role:{connect:{name:'SUPER_ADMIN'}}}}}}
    }});
  });
  console.log('Platform operator created.');
}
main().catch(()=>{
  console.error('Setup failed. Check the credentials, migration status and existing platform operator.');
  process.exitCode=1;
}).finally(()=>db.$disconnect());
