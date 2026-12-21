import { lazy, Suspense, useSyncExternalStore } from 'react';
import { Route, Routes, Link, Navigate, useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { session, staff } from '@/lib/api';
import { allowed, findArea, areas } from './routes';
const Recovery = lazy(() => import('@/features/auth/Recovery'));
const Login = lazy(() => import('@/features/auth/Login'));
import { MarketingLayout, Metadata } from '@/features/marketing/Layout';
import { HomePage, Policy } from '@/features/marketing/Pages';
const Demo = lazy(() => import('@/features/marketing/Demo'));
const PublicMenu = lazy(() => import('@/features/dining/PublicMenu'));
const ClosedVisit = lazy(() =>
  import('@/features/dining/Feedback').then((m) => ({
    default: m.ClosedVisit,
  })),
);
const Dining = lazy(() => import('@/features/dining/Dining'));
const Workspace = lazy(() => import('@/layouts/Workspace'));
import { Notice, Loading } from '@/components/shared';
import { Button } from '@/components/ui';
const SignOut = lazy(() => import('@/features/auth/SignOut'));
const profile = z.object({
  id: z.string(),
  restaurantId: z.string(),
  email: z.string(),
  roles: z.array(z.string()),
});
function Protected() {
  const { pathname, state } = useLocation();
  const epoch = useSyncExternalStore(session.subscribe, session.snapshot);
  const active = session.active();
  const me = useQuery({
    queryKey: ['identity', epoch],
    queryFn: async () => {
      const identity = await staff('auth/me', profile);
      session.identify(identity.roles, epoch);
      return identity;
    },
    enabled: active,
  });
  if (!active)
    return pathname === '/login' ? (
      <Login />
    ) : (
      <Navigate
        replace
        to="/login"
        state={session.explicitExit() ? null : { from: pathname }}
      />
    );
  if (me.error)
    return (
      <Notice title={me.error.message} retry={me.refetch}>
        <SignOut />
      </Notice>
    );
  if (!me.data) return <Loading />;
  const links = allowed(me.data.roles);
  if (pathname === '/login' && links.length) {
    const from = typeof state?.from === 'string' ? state.from : '';
    const destination = findArea(from);
    return (
      <Navigate
        replace
        to={destination && links.includes(destination) ? from : links[0].path}
      />
    );
  }
  const area = findArea(pathname);
  if (!area || !links.includes(area))
    return (
      <main className="p-6">
        <Notice title="403 · Access denied">
          <p>Your role does not include this workspace.</p>
          {links.length > 0 && (
            <Button asChild>
              <Link to={links[0].path}>My workspace</Link>
            </Button>
          )}{' '}
          <SignOut />
        </Notice>
      </main>
    );
  return <Workspace key={epoch} user={me.data} area={area} links={links} />;
}
export function App() {
  return (
    <>
      <Metadata />
      <Suspense fallback={<Loading />}>
        <Routes>
          <Route path="/forgot-password" element={<Recovery key="forgot" />} />
          <Route
            path="/reset-password"
            element={<Recovery key="set" setting />}
          />
          <Route element={<MarketingLayout />}>
            <Route path="/" element={<HomePage />} />
            <Route path="/book-demo" element={<Demo />} />
            <Route path="/privacy" element={<Policy privacy />} />
            <Route path="/terms" element={<Policy />} />
          </Route>
          <Route path="/menu/:restaurantSlug" element={<PublicMenu />} />
          <Route path="/guest/rescan" element={<ClosedVisit />} />
          {[
            '/api/v1/dining/scan',
            '/r/:slug/table/:token',
            '/guest/menu',
            '/guest/cart',
            '/guest/orders/:id',
          ].map((path) => (
            <Route key={path} path={path} element={<Dining />} />
          ))}
          {[
            '/login',
            ...areas.map((a) => a.path),
            '/staff/billing/:sessionId',
          ].map((path) => (
            <Route key={path} path={path} element={<Protected />} />
          ))}
          <Route
            path="*"
            element={
              <Notice title="Page not found">
                <Button asChild>
                  <Link to="/">Return home</Link>
                </Button>
              </Notice>
            }
          />
        </Routes>
      </Suspense>
    </>
  );
}
