import { useEffect, useState } from 'react';
import {
  BellRing,
  CheckCircle2,
  ChefHat,
  Clock3,
  Flame,
  Utensils,
} from 'lucide-react';
import { Button, Card } from '@/components/ui';
import { cn } from '@/lib/utils';
import {
  elapsed,
  stageClock,
  stages,
  type Ticket,
  type Stage,
} from './tickets';

const lanes = {
  CONFIRMED: {
    title: 'New',
    icon: BellRing,
    accent: 'bg-primary text-white',
    chip: 'bg-slate-100 text-primary',
  },
  PREPARING: {
    title: 'Preparing',
    icon: Flame,
    accent: 'bg-amber-200 text-amber-950',
    chip: 'bg-amber-100 text-amber-950',
  },
  READY: {
    title: 'Ready',
    icon: CheckCircle2,
    accent: 'bg-accent text-white',
    chip: 'bg-teal-50 text-teal-900',
  },
};
type Props = {
  rows: Ticket[];
  zone: string;
  blocked: boolean;
  pending: ReadonlySet<string>;
  onStep: (row: Ticket) => void;
};
export function Board({ rows, zone, blocked, pending, onStep }: Props) {
  const [selected, select] = useState<Stage>('CONFIRMED');
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(interval);
  }, []);
  const groups = stages.map((stage) => ({
    stage,
    ...lanes[stage],
    tickets: rows.filter((row) => row.status === stage),
  }));
  const received = new Intl.DateTimeFormat('en-IN', {
    timeZone: zone,
    hour: '2-digit',
    minute: '2-digit',
  });
  return (
    <>
      <div
        role="group"
        aria-label="Ticket status"
        className="sticky top-0 z-10 flex gap-1 bg-background py-3 lg:hidden"
      >
        {groups.map(({ stage, title, tickets }) => (
          <Button
            key={stage}
            variant={stage === selected ? 'default' : 'outline'}
            aria-pressed={stage === selected}
            onClick={() => select(stage)}
            className="min-h-12 grow gap-1 px-1"
          >
            {title} {tickets.length}
          </Button>
        ))}
      </div>
      <div className="grid items-start gap-5 lg:grid-cols-3">
        {groups.map(({ stage, title, icon: Icon, tickets, accent, chip }) => (
          <section
            aria-label={title + ' tickets'}
            key={stage}
            className={cn(
              'min-w-0 rounded-2xl bg-slate-200/60 p-2 sm:p-3 lg:block',
              stage !== selected && 'hidden',
            )}
          >
            <h2
              className={cn(
                'mb-3 flex items-center gap-3 rounded-xl px-4 py-3 text-xl font-bold',
                accent,
              )}
            >
              <Icon aria-hidden />
              {title}
              <span className="ml-auto rounded-lg bg-black/10 px-3 tabular-nums">
                {tickets.length}
              </span>
            </h2>
            {!tickets.length && (
              <p className="px-3 py-10 text-center font-medium text-muted">
                No {title.toLowerCase()} tickets
              </p>
            )}
            <div className="grid items-start gap-4 md:grid-cols-2 lg:grid-cols-1">
              {tickets.map((row) => {
                const timer = stageClock(row);
                const busy = pending.has(row.id);
                return (
                  <Card
                    key={row.id}
                    role="article"
                    aria-label={'Order ' + row.number}
                    className="min-w-0 space-y-4 rounded-xl border-slate-300 p-4 [overflow-wrap:anywhere] xl:p-5"
                  >
                    <div>
                      <h3 className="text-2xl font-bold text-primary">
                        {row.tableName}
                      </h3>
                      <p className="mt-1 text-sm font-semibold text-muted">
                        #{row.number} · Received{' '}
                        <time dateTime={row.createdAt}>
                          {received.format(new Date(row.createdAt))}
                        </time>
                      </p>
                    </div>
                    <div
                      className={cn(
                        'flex w-fit flex-wrap items-center gap-2 rounded-lg px-3 py-2 font-semibold',
                        chip,
                      )}
                    >
                      <Clock3 size={19} aria-hidden />
                      {timer.label}
                      <span
                        className="text-lg font-bold tabular-nums"
                        role="timer"
                      >
                        {elapsed(timer.since, now)}
                      </span>
                    </div>
                    <ul className="divide-y divide-border border-y border-border">
                      {row.items.map((line, i) => (
                        <li
                          key={i}
                          className="flex gap-3 py-3 text-xl font-bold"
                        >
                          <span className="shrink-0 tabular-nums text-accent">
                            {line.quantity} ×
                          </span>
                          {line.name}
                        </li>
                      ))}
                    </ul>
                    {row.notes && (
                      <p className="whitespace-pre-wrap rounded-xl border-l-4 border-amber-500 bg-amber-50 p-3 text-lg text-amber-950">
                        <strong>Note · </strong>
                        {row.notes}
                      </p>
                    )}
                    {stage === 'READY' ? (
                      <p className="flex min-h-14 items-center justify-center gap-2 rounded-xl border-2 border-accent text-lg font-bold text-accent">
                        <Utensils size={20} />
                        Awaiting service
                      </p>
                    ) : (
                      <Button
                        className="min-h-14 w-full text-lg"
                        disabled={busy || blocked}
                        onClick={() => onStep(row)}
                      >
                        <ChefHat />
                        {busy
                          ? 'Updating…'
                          : stage === 'CONFIRMED'
                            ? 'Start preparing'
                            : 'Mark ready'}
                      </Button>
                    )}
                  </Card>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </>
  );
}
