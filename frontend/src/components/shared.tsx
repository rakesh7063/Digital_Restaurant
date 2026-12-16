import { CircleAlert, UtensilsCrossed, WifiOff } from 'lucide-react';
import { useState, useEffect, type ReactNode } from 'react';
import { Button, Card } from './ui';
export function Brand() {
  return (
    <span className="inline-flex items-center gap-3 text-xl font-bold tracking-tight">
      <span className="rounded-xl bg-teal-200 p-2 text-primary">
        <UtensilsCrossed aria-hidden />
      </span>
      Table service
    </span>
  );
}
export function Loading() {
  return (
    <div role="status" className="mx-auto max-w-xl space-y-4 p-8">
      <span className="sr-only">Loading workspace</span>
      {[1, 2, 3].map((i) => (
        <div
          key={i}
          className="h-16 rounded-xl bg-slate-200 motion-safe:animate-pulse"
        />
      ))}
    </div>
  );
}
export function Notice({
  title,
  children,
  retry,
}: {
  title: string;
  children?: ReactNode;
  retry?: () => void;
}) {
  return (
    <Card className="mx-auto max-w-md space-y-4">
      <CircleAlert className="text-accent" />
      <h1 role="alert" className="text-xl">
        {title}
      </h1>
      {children}
      {retry && <Button onClick={retry}>Try again</Button>}
    </Card>
  );
}
export function Offline() {
  const [online, set] = useState(navigator.onLine);
  useEffect(() => {
    const update = () => set(navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);
  return (
    !online && (
      <p role="status" className="flex justify-center gap-3 bg-amber-100 p-3">
        <WifiOff />
        Offline. Reconnect to get current information.
      </p>
    )
  );
}
