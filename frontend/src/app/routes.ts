import {
  BarChart3,
  ChefHat,
  ClipboardList,
  Grid2X2,
  LayoutDashboard,
  Receipt,
  Settings,
  Store,
  Users,
  Utensils,
  QrCode,
} from 'lucide-react';
import { matchPath } from 'react-router-dom';
const managers = ['RESTAURANT_OWNER', 'MANAGER'];
export const areas = [
  {
    path: '/admin/restaurants',
    title: 'Restaurants',
    layout: 'Platform',
    icon: Store,
    roles: ['SUPER_ADMIN'],
  },
  {
    path: '/owner/dashboard',
    title: 'Overview',
    layout: 'Owner',
    icon: LayoutDashboard,
    roles: managers,
  },
  {
    path: '/staff/billing',
    title: 'Billing',
    layout: 'Staff',
    icon: Receipt,
    roles: [...managers, 'CASHIER'],
  },
  {
    path: '/staff/tables',
    title: 'Dining room',
    layout: 'Staff',
    icon: Grid2X2,
    roles: [...managers, 'WAITER', 'CASHIER'],
  },
  {
    path: '/staff/orders',
    title: 'Orders',
    layout: 'Staff',
    icon: ClipboardList,
    roles: [...managers, 'WAITER'],
  },
  {
    path: '/kitchen',
    title: 'Kitchen',
    layout: 'Kitchen',
    icon: ChefHat,
    roles: [...managers, 'KITCHEN_STAFF'],
  },
  {
    path: '/owner/menu',
    title: 'Menu',
    layout: 'Owner',
    icon: Utensils,
    roles: managers,
  },
  {
    path: '/owner/tables',
    title: 'Tables & QR',
    layout: 'Owner',
    icon: QrCode,
    roles: managers,
  },
  {
    path: '/owner/staff',
    title: 'Team',
    layout: 'Owner',
    icon: Users,
    roles: managers,
  },
  {
    path: '/owner/reports',
    title: 'Sales reports',
    layout: 'Owner',
    icon: BarChart3,
    roles: managers,
  },
  {
    path: '/owner/settings',
    title: 'Settings',
    layout: 'Owner',
    icon: Settings,
    roles: ['RESTAURANT_OWNER'],
  },
];
export type Area = (typeof areas)[number];
export function allowed(roles: string[]) {
  return areas.filter((area) =>
    roles.includes('SUPER_ADMIN')
      ? area.layout === 'Platform'
      : area.roles.some((r) => roles.includes(r)),
  );
}
export function findArea(path: string) {
  return areas.find(
    (a) =>
      a.path === path ||
      (a.path === '/staff/billing' &&
        matchPath('/staff/billing/:sessionId', path)),
  );
}
