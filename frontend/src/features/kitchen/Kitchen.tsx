import { RestaurantBrand } from '@/components/RestaurantBrand';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ChefHat,
  Maximize,
  Minimize,
  RefreshCw,
  Radio,
  WifiOff,
} from 'lucide-react';
import { Button } from '@/components/ui';
import { Loading, Notice } from '@/components/shared';
import { ApiError, session } from '@/lib/api';
import { useStaffUpdates } from '@/lib/useStaffUpdates';
import { advance, loadTickets, type Ticket } from './tickets';
import { Board } from './Board';

function Fullscreen() {
  const [full, setFull] = useState(!!document.fullscreenElement);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const sync = () => setFull(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, []);
  if (!document.fullscreenEnabled) return null;
  return (
    <>
      <Button
        variant="outline"
        className="w-12 text-primary"
        aria-label={full ? 'Exit full screen' : 'Full screen'}
        onClick={async () => {
          try {
            setFailed(false);
            if (document.fullscreenElement) await document.exitFullscreen();
            else await document.documentElement.requestFullscreen();
          } catch {
            setFailed(true);
          }
        }}
      >
        {full ? <Minimize /> : <Maximize />}
      </Button>
      {failed && <span role="alert">Full screen unavailable.</span>}
    </>
  );
}
type Props = {
  scope: string[];
  restaurant: string;
  logoUrl?: string;
  address?: string;
  zone: string;
  navigation: ReactNode;
};
export default function Kitchen({
  scope: [tenant, user],
  restaurant,
  logoUrl,
  address,
  zone,
  navigation,
}: Props) {
  const live = useStaffUpdates(tenant, user, 'kitchen');
  const client = useQueryClient();
  const key = [tenant, user, 'kitchen'];
  const query = useQuery({
    queryKey: key,
    queryFn: loadTickets,
    staleTime: 0,
    gcTime: 0,
    refetchInterval: live ? 15000 : 6000,
  });
  const lock = useRef(new Set<string>());
  const [pending, setPending] = useState(new Set<string>());
  const [message, setMessage] = useState('');
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const sync = () => setOnline(navigator.onLine);
    window.addEventListener('online', sync);
    window.addEventListener('offline', sync);
    return () => {
      window.removeEventListener('online', sync);
      window.removeEventListener('offline', sync);
    };
  }, []);
  const denied = query.error instanceof ApiError && query.error.status === 403;
  async function step(row: Ticket) {
    if (!navigator.onLine || lock.current.has(row.id) || row.status === 'READY')
      return;
    lock.current.add(row.id);
    setPending(new Set(lock.current));
    setMessage('');
    try {
      await advance(row);
    } catch (e) {
      const stale = e instanceof ApiError && [404, 409].includes(e.status);
      setMessage(
        '#' +
          row.number +
          ' · ' +
          (stale
            ? 'Ticket changed on another screen. Check the refreshed board.'
            : e instanceof Error
              ? e.message
              : 'Unable to confirm the change. Refresh and check the ticket.'),
      );
    } finally {
      if (session.active()) await client.invalidateQueries({ queryKey: key });
      lock.current.delete(row.id);
      setPending(new Set(lock.current));
    }
  }
  const refresh = () => {
    setMessage('');
    void query.refetch();
  };
  return (
    <main className="min-h-dvh">
      <header className="relative bg-primary px-4 py-4 text-white md:px-7">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <ChefHat size={32} className="text-teal-200" />
            <div className="min-w-0">
              <h1 className="text-2xl text-white md:text-3xl">
                Kitchen display
              </h1>
              <RestaurantBrand logoUrl={logoUrl} address={address}>
                <p className="font-medium text-teal-100">{restaurant}</p>
              </RestaurantBrand>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Fullscreen />
            {navigation}
          </div>
        </div>
      </header>
      <div className="px-3 pb-8 sm:px-6">
        <div className="flex flex-wrap items-center gap-3 py-4">
          <span className="flex items-center gap-2 font-semibold" role="status">
            {online && live ? (
              <>
                <Radio className="text-accent" />
                Connected
              </>
            ) : (
              <>
                <WifiOff />
                {online ? 'Reconnecting' : 'Offline'}
              </>
            )}
          </span>
          <span className="text-sm text-muted">
            {query.dataUpdatedAt
              ? 'Last updated ' +
                new Date(query.dataUpdatedAt).toLocaleTimeString('en-IN', {
                  timeZone: zone,
                })
              : 'Waiting for tickets'}
          </span>
          <Button
            className="ml-auto"
            variant="outline"
            disabled={query.isFetching || !online}
            onClick={refresh}
          >
            <RefreshCw />
            Refresh
          </Button>
        </div>
        {(!online || !live) && (
          <p className="mb-3 rounded-xl bg-amber-100 p-3 font-semibold text-amber-950">
            {online
              ? 'Live connection interrupted. Checking tickets every 6 seconds.'
              : 'Ticket actions paused until you reconnect.'}
          </p>
        )}
        {message && (
          <p role="alert" className="mb-3 rounded-xl bg-amber-100 p-4">
            {message}
          </p>
        )}
        {query.error && (
          <Notice
            title={denied ? '403 · Kitchen access denied' : query.error.message}
            retry={refresh}
          >
            {query.data && !denied && (
              <p>Showing the last known tickets. Refresh before continuing.</p>
            )}
          </Notice>
        )}
        {!query.data && !query.error && <Loading />}
        {query.data && !denied && (
          <Board
            rows={query.data}
            zone={zone}
            blocked={!online || !!query.error}
            pending={pending}
            onStep={step}
          />
        )}
      </div>
    </main>
  );
}
