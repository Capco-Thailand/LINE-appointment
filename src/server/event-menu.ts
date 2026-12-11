import { and, eq, notExists, or, sql } from 'drizzle-orm';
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

export function editableMenuItem(db: DrizzleD1Database, eventId: string, menuId: string, priceSatang: number | null | undefined) {
  const affectedOrder = db.select({ id: foodOrders.id }).from(foodOrders)
    .innerJoin(eventResponses, eq(eventResponses.id, foodOrders.responseId))
    .where(and(
      eq(foodOrders.menuItemId, menuId),
      eq(eventResponses.eventId, eventId),
      eq(eventResponses.rsvpStatus, 'GOING'),
    ));

  return db.select({ id: menuItems.id }).from(menuItems).where(and(
    scopedMenuItem(eventId, menuId),
    priceSatang === undefined ? undefined : or(
      eq(events.status, 'DRAFT'),
      sql`${menuItems.priceSatang} is ${priceSatang}`,
      notExists(affectedOrder),
    ),
  ));
}
