import { sizeOptions } from './scan-sizes';
import { isPhoto } from './photos';
import { Dietary, MenuItem, MenuCategory, Prisma } from '@prisma/client';
import { createHash } from 'node:crypto';

export const normalize = (s: string) => s.trim().normalize('NFC').toLowerCase();
export const digest = (bytes: Buffer | string) =>
  createHash('sha256').update(bytes).digest('hex');
const pair = (category: string, name: string) =>
  JSON.stringify([normalize(category), normalize(name)]);
export function plan(
  rows: { line: number; values: string[] }[],
  categories: MenuCategory[],
  items: MenuItem[],
) {
  const byId = new Map(categories.map((c) => [c.id, c.name]));
  const byName = new Map<string, string[]>();
  for (const c of categories)
    byName.set(normalize(c.name), [
      ...(byName.get(normalize(c.name)) ?? []),
      c.id,
    ]);
  const codes = new Map(items.map((i) => [i.itemCode, i]));
  const taken = new Map(
    items.map((i) => [pair(byId.get(i.categoryId)!, i.name), i.itemCode]),
  );
  const missing = new Map<string, string>();
  const seen = new Map<string, { line: number; errors: string[] }>();
  const changes = rows.map(({ line, values }) => {
    const [raw, category, name, , price, diet, avail, image, prep, order] =
      values.map((v) => v.trim());
    const description = values[3],
      itemCode = raw.toUpperCase(),
      dietary = diet.toUpperCase() as Dietary;
    const key = normalize(category),
      ids = byName.get(key);
    const errors: string[] = [];
    function unique(k: string, label: string) {
      const prev = seen.get(k);
      if (prev) {
        prev.errors.push(label + ' also on row ' + line);
        errors.push(label + ' already on row ' + prev.line);
      } else seen.set(k, { line, errors });
    }
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(raw))
      errors.push(
        'Item code required. Use 1–64 letters, digits, dots, underscores or hyphens, starting with a letter or digit.',
      );
    else unique('code:' + itemCode, 'Duplicate item code');
    if (!category || category.length > 100)
      errors.push('Category required (1–100 characters).');
    else if (ids && ids.length > 1)
      errors.push('Ambiguous category. Rename matching categories first.');
    else if (!ids && !missing.has(key)) missing.set(key, category);
    if (!name || name.length > 100)
      errors.push('Dish name required (1–100 characters).');
    else {
      const dish = pair(category, name);
      unique('dish:' + dish, 'Duplicate dish in category');
      if (taken.has(dish) && taken.get(dish) !== itemCode)
        errors.push(
          'Dish already exists in this category. Use its exported code.',
        );
    }
    if (description.length > 500)
      errors.push('Description exceeds 500 characters.');
    const validPrice =
      /^(?!0(?:\.0{1,2})?$)(?:0|[1-9]\d{0,9})(?:\.\d{1,2})?$/.test(price);
    if (!validPrice)
      errors.push(
        'Price must be 0.01–9999999999.99 with up to two decimal places.',
      );
    if (!Object.values(Dietary).includes(dietary))
      errors.push('Dietary must be VEGETARIAN, NON_VEGETARIAN or UNKNOWN.');
    if (!/^(yes|no)$/i.test(avail)) errors.push('Available must be YES or NO.');
    if (
      image &&
      !isPhoto(image) &&
      (image.length > 2048 ||
        !/^https:\/\/[a-z0-9.-]+(?::\d+)?(?:[/?#][^\s]*)?$/i.test(image) ||
        !URL.canParse(image))
    )
      errors.push('Image URL must be HTTPS (maximum 2048 characters).');
    if (prep && (!/^\d{1,4}$/.test(prep) || Number(prep) > 1440))
      errors.push('Preparation minutes must be a whole number from 0 to 1440.');
    if (order && !/^\d{1,6}$/.test(order))
      errors.push('Display order must be a whole number from 0 to 999999.');
    const existing = codes.get(itemCode);
    const sizes = sizeOptions(price, values[10]);
    if (!sizes || (existing && sizes.length))
      errors.push('Check size prices. Set sizes only on new dishes.');
    const data = {
      ...(sizes?.length && !existing ? { sizes } : {}),
      itemCode,
      name,
      description,
      price: new Prisma.Decimal(validPrice ? price : 0),
      available: avail.toUpperCase() === 'YES',
      dietary,
      imageUrl: image || null,
      preparationMinutes: prep ? Number(prep) : null,
      displayOrder: Number(order),
    };
    const same =
      existing &&
      existing.categoryId === ids?.[0] &&
      existing.price.equals(data.price) &&
      (Object.keys(data) as (keyof typeof data)[]).every(
        (k) =>
          k === 'price' ||
          (k === 'imageUrl'
            ? (existing.imageUrl || null) === data.imageUrl
            : existing[k] === data[k]),
      );
    return {
      line,
      errors,
      category,
      key,
      categoryId: ids?.[0],
      data,
      id: existing?.id,
      status: !existing ? 'new' : same ? 'unchanged' : 'update',
    };
  });
  const preview = changes.map(({ line, category, data, errors, status }) => ({
    ...data,
    price: data.price.toFixed(2),
    line,
    category,
    errors,
    status: errors.length ? 'invalid' : status,
  }));
  const revision = digest(JSON.stringify([categories, items]));
  return { changes, preview, revision, missing };
}
