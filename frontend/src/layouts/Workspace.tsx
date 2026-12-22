import { useState } from 'react';
import { RestaurantBrand } from '@/components/RestaurantBrand';
import { StaffChannel } from '@/lib/useStaffUpdates';
import { useAlerts } from '@/features/notifications/Alerts';
import { lazy } from 'react';
import { Floor } from '@/features/floor/Floor';
import { NavLink } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import { create } from 'zustand';
import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { staff } from '@/lib/api';
import { type Area } from '@/app/routes';
import SignOut from '@/features/auth/SignOut';
import { Brand, Loading, Notice } from '@/components/shared';
import { Button } from '@/components/ui';
import { cn } from '@/lib/utils';

const Platform = lazy(() => import('@/features/admin/Platform'));
const Owner = lazy(() => import('@/features/owner/Owner'));
const Billing = lazy(() => import('@/features/billing/Billing'));
const Kitchen = lazy(() => import('@/features/kitchen/Kitchen'));
const useMenu = create<{ open: boolean }>(() => ({ open: false }));
const close = () => useMenu.setState({ open: false });
const restaurant = z.object({
  name: z.string(),
  address: z.string().optional(),
  logoUrl: z.string().optional(),
  timeZone: z.string(),
});
type Identity = {
  restaurantId: string;
  id: string;
  email: string;
  roles: string[];
};
type Props = { user: Identity; area: Area; links: Area[] };
export default function Workspace(props: Props) {
  return (
    <StaffChannel enabled={props.area.layout !== 'Platform'}>
      <Content {...props} />
    </StaffChannel>
  );
}
function MyContact({ scope }: { scope: string[] }) {
  const [shown, setShown] = useState(false);
  const me = useQuery({
    queryKey: [...scope, 'self-contact'],
    enabled: shown,
    queryFn: () =>
      staff(
        'staff/me',
        z.object({
          fullName: z.string().nullable(),
          mobile: z.string().nullable(),
          email: z.string(),
        }),
      ),
  });
  return (
    <details
      className="px-4 py-3 text-sm text-white break-words"
      onToggle={(e) => setShown(e.currentTarget.open)}
    >
      <summary className="cursor-pointer">My contact details</summary>
      {shown &&
        (me.data ? (
          <div className="mt-2">
            <p>{me.data.fullName}</p>
            <p>{me.data.email}</p>
            <p>{me.data.mobile ?? 'Mobile missing'}</p>
          </div>
        ) : me.error ? (
          'Contact unavailable'
        ) : (
          'Loading…'
        ))}
    </details>
  );
}
function Content({ user, area, links }: Props) {
  const open = useMenu((s) => s.open);
  const scope = [user.restaurantId, user.id];
  const info = useQuery({
    queryKey: [...scope, 'restaurant'],
    queryFn: () => staff('restaurant', restaurant),
  });
  const { controls, events } = useAlerts(
    scope,
    user.roles,
    info.data?.timeZone ?? 'Asia/Kolkata',
  );
  const full = area.layout === 'Kitchen';
  const toggle = (
    <Button
      variant="ghost"
      className={full ? '' : 'lg:hidden'}
      aria-controls="workspace-menu"
      aria-expanded={open}
      aria-label="Navigation"
      onClick={() => useMenu.setState({ open: !open })}
    >
      {open ? <X /> : <Menu />}
    </Button>
  );
  const navigation = (
    <nav
      id="workspace-menu"
      aria-label="Workspaces"
      className={cn(
        'space-y-1',
        full
          ? 'absolute z-30 top-full right-4 sm:right-0 mt-1 w-64 rounded-xl bg-primary p-3 shadow-xl'
          : 'mt-6',
        !open && 'hidden',
        !full && 'lg:block',
      )}
    >
      <p className="px-4 py-3 text-xs font-semibold tracking-widest text-teal-200 uppercase">
        {area.layout === 'Platform'
          ? 'Administration'
          : area.layout === 'Kitchen'
            ? 'Service stations'
            : area.layout === 'Owner'
              ? 'Manage restaurant'
              : 'Service tools'}
      </p>
      {links.map((link) => (
        <NavLink
          key={link.path}
          to={link.path}
          onClick={close}
          className={cn(
            'flex min-h-11 items-center gap-3 rounded-xl px-4 text-sm font-medium hover:bg-white/10',
            link === area && 'bg-accent',
          )}
        >
          <link.icon size={19} />
          {link.title}
        </NavLink>
      ))}
      {area.layout !== 'Platform' && <MyContact scope={scope} />}
    </nav>
  );
  if (full) {
    if (info.error)
      return (
        <Notice title={info.error.message} retry={info.refetch}>
          <SignOut />
        </Notice>
      );
    if (!info.data) return <Loading />;
    return (
      <Kitchen
        address={info.data.address}
        logoUrl={info.data.logoUrl}
        scope={scope}
        restaurant={info.data.name}
        zone={info.data.timeZone}
        navigation={
          <>
            {controls}
            <div className="text-foreground">
              <SignOut />
            </div>
            <div
              className="sm:relative"
              onBlur={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget)) close();
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  close();
                  e.currentTarget.querySelector('button')?.focus();
                }
              }}
            >
              {toggle}
              {navigation}
            </div>
          </>
        }
      />
    );
  }
  const canServe = user.roles.some((role) =>
    ['WAITER', 'MANAGER', 'RESTAURANT_OWNER'].includes(role),
  );
  return (
    <div
      className="min-h-dvh lg:grid lg:grid-cols-[17rem_1fr]"
      onKeyDown={(e) => {
        if (e.key === 'Escape') close();
      }}
    >
      <aside
        className={cn(
          'bg-primary p-4 text-white lg:p-6',
          (area.layout === 'Owner' || area.layout === 'Platform') &&
            'lg:sticky lg:top-0 lg:h-dvh lg:overflow-y-auto',
        )}
      >
        <div className="flex items-center justify-between">
          <Brand />
          {toggle}
        </div>
        {navigation}
      </aside>
      <main className="min-w-0">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-white p-4 sm:px-8">
          {info.data && area.layout !== 'Platform' && (
            <RestaurantBrand
              address={info.data.address}
              logoUrl={info.data.logoUrl}
            >
              <strong>{info.data.name}</strong>
              {area.layout === 'Owner' &&
                user.roles.includes('RESTAURANT_OWNER') &&
                area.path !== '/owner/settings' && (
                  <NavLink
                    className="ml-2 text-xs font-semibold text-accent underline"
                    to="/owner/settings"
                  >
                    Edit address
                  </NavLink>
                )}
            </RestaurantBrand>
          )}
          <div className="min-w-0">
            <p className="font-semibold">{area.layout} workspace</p>
            <p className="truncate text-sm text-muted">{user.email}</p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {controls}
            <SignOut />
          </div>
        </header>
        <div className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:p-10">
          {info.error ? (
            <Notice title={info.error.message} retry={info.refetch} />
          ) : !info.data ? (
            <Loading />
          ) : (
            <>
              <h1>{area.title}</h1>
              {area.layout === 'Platform' ? (
                <Platform scope={scope} />
              ) : area.layout === 'Owner' ? (
                <Owner
                  key={area.path}
                  scope={scope}
                  path={area.path}
                  owner={user.roles.includes('RESTAURANT_OWNER')}
                  zone={info.data.timeZone}
                />
              ) : area.path === '/staff/billing' ? (
                <Billing
                  logoUrl={info.data.logoUrl}
                  address={info.data.address}
                  scope={scope}
                  restaurant={info.data.name}
                  zone={info.data.timeZone}
                />
              ) : (
                <Floor
                  events={events}
                  scope={scope}
                  readOnly={!canServe}
                  queue={area.path === '/staff/orders'}
                  zone={info.data.timeZone}
                />
              )}
            </>
          )}
        </div>
      </main>
    </div>
  );
}
