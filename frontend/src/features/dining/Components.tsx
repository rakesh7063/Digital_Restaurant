import { ApiError } from '@/lib/api';
import { confirmPaidReceipt } from './api';
import { RestaurantBrand } from '@/components/RestaurantBrand';
import { DishArt, StageArt } from './Art';
import { download } from '@/lib/download';
import type { Selection } from './api';
import { Dietary } from '@/components/Dietary';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Check,
  Minus,
  Plus,
  Search,
  ShoppingBag,
  Star,
  Flame,
  Download,
} from 'lucide-react';
import { Button, Card, Input } from '@/components/ui';
import { cn } from '@/lib/utils';
import { inr, type Cart, type Menu, type Order, type Bill } from './api';

type Adjust = (id: string, quantity: number, selection?: Selection) => void;
function Controls({
  id,
  name,
  count,
  adjust,
}: {
  id: string;
  name: string;
  count: number;
  adjust: Adjust;
}) {
  if (!count)
    return (
      <Button
        className="scroll-mb-24"
        aria-label={'Add ' + name}
        onClick={() => adjust(id, 1)}
      >
        Add <Plus />
      </Button>
    );
  return (
    <div className="inline-flex scroll-mb-24 items-center gap-2 rounded-xl bg-teal-50 text-accent">
      <Button
        variant="ghost"
        className="w-11"
        aria-label={'Decrease ' + name}
        onClick={() => adjust(id, count - 1)}
      >
        <Minus />
      </Button>
      <strong>{count}</strong>
      <Button
        variant="ghost"
        className="w-11"
        disabled={count >= 99}
        aria-label={'Increase ' + name}
        onClick={() => adjust(id, count + 1)}
      >
        <Plus />
      </Button>
    </div>
  );
}

type Dish = Menu['categories'][number]['items'][number];
function DishOptions({
  item,
  cart,
  adjust,
}: {
  item: Dish;
  cart?: Cart;
  adjust?: Adjust;
}) {
  const sizes = item.sizes ?? [],
    extras = item.extras ?? [];
  const [size, pick] = useState(sizes[0]?.name);
  const [chosen, select] = useState<string[]>([]);
  const selected = sizes.find((o) => o.name === size);
  const line = cart?.items.find(
    (i) =>
      i.menuItemId === item.id &&
      i.size === size &&
      JSON.stringify(i.extras ?? []) === JSON.stringify(chosen),
  );
  const sameSize =
    cart?.items.filter(
      (i) => i.menuItemId === item.id && i.size === size && i.available,
    ) ?? [];
  const existing = !line && sameSize.length === 1 ? sameSize[0] : undefined;
  const cents = (price: string) => BigInt(price.replace('.', ''));
  const amount = [
    item.price,
    selected?.price ?? '0.00',
    ...extras.filter((o) => chosen.includes(o.name)).map((o) => o.price),
  ].reduce((n, v) => n + cents(v), 0n);
  const unit = inr(
    String(amount / 100n) + '.' + String(amount % 100n).padStart(2, '0'),
  );
  const name = [item.name, size, ...chosen].filter(Boolean).join(' ');
  return (
    <div className="clear-both space-y-3 pt-3">
      {!!sizes.length && (
        <fieldset className="min-w-0">
          <legend className="mb-2 text-sm font-bold">Choose a size</legend>
          <div className="flex flex-wrap gap-2">
            {sizes.map((o) => (
              <button
                type="button"
                key={o.name}
                aria-pressed={size === o.name}
                onClick={() => pick(o.name)}
                className="option-chip size-chip"
                data-size={o.name.toLowerCase()}
              >
                {o.name}
                <small>
                  {Number(o.price) ? '+' + inr(o.price) : 'Base price'}
                </small>
              </button>
            ))}
          </div>
        </fieldset>
      )}
      {adjust && (
        <p className="text-sm text-muted">
          Choose options before tapping Add. To change an item already added,
          edit it in your cart.
        </p>
      )}
      {!!extras.length && (
        <fieldset className="min-w-0">
          <legend className="mb-2 text-sm font-bold">
            Extras <span className="font-normal text-muted">per item</span>
          </legend>
          <div className="flex flex-wrap gap-2">
            {extras.map((o) => (
              <button
                type="button"
                key={o.name}
                aria-pressed={chosen.includes(o.name)}
                onClick={() =>
                  select((current) =>
                    current.includes(o.name)
                      ? current.filter((n) => n !== o.name)
                      : [...current, o.name].sort(),
                  )
                }
                className="option-chip"
                data-topping={o.name.toLowerCase()}
              >
                {chosen.includes(o.name) ? (
                  <Check size={15} />
                ) : (
                  <Plus size={15} />
                )}
                {o.name}
                <small>{Number(o.price) ? '+' + inr(o.price) : 'Free'}</small>
              </button>
            ))}
          </div>
        </fieldset>
      )}
      {adjust && existing?.lineId && cart?.quote && (
        <div className="rounded-xl bg-teal-50 p-3">
          <p className="mb-2 text-sm">
            Your cart still has {existing.quantity} x {existing.name}. Update
            those items or tap Add for a separate serving.
          </p>
          <Button
            variant="outline"
            onClick={() =>
              adjust(item.id, existing.quantity, {
                size,
                extras: chosen,
                replaceLineId: existing.lineId,
                quote: cart.quote,
              })
            }
          >
            Apply to {existing.quantity} in cart
          </Button>
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
        <strong className="text-lg" aria-live="polite">
          {unit}
        </strong>
        {!item.available ? (
          <span className="text-orange-900">Sold out</span>
        ) : (
          adjust && (
            <Controls
              id={item.id}
              name={name}
              count={line?.quantity ?? 0}
              adjust={(id, n) =>
                adjust(id, n, { size, extras: chosen, lineId: line?.lineId })
              }
            />
          )
        )}
      </div>
    </div>
  );
}
export function Catalog({
  menu,
  cart,
  adjust,
}: {
  menu: Menu;
  cart?: Cart;
  adjust?: Adjust;
}) {
  const [search, setSearch] = useState('');
  const [filter, filterBy] = useState<'bestSeller' | 'topRated' | null>(null);
  const [category, setCategory] = useState('');
  const query = search.trim().toLowerCase();
  const groups = menu.categories
    .filter((c) => !category || category === c.id)
    .map((c) => ({
      ...c,
      items: c.items.filter(
        (i) =>
          (!filter || i[filter]) &&
          (i.name + ' ' + (i.description ?? '')).toLowerCase().includes(query),
      ),
    }))
    .filter((c) => c.items.length);
  return (
    <section className="min-w-0 space-y-5" aria-label="Menu">
      <div className="relative">
        <Search className="absolute top-3 left-3 text-muted" />
        <Input
          className="pl-12"
          type="search"
          aria-label="Search dishes"
          placeholder="Search dishes or ingredients"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>
      <div className="dish-picks" role="group" aria-label="Menu highlights">
        {(['bestSeller', 'topRated'] as const).map((key) => (
          <Button
            key={key}
            variant={filter === key ? undefined : 'outline'}
            aria-pressed={filter === key}
            onClick={() => filterBy(filter === key ? null : key)}
          >
            {key === 'bestSeller' ? (
              <Flame size={16} aria-hidden />
            ) : (
              <Star size={16} aria-hidden />
            )}
            {key === 'bestSeller' ? 'Best Sellers' : 'Top Rated'}
          </Button>
        ))}
      </div>
      <div
        className="dish-categories"
        role="group"
        aria-label="Menu categories"
      >
        {[{ name: 'All', id: '' }, ...menu.categories].map((c) => (
          <Button
            key={c.id}
            aria-pressed={c.id === category && (!!category || !filter)}
            variant={
              c.id === category && (!!category || !filter)
                ? 'default'
                : 'outline'
            }
            className="shrink-0 rounded-full"
            onClick={() => {
              setCategory(c.id);
              if (!c.id) filterBy(null);
            }}
          >
            {c.name}
          </Button>
        ))}
      </div>
      {!groups.length && (
        <Card role="status">
          {query || category || filter
            ? 'No dishes match your selection.'
            : 'There are no dishes on this menu yet.'}
        </Card>
      )}
      {groups.map((c) => (
        <section key={c.id}>
          <h2 className="menu-heading mb-3 text-xl font-bold text-primary">
            {c.name}
          </h2>
          <div className="space-y-3">
            {c.items.map((item) => (
              <Card key={item.id} className="menu-dish rounded-3xl p-5">
                <DishArt
                  key={item.imageUrl}
                  name={item.name}
                  photo={item.imageUrl}
                />
                <h3 className="font-semibold">{item.name}</h3>
                <div className="my-2 flex flex-wrap items-center gap-2 text-xs font-semibold">
                  {item.ratingCount && item.rating ? (
                    <span className="text-amber-900">
                      ★ {item.rating.toFixed(1)} ({item.ratingCount})
                    </span>
                  ) : (
                    <span className="text-muted">No ratings yet</span>
                  )}
                  {item.bestSeller && (
                    <span className="rounded-full bg-amber-100 px-2 py-1 text-amber-950">
                      Best Seller
                    </span>
                  )}
                  {item.topRated && (
                    <span className="rounded-full bg-teal-100 px-2 py-1 text-teal-950">
                      Top Rated
                    </span>
                  )}
                </div>
                <Dietary value={item.dietary} />
                {item.description && (
                  <p className="mt-1 text-sm leading-relaxed text-muted">
                    {item.description}
                  </p>
                )}
                {item.sizes?.length || item.extras?.length ? (
                  <DishOptions
                    key={JSON.stringify([item.sizes, item.extras])}
                    item={item}
                    cart={cart}
                    adjust={adjust}
                  />
                ) : (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                    <strong>{inr(item.price)}</strong>
                    {!item.available ? (
                      <span className="rounded-full bg-orange-50 px-3 py-2 text-sm font-semibold text-orange-900">
                        Sold out
                      </span>
                    ) : (
                      adjust && (
                        <Controls
                          id={item.id}
                          name={item.name}
                          count={
                            cart?.items.find(
                              (i) =>
                                i.menuItemId === item.id &&
                                !i.size &&
                                !i.extras?.length,
                            )?.quantity ?? 0
                          }
                          adjust={adjust}
                        />
                      )
                    )}
                  </div>
                )}
              </Card>
            ))}
          </div>
        </section>
      ))}
    </section>
  );
}
function CartExtras({
  item,
  line,
  quote,
  adjust,
}: {
  item?: Dish;
  line: Cart['items'][number];
  quote?: string;
  adjust: Adjust;
}) {
  if (!item?.extras?.length) return null;
  const selected = line.extras ?? [];
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-semibold">
        Edit extras for all {line.quantity}
      </legend>
      <div className="flex flex-wrap gap-2">
        {item.extras.map((option) => {
          const active = selected.includes(option.name);
          return (
            <button
              type="button"
              key={option.name}
              className="option-chip"
              aria-pressed={active}
              onClick={() =>
                adjust(line.menuItemId, line.quantity, {
                  size: line.size,
                  extras: active
                    ? selected.filter((n) => n !== option.name)
                    : [...selected, option.name].sort(),
                  replaceLineId: line.lineId,
                  quote,
                })
              }
            >
              {active ? <Check size={15} /> : <Plus size={15} />}
              {option.name}
              <small>+{inr(option.price)} each</small>
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
export function Basket({
  menu,
  cart,
  adjust,
  place,
  notes = '',
  onNotes,
  retry,
}: {
  cart: Cart;
  menu?: Menu;
  adjust: Adjust;
  place?: () => void;
  notes?: string;
  onNotes?: (value: string) => void;
  retry: boolean;
}) {
  const dishes = menu?.categories.flatMap((c) => c.items) ?? [];
  const blocked = cart.items.some((i) => !i.available);
  return (
    <Card className="space-y-5 p-5">
      <h2 className="flex items-center gap-2 text-xl font-bold">
        <ShoppingBag />
        Your order
      </h2>
      {!retry && !cart.count && (
        <p>Your cart is empty. Add a dish from the menu.</p>
      )}
      {cart.items.map((i) => (
        <div
          key={i.lineId ?? i.menuItemId}
          className="space-y-2 border-b border-border pb-4"
        >
          <h3 className="font-semibold">{i.name}</h3>
          {place && !retry && i.available && i.lineId && (
            <CartExtras
              item={dishes.find((d) => d.id === i.menuItemId)}
              line={i}
              quote={cart.quote}
              adjust={adjust}
            />
          )}

          <p className="text-sm text-muted">
            {i.quantity} × {inr(i.unitPrice)}
          </p>
          <div className="flex flex-wrap items-center justify-between gap-2">
            {i.available ? (
              <strong>{inr(i.lineTotal)}</strong>
            ) : (
              <span className="text-red-800">Sold out · excluded</span>
            )}
            {place &&
              !retry &&
              (i.available ? (
                <Controls
                  id={i.menuItemId}
                  name={i.name}
                  count={i.quantity}
                  adjust={(id, n) =>
                    i.lineId ? adjust(id, n, i) : adjust(id, n)
                  }
                />
              ) : (
                <Button
                  variant="outline"
                  onClick={() =>
                    i.lineId
                      ? adjust(i.menuItemId, 0, i)
                      : adjust(i.menuItemId, 0)
                  }
                >
                  Remove
                </Button>
              ))}
          </div>
        </div>
      ))}
      {place && onNotes && (cart.count > 0 || retry) && (
        <div className="space-y-2">
          <label htmlFor="kitchen-notes" className="block font-semibold">
            Kitchen notes (optional)
          </label>
          <textarea
            id="kitchen-notes"
            rows={2}
            maxLength={300}
            className="block w-full resize-y rounded-xl border border-border p-3 text-base focus:ring-2 focus:ring-teal-700"
            placeholder="For example, less spicy"
            value={notes}
            readOnly={retry}
            aria-describedby="notes-hint"
            onChange={(event) => onNotes(event.target.value)}
          />
          <div
            id="notes-hint"
            className="flex justify-between gap-2 text-sm text-muted"
          >
            <span>
              {retry
                ? 'Saved with your original order.'
                : 'Applies to the whole order.'}
            </span>
            <span>{notes.length}/300</span>
          </div>
        </div>
      )}
      {!retry && (
        <div className="flex justify-between gap-2 font-bold">
          <span>Subtotal</span>
          {inr(cart.subtotal)}
        </div>
      )}
      {cart.estimatedTotal && (
        <p className="text-sm">
          Discount {inr(cart.discount ?? '0.00')} · Tax{' '}
          {inr(cart.tax ?? '0.00')} · Estimated total {inr(cart.estimatedTotal)}
        </p>
      )}
      {place ? (
        <>
          <p className="text-sm text-muted">
            For allergies, speak to your waiter before ordering.
          </p>
          <div className="sticky bottom-0 bg-white py-2">
            <Button
              className="w-full"
              disabled={!retry && (!cart.quote || blocked)}
              onClick={place}
            >
              {retry ? 'Retry same order' : 'Place order'}
            </Button>
          </div>
        </>
      ) : (
        <Button asChild className="w-full">
          <Link to="/guest/cart">View cart</Link>
        </Button>
      )}
    </Card>
  );
}
const stages = {
  PENDING: 'Awaiting confirmation',
  CONFIRMED: 'Confirmed',
  PREPARING: 'Preparing',
  READY: 'Ready',
  SERVED: 'Served',
};
export const label = (s: Order['status']) =>
  s === 'REJECTED' ? 'Declined' : stages[s];
function Lines({ data }: { data: Order | Bill }) {
  return (
    <div className="space-y-3 border-t border-border pt-4">
      {data.items.map((item, index) => (
        <p key={index} className="flex justify-between gap-4">
          <span>
            {item.quantity} × {item.name}
          </span>
          {inr(item.lineTotal)}
        </p>
      ))}
      {'subtotal' in data && data.subtotal && data.tax && data.discount && (
        <>
          <p className="flex justify-between">
            Subtotal <span>{inr(data.subtotal)}</span>
          </p>
          <p className="flex justify-between">
            Discount <span>{inr(data.discount)}</span>
          </p>
          <p className="flex justify-between">
            Tax <span>{inr(data.tax)}</span>
          </p>
        </>
      )}
      <p className="flex justify-between gap-3 font-bold">
        Total <span>{inr(data.total)}</span>
      </p>
    </div>
  );
}
export function Tracking({ order }: { order: Order }) {
  const index = Object.keys(stages).indexOf(order.status);
  return (
    <Card className="space-y-5">
      <StageArt state={order.status} />
      <h2 className="text-xl font-bold">Order #{order.number}</h2>
      {order.createdAt && (
        <time className="text-sm text-muted" dateTime={order.createdAt}>
          {new Date(order.createdAt).toLocaleString('en-IN', {
            timeZone: 'Asia/Kolkata',
            dateStyle: 'medium',
            timeStyle: 'short',
          })}{' '}
          IST
        </time>
      )}
      <p role="status" className="font-semibold text-accent">
        {label(order.status)}
      </p>
      {index < 0 ? (
        <p>
          {order.rejectionReason || 'Please ask a waiter about this order.'}
        </p>
      ) : (
        <ol className="space-y-3">
          {Object.values(stages).map((title, i) => (
            <li
              key={title}
              aria-current={i === index ? 'step' : undefined}
              className={cn(
                'flex items-center gap-3 text-muted',
                i <= index && 'text-accent',
                i === index && 'font-bold',
              )}
            >
              <span
                className={cn(
                  'grid size-6 place-items-center rounded-full bg-background',
                  i <= index && 'bg-accent text-white',
                )}
              >
                {i < index ? <Check size={16} /> : i + 1}
              </span>
              {title}
            </li>
          ))}
        </ol>
      )}
      {order.notes && (
        <p className="break-words whitespace-pre-wrap">Notes · {order.notes}</p>
      )}
      <Lines data={order} />
    </Card>
  );
}
export function Receipt({
  closed = false,
  token,
  bill,
  restaurant,
  address,
  logoUrl,
  table,
}: {
  closed?: boolean;
  token: string;
  bill: Bill;
  restaurant: string;
  address?: string;
  logoUrl?: string;
  table: string;
}) {
  const [busy, setBusy] = useState(false);
  const [problem, warn] = useState('');
  const secure = window.isSecureContext;
  async function output() {
    if (!secure) return;
    setBusy(true);
    warn('');
    try {
      if (!(await confirmPaidReceipt(token, bill, closed)))
        throw new ApiError(401);
      const bytes = await (
        await import('./receiptPdf')
      ).receiptPdf(bill, restaurant, table, address, logoUrl);
      download(
        'bill-' + bill.number + '.pdf',
        new Uint8Array(bytes).buffer,
        'application/pdf',
      );
    } catch (e) {
      warn(
        e instanceof ApiError && [401, 403, 404].includes(e.status)
          ? 'Receipt access has expired. Ask the cashier for a receipt.'
          : 'Could not prepare your receipt. Check your connection and try again.',
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card className="mx-auto max-w-lg space-y-4">
      <header>
        <RestaurantBrand address={address} logoUrl={logoUrl}>
          <strong>{restaurant}</strong>
        </RestaurantBrand>
      </header>
      <h2 className="text-xl font-bold">Bill #{bill.number}</h2>
      <Lines data={bill} />
      {bill.status === 'PAID' && (
        <>
          <Button
            type="button"
            className="w-full"
            disabled={busy || !secure}
            onClick={output}
          >
            <Download size={17} />{' '}
            {busy ? 'Preparing your receipt…' : 'Download bill PDF'}
          </Button>
          <p className="text-sm text-muted">
            {secure
              ? 'Available in this tab for 24 hours after payment.'
              : 'This connection is insecure. For a PDF, use a trusted HTTPS connection from check-in or ask the cashier for a copy.'}
          </p>
          {problem && <p role="alert">{problem}</p>}
        </>
      )}
      <p role="status" className="font-semibold text-accent">
        {bill.payment ? 'Paid by ' + bill.payment.method : 'Pay at the counter'}
      </p>
      {bill.status === 'OPEN' && (
        <p className="text-sm text-muted">Please pay the cashier directly.</p>
      )}
    </Card>
  );
}
