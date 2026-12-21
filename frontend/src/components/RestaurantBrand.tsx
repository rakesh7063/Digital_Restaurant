import type { ReactNode } from 'react';
export type Branding = { address?: string; logoUrl?: string };
export function RestaurantBrand({
  address,
  logoUrl,
  children,
}: Branding & { children: ReactNode }) {
  return (
    <div className="flex min-w-0 items-center gap-3 [overflow-wrap:anywhere]">
      {logoUrl && /^https:\/\//i.test(logoUrl) && (
        <img
          key={logoUrl}
          className="size-12 shrink-0 rounded-xl bg-white object-contain p-1 ring-1 ring-black/10"
          src={logoUrl}
          alt=""
          referrerPolicy="no-referrer"
          onError={(e) => {
            e.currentTarget.hidden = true;
          }}
        />
      )}
      <div className="min-w-0">
        {children}
        {address && (
          <p className="max-w-md whitespace-pre-line text-sm font-normal opacity-85">
            {address}
          </p>
        )}
      </div>
    </div>
  );
}
