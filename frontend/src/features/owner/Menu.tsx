import { BulkMenu } from './BulkMenu';
import { Options, optionValues } from './Options';
import { Dietary, choices } from '@/components/Dietary';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Card, Button, Input } from '@/components/ui';
import { inr } from '@/lib/money';
import { inventory, type Props } from './api';
import {
  Field,
  Fields,
  Panel,
  Pending,
  Row,
  selectStyle,
  useSave,
  value,
  urlProps,
} from './shared';
export function Menu({ scope, owner }: Props) {
  const q = useQuery({ queryKey: [...scope, 'inventory'], queryFn: inventory });
  const [dishName, setDishName] = useState('');
  const [category, set] = useState('');
  const [search, find] = useState('');
  const [editor, show] = useState<{
    kind: 'items' | 'categories';
    id?: string;
  }>();
  const action = useSave(scope);
  if (!q.data || q.error) return <Pending query={q} />;
  const { categories, dishes } = q.data;
  const active = categories.find((c) => c.id === category);
  const rows = dishes.filter(
    (d) =>
      (!active || d.categoryId === active.id) &&
      d.name.toLowerCase().includes(search.trim().toLowerCase()),
  );
  const item = editor?.kind === 'items';
  const dish = dishes.find((d) => d.id === editor?.id);
  const current = item ? dish : categories.find((c) => c.id === editor?.id);
  const open = (kind: 'items' | 'categories', id?: string) => {
    setDishName(dishes.find((d) => d.id === id)?.name ?? '');
    action.clear();
    show({ kind, id });
  };
  const endpoint = 'menu/' + editor?.kind + (editor?.id ? '/' + editor.id : '');
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3">
        <Input
          type="search"
          aria-label="Find dishes"
          placeholder="Find dishes"
          className="min-w-0 flex-1 basis-48"
          value={search}
          onChange={(e) => find(e.target.value)}
        />
        <Button variant="outline" onClick={() => open('categories')}>
          Add category
        </Button>
        <Button disabled={!categories.length} onClick={() => open('items')}>
          Add dish
        </Button>
      </div>
      {owner && (
        <BulkMenu scope={scope} categories={categories} dishes={dishes} />
      )}
      {!editor && action.feedback}
      <div className="grid items-start gap-4 xl:grid-cols-[12rem_minmax(0,1fr)]">
        <Card className="flex flex-wrap gap-1 p-3 xl:flex-col">
          {[{ id: '', name: 'All dishes' }, ...categories].map((c) => (
            <Button
              className="max-w-full justify-start break-all text-left"
              key={c.id}
              aria-pressed={(active?.id ?? '') === c.id}
              variant={(active?.id ?? '') === c.id ? 'default' : 'ghost'}
              onClick={() => set(c.id)}
            >
              {c.name}
            </Button>
          ))}
        </Card>
        <Card className="min-w-0 py-3">
          {active && (
            <Button
              variant="outline"
              onClick={() => open('categories', active.id)}
            >
              Edit category
            </Button>
          )}
          {!rows.length && (
            <p className="py-6">
              {categories.length
                ? 'No matching dishes.'
                : 'Add a category to start your menu.'}
            </p>
          )}
          {rows.map((d) => (
            <Row key={d.id}>
              {d.imageUrl && (
                <img
                  src={d.imageUrl}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="size-14 rounded-xl object-cover"
                />
              )}
              <div className="min-w-0 flex-1 basis-32 break-words">
                <h2 className="font-bold">{d.name}</h2>
                <Dietary value={d.dietary} />
                {d.sizes?.length || d.extras?.length ? (
                  <p className="text-sm text-accent">
                    {d.sizes?.length ?? 0} sizes / {d.extras?.length ?? 0}{' '}
                    extras
                  </p>
                ) : null}
                <p className="text-sm text-muted">
                  {categories.find((c) => c.id === d.categoryId)?.name} ·{' '}
                  {inr(d.price)}
                  {d.preparationMinutes != null &&
                    ' · ' + d.preparationMinutes + ' min'}
                  {d.displayOrder && ' · Order ' + d.displayOrder}
                </p>
              </div>
              <Button
                variant="outline"
                disabled={action.busy}
                onClick={() =>
                  action.save('menu/items/' + d.id, { available: !d.available })
                }
              >
                {d.available ? 'Mark sold out' : 'Make available'}
              </Button>
              <Button
                variant="ghost"
                aria-label={'Edit ' + d.name}
                onClick={() => open('items', d.id)}
              >
                Edit
              </Button>
            </Row>
          ))}
        </Card>
      </div>
      {editor && (
        <Panel
          title={(editor.id ? 'Edit ' : 'Add ') + (item ? 'dish' : 'category')}
          busy={action.busy}
          close={() => show(undefined)}
        >
          {action.feedback}
          <Fields
            busy={action.busy}
            submit={async (f) => {
              const data = {
                name: value(f, 'name'),
                ...(item
                  ? {
                      categoryId: value(f, 'categoryId'),
                      price: value(f, 'price'),
                      description: value(f, 'description'),
                      sizes: optionValues(f, 'sizes'),
                      extras: optionValues(f, 'extras'),
                      dietary: value(f, 'dietary'),
                      imageUrl: value(f, 'imageUrl'),
                      available: f.has('available'),
                    }
                  : {}),
              };
              if (
                await action.save(endpoint, data, editor.id ? 'PATCH' : 'POST')
              ) {
                show(undefined);
                if (item) {
                  set(value(f, 'categoryId'));
                  find('');
                }
              }
            }}
          >
            <Field
              label={item ? 'Dish name' : 'Category name'}
              name="name"
              defaultValue={current?.name}
              onChange={(e) => setDishName(e.target.value)}
            />
            {item && (
              <>
                <label className="block">
                  Category
                  <select
                    className={selectStyle}
                    required
                    name="categoryId"
                    defaultValue={dish?.categoryId ?? active?.id}
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </label>
                <Field
                  label="Price (₹)"
                  name="price"
                  inputMode="decimal"
                  pattern="[0-9]{1,10}([.][0-9]{1,2})?"
                  defaultValue={dish?.price}
                />
                <label className="grid gap-2">
                  Dietary classification
                  <select
                    name="dietary"
                    defaultValue={dish?.dietary ?? 'UNKNOWN'}
                    className="rounded-xl border border-border bg-white p-3"
                  >
                    {Object.entries(choices).map(([key, label]) => (
                      <option key={key} value={key}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                <Field
                  label="Description"
                  name="description"
                  required={false}
                  maxLength={500}
                  defaultValue={dish?.description ?? ''}
                />
                <Field
                  label="Image URL"
                  name="imageUrl"
                  {...urlProps}
                  defaultValue={dish?.imageUrl}
                />
                <Options dishName={dishName} dish={dish} />
                <label className="flex min-h-11 items-center gap-3">
                  <input
                    type="checkbox"
                    name="available"
                    defaultChecked={dish?.available ?? true}
                  />
                  Available to order
                </label>
              </>
            )}
          </Fields>
          {editor.id && (
            <Button
              disabled={action.busy}
              variant="ghost"
              className="text-red-800"
              onClick={async () => {
                if (
                  window.confirm('Delete ' + current?.name + '?') &&
                  (await action.save(endpoint, undefined, 'DELETE', 'Deleted'))
                )
                  show(undefined);
              }}
            >
              Delete {item ? 'dish' : 'category'}
            </Button>
          )}
        </Panel>
      )}
    </div>
  );
}
