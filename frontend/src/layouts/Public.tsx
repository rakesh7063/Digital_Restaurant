import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import plate from '@/plate.svg';
import { Brand, Notice } from '@/components/shared';

export function LoginLayout({ children }: { children: ReactNode }) {
  return (
    <main className="grid min-h-dvh grid-rows-[auto_1fr] lg:grid-cols-2 lg:grid-rows-1">
      <section className="flex flex-col justify-between gap-8 bg-linear-to-br from-primary via-primary to-teal-900 p-6 text-white lg:p-14">
        <Link to="/" className="inline-flex min-h-11 w-fit items-center">
          <Brand />
        </Link>
        <img
          className="hidden w-full max-w-lg self-center lg:block"
          src={plate}
          alt=""
        />
        <div className="hidden lg:block">
          <p className="text-3xl font-semibold tracking-tight">
            One table, one team.
          </p>
          <p className="mt-3 text-teal-100">
            Dining room &nbsp; / &nbsp; Kitchen &nbsp; / &nbsp; Counter
          </p>
        </div>
      </section>
      <section className="flex items-center justify-center p-5 sm:p-12">
        {children}
      </section>
    </main>
  );
}
export function GuestLayout() {
  return (
    <main className="space-y-8 p-6 text-center">
      <Brand />
      <Notice title="Scan the QR code at your table">
        <p>
          Use your phone camera to open the menu. If the code is missing or
          expired, ask your waiter for help.
        </p>
      </Notice>
    </main>
  );
}
