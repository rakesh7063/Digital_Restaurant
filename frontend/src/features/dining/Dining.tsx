import { Feedback, feedbackKey } from './Feedback';
import { RestaurantBrand } from '@/components/RestaurantBrand';
import { useEffect, useRef, useState } from 'react';
import {
  Link,
  Navigate,
  useLocation,
  useNavigate,
  useParams,
} from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { io } from 'socket.io-client';
import { ArrowLeft, ChefHat, ShoppingBag } from 'lucide-react';
import { Button } from '@/components/ui';
import { Loading, Notice } from '@/components/shared';
import { ApiError } from '@/lib/api';
import { cn } from '@/lib/utils';
import {
  restore,
  forget,
  save,
  scan,
  attempt,
  begin,
  browse,
  readVisit,
  call,
  change,
  submit,
  inr,
  type Selection,
  type Visit,
} from './api';
import { Catalog, Basket, Tracking, Receipt, label } from './Components';

function Entry({ code }: { code: string }) {
  const { slug } = useParams();
  const navigate = useNavigate();
  const client = useQueryClient();
  useEffect(() => {
    client.removeQueries({ queryKey: ['guest'] });
    sessionStorage.removeItem(feedbackKey);
    let valid = false;
    try {
      valid = scan(code, slug);
    } catch {
      valid = false;
    }
    navigate(valid ? '/guest/menu' : '/guest/rescan', { replace: true });
  }, [code, slug, client, navigate]);
  return <Loading />;
}
export default function Dining() {
  const { token } = useParams();
  const { pathname, hash } = useLocation();
  if (token !== undefined || pathname === '/api/v1/dining/scan')
    return <Entry code={token ?? hash.slice(1)} />;
  const visit = restore();
  if (!visit) return <Navigate replace to="/guest/rescan" />;
  return <Workspace key={visit.scope} visit={visit} />;
}

function Workspace({ visit }: { visit: Visit }) {
  const { active, scope } = visit;
  const { id } = useParams();
  const location = useLocation();
  const checkout = location.pathname === '/guest/cart';
  const client = useQueryClient();
  const navigate = useNavigate();
  const locked = useRef(false);
  const [notes, setNotes] = useState(() =>
    active ? (attempt(active.sessionId)?.notes ?? '') : '',
  );
  const [busy, setBusy] = useState(false);
  const [live, setLive] = useState(false);
  const [message, setMessage] = useState('');
  const prefix = ['guest', scope];
  const menu = useQuery({
    queryKey: [...prefix, 'menu'],
    queryFn: () => browse(visit),
    staleTime: 0,
    refetchInterval: 30000,
    gcTime: 0,
  });
  const details = useQuery({
    queryKey: [...prefix, active?.restaurantId, active?.sessionId],
    enabled: !!active,
    queryFn: () => readVisit(active!),
    refetchInterval: active?.draft ? 3500 : live ? 30000 : 6000,
    staleTime: 0,
    gcTime: 0,
  });
  const data = details.data;
  const verified = data?.approved;
  const orderId = data?.first?.orderId;
  useEffect(() => {
    if (!verified || restore()?.scope !== scope) return;
    save({ ...visit, scope: verified.sessionId, active: verified });
    if (active) sessionStorage.removeItem('attempt:' + active.sessionId);
    navigate(orderId ? '/guest/orders/' + orderId : '/guest/menu', {
      replace: true,
    });
  }, [verified, scope, visit, orderId, navigate, active]);
  const error = details.error ?? menu.error;
  const expired =
    error instanceof ApiError && [400, 401, 403, 404].includes(error.status);
  const paid = data?.bill?.status === 'PAID';
  useEffect(() => {
    if (paid) window.scrollTo(0, 0);
  }, [paid]);
  const previous = useRef<string | undefined>(undefined);
  const expected = useRef<string | undefined>(undefined);
  const currentQuote = data?.basket.quote;
  useEffect(() => {
    if (
      checkout &&
      previous.current &&
      previous.current !== currentQuote &&
      expected.current !== currentQuote
    )
      setMessage('Prices or availability changed. Review the updated cart.');
    previous.current = currentQuote;
    expected.current = undefined;
  }, [checkout, currentQuote]);
  useEffect(() => {
    if (expired) {
      if (restore()?.scope === scope) {
        if (active?.feedbackToken)
          sessionStorage.setItem(feedbackKey, active.feedbackToken);
        forget();
      }
      client.removeQueries({ queryKey: ['guest', scope] });
      navigate('/guest/rescan', { replace: true });
    }
  }, [expired, client, navigate, scope, active?.feedbackToken]);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [location.pathname]);
  const token = active?.token,
    expiresAt = active?.expiresAt;
  useEffect(() => {
    if (!token || !expiresAt || expired) return;
    const refresh = () => {
      if (!locked.current)
        void client.invalidateQueries({ queryKey: ['guest', scope] });
    };
    const socket = io('/updates', {
      auth: active?.draft ? { requestToken: token } : { diningToken: token },
    });
    socket.on('connect', () => {
      setLive(true);
      refresh();
    });
    // Settlement revokes dining access. The gateway disconnects the guest
    // instead of sending a change event to an expired session.
    socket.on('disconnect', (reason) => {
      setLive(false);
      if (reason === 'io server disconnect') refresh();
    });
    socket.on('changed', refresh);
    window.addEventListener('online', refresh);
    const timer = setTimeout(
      refresh,
      Math.max(0, Date.parse(expiresAt) - Date.now() + 500),
    );
    return () => {
      clearTimeout(timer);
      window.removeEventListener('online', refresh);
      socket.disconnect();
    };
  }, [scope, token, expiresAt, client, expired, active?.draft]);

  async function run(action: () => Promise<void>) {
    if (locked.current || restore()?.scope !== scope) return;
    if (!navigator.onLine) {
      setMessage('You are offline. Reconnect before trying again.');
      return;
    }
    locked.current = true;
    setBusy(true);
    setMessage('');
    try {
      await client.cancelQueries({ queryKey: prefix });
      await action();
    } catch (e) {
      const status = e instanceof ApiError ? e.status : 0;
      if (restore()?.scope !== scope) return;
      if (status === 401 || status === 403) {
        if (active?.feedbackToken)
          sessionStorage.setItem(feedbackKey, active.feedbackToken);
        forget();
        navigate('/guest/rescan', { replace: true });
        return;
      }
      if (!active && status === 404) {
        setMessage(
          'Ordering is unavailable for this QR code. Scan again or ask staff for help.',
        );
        return;
      }
      setMessage(
        [404, 409].includes(status)
          ? 'Details changed. Review the latest menu and cart.'
          : e instanceof ApiError
            ? e.message
            : 'Could not confirm the change. Check your connection and retry.',
      );
    } finally {
      if (restore()?.scope === scope)
        await client.invalidateQueries({ queryKey: prefix });
      locked.current = false;
      setBusy(false);
    }
  }
  const retry = active && !!attempt(active.sessionId);
  const place = () =>
    run(async () => {
      if (!active) return;
      const row = await submit(active, currentQuote, notes);
      setNotes('');
      if (restore()?.scope === scope)
        navigate(active.draft ? '/guest/menu' : '/guest/orders/' + row.id, {
          replace: true,
        });
    });
  const adjust = (item: string, quantity: number, selection?: Selection) =>
    run(async () => {
      if (!active || retry) return;
      const basket = await change(
        active.token,
        item,
        quantity,
        selection,
        active.draft,
      );
      if (!basket.count) setNotes('');
      expected.current = basket.quote;
      if (data && restore()?.scope === scope)
        client.setQueryData(
          [...prefix, active.restaurantId, active.sessionId],
          { ...data, basket },
        );
    });
  const start = (joining = false) =>
    run(async () => {
      const next = await begin(visit, joining);
      if (restore()?.scope === scope) {
        save(next);
        navigate('/guest/menu', { replace: true });
      }
    });
  if (expired) return <Loading />;
  if (error)
    return (
      <main className="p-5">
        <Notice
          title={error.message}
          retry={() => client.invalidateQueries({ queryKey: prefix })}
        >
          <p>
            Check your connection before continuing. Your order status will
            refresh when you reconnect.
          </p>
        </Notice>
      </main>
    );
  if (!menu.data || (active && !data)) return <Loading />;
  const restaurant = menu.data;
  const first = data?.first;
  if (
    first &&
    first.status !== 'DRAFT' &&
    !(retry && first.status === 'PENDING')
  ) {
    const waiting = first.status === 'PENDING' || first.status === 'APPROVED';
    return (
      <main className="guest-shell min-h-dvh p-5">
        <section
          className="mx-auto mt-12 max-w-md space-y-5 rounded-3xl border bg-white p-6 text-center shadow-sm"
          aria-live="polite"
        >
          <p className="font-bold text-accent">
            {restaurant.restaurantName} · {restaurant.tableName}
          </p>
          <ChefHat className="mx-auto size-12 text-teal-700 motion-safe:animate-pulse" />
          <h1 className="text-2xl font-bold">
            {waiting
              ? first.joining
                ? 'Waiting for staff to approve this device'
                : 'Order request sent. Our staff will confirm your order shortly.'
              : first.status === 'EXPIRED'
                ? 'Request expired'
                : 'Request declined'}
          </h1>
          <p>
            Reference{' '}
            <strong className="tracking-widest">{first.reference}</strong>
          </p>
          {!first.joining && <p>Estimated total · {inr(first.total)}</p>}
          {waiting ? (
            <>
              <p>
                Show this reference to staff at your table. No code entry
                needed.
              </p>
              <p>Expires {new Date(first.expiresAt).toLocaleTimeString()}</p>
              <Button variant="outline" onClick={() => details.refetch()}>
                Refresh status
              </Button>
            </>
          ) : (
            <>
              <p>{first.reason || 'Please try again.'}</p>
              <Button
                onClick={() => {
                  forget();
                  scan(visit.code, visit.slug);
                  navigate('/guest/menu', { replace: true });
                }}
              >
                Try again
              </Button>
            </>
          )}
        </section>
      </main>
    );
  }
  const order = data?.orders.find((o) => o.id === id);
  const basket = data?.basket;
  const bill = data?.bill;
  const running = (data?.orders ?? []).reduce(
    (sum, o) =>
      o.status === 'REJECTED' ? sum : sum + BigInt(o.total.replace('.', '')),
    0n,
  );
  const runningTotal = inr(
    String(running / 100n) + '.' + String(running % 100n).padStart(2, '0'),
  );
  const onMenu = !checkout && !id;
  const action = !active ? (
    restaurant.available ? (
      <Button className="w-full" onClick={() => start()}>
        Start dining
      </Button>
    ) : (
      <div>
        <p>This table is occupied. Staff must verify additional devices.</p>
        <Button onClick={() => start(true)}>Request to join</Button>
      </div>
    )
  ) : !bill && basket ? (
    <Button asChild className="w-full">
      <Link to="/guest/cart">
        <ShoppingBag />
        View cart · {basket.count} · {inr(basket.subtotal)}
      </Link>
    </Button>
  ) : null;
  return (
    <main className="guest-shell min-h-dvh [overflow-wrap:anywhere] pb-32">
      <header className="bg-primary text-white">
        <div className="mx-auto max-w-5xl space-y-3 px-5 py-7">
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-teal-100">
            <span className="flex items-center gap-2">
              <ChefHat />
              Dine in
            </span>
            <span className="rounded-full bg-white/10 px-4 py-2">
              {restaurant.tableName}
            </span>
          </div>
          <RestaurantBrand
            address={restaurant.address}
            logoUrl={restaurant.logoUrl}
          >
            <h1 className="text-white">{restaurant.restaurantName}</h1>
          </RestaurantBrand>
          <p className="text-sm text-teal-100">
            {active && (
              <span
                aria-hidden="true"
                className={cn(
                  'mr-2 inline-block size-2 rounded-full',
                  live ? 'bg-emerald-300' : 'bg-amber-200',
                )}
              />
            )}
            {active
              ? live
                ? 'Live updates'
                : 'Checking for updates every 6 seconds'
              : 'Browse the menu before starting your visit.'}
          </p>
        </div>
      </header>
      <fieldset
        className="mx-auto min-w-0 max-w-5xl space-y-5 px-4 pt-5"
        disabled={busy}
        aria-busy={busy}
      >
        {!onMenu && (
          <Button asChild variant="outline">
            <Link to="/guest/menu">
              <ArrowLeft />
              Back to menu
            </Link>
          </Button>
        )}
        {message && (
          <p
            className="sticky top-2 z-20 rounded-xl bg-amber-100 p-4"
            role="alert"
          >
            {message}
          </p>
        )}
        {retry && !busy && (
          <div className="space-y-3 rounded-xl bg-amber-100 p-4">
            <p>
              We couldn’t confirm your last submission. Retry with the same
              order reference to check the result.
            </p>
            {(!checkout || bill) && (
              <Button onClick={place}>Retry same order</Button>
            )}
          </div>
        )}
        {bill?.status === 'PAID' && active?.feedbackToken && (
          <Feedback token={active.feedbackToken} />
        )}
        {bill && active && (
          <Receipt
            token={active.token}
            bill={bill}
            address={restaurant.address}
            logoUrl={restaurant.logoUrl}
            restaurant={restaurant.restaurantName}
            table={restaurant.tableName}
          />
        )}
        {active && !active.draft && data && bill?.status !== 'PAID' && (
          <div className="flex flex-wrap gap-2">
            {Object.entries({
              WAITER: 'Call waiter',
              WATER: 'Water please',
              BILL: 'Request bill',
            }).map(([kind, title]) => {
              if (kind !== 'WAITER' && bill) return null;
              const waiting = data.requests.find((r) => r.kind === kind);
              return (
                <Button
                  key={kind}
                  disabled={!!waiting}
                  className="grow px-3"
                  variant="outline"
                  onClick={() =>
                    run(async () => {
                      await call(
                        active.token,
                        kind,
                        kind === 'WATER'
                          ? (restaurant.waterPrice ?? '0.00')
                          : undefined,
                      );
                      setMessage('Request sent to staff.');
                    })
                  }
                >
                  {title}
                  {kind === 'WATER' &&
                    ' - ' +
                      (Number(waiting?.waterPrice ?? restaurant.waterPrice) > 0
                        ? inr(waiting?.waterPrice ?? restaurant.waterPrice!)
                        : 'Free')}
                  {waiting?.acknowledgedAt
                    ? ' · Acknowledged'
                    : waiting
                      ? ' · Sent'
                      : ''}
                </Button>
              );
            })}
          </div>
        )}
        {data && data.orders.length > 0 && !bill && (
          <div className="rounded-2xl border border-teal-200 bg-teal-50 p-4">
            <div className="flex items-center justify-between gap-2 font-bold">
              <span>Visit subtotal</span>
              <span>{runningTotal}</span>
            </div>
            <p className="text-sm text-muted">
              All orders except rejected items, before discounts and tax. Water
              is added on delivery.
            </p>
          </div>
        )}
        {id && data && data.orders.length > 1 && (
          <nav aria-label="All orders this visit" className="space-y-2">
            <h2 className="text-lg font-bold">All orders this visit</h2>
            {data.orders.map((row) => (
              <Link
                key={row.id}
                to={'/guest/orders/' + row.id}
                aria-current={row.id === id ? 'page' : undefined}
                className="flex min-h-12 flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-white px-4 py-2 text-sm font-semibold"
              >
                <span>#{row.number}</span>
                <span className="text-accent">{label(row.status)}</span>
                <span>{inr(row.total)}</span>
              </Link>
            ))}
          </nav>
        )}
        {id &&
          (order ? (
            <Tracking order={order} />
          ) : (
            <Notice title="Order unavailable">
              <p>Only orders for this visit are available.</p>
            </Notice>
          ))}
        {data?.orders.map(
          (row) =>
            row.id !== id &&
            (id ? (
              <Tracking key={row.id} order={row} />
            ) : (
              <Link
                className="flex min-h-12 flex-wrap items-center justify-between gap-2 rounded-xl bg-teal-50 p-4 font-semibold text-accent"
                key={row.id}
                to={'/guest/orders/' + row.id}
              >
                Order #{row.number}
                <span>
                  {label(row.status)} · {inr(row.total)}
                </span>
              </Link>
            )),
        )}
        {checkout &&
          !bill &&
          (basket ? (
            <Basket
              menu={restaurant}
              cart={basket}
              adjust={adjust}
              notes={notes}
              onNotes={setNotes}
              place={place}
              retry={!!retry}
            />
          ) : (
            <Navigate replace to="/guest/menu" />
          ))}
        {onMenu && !paid && (
          <div
            className={cn(
              'grid gap-6',
              !bill && 'md:grid-cols-[minmax(0,1fr)_19rem]',
            )}
          >
            <Catalog
              menu={restaurant}
              cart={basket}
              adjust={active && !bill && !retry ? adjust : undefined}
            />
            {!bill && (
              <aside className="sticky top-5 hidden self-start md:block">
                {basket ? (
                  <Basket cart={basket} adjust={adjust} retry={!!retry} />
                ) : (
                  action
                )}
              </aside>
            )}
            {!bill && (
              <div className="fixed inset-x-0 bottom-0 z-10 border-t border-border bg-white p-4 md:hidden">
                {action}
              </div>
            )}
          </div>
        )}
      </fieldset>
    </main>
  );
}
