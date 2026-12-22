import { Experience } from './Experience';
import { lazy, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button, Card } from '@/components/ui';
import { Menu } from './Menu';
import { Tables } from './Tables';
import { roster, settings, type Props } from './api';
import {
  Panel,
  Pending,
  Field,
  Fields,
  selectStyle,
  useSave,
  value,
  urlProps,
} from './shared';
const roleLabels: Record<string, string> = {
  WAITER: 'Waiter',
  CASHIER: 'Cashier',
  KITCHEN_STAFF: 'Kitchen staff',
  MANAGER: 'Manager',
};
const Reports = lazy(() => import('./Reports'));
function Team({ scope, owner }: Props) {
  const q = useQuery({ queryKey: [...scope, 'roster'], queryFn: roster });
  const action = useSave(scope);
  const [edit, set] = useState<string>();
  if (!q.data || q.error) return <Pending query={q} />;
  const member = q.data.find((m) => m.id === edit);
  const open = (id: string) => {
    action.clear();
    set(id);
  };
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-muted">
          {q.data.length} {q.data.length === 1 ? 'team member' : 'team members'}{' '}
          · {q.data.filter((m) => m.active).length} active
        </p>
        <Button onClick={() => open('')}>Add staff</Button>
      </div>
      {edit === undefined && action.feedback}
      <Card>
        {!q.data.length && <p>No staff profiles.</p>}
        {q.data.map((m) => {
          const roles = m.roles
            .map((role) => roleLabels[role] ?? role)
            .join(', ');
          const name = m.roles.some(
            (role) => role === m.displayName.replaceAll(' ', '_'),
          )
            ? roles
            : m.displayName;
          return (
            <div
              key={m.id}
              className="grid grid-cols-[1fr_auto] items-center gap-3 border-b border-border py-4 first:pt-0 last:border-0 last:pb-0 md:grid-cols-[minmax(0,1fr)_auto_auto] md:gap-6"
            >
              <div className="col-span-2 min-w-0 break-words md:col-span-1">
                <h2 className="font-bold">{name}</h2>
                {name !== roles && (
                  <p className="text-sm font-medium text-accent">{roles}</p>
                )}
                <p className="text-sm text-muted">{m.email}</p>
                <p className="text-sm text-muted">
                  {m.mobile ?? 'Mobile missing'}{' '}
                  {m.joinedAt &&
                    ' · Joined ' +
                      new Date(m.joinedAt).toLocaleDateString('en-IN', {
                        timeZone: 'Asia/Kolkata',
                      })}
                </p>
              </div>
              <span
                className={
                  'inline-flex justify-self-start min-w-24 items-center justify-center gap-2 rounded-full px-3 py-1 text-sm font-semibold ' +
                  (m.active
                    ? 'bg-teal-50 text-teal-900'
                    : 'bg-slate-100 text-slate-700')
                }
              >
                <span className="size-2 rounded-full bg-current" />
                {m.active ? 'Active' : 'Inactive'}
              </span>
              {m.id !== scope[1] && (
                <Button
                  variant="outline"
                  aria-label={'Edit ' + name}
                  onClick={() => open(m.id)}
                >
                  Edit
                </Button>
              )}
            </div>
          );
        })}
      </Card>
      {edit !== undefined && (
        <Panel
          title={edit ? 'Edit staff' : 'Add staff'}
          busy={action.busy}
          close={() => set(undefined)}
        >
          {action.feedback}
          <Fields
            busy={action.busy}
            submit={async (f) => {
              if (
                await action.save(
                  edit ? 'staff/' + edit : 'staff',
                  {
                    displayName: value(f, 'displayName'),
                    role: value(f, 'role'),
                    mobile: value(f, 'mobile'),
                    ...(edit
                      ? { active: f.has('active') }
                      : { email: value(f, 'email') }),
                  },
                  edit ? 'PATCH' : 'POST',
                )
              )
                set(undefined);
            }}
          >
            <Field
              name="displayName"
              label="Display name"
              defaultValue={member?.displayName}
            />
            {!edit && (
              <Field label="Email" name="email" type="email" maxLength={254} />
            )}
            <label className="block">
              Role
              <select
                className={selectStyle}
                name="role"
                defaultValue={member?.roles[0] ?? 'WAITER'}
              >
                {[
                  'WAITER',
                  'CASHIER',
                  'KITCHEN_STAFF',
                  ...(owner ? ['MANAGER'] : []),
                ].map((role) => (
                  <option value={role} key={role}>
                    {roleLabels[role]}
                  </option>
                ))}
              </select>
            </label>
            <Mobile value={member?.mobile} />
            {!edit && (
              <p>
                A private password setup link will be emailed to this person.
              </p>
            )}
            {edit && (
              <label className="flex min-h-11 items-center gap-2">
                <input
                  type="checkbox"
                  name="active"
                  defaultChecked={member?.active}
                />
                Active
              </label>
            )}
          </Fields>
        </Panel>
      )}
    </div>
  );
}
function Mobile({ value }: { value?: string | null }) {
  return (
    <Field
      label="Mobile number"
      type="tel"
      name="mobile"
      defaultValue={value ?? ''}
      pattern="([+]91)?[6-9][0-9]{9}"
      title="10-digit Indian mobile number, optionally starting with +91"
    />
  );
}
function Settings({ scope }: Props) {
  const q = useQuery({
    queryKey: [...scope, 'owner-settings'],
    queryFn: settings,
  });
  const contact = useSave(scope, 'Private contact saved.'),
    profile = useSave(scope, 'Restaurant profile saved successfully.'),
    rates = useSave(scope, 'Billing rates saved successfully.');
  if (!q.data || q.error) return <Pending query={q} />;
  const { restaurant: r, billing: b, contact: person } = q.data;
  return (
    <div className="grid items-start gap-5 xl:grid-cols-2">
      <Card className="space-y-4">
        <h2 className="text-xl font-bold">Restaurant profile</h2>
        {r.logoUrl && (
          <img
            className="size-20 rounded-xl object-contain"
            src={r.logoUrl}
            alt="Restaurant logo"
            referrerPolicy="no-referrer"
          />
        )}
        {profile.feedback}
        <Fields
          key={JSON.stringify(r)}
          busy={profile.busy}
          label="Save profile"
          submit={(f) =>
            profile.save('restaurant', {
              name: value(f, 'name'),
              timeZone: value(f, 'timeZone'),
              address: value(f, 'address'),
              logoUrl: value(f, 'logoUrl'),
            })
          }
        >
          <Field
            name="name"
            label="Restaurant name"
            defaultValue={r.name}
            maxLength={150}
          />
          <div className="space-y-2">
            <label htmlFor="restaurant-address">Address</label>
            <textarea
              id="restaurant-address"
              name="address"
              maxLength={300}
              rows={3}
              className="block w-full rounded-xl border border-border p-3"
              placeholder="Street, locality, city and PIN code"
              defaultValue={r.address}
            />
          </div>
          <p className="text-sm text-muted">
            Shown on cashier receipts. Edit and save your profile to update it.
          </p>
          <Field
            name="logoUrl"
            label="Logo URL"
            {...urlProps}
            defaultValue={r.logoUrl}
          />
          <Field
            name="timeZone"
            list="zones"
            label="Time zone"
            defaultValue={r.timeZone}
          />
          <datalist id="zones">
            {Array.from(
              new Set([
                'Asia/Kolkata',
                'UTC',
                ...Intl.supportedValuesOf('timeZone'),
              ]),
            ).map((z) => (
              <option key={z} value={z} />
            ))}
          </datalist>
        </Fields>
      </Card>
      <Card className="space-y-4 xl:col-start-2 xl:row-start-2">
        <h2 className="text-xl font-bold">Private owner contact</h2>
        <p>{person.email}</p>
        {contact.feedback}
        <Fields
          busy={contact.busy}
          label="Save contact"
          submit={(f) =>
            contact.save('staff/me', {
              fullName: value(f, 'fullName'),
              mobile: value(f, 'mobile'),
            })
          }
        >
          <Field
            label="Owner full name"
            name="fullName"
            defaultValue={person.fullName ?? ''}
          />
          <Mobile value={person.mobile} />
        </Fields>
      </Card>
      <Card className="space-y-4">
        <h2 className="text-xl font-bold">Billing rates</h2>
        <p>
          New bills apply the discount first, then tax. Issued bills stay
          unchanged.
        </p>
        {rates.feedback}
        <Fields
          key={JSON.stringify(b)}
          busy={rates.busy}
          label="Save rates"
          submit={(f) =>
            rates.save('restaurant/billing', {
              waterPrice: Number(value(f, 'waterPrice')).toFixed(2),
              taxBps: Math.round(Number(value(f, 'tax')) * 100),
              discountBps: Math.round(Number(value(f, 'discount')) * 100),
            })
          }
        >
          <Field
            name="waterPrice"
            label="Water per request (INR)"
            type="number"
            min={0}
            max="99999999.99"
            step="0.01"
            defaultValue={b.waterPrice ?? '0.00'}
          />
          <p className="text-sm text-muted">
            Use 0 for complimentary water. The price is locked when the guest
            requests water and charged once when delivered.
          </p>
          <Field
            name="tax"
            type="number"
            min={0}
            max={100}
            step="0.01"
            label="Tax (%)"
            defaultValue={b.taxBps / 100}
          />
          <Field
            name="discount"
            type="number"
            min={0}
            max={100}
            step="0.01"
            label="Discount (%)"
            defaultValue={b.discountBps / 100}
          />
        </Fields>
      </Card>
    </div>
  );
}
export default function Owner(props: Props) {
  switch (props.path) {
    case '/owner/menu':
      return <Menu {...props} />;
    case '/owner/tables':
      return <Tables {...props} />;
    case '/owner/staff':
      return <Team {...props} />;
    case '/owner/settings':
      return props.owner ? <Settings {...props} /> : null;
    default:
      return (
        <div className="space-y-6">
          {props.owner && props.path === '/owner/dashboard' && (
            <a
              href="#guest-feedback"
              className="font-semibold text-accent underline"
            >
              Guest feedback and public QR
            </a>
          )}
          <Reports {...props} />
          {props.owner && props.path === '/owner/dashboard' && (
            <Experience {...props} />
          )}
        </div>
      );
  }
}
