import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Button, Input } from '@/components/ui';

type Option = { name: string; price: string };
type Config = { sizes?: Option[]; extras?: Option[] };
export function optionValues(data: FormData, key: keyof Config) {
  const prices = data.getAll(key + 'Price');
  return data.getAll(key + 'Name').map((name, index) => ({
    name: String(name).trim(),
    price: String(prices[index]),
  }));
}
export function Options({
  dish,
  dishName,
}: {
  dish?: Config;
  dishName: string;
}) {
  const [groups, set] = useState({
    sizes: dish?.sizes ?? [],
    extras: dish?.extras ?? [],
  });
  return (
    <div className="space-y-4 rounded-2xl border border-border bg-background p-4">
      <h3 className="font-bold">Sizes & extras</h3>
      <p className="text-sm text-muted">
        The first size uses the dish price. Enter the amount to add for each
        other size or extra. Keep all choices consistent with the dietary label.
      </p>
      {/\bpizzas?\b/i.test(dishName) &&
        !groups.sizes.length &&
        !groups.extras.length && (
          <Button
            type="button"
            variant="outline"
            onClick={() =>
              set({
                sizes: [
                  { name: 'Small', price: '0' },
                  { name: 'Medium', price: '50' },
                  { name: 'Large', price: '100' },
                ],
                extras: [
                  { name: 'Extra cheese', price: '30' },
                  { name: 'Onion', price: '15' },
                ],
              })
            }
          >
            Use pizza options
          </Button>
        )}
      {(['sizes', 'extras'] as const).map((key) => {
        const rows = groups[key],
          title = key === 'sizes' ? 'Size' : 'Extra';
        const update = (next: Option[]) => set({ ...groups, [key]: next });
        return (
          <fieldset key={key} className="min-w-0 space-y-2">
            <legend className="font-semibold">
              {key === 'sizes' ? 'Sizes' : 'Extras'}
            </legend>
            {rows.map((o, i) => {
              const base = key === 'sizes' && i === 0;
              const duplicate = rows.some(
                (other, j) =>
                  j < i &&
                  other.name.trim().toLowerCase() ===
                    o.name.trim().toLowerCase(),
              );
              const change = (values: Partial<Option>) =>
                update(rows.map((v, j) => (j === i ? { ...v, ...values } : v)));
              return (
                <div key={i}>
                  <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,.75fr)_44px] items-end gap-1">
                    <label className="min-w-0">
                      {title} {i + 1}
                      <Input
                        name={key + 'Name'}
                        value={o.name}
                        required
                        maxLength={30}
                        pattern=".*\S.*"
                        onChange={(e) => change({ name: e.target.value })}
                        ref={(el) => {
                          el?.setCustomValidity(
                            duplicate
                              ? 'Choose a unique name'
                              : o.name.includes('/')
                                ? 'Remove the slash'
                                : '',
                          );
                        }}
                      />
                    </label>
                    <label className="min-w-0">
                      Add ₹
                      <Input
                        name={key + 'Price'}
                        value={base ? '0' : o.price}
                        readOnly={base}
                        aria-label={title + ' ' + (i + 1) + ' surcharge'}
                        required
                        inputMode="decimal"
                        pattern="(0|[1-9][0-9]{0,7})([.][0-9]{1,2})?"
                        onChange={(e) => change({ price: e.target.value })}
                      />
                    </label>
                    <Button
                      type="button"
                      variant="ghost"
                      aria-label={'Remove ' + title + ' ' + (i + 1)}
                      onClick={() => update(rows.filter((_, j) => j !== i))}
                    >
                      <Trash2 />
                    </Button>
                  </div>
                  {duplicate && (
                    <p role="alert" className="text-sm text-red-800">
                      Choose a unique name.
                    </p>
                  )}
                </div>
              );
            })}
            <Button
              type="button"
              variant="outline"
              disabled={rows.length >= (key === 'sizes' ? 5 : 8)}
              onClick={() => update([...rows, { name: '', price: '0' }])}
            >
              <Plus />
              Add {title.toLowerCase()}
            </Button>
          </fieldset>
        );
      })}
    </div>
  );
}
