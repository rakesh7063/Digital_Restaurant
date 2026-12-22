import { toast } from 'sonner';
import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { Button, Card, Input } from '@/components/ui';
import { staff } from '@/lib/api';
import { useSave, Pending } from './shared';
import type { Props } from './api';
import './qr.css';
const str = z.string(),
  num = z.number();
const schema = z.object({
  name: str,
  qr: str,
  url: str,
  minRatings: num,
  googleReviewUrl: str.nullable(),
  distribution: z.array(z.object({ stars: num, count: num })),
  cases: z.array(
    z.object({
      billId: str,
      number: str,
      tableName: str,
      stars: num,
      comment: str.nullish(),
      status: str,
      createdAt: str,
    }),
  ),
  dishes: z.array(
    z.object({
      id: str,
      name: str,
      rating: num.nullable(),
      ratingCount: num,
      sold: num,
      bestSeller: z.boolean(),
      topRated: z.boolean(),
    }),
  ),
});
const next: Record<string, [string, string]> = {
  OPEN: ['Acknowledge', 'ACKNOWLEDGED'],
  ACKNOWLEDGED: ['Investigate', 'INVESTIGATING'],
  INVESTIGATING: ['Resolve', 'RESOLVED'],
};
export function Experience({ scope, zone }: Props) {
  const q = useQuery({
    queryKey: [...scope, 'experience'],
    queryFn: () => staff('feedback/dashboard', schema),
    refetchInterval: 60000,
  });
  const action = useSave(scope, 'Feedback updated');
  if (!q.data || q.error) return <Pending query={q} />;
  const d = q.data;
  const count = d.distribution.reduce((n, r) => n + r.count, 0);
  const avg = count
    ? d.distribution.reduce((n, r) => n + r.count * r.stars, 0) / count
    : null;
  const dishes = [...d.dishes].sort(
    (a, b) => b.sold - a.sold || b.ratingCount - a.ratingCount,
  );
  return (
    <section id="guest-feedback" className="space-y-4 [overflow-wrap:anywhere]">
      <h2 className="text-2xl font-bold">Guest feedback</h2>
      {action.feedback}
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <h3 className="font-bold">Restaurant rating</h3>
          <p className="my-3 text-2xl font-bold">
            {avg
              ? avg.toFixed(2) + ' / 5 · ' + count + ' ratings'
              : 'No ratings yet'}
          </p>
          {[5, 4, 3, 2, 1].map((stars) => {
            const n = d.distribution.find((r) => r.stars === stars)?.count ?? 0;
            return (
              <div className="flex items-center gap-3 py-1" key={stars}>
                <span>{stars} ★</span>
                <progress
                  className="min-w-0 flex-1 accent-teal-700"
                  max={count || 1}
                  value={n}
                />
                <span>{n}</span>
              </div>
            );
          })}
        </Card>
        <Card>
          <h3 className="font-bold">Complaints and reviews</h3>
          {!d.cases.length && (
            <p className="mt-3 text-muted">No complaints or reviews.</p>
          )}
          <div className="max-h-80 overflow-auto">
            {d.cases.map((c) => (
              <div
                key={c.billId}
                className="space-y-2 border-b border-border py-3"
              >
                <strong>
                  {c.stars} ★ · {c.tableName} · #{c.number}
                </strong>
                <p className="text-xs">
                  {new Date(c.createdAt).toLocaleString('en-IN', {
                    timeZone: zone,
                  })}{' '}
                  · {c.status === 'REVIEW' ? 'Owner review' : c.status}
                </p>
                {c.comment && (
                  <p className="whitespace-pre-wrap rounded-xl bg-slate-50 p-3 text-sm [overflow-wrap:anywhere]">
                    {c.comment}
                  </p>
                )}
                {next[c.status] && (
                  <Button
                    disabled={action.busy}
                    onClick={() =>
                      action.save('feedback/complaints/' + c.billId, {
                        status: next[c.status][1],
                      })
                    }
                  >
                    {next[c.status][0]}
                  </Button>
                )}
              </div>
            ))}
          </div>
        </Card>
      </div>
      <Card>
        <h3 className="font-bold">Dish ratings and best sellers</h3>
        <p className="text-sm text-muted">
          All verified ratings · Units paid in the last 30 days
        </p>
        {dishes.map((item) => (
          <div
            className="flex flex-wrap justify-between gap-2 border-b border-border py-3"
            key={item.id}
          >
            <strong>{item.name}</strong>
            <span>
              {item.bestSeller ? 'Best Seller · ' : ''}
              {item.topRated ? 'Top Rated · ' : ''}
              {item.rating
                ? item.rating.toFixed(2) + ' ★ (' + item.ratingCount + ')'
                : 'No ratings'}{' '}
              · {item.sold} sold
            </span>
          </div>
        ))}
      </Card>
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <div className="table-code text-center">
            <strong className="font-serif text-2xl text-primary">
              {d.name}
            </strong>
            <h3 className="mt-2 font-semibold">Scan to explore our menu</h3>
            <p className="text-sm text-muted">
              Browse dishes and prices · Order at your table
            </p>
            <img src={d.qr} alt="Public menu QR" className="mx-auto w-56" />
            <a
              href={d.url}
              target="_blank"
              rel="noreferrer"
              className="text-sm underline"
            >
              {d.url}
            </a>
          </div>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <Button
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(d.url);
                  toast.success('Public menu link copied.');
                } catch {
                  toast.error('Select and copy the menu link above.');
                }
              }}
            >
              Copy menu link
            </Button>
            <Button asChild>
              <a href={d.qr} download="restaurant-menu.png">
                Download menu QR
              </a>
            </Button>
            <Button variant="outline" onClick={() => window.print()}>
              Print menu QR
            </Button>
          </div>
        </Card>
        <Card>
          <form
            className="space-y-4"
            key={JSON.stringify([d.minRatings, d.googleReviewUrl])}
            onSubmit={(e) => {
              e.preventDefault();
              const data = new FormData(e.currentTarget);
              void action.save('feedback/settings', {
                minRatings: Number(data.get('min')),
                verified: data.has('verified'),
                googleReviewUrl: String(data.get('google')).trim(),
              });
            }}
          >
            <h3 className="font-bold">Review settings</h3>
            <label className="block">
              Minimum ratings for Top Rated
              <Input
                name="min"
                type="number"
                min={1}
                max={10000}
                required
                defaultValue={d.minRatings}
              />
            </label>
            <p className="text-sm text-muted">
              A dish also needs an average of 4 stars or more.
            </p>
            <label className="block">
              Google review link (optional)
              <Input
                name="google"
                type="url"
                placeholder="https://g.page/r/…/review"
                defaultValue={d.googleReviewUrl ?? ''}
              />
            </label>
            <p className="text-sm text-muted">
              Open this location’s Google Business Profile, select Read Reviews
              → Get more reviews → Copy. Paste the link here, or leave it blank
              to remove it.{' '}
              <a
                className="underline text-accent"
                href="https://support.google.com/business/answer/16816815"
                target="_blank"
                rel="noreferrer"
              >
                Google instructions
              </a>
            </p>
            <label className="flex gap-2">
              <input type="checkbox" name="verified" required />I verified this
              setting and the restaurant listing for any link provided.
            </label>
            <Button disabled={action.busy}>Save review settings</Button>
          </form>
        </Card>
      </div>
    </section>
  );
}
