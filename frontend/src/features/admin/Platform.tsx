import { useState, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, RefreshCw, Store, ShieldCheck } from 'lucide-react';
import { z } from 'zod';
import { ApiError, session, staff } from '@/lib/api';
import { Button, Card, Input } from '@/components/ui';
import {
  Field,
  Fields,
  Panel,
  Pending,
  selectStyle,
  urlProps,
  value,
} from '../owner/shared';
import {
  directory,
  load,
  path,
  restaurant,
  select,
  states,
  status,
  type Restaurant,
} from './api';

type Props = { scope: string[] };
const stamp = (iso: string) =>
  new Date(iso).toLocaleString('en-GB', {
    timeZone: 'Asia/Kolkata',
    dateStyle: 'medium',
    timeStyle: 'short',
  }) + ' IST';
function Logo({ url }: { url?: string | null }) {
  const [failed, setFailed] = useState('');
  return url && url !== failed && /^https:\/\//i.test(url) ? (
    <img
      className="size-12 shrink-0 rounded-xl border border-border bg-white object-contain p-1"
      referrerPolicy="no-referrer"
      src={url}
      alt="Restaurant logo"
      onError={() => setFailed(url)}
    />
  ) : (
    <Store className="text-accent" />
  );
}
function Access({ enabled }: { enabled: boolean }) {
  return (
    <span
      className={
        'inline-flex items-center gap-2 rounded-full px-3 py-1 text-sm font-semibold ' +
        (enabled ? 'bg-teal-50 text-teal-900' : 'bg-amber-100 text-amber-950')
      }
    >
      <span className="size-2 rounded-full bg-current" />
      {enabled ? 'Active' : 'Suspended'}
    </span>
  );
}
function Edit({
  row,
  busy,
  save,
}: {
  row: Restaurant;
  busy: boolean;
  save: (body: object) => void;
}) {
  const [sub, choose] = useState(row.subscription);
  return (
    <Fields
      label="Save changes"
      busy={busy}
      submit={(f) => {
        const enabled = value(f, 'access') === 'enabled';
        if (
          enabled !== row.enabled &&
          !window.confirm(
            enabled
              ? 'Activate ' + row.name + ' and restore access?'
              : 'Suspend ' +
                  row.name +
                  '? Staff will be signed out and guest ordering will pause.',
          )
        )
          return;
        save({
          version: row.adminVersion,
          enabled,
          plan: value(f, 'plan'),
          subscription: sub,
          ...(sub === 'TRIAL' ? { trialEnd: value(f, 'trialEnd') } : {}),
        });
      }}
    >
      <label className="block">
        Restaurant access
        <select
          className={selectStyle}
          name="access"
          defaultValue={row.enabled ? 'enabled' : 'suspended'}
        >
          <option value="enabled">Active</option>
          <option value="suspended">Suspended</option>
        </select>
      </label>
      <Field
        label="Plan name"
        name="plan"
        defaultValue={row.plan}
        maxLength={60}
      />
      <label className="block">
        Subscription
        <select
          className={selectStyle}
          value={sub}
          onChange={(e) => choose(e.target.value as Restaurant['subscription'])}
        >
          {states.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </label>
      {sub === 'TRIAL' && (
        <Field
          label="Trial ends (IST, inclusive)"
          name="trialEnd"
          type="date"
          max="9999-12-31"
          defaultValue={row.trialEnd ?? ''}
        />
      )}
      <p className="text-sm text-muted">
        These are manual records. Expiry does not charge the owner or suspend
        access.
      </p>
    </Fields>
  );
}
function Drawer({
  scope,
  id,
  close,
  done,
}: {
  scope: string[];
  id: string;
  close: () => void;
  done: (message: string) => void;
}) {
  const client = useQueryClient();
  const q = useQuery({
    queryKey: [...scope, 'platform', id],
    enabled: !!id,
    queryFn: () => load(id),
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
  const lock = useRef(false);
  const [busy, set] = useState(false);
  const [error, fail] = useState('');
  const [logo, preview] = useState('');
  async function save(body: object) {
    if (lock.current) return;
    lock.current = true;
    set(true);
    fail('');
    try {
      let message = 'Restaurant updated.';
      if (id) await staff(path + '/' + id, restaurant, 'PATCH', body);
      else {
        const result = await staff(
          path,
          z.object({
            id: z.uuid(),
            name: z.string(),
            invitationSent: z.boolean(),
          }),
          'POST',
          body,
        );
        message = result.invitationSent
          ? 'Restaurant created. Owner setup email sent.'
          : 'Restaurant created. Setup email could not be sent. Check email configuration, then ask the owner to use Forgot password.';
      }
      if (session.active()) {
        await client.invalidateQueries({
          queryKey: [...scope, 'platform', 'directory'],
        });
        done(message);
      }
    } catch (e) {
      if (e instanceof ApiError && e.status === 409)
        fail(
          id
            ? 'Another administrator changed this restaurant. Reload the details and review before saving.'
            : e.message.includes('already in use')
              ? e.message
              : 'This slug or owner email is already in use.',
        );
      else
        fail(
          e instanceof ApiError
            ? e.message
            : 'Could not confirm the change. Refresh before retrying.',
        );
      if (id) await q.refetch();
      else
        await client.invalidateQueries({
          queryKey: [...scope, 'platform', 'directory'],
        });
    } finally {
      lock.current = false;
      set(false);
    }
  }
  const row = q.data;
  return (
    <Panel
      busy={busy}
      title={id ? 'Manage restaurant' : 'New restaurant'}
      close={close}
    >
      {error && (
        <p role="alert" className="rounded-xl bg-red-50 p-3 text-red-900">
          {error}
        </p>
      )}
      {!id ? (
        <Fields
          label="Create restaurant"
          busy={busy}
          submit={(f) =>
            'admin api app assets auth billing book-demo dashboard demo dining docs guest health kitchen login logout menu notifications orders owner platform privacy public r register reports root settings signup socket staff support tables terms www'
              .split(' ')
              .includes(value(f, 'slug'))
              ? fail('This restaurant slug is reserved. Choose another name.')
              : save({
                  name: value(f, 'name'),
                  slug: value(f, 'slug'),
                  email: value(f, 'email'),
                  ownerName: value(f, 'ownerName'),
                  mobile: value(f, 'mobile'),
                  address: value(f, 'address'),
                  logoUrl: value(f, 'logoUrl') || undefined,
                })
          }
        >
          <Field name="name" label="Restaurant name" maxLength={150} />
          <Field name="address" label="Restaurant address" maxLength={300} />
          <Field name="ownerName" label="Owner full name" />
          <Field
            name="mobile"
            label="Owner mobile"
            type="tel"
            pattern="([+]91)?[6-9][0-9]{9}"
            title="10-digit Indian mobile number, optionally starting with +91"
          />
          <Field
            name="slug"
            label="Restaurant slug"
            maxLength={63}
            pattern="[a-z0-9]+(-[a-z0-9]+)*"
            title="Lowercase letters, digits and single hyphens"
            placeholder="garden-cafe"
          />
          <p className="text-sm text-muted">
            Use lowercase letters, numbers and single hyphens. Each slug must be
            unique.
          </p>
          <div className="flex items-end gap-3">
            <div className="min-w-0 grow">
              <Field
                name="logoUrl"
                label="Logo URL (optional)"
                {...urlProps}
                onBlur={(e) => preview(e.target.value.trim())}
              />
            </div>
            <Logo url={logo} />
          </div>
          <h3 className="flex items-center gap-2 font-bold">
            <ShieldCheck />
            Owner account
          </h3>
          <Field
            label="Owner email"
            type="email"
            name="email"
            maxLength={254}
            autoComplete="off"
          />
          <p className="rounded-xl bg-teal-50 p-3 text-sm text-teal-900">
            Check the email before creating the restaurant. The owner gets a
            private setup link valid for 30 minutes and chooses their own
            password.
          </p>
        </Fields>
      ) : !row || q.error ? (
        <Pending query={q} />
      ) : (
        <>
          <div className="space-y-2 break-words rounded-xl bg-background p-4">
            <Logo url={row.logoUrl} />
            <h3 className="text-xl font-bold">{row.name}</h3>
            <p>{row.slug}</p>
            <Access enabled={row.enabled} />
            <p className="text-sm">Created {stamp(row.createdAt)}</p>
            <h4 className="font-bold">Owner accounts</h4>
            {row.owners.length ? (
              row.owners.map((o) => (
                <p key={o.email}>
                  {o.fullName} {o.mobile} {o.email} ·{' '}
                  {o.active ? 'Active' : 'Inactive'}
                </p>
              ))
            ) : (
              <p>No owner account.</p>
            )}
          </div>
          <Edit key={row.adminVersion} row={row} busy={busy} save={save} />
          <h3 className="font-bold">Platform history</h3>
          {!row.audit.length && <p>No platform changes recorded.</p>}
          {row.audit.map((e, i) => (
            <div
              className="break-words border-t border-border pt-3 text-sm"
              key={i}
            >
              <strong>
                {e.action.replace('TENANT_', '').replaceAll('_', ' ')}
              </strong>
              <p>
                {stamp(e.createdAt)} · {e.actor?.email ?? 'System'}
              </p>
            </div>
          ))}
        </>
      )}
    </Panel>
  );
}
export default function Platform({ scope }: Props) {
  const [term, search] = useState('');
  const [filter, limit] = useState('');
  const [sort, order] = useState('new');
  const [id, show] = useState<string>();
  const [message, tell] = useState('');
  const q = useQuery({
    queryKey: [...scope, 'platform', 'directory'],
    queryFn: directory,
    refetchInterval: 30000,
    gcTime: 0,
  });
  const open = (id: string) => {
    tell('');
    show(id);
  };
  if (!q.data || q.error) return <Pending query={q} />;
  const { stats, rows } = q.data;
  const visible = select(rows, term, filter, sort, stats.asOf);
  return (
    <section className="space-y-5">
      <div className="flex flex-wrap justify-between gap-3">
        <p className="self-center text-sm text-muted">
          Platform overview · {stats.asOf} IST
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            disabled={q.isFetching}
            aria-label="Refresh directory"
            onClick={() => q.refetch()}
          >
            <RefreshCw />
          </Button>
          <Button onClick={() => open('')}>
            <Plus />
            New restaurant
          </Button>
        </div>
      </div>
      {message && (
        <p
          role="status"
          className="rounded-xl bg-teal-50 p-3 font-semibold text-teal-900"
        >
          {message}
        </p>
      )}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {[
          ['Total', stats.total],
          ['Active', stats.active],
          ['Suspended', stats.suspended],
          ['In trial', stats.trials],
          ['Expired', stats.expired],
          ['Subscribed', stats.subscribed],
        ].map(([label, n], i) => (
          <Card
            key={label}
            className={
              'rounded-2xl p-4 ' + (i === 0 ? 'bg-primary text-white' : '')
            }
          >
            <h2 className="text-sm font-semibold">{label}</h2>
            <p className="mt-2 text-2xl font-bold tabular-nums">{n}</p>
          </Card>
        ))}
      </div>
      <div className="grid items-end gap-3 md:grid-cols-[minmax(0,1fr)_11rem_10rem]">
        <label>
          Find a restaurant
          <Input
            className="mt-2"
            type="search"
            placeholder="Name or slug"
            value={term}
            onChange={(e) => search(e.target.value)}
          />
        </label>
        <label>
          Filter status
          <select
            className={selectStyle}
            value={filter}
            onChange={(e) => limit(e.target.value)}
          >
            <option value="">All restaurants</option>
            <option value="enabled">Active access</option>
            <option value="suspended">Suspended</option>
            {states.map((s) => (
              <option key={s} value={s}>
                {s === 'ACTIVE' ? 'Subscribed' : s}
              </option>
            ))}
          </select>
        </label>
        <label>
          Sort by
          <select
            className={selectStyle}
            value={sort}
            onChange={(e) => order(e.target.value)}
          >
            <option value="new">Newest</option>
            <option value="old">Oldest</option>
            <option value="name">Name A–Z</option>
            <option value="plan">Plan</option>
            <option value="status">Access</option>
          </select>
        </label>
      </div>
      <p className="text-sm text-muted">
        Showing {visible.length} of {rows.length}
      </p>
      <div className="space-y-3 xl:space-y-0 xl:overflow-hidden xl:rounded-2xl xl:border xl:border-border">
        <div className="hidden bg-primary px-5 py-3 text-sm font-semibold text-white xl:grid xl:grid-cols-[2fr_1fr_1.4fr_6rem] xl:gap-3">
          <span>Restaurant</span>
          <span>Access</span>
          <span>Plan and subscription</span>
          <span>Actions</span>
        </div>
        {!visible.length && (
          <Card>
            {rows.length
              ? 'No matching restaurants.'
              : 'Create your first restaurant.'}
          </Card>
        )}
        {visible.map((r) => (
          <article
            key={r.id}
            className="grid items-center gap-3 rounded-2xl border border-border bg-white p-5 xl:grid-cols-[2fr_1fr_1.4fr_6rem] xl:rounded-none xl:border-0 xl:border-b"
          >
            <div className="flex min-w-0 items-center gap-3">
              <Logo url={r.logoUrl} />
              <div className="min-w-0 break-words">
                <h3 className="font-bold">{r.name}</h3>
                <p className="text-sm text-muted">{r.slug}</p>
              </div>
            </div>
            <div>
              <Access enabled={r.enabled} />
            </div>
            <div className="min-w-0 break-words">
              <p className="font-semibold">{r.plan}</p>
              <p className="text-sm text-muted">
                {status(r, stats.asOf)}
                {r.trialEnd ? ' · ' + r.trialEnd : ''}
              </p>
            </div>
            <Button
              variant="outline"
              aria-label={'Manage ' + r.name}
              onClick={() => open(r.id)}
            >
              Manage
            </Button>
          </article>
        ))}
      </div>
      {id !== undefined && (
        <Drawer
          scope={scope}
          id={id}
          close={() => show(undefined)}
          done={(m) => {
            show(undefined);
            tell(m);
            limit('');
            search('');
            order('new');
          }}
        />
      )}
    </section>
  );
}
