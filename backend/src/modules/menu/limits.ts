import { HttpException, ServiceUnavailableException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

function cents(raw: string) {
  if (!/^\d{1,8}$/.test(raw))
    throw new ServiceUnavailableException('Invalid scanning budget.');
  return Number(raw);
}
// Charge the whole reservation even if the provider times out. Never retry automatically.
export async function reserve(
  tx: Prisma.TransactionClient,
  restaurantId: string,
  image: boolean,
) {
  const tenant = cents(
    process.env['AI_DAILY_CENTS_' + restaurantId.replaceAll('-', '_')] ??
      process.env.AI_RESTAURANT_DAILY_CENTS ??
      '200',
  );
  const global = cents(process.env.AI_GLOBAL_DAILY_CENTS ?? '2000');
  const cost = image ? 100 : 10;
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(847921,31)`;
  const rows = await tx.auditLog.groupBy({
    by: ['restaurantId', 'action'],
    where: {
      action: { in: ['MENU_SCAN_REQUESTED', 'DISH_IMAGE_REQUESTED'] },
      createdAt: { gte: new Date(Date.now() - 86400000) },
    },
    _count: true,
  });
  let total = cost,
    local = cost;
  for (const r of rows) {
    const charge = r._count * (r.action === 'MENU_SCAN_REQUESTED' ? 10 : 100);
    total += charge;
    if (r.restaurantId === restaurantId) local += charge;
  }
  if (total > global || local > tenant)
    throw new HttpException('Daily scanning budget reached. Try later.', 429);
}
