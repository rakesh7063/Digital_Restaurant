import { useEffect, useRef, useState } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { Menu, X, ArrowUpRight } from 'lucide-react';
import { Brand } from '@/components/shared';
import { Button } from '@/components/ui';
import { cn } from '@/lib/utils';
import { z } from 'zod';

const address = z.email().safeParse(import.meta.env.VITE_DEMO_EMAIL?.trim());
export const email = address.success ? address.data : null;
const pages: Record<string, [string, string]> = {
  '/': [
    'QR ordering and restaurant management',
    'See how Table service connects the dining room, kitchen and billing with a QR menu and live orders.',
  ],
  '/book-demo': [
    'Book a free demo',
    'Prepare a demo enquiry for your restaurant and explore the guest and staff experience.',
  ],
  '/privacy': [
    'Privacy notice',
    'How Table service handles demo enquiries and browser session data.',
  ],
  '/terms': [
    'Demo terms',
    'Review the scope of the restaurant demo, free pilot access and payment limitations.',
  ],
};
export function Metadata() {
  const { pathname } = useLocation();
  const page = Object.hasOwn(pages, pathname) ? pages[pathname] : undefined;
  const [title, description] = page ?? [
    pathname === '/login' ? 'Staff sign in' : 'Workspace',
    'Table service restaurant workspace.',
  ];
  return (
    <>
      <title>{title + ' · Table service'}</title>
      <meta name="description" content={description} />
      <meta
        name="robots"
        content={page ? 'index,follow' : 'noindex,nofollow'}
      />
    </>
  );
}
export const wrap = 'mx-auto w-full max-w-[1248px] px-6';
export function DemoLink() {
  return (
    <Button asChild className="min-h-12 px-5">
      <Link to="/book-demo">
        Request Demo <ArrowUpRight aria-hidden />
      </Link>
    </Button>
  );
}
export function Contact() {
  return email ? (
    <a
      className="inline-flex min-h-11 items-center break-all underline underline-offset-4"
      href={'mailto:' + email}
    >
      {email}
    </a>
  ) : (
    <span>Direct email is currently unavailable.</span>
  );
}
const links = [
  ['Features', 'features'],
  ['How it works', 'how-it-works'],
  ['Free pilot', 'pricing'],
  ['FAQ', 'faq'],
];
function Header() {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  return (
    <header
      className="sticky top-0 z-30 border-b border-border bg-white text-primary"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          setOpen(false);
          trigger.current?.focus();
        }
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
    >
      <div
        className={cn(wrap, 'flex min-h-20 items-center justify-between gap-8')}
      >
        <Link
          to="/"
          onClick={() => setOpen(false)}
          className="inline-flex min-h-11 items-center"
        >
          <Brand />
        </Link>
        <Button
          variant="outline"
          ref={trigger}
          className="lg:hidden"
          aria-expanded={open}
          aria-controls="public-nav"
          onClick={() => setOpen(!open)}
        >
          {open ? <X /> : <Menu />} Menu
        </Button>
        <nav
          id="public-nav"
          aria-label="Main"
          onClick={() => setOpen(false)}
          className={cn(
            'absolute inset-x-0 top-full max-h-[75vh] flex-1 flex-col gap-2 overflow-auto border-b border-border bg-white px-6 pb-5 text-sm font-semibold lg:static lg:flex lg:flex-row lg:items-center lg:gap-6 lg:overflow-visible lg:border-0 lg:p-0',
            open ? 'flex' : 'hidden',
          )}
        >
          {links.map(([label, id]) => (
            <Link
              key={id}
              className="inline-flex min-h-11 items-center hover:text-accent lg:first:ml-auto"
              to={'/#' + id}
            >
              {label}
            </Link>
          ))}
          <Link
            to="/login"
            className="inline-flex min-h-11 items-center hover:text-accent lg:ml-auto"
          >
            Staff sign in
          </Link>
          <DemoLink />
        </nav>
      </div>
    </header>
  );
}
export function MarketingLayout() {
  const { key, hash, pathname } = useLocation();
  useEffect(() => {
    const target =
      document.getElementById(hash.slice(1)) ?? document.getElementById('main');
    target?.focus({ preventScroll: true });
    if (hash) target?.scrollIntoView?.();
    else if (window.scrollY) window.scrollTo(0, 0);
  }, [key, hash]);
  return (
    <div className={pathname === '/' ? 'restaurant-home' : 'bg-white'}>
      <a href="#main" className="sr-only focus:not-sr-only">
        Skip to content
      </a>
      <Header />
      <main id="main" tabIndex={-1} className="min-h-[65vh] outline-none">
        <Outlet />
      </main>
      <footer className="bg-primary py-10 text-white">
        <div
          className={cn(
            wrap,
            'flex flex-wrap items-center justify-between gap-5 text-sm',
          )}
        >
          <Link to="/">
            <Brand />
          </Link>
          <Contact />
          <nav
            aria-label="Footer"
            className="flex flex-wrap gap-x-6 [&_a]:inline-flex [&_a]:min-h-11 [&_a]:items-center hover:[&_a]:underline"
          >
            <Link to="/#faq">FAQ</Link>
            <Link to="/privacy">Privacy</Link>
            <Link to="/terms">Terms</Link>
            <Link to="/login">Staff login</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
