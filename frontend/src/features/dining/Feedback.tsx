import { Receipt } from './Components';
import { bill } from './api';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, Star, CookingPot, Heart, Sparkles } from 'lucide-react';
import { z } from 'zod';
import { ApiError, request } from '@/lib/api';
import { inr } from '@/lib/money';
import { Card, Button } from '@/components/ui';
import { GuestLayout } from '@/layouts/Public';

const receipt = z.object({
  bill: bill.optional(),
  address: z.string().nullish(),
  logoUrl: z.string().nullish(),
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
          className="visit-star rounded-xl p-2 transition-transform hover:scale-110 focus-visible:outline-2"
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
function GoogleShare({ url, note }: { url: string; note: string }) {
  const [copy, setCopy] = useState(false);
  const [manual, setManual] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <section className="mt-4 space-y-3 text-sm">
      {note && !manual && (
        <label className="inline-flex min-h-11 items-center gap-2">
          <input
            type="checkbox"
            checked={copy}
            disabled={busy}
            onChange={(e) => setCopy(e.target.checked)}
            className="size-5 accent-teal-800"
          />
          Copy my note when I share
        </label>
      )}
      {note && (copy || manual) && (
        <div className="space-y-2">
          {manual && (
            <p role="status">
              Copying was blocked. Select the text to copy it yourself, or
              continue without it.
            </p>
          )}
          <textarea
            className="w-full rounded-xl border border-border p-3 text-base"
            aria-label="Your note"
            readOnly
            rows={2}
            value={note}
            onFocus={(e) => e.target.select()}
          />
        </div>
      )}
      <a
        className="mx-auto flex min-h-11 w-fit items-center rounded-xl border border-teal-700 px-5 font-semibold text-teal-800"
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        onClick={async (e) => {
          if (!copy || !note) return;
          e.preventDefault();
          if (busy) return;
          setBusy(true);
          try {
            await navigator.clipboard.writeText(note);
          } catch {
            setManual(true);
            setCopy(false);
            return;
          } finally {
            setBusy(false);
          }
          // Stay in this tab after awaiting clipboard permission to avoid popup blocking.
          window.location.assign(url);
        }}
      >
        {busy ? 'Copying…' : 'Share on Google'}
      </a>
      <p className="text-muted">
        {copy || manual ? 'Paste your note if you like. ' : ''}Only you can
        publish your review on Google.
      </p>
    </section>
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
  const [savedNote, setSavedNote] = useState('');
  const [comment, writeComment] = useState('');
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
    document.querySelector('.visit-note')?.scrollIntoView?.({ block: 'start' });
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
        {
          token,
          stars,
          menuItemId,
          comment: menuItemId ? undefined : comment.trim() || undefined,
        },
      );
      if (!menuItemId) setSavedNote(comment.trim());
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
  const finished = done || (!!data.stars && !data.dishes.length);
  const phase = finished ? 'farewell' : data.stars ? 'dishes' : 'visit';
  return (
    <>
      <Card className="visit-note mx-auto my-4 max-w-lg overflow-hidden text-center [overflow-wrap:anywhere]">
        <div className="visit-banner">
          <div className="flex items-center justify-center gap-2 text-sm font-semibold">
            <CheckCircle2 size={18} />
            Payment successful
          </div>
          <strong className="block py-1 text-3xl">{inr(data.amount)}</strong>
          <p className="text-sm">
            {data.name} · Bill #{data.number}
          </p>
        </div>
        <div key={phase} className="visit-phase space-y-3" aria-live="polite">
          <div className="visit-emblem" aria-hidden="true">
            <Sparkles size={18} />
            {finished ? (
              <Heart fill="currentColor" size={30} />
            ) : data.stars ? (
              <CookingPot size={32} />
            ) : (
              <Star fill="currentColor" size={30} />
            )}
            <Sparkles size={15} />
          </div>
          {finished ? (
            <>
              <h2 className="text-2xl font-bold">
                {data.stars
                  ? 'Thank you for your feedback!'
                  : 'Thank you for dining with us!'}
              </h2>
              <p>
                We’d love to welcome you back to <strong>{data.name}</strong>.
              </p>
            </>
          ) : data.stars ? (
            <h2 className="text-xl font-bold">How was the food?</h2>
          ) : (
            <>
              <h2 className="text-xl font-bold">How was your visit?</h2>
              <p className="text-sm text-muted">
                Share a private rating with {data.name}.
              </p>
            </>
          )}
        </div>
        {!finished && (
          <fieldset disabled={busy} className="mt-3 min-w-0 space-y-3">
            {!data.stars ? (
              <>
                <Stars name="Rate your visit" value={score} onChange={choose} />
                <label className="block text-left text-sm font-medium">
                  Note to the owner (optional)
                  <textarea
                    value={comment}
                    onChange={(e) => writeComment(e.target.value)}
                    maxLength={500}
                    rows={2}
                    className="mt-2 block w-full rounded-xl border border-border bg-white p-3 text-base"
                    placeholder="What stood out or could be better?"
                  />
                </label>
                <Button disabled={!score} onClick={() => send(score)}>
                  Submit Rating
                </Button>{' '}
                <Button variant="outline" onClick={skip}>
                  Skip
                </Button>
              </>
            ) : (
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
            )}
            {error && <p role="alert">{error}</p>}
          </fieldset>
        )}
        {finished && data.googleReviewUrl && (
          <GoogleShare url={data.googleReviewUrl} note={savedNote} />
        )}
      </Card>
      {closed && data.bill && (
        <Receipt
          closed
          token={token}
          bill={data.bill}
          restaurant={data.name}
          table={data.bill.tableName ?? ''}
          address={data.address ?? undefined}
          logoUrl={data.logoUrl ?? undefined}
        />
      )}
    </>
  );
}
export function ClosedVisit() {
  const token = sessionStorage.getItem(feedbackKey);
  return token ? <Feedback token={token} closed /> : <GuestLayout />;
}
