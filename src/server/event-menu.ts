import { and, eq, exists, sql } from 'drizzle-orm';
import type { DrizzleD1Database } from 'drizzle-orm/d1';
import { formatMenuPrice, parseMenuPrice, type MenuItem } from '../shared/event-menu.ts';
import { eventResponses, events, foodOrders, menuItems } from './db/schema.ts';

export const menuColumns = {
  id: menuItems.id,
  name: menuItems.name,
  description: menuItems.description,
  priceSatang: menuItems.priceSatang,
  isActive: menuItems.isActive,
  displayOrder: menuItems.displayOrder,
};

export const menuKeys = ['name', 'description', 'price', 'isActive', 'displayOrder'];

type MenuFields = Pick<typeof menuItems.$inferInsert, 'name' | 'description' | 'priceSatang' | 'isActive' | 'displayOrder'>;

export function menuView({ priceSatang, ...item }: Omit<MenuItem, 'price'> & { priceSatang: number | null }): MenuItem {
  return {
    ...item,
    price: formatMenuPrice(priceSatang),
  };
}

export function validateMenu(changes: Record<string, unknown>, creating: boolean) {
  const input: Partial<MenuFields> = {};
  const fields: Record<string, string> = {};
  if (creating || 'name' in changes) {
    const name = changes.name;
    if (typeof name === 'string' && name.trim()) input.name = name.trim();
    else fields.name = 'กรุณากรอกชื่อเมนู';
  }
  if ('description' in changes) {
    if (changes.description === null || typeof changes.description === 'string') input.description = changes.description;
    else fields.description = 'กรุณากรอกข้อความ';
  }
  if ('price' in changes) {
    const priceSatang = parseMenuPrice(changes.price);
    if (priceSatang !== undefined) input.priceSatang = priceSatang;
    else fields.price = 'กรุณากรอกราคาตั้งแต่ 0 ถึง 9999999999.99 บาท ทศนิยมไม่เกิน 2 ตำแหน่ง';
  }
  if ('isActive' in changes) {
    if (typeof changes.isActive === 'boolean') input.isActive = changes.isActive;
    else fields.isActive = 'กรุณาระบุว่าเปิดหรือปิดใช้งาน';
  }
  if ('displayOrder' in changes) {
    const order = changes.displayOrder;
    if (typeof order === 'number' && Number.isSafeInteger(order) && order >= 0) input.displayOrder = order;
    else fields.displayOrder = 'กรุณากรอกลำดับเป็นจำนวนเต็มตั้งแต่ 0';
  }
  return { input, fields };
}

export function scopedMenuItem(eventId: string, menuId: string) {
  return and(eq(menuItems.eventId, eventId), eq(menuItems.id, menuId));
}

export function priceImpactQueries(db: DrizzleD1Database, eventId: string, menuId: string, priceSatang: number | null) {
  const selection = db.select({ id: foodOrders.id }).from(foodOrders).where(and(
    eq(foodOrders.menuItemId, menuId), eq(foodOrders.responseId, eventResponses.id),
  ));
  const affected = and(eq(eventResponses.eventId, eventId), eq(eventResponses.rsvpStatus, 'GOING'), exists(selection));
  // A changed price alters each positive order's exact subtotal or whether an item has a known price.
  const changesPrice = and(eq(events.status, 'PUBLISHED'), sql`${menuItems.priceSatang} is not ${priceSatang}`);
  const aggregate = db.select({
    state: sql<string>`json_group_array(json_array(
      ${eventResponses.id}, cast(${eventResponses.paymentRevision} as text), ${eventResponses.isPaid},
      ${eventResponses.paymentUpdatedAt}, ${eventResponses.paymentResetAt},
      ${eventResponses.updatedAt}, cast(${foodOrders.quantity} as text)
    ) order by ${eventResponses.id})`.as('state'),
    paidCount: sql<number>`count(*) filter (where ${eventResponses.isPaid} = 1)`.as('paid_count'),
    count: sql<number>`count(*)`.as('affected_count'),
    exhausted: sql<number>`count(*) filter (where ${eventResponses.paymentRevision} >= ${Number.MAX_SAFE_INTEGER})`.as('exhausted'),
  }).from(eventResponses).innerJoin(foodOrders, and(
    eq(foodOrders.menuItemId, menuId), eq(foodOrders.responseId, eventResponses.id),
  )).where(and(eq(eventResponses.eventId, eventId), eq(eventResponses.rsvpStatus, 'GOING'))).as('impact');
  return { affected, changesPrice, aggregate };
}
