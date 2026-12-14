export type RestaurantDetails = {
  restaurantName: string | null;
  restaurantAddress: string | null;
  restaurantMapUrl: string | null;
  restaurantContact: string | null;
};

export type MenuItem = {
  id: string;
  name: string;
  description: string | null;
  price: string | null;
  isActive: boolean;
  displayOrder: number;
};

export type OrganizerMenu = {
  items: MenuItem[];
  restaurant: RestaurantDetails;
  title: string;
  revision: number;
  canEdit: boolean;
};

export type MenuSave = { item: MenuItem; revision: number };
export type RestaurantSave = RestaurantDetails & { revision: number };

export function parseMenuPrice(value: unknown) {
  if (value === null || (typeof value === 'string' && !value.trim())) return null;
  if (typeof value !== 'string' || value.trim() !== value || !/^[0-9]+(?:\.[0-9]{1,2})?$/.test(value)) return;
  const [baht, fraction = ''] = value.split('.');
  const whole = Number(baht);
  if (whole > 9_999_999_999) return;
  return whole * 100 + Number(fraction.padEnd(2, '0'));
}

export function formatMenuPrice(priceSatang: number | null) {
  return priceSatang === null ? null : `${Math.trunc(priceSatang / 100)}.${String(priceSatang % 100).padStart(2, '0')}`;
}
export type PricePreview = {
  previousPrice: string | null;
  price: string | null;
  affectedPaidCount: number;
  affectedCount: number;
  confirmationToken: string | null;
};
