import { useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { request } from '@/lib/api';
import { RestaurantBrand } from '@/components/RestaurantBrand';
import { Catalog } from './Components';
import { menu } from './api';
export default function PublicMenu() {
  const { restaurantSlug: slug } = useParams();
  const q = useQuery({
    queryKey: ['public-menu', slug],
    queryFn: () =>
      request(
        'public/menu/' + encodeURIComponent(slug!),
        menu.omit({ available: true, tableName: true }),
        'GET',
      ),
    refetchInterval: 60000,
    staleTime: 0,
  });
  const data = q.data;
  if (q.error || !data)
    return (
      <main className="p-8">
        {q.error ? 'This menu is unavailable.' : 'Loading menu…'}
      </main>
    );
  return (
    <main className="guest-shell min-h-dvh space-y-5 px-[max(1rem,calc((100%-48rem)/2))] py-4 [overflow-wrap:anywhere]">
      <header className="rounded-3xl bg-primary p-6 text-white">
        <RestaurantBrand address={data.address} logoUrl={data.logoUrl}>
          <h1 className="text-white">{data.restaurantName}</h1>
        </RestaurantBrand>
        <p className="mt-4 text-sm text-teal-100">
          Browse the menu · Scan your table QR to order.
        </p>
      </header>
      <Catalog menu={{ ...data, available: false, tableName: '' }} />
    </main>
  );
}
