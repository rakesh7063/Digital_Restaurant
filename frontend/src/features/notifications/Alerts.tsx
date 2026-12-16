import { useState, useEffect, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Bell, Volume2, VolumeX, X } from 'lucide-react';
import { Button } from '@/components/ui';
import { useStaffUpdates } from '@/lib/useStaffUpdates';
import { useAudio } from './audio';
import { cues, recent, relevant, tracker, type ServiceEvent } from './events';

export function useAlerts(
  [tenant, user]: string[],
  roles: string[],
  zone: string,
) {
  const enabled = !roles.includes('SUPER_ADMIN');
  const live = useStaffUpdates(tenant, user, 'notifications');
  const feed = useQuery({
    queryKey: [tenant, user, 'notifications'],
    queryFn: recent,
    enabled,
    gcTime: 0,
    staleTime: 0,
    refetchInterval: live ? 15000 : 6000,
  });
  const [next] = useState(tracker);
  const [unread, count] = useState(0);
  const [latest, show] = useState<ServiceEvent>();
  const [opened, setOpened] = useState(false);
  const panel = useRef<HTMLDialogElement>(null);
  const sound = useAudio('audio:' + tenant + ':' + user);
  const rows = feed.data;
  const play = sound.play;
  useEffect(() => {
    if (!rows) return;
    const fresh = next(rows).filter((e) => relevant(e.kind, roles));
    if (!fresh.length) return;
    if (!panel.current?.open) count((n) => Math.min(30, n + fresh.length));
    show(fresh[fresh.length - 1]);
    for (const event of fresh.slice(-3)) play(cues[event.kind].notes);
  }, [rows, next, roles, play]);
  useEffect(() => {
    if (!latest) return;
    const timer = setTimeout(() => show(undefined), 6500);
    return () => clearTimeout(timer);
  }, [latest]);
  const label = sound.ready ? 'Mute sound' : 'Enable sound';
  const history = rows?.filter((e) => relevant(e.kind, roles)) ?? [];
  const controls = enabled ? (
    <div className="flex items-center gap-1 text-foreground">
      <Button
        data-sound=""
        variant="outline"
        className="px-3"
        aria-label={label}
        title={label}
        onClick={sound.toggle}
      >
        {sound.ready ? <Volume2 className="text-accent" /> : <VolumeX />}
        <span className="hidden lg:inline">
          {sound.ready ? 'Sound on' : 'Enable sound'}
        </span>
      </Button>
      <Button
        className="relative px-3"
        variant="outline"
        aria-label="Notifications"
        title="Notifications"
        onClick={() => {
          count(0);
          setOpened(true);
          show(undefined);
          panel.current?.showModal();
        }}
      >
        <Bell />
        {(unread > 0 || feed.error) && (
          <span className="absolute -right-1 -top-2 rounded-full bg-red-700 px-1.5 text-xs text-white">
            {feed.error ? '!' : unread}
          </span>
        )}
      </Button>
      <dialog
        onClose={() => setOpened(false)}
        ref={panel}
        aria-label="Notifications"
        className="m-auto max-h-[85dvh] w-[min(94vw,26rem)] space-y-4 rounded-2xl bg-white p-5 text-foreground backdrop:bg-slate-950/40"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-bold">Notifications</h2>
          <Button
            variant="ghost"
            aria-label="Close notifications"
            onClick={() => panel.current?.close()}
          >
            <X />
          </Button>
        </div>
        <Button variant="outline" data-sound="" onClick={sound.toggle}>
          {label}
        </Button>
        <p className="text-sm text-muted">
          Keep this tab open for service alerts. Enable sound on each device.
        </p>
        {opened && sound.ready && (
          <details className="rounded-xl border border-border px-3">
            <summary className="cursor-pointer py-3 font-semibold">
              Preview alert sounds
            </summary>
            <div className="grid gap-1 pb-3">
              {Object.entries(cues)
                .filter(([kind]) => relevant(kind, roles))
                .map(([kind, cue]) => (
                  <Button
                    key={kind}
                    variant="ghost"
                    className="justify-start"
                    aria-label={'Preview ' + cue.label}
                    onClick={() => sound.play(cue.notes)}
                  >
                    <Volume2 className="text-accent" />
                    {cue.label}
                  </Button>
                ))}
            </div>
          </details>
        )}
        <h3 className="font-semibold">Recent alerts</h3>
        {feed.error ? (
          <Button onClick={() => feed.refetch()}>Retry notifications</Button>
        ) : (
          !history.length && <p>No recent alerts.</p>
        )}
        <ul className="divide-y divide-border">
          {opened &&
            history.map((e) => (
              <li
                key={e.id}
                className="flex items-center justify-between gap-2 py-3"
              >
                <div className="min-w-0 break-words">
                  <strong>{cues[e.kind].label}</strong>
                  <p>{e.tableName}</p>
                  <time className="text-sm text-muted">
                    {new Date(e.createdAt).toLocaleString('en-IN', {
                      timeZone: zone,
                      dateStyle: 'short',
                      timeStyle: 'short',
                    })}
                  </time>
                </div>
              </li>
            ))}
        </ul>
      </dialog>
      {sound.failed && (
        <p
          role="alert"
          className="pointer-events-none fixed bottom-3 left-1/2 z-50 -translate-x-1/2 rounded-xl bg-amber-100 p-3"
        >
          Sound unavailable. Check your browser audio settings.
        </p>
      )}
      <div
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className="pointer-events-none fixed inset-x-3 bottom-5 z-50 mx-auto max-w-sm"
      >
        {latest && (
          <div className="flex items-center gap-3 rounded-2xl bg-primary p-4 text-white shadow-xl ring-2 ring-teal-300">
            <Bell className="shrink-0 text-teal-200" />
            <div className="min-w-0 break-words">
              <strong>Service · {cues[latest.kind].label}</strong>
              {latest.tableName && (
                <p className="text-teal-100">Table · {latest.tableName}</p>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  ) : null;
  return { controls, events: rows ?? [] };
}
