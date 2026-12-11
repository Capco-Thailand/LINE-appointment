import { events } from './db/schema.ts';
import { isHttpUrl } from './event-input.ts';

export const restaurantColumns = {
  restaurantName: events.restaurantName,
  restaurantAddress: events.restaurantAddress,
  restaurantMapUrl: events.restaurantMapUrl,
  restaurantContact: events.restaurantContact,
};

export const restaurantKeys = Object.keys(restaurantColumns) as (keyof typeof restaurantColumns)[];

export function validateRestaurant(changes: Record<string, unknown>) {
  const input: Partial<Pick<typeof events.$inferInsert, keyof typeof restaurantColumns>> = {};
  const fields: Record<string, string> = {};
  for (const key of restaurantKeys) {
    if (!(key in changes)) continue;
    const value = changes[key];
    if (value === null || (typeof value === 'string' && (key !== 'restaurantMapUrl' || isHttpUrl(value)))) input[key] = value;
    else fields[key] = key === 'restaurantMapUrl'
      ? 'กรุณากรอกลิงก์ที่ขึ้นต้นด้วย http:// หรือ https://' : 'กรุณากรอกข้อความ';
  }
  return { input, fields };
}
