import { Prisma } from '@prisma/client';
import { z } from 'zod';
const amount = z
  .string()
  .regex(/^(?!0(?:\.0{1,2})?$)(?:0|[1-9]\d{0,9})(?:\.\d{1,2})?$/);
const options = z
  .array(
    z.object({
      name: z
        .string()
        .trim()
        .min(1)
        .max(30)
        .regex(/^[^\r\n/]+$/),
      price: amount,
    }),
  )
  .max(5);
export function validSizes(price: string, sizes: unknown) {
  const parsed = options.safeParse(sizes);
  if (!amount.safeParse(price).success || !parsed.success) return false;
  const all = parsed.data;
  const base = new Prisma.Decimal(price);
  return (
    !all.length ||
    (all.length >= 2 &&
      base.eq(all[0].price) &&
      new Set(all.map((s) => s.name.toLowerCase())).size === all.length &&
      all.every(
        (s) =>
          base.lte(s.price) &&
          new Prisma.Decimal(s.price).minus(base).lt(100000000),
      ))
  );
}
export function sizeOptions(price: string, cell?: string) {
  if (!cell) return [];
  try {
    const sizes = options.parse(JSON.parse(cell));
    if (validSizes(price, sizes))
      return sizes.map((s) => ({
        name: s.name,
        price: new Prisma.Decimal(s.price).minus(price).toFixed(2),
      }));
  } catch {
    return null;
  }
  return null;
}
