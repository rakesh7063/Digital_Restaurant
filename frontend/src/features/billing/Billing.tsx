import { useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Printer,
  RefreshCw,
  CheckCircle2,
  ChevronRight,
} from 'lucide-react';
import { z } from 'zod';
import { staff, session } from '@/lib/api';
import { useStaffUpdates } from '@/lib/useStaffUpdates';
import { inr } from '@/lib/money';
import { Button, Card } from '@/components/ui';
import { Loading, Notice } from '@/components/shared';
import { stages } from '../floor/api';
import { Receipt } from './Receipt';
import { Payment } from './Payment';
import { billingData, eligible, type Action } from './api';
type Props = {
  scope: string[];
  restaurant: string;
  logoUrl?: string;
  address?: string;
  zone: string;
};
const path = '/staff/billing';
export default function Billing(props: Props) {
  const { sessionId } = useParams();
  if (sessionId && !z.uuid().safeParse(sessionId).success)
    return (
      <Notice title="Invalid session">
        <Link to={path}>All sessions</Link>
      </Notice>
    );
  return <Counter key={sessionId} {...props} id={sessionId} />;
}
function Counter({
  scope,
  restaurant,
  logoUrl,
  address,
  zone,
  id,
}: Props & { id?: string }) {
  const client = useQueryClient();
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState('');
  const live = useStaffUpdates(scope[0], scope[1], 'billing', lock);
  const query = useQuery({
    queryKey: [...scope, 'billing', id],
    queryFn: () => billingData(id),
    staleTime: 0,
    gcTime: 0,
    refetchInterval: live ? 15000 : 6000,
  });
  const refresh = () => {
    setIssue('');
    void query.refetch();
  };
  const act: Action = async (endpoint, body) => {
    if (lock.current) return;
    if (!navigator.onLine) {
      setIssue('Reconnect and refresh before continuing.');
      return;
    }
    lock.current = true;
    setBusy(true);
    setIssue('');
    try {
      await client.cancelQueries({ queryKey: [...scope, 'billing'] });
      await staff(
        endpoint,
        endpoint.endsWith('/close')
          ? z.undefined()
          : z.object({ id: z.uuid() }),
        'POST',
        body,
      );
    } catch {
      setIssue(
        'Confirmation interrupted. Check the latest bill and payment status before trying again.',
      );
    } finally {
      if (session.active()) await client.invalidateQueries({ queryKey: scope });
      lock.current = false;
      setBusy(false);
    }
  };
  if (query.error)
    return (
      <Notice title={query.error.message} retry={refresh}>
        <Link to={path}>All sessions</Link>
      </Notice>
    );
  if (!query.data) return <Loading />;
  const { sessions, selected, bill } = query.data;
  const waterPending =
    selected?.calls.some(
      (c) => c.kind === 'WATER' && Number(c.waterPrice) > 0,
    ) ?? false;
  const paid = bill?.status === 'PAID';
  const blocked = busy || !!issue || query.isPaused;
  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {id ? (
          <Button variant="ghost" asChild>
            <Link to={path}>
              <ArrowLeft />
              All sessions
            </Link>
          </Button>
        ) : (
          <h2 className="text-lg font-semibold">
            Active sessions ({sessions.length})
          </h2>
        )}
        <Button
          variant="outline"
          disabled={busy || query.isFetching}
          onClick={refresh}
        >
          <RefreshCw />
          Refresh
        </Button>
      </div>
      {!live && (
        <p role="status">Live updates interrupted. Checking every 6 seconds.</p>
      )}
      {busy && <p role="status">Checking server confirmation…</p>}
      {issue && <Notice title={issue} retry={refresh} />}
      {!id ? (
        <div className="grid gap-4 md:grid-cols-2">
          {sessions.length === 0 && <Card>No active sessions.</Card>}
          {sessions.map((t) => (
            <Link key={t.id} to={path + '/' + t.id} className="rounded-3xl">
              <Card className="flex items-center justify-between gap-3 hover:border-accent">
                <div className="min-w-0 space-y-2 break-words">
                  <h3 className="text-xl font-bold">{t.name}</h3>
                  {t.calls.some((c) => c.kind === 'BILL') && (
                    <span className="inline-block rounded-full bg-amber-100 px-3 py-1 text-sm font-semibold text-amber-950">
                      Bill requested
                    </span>
                  )}
                  <p className="font-medium text-accent">
                    {t.paid
                      ? 'Paid · Release table'
                      : t.bill
                        ? 'Due ' + inr(t.bill.total)
                        : t.calls.some(
                              (c) =>
                                c.kind === 'WATER' && Number(c.waterPrice) > 0,
                            )
                          ? 'Water delivery pending'
                          : eligible(t.orders)
                            ? 'Ready to bill'
                            : t.orders.length
                              ? 'Service in progress'
                              : 'No active orders'}
                  </p>
                </div>
                <ChevronRight />
              </Card>
            </Link>
          ))}
        </div>
      ) : !selected && !bill ? (
        <Notice title="Session unavailable" />
      ) : (
        <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_21rem]">
          <Card className="min-w-0">
            {bill ? (
              <Receipt
                logoUrl={logoUrl}
                address={address}
                bill={bill}
                restaurant={restaurant}
                zone={zone}
              />
            ) : (
              <>
                <h2 className="text-xl font-bold">{selected?.name}</h2>
                {selected?.orders.map((o) => (
                  <div
                    key={o.id}
                    className="mt-4 space-y-2 border-t border-border pt-4"
                  >
                    <h3 className="font-semibold">
                      #{o.number} · {stages[o.status]}
                    </h3>
                    {o.items.map((i, n) => (
                      <p key={n} className="flex justify-between gap-2">
                        <span className="min-w-0 break-words">
                          {i.quantity} × {i.name}
                        </span>
                        {inr(i.lineTotal)}
                      </p>
                    ))}
                    <p className="text-right font-semibold">
                      Order total {inr(o.total)}
                    </p>
                  </div>
                ))}
                {!selected?.orders.length && <p>No billable orders.</p>}
              </>
            )}
          </Card>
          <Card className="space-y-4 border-t-4 border-t-accent">
            {!bill ? (
              <>
                <h2 className="text-lg font-bold">Generate bill</h2>
                <p>
                  {waterPending
                    ? 'Ask staff to deliver or cancel pending water before billing.'
                    : eligible(selected?.orders ?? [])
                      ? 'Issuing the bill stops new orders. The server applies configured discounts and tax.'
                      : 'Serve all orders before billing.'}
                </p>
                <Button
                  className="w-full"
                  disabled={
                    blocked || waterPending || !eligible(selected?.orders ?? [])
                  }
                  onClick={() => act('bills', { sessionId: id })}
                >
                  Generate bill
                </Button>
              </>
            ) : paid ? (
              <>
                <h2 className="flex items-center gap-2 text-lg font-bold text-accent">
                  <CheckCircle2 />
                  Payment recorded
                </h2>
                <Button
                  variant="outline"
                  className="w-full"
                  onClick={() => window.print()}
                >
                  <Printer />
                  Print receipt
                </Button>
                {selected ? (
                  <>
                    <p>Closing ends guest access and releases the table.</p>
                    <Button
                      disabled={blocked}
                      className="w-full"
                      onClick={() => act('tables/sessions/' + id + '/close')}
                    >
                      Close session
                    </Button>
                  </>
                ) : (
                  <p role="status">Session closed · Table released</p>
                )}
              </>
            ) : (
              <Payment
                key={bill.id}
                bill={bill}
                act={act}
                blocked={blocked}
                allowReference
              />
            )}
          </Card>
        </div>
      )}
    </section>
  );
}
