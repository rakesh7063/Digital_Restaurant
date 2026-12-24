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
    (await tx.dishPhoto.count({ where: { restaurantId, id: { in: ids } } })) !==
      ids.length
  )
    throw new BadRequestException(
      'Choose an image generated for this restaurant.',
    );
}
