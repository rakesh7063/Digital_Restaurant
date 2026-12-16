import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

type Option = { name: string; price: string };
type Dish = {
  name: string;
  price: Prisma.Decimal;
  sizes: Prisma.JsonValue;
  extras: Prisma.JsonValue;
};

export function validateOptions(input: {
  sizes?: Option[];
  extras?: Option[];
}) {
  for (const group of [input.sizes, input.extras]) {
    if (
      group &&
      new Set(group.map((o) => o.name.toLowerCase())).size !== group.length
    )
      throw new BadRequestException('Option names must be unique');
  }
  if (input.sizes?.length && !new Prisma.Decimal(input.sizes[0].price).isZero())
    throw new BadRequestException('The first size uses the base price');
}

// Canonical keys keep the same extras in one line regardless of tap order.
export function variantKey(dish: Dish, size?: string, extras: string[] = []) {
  const first = (dish.sizes as Option[])[0]?.name;
  return size || first || extras.length
    ? JSON.stringify([size ?? first ?? null, ...[...extras].sort()])
    : '';
}
export function priceChoice(dish: Dish, variant: string) {
  const [size, ...extras]: [string | null, ...string[]] = variant
    ? JSON.parse(variant)
    : [null];
  const sizes = dish.sizes as Option[],
    additions = dish.extras as Option[];
  const selected = sizes.find((o) => o.name === size);
  let valid = size ? !!selected : !sizes.length;
  let price = dish.price.plus(selected?.price ?? 0);
  for (const extra of extras) {
    const choice = additions.find((o) => o.name === extra);
    if (!choice) valid = false;
    else price = price.plus(choice.price);
  }
  const name = [dish.name, size, ...extras.map((e) => '+ ' + e)]
    .filter(Boolean)
    .join(' / ');
  return {
    name,
    price,
    valid: valid && price.lt('10000000000'),
    size: size ?? undefined,
    extras,
  };
}
