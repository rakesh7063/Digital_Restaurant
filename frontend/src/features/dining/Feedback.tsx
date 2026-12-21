import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, Star } from 'lucide-react';
import { z } from 'zod';
import { ApiError, request } from '@/lib/api';
import { inr } from '@/lib/money';
import { Card, Button } from '@/components/ui';
import { GuestLayout } from '@/layouts/Public';

const receipt = z.object({
  name: z.string(),
  number: z.string(),
  amount: z.string(),
  googleReviewUrl: z.string().nullable(),
  stars: z.number().nullable(),
  dishes: z.array(z.object({ id: z.string(), name: z.string() })),
});
export const feedbackKey = 'dining:feedback';
function Stars({
  name,
  value,
  onChange,
}: {
  name: string;
  value: number;
  onChange: (v: number) => void;
}) {
  return (
    <div
      role="group"
      aria-label={name}
      className="flex flex-wrap justify-center"
    >
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          aria-label={n + ' stars'}
          aria-pressed={value === n}
          className="rounded-xl p-2 transition-transform hover:scale-110 focus-visible:outline-2"
          onClick={() => onChange(n)}
        >
          <Star
            size={30}
            className={
              n <= value ? 'fill-amber-400 text-amber-500' : 'text-slate-400'
            }
          />
        </button>
      ))}
    </div>
  );
}
export function Feedback({
  token,
  closed = false,
}: {
  token: string;
  closed?: boolean;
}) {
  const [score, choose] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const key = 'dining:done:' + token.slice(-24);
  const [done, finish] = useState(() => sessionStorage.getItem(key) === 'yes');
  const q = useQuery({
    queryKey: ['feedback', token.slice(-24)],
    queryFn: () => request('feedback/receipt', receipt, 'POST', { token }),
    gcTime: 0,
    retry: false,
  });
  function skip() {
    sessionStorage.setItem(key, 'yes');
    finish(true);
  }
  async function send(stars: number, menuItemId?: string) {
    if (busy || !stars) return;
    setBusy(true);
    setError('');
    try {
      await request(
        'feedback/' + (menuItemId ? 'dish' : 'rating'),
        z.object({ saved: z.literal(true) }),
        'POST',
        { token, stars, menuItemId },
      );
      await q.refetch();
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) await q.refetch();
      else setError('Unable to save. Please try again.');
    } finally {
      setBusy(false);
    }
  }
  const data = q.data;
  if (q.error instanceof ApiError && [401, 404].includes(q.error.status))
    return closed ? <GuestLayout /> : null;
  if (!data)
    return q.error ? (
      <Button onClick={() => q.refetch()}>Retry receipt</Button>
    ) : (
      <p role="status">Checking payment…</p>
    );
  return (
    <Card className="mx-auto my-5 max-w-lg space-y-4 text-center [overflow-wrap:anywhere]">
      <CheckCircle2 className="mx-auto text-teal-700" size={40} />
      <h2 className="text-xl font-bold">Payment successful</h2>
      <p>
        {data.name} · Bill #{data.number}
      </p>
      <strong className="block text-3xl">{inr(data.amount)}</strong>
      <p>Thank you for dining with us!</p>
      {!done && (
        <fieldset disabled={busy} className="min-w-0 space-y-3">
          {!data.stars ? (
            <>
              <Stars name="Rate your visit" value={score} onChange={choose} />
              <Button disabled={!score} onClick={() => send(score)}>
                Submit Rating
              </Button>{' '}
              <Button variant="outline" onClick={skip}>
                Skip
              </Button>
            </>
          ) : data.dishes.length ? (
            <>
              <h3 className="font-semibold">Rate your dishes · optional</h3>
              {data.dishes.map((d) => (
                <div key={d.id} className="border-t border-border pt-3">
                  <strong>{d.name}</strong>
                  <Stars
                    name={'Rate ' + d.name}
                    value={0}
                    onChange={(v) => send(v, d.id)}
                  />
                </div>
              ))}
              <Button variant="outline" onClick={skip}>
                Done
              </Button>
            </>
          ) : (
            <p>Ratings saved</p>
          )}
          {error && <p role="alert">{error}</p>}
        </fieldset>
      )}
      {data.googleReviewUrl && (
        <a
          className="block font-semibold text-teal-800 underline"
          href={data.googleReviewUrl}
          target="_blank"
          rel="noopener noreferrer"
        >
          Review on Google
        </a>
      )}
    </Card>
  );
}
export function ClosedVisit() {
  const token = sessionStorage.getItem(feedbackKey);
  return token ? <Feedback token={token} closed /> : <GuestLayout />;
}
