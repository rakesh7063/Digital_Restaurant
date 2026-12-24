import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
export const photoPath = '/api/v1/menu/photos/';
export const isPhoto = (url: string) =>
  /^\/api\/v1\/menu\/photos\/[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(
    url,
  );
export async function checkPhotos(
  tx: Prisma.TransactionClient,
  restaurantId: string,
  urls: (string | null | undefined)[],
) {
  const ids = [
    ...new Set(
      urls.flatMap((url) =>
        url && isPhoto(url) ? [url.slice(photoPath.length)] : [],
      ),
    ),
  ];
  if (
    ids.length &&
    (
      await tx.$queryRaw<
        { id: string }[]
      >`SELECT id FROM "DishPhoto" WHERE "restaurantId"=${restaurantId}::uuid AND id IN (${Prisma.join(ids.map((id) => Prisma.sql`${id}::uuid`))}) FOR KEY SHARE`
    ).length !== ids.length
  )
    throw new BadRequestException(
      'Choose an image generated for this restaurant.',
    );
}

export async function prunePhotos(
  tx: Prisma.TransactionClient,
  restaurantId: string,
) {
  // Lock candidates first. The next statement gets a fresh snapshot of committed references.
  const candidates = await tx.$queryRaw<
    { id: string }[]
  >`SELECT id FROM "DishPhoto" WHERE "restaurantId"=${restaurantId}::uuid AND "createdAt"<now()-interval '7 days' AND NOT EXISTS (SELECT FROM "Restaurant" r WHERE r."logoUrl" ILIKE '%' || "DishPhoto".id::text || '%') AND NOT EXISTS (SELECT FROM "MenuItem" m WHERE m."imageUrl" ILIKE '%' || "DishPhoto".id::text || '%') ORDER BY "createdAt" LIMIT 50 FOR UPDATE SKIP LOCKED`;
  if (!candidates.length) return 0;
  return tx.$executeRaw`DELETE FROM "DishPhoto" p WHERE p."restaurantId"=${restaurantId}::uuid AND p.id IN (${Prisma.join(candidates.map((c) => Prisma.sql`${c.id}::uuid`))}) AND NOT EXISTS(SELECT FROM "MenuItem" m WHERE m."imageUrl" ILIKE '%' || p.id::text || '%') AND NOT EXISTS(SELECT FROM "Restaurant" r WHERE r."logoUrl" ILIKE '%' || p.id::text || '%')`;
}
