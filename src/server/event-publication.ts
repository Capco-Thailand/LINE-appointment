import { and, asc, eq, exists, or, sql } from 'drizzle-orm';
import { drizzle, type DrizzleD1Database } from 'drizzle-orm/d1';
import type { Context } from 'hono';
import type { EventPreviewData, PublicationFields } from '../shared/event-publication.ts';
import { notFound, type ApiEnv } from './api.ts';
import { events, menuItems } from './db/schema.ts';
import { eventDateTimeBounds, eventDateTimeIso } from './event-drafts.ts';
import { isHttpUrl } from './event-input.ts';
import { menuColumns, menuView } from './event-menu.ts';

export function ownedDraft(id: string, actorId: string) {
  return and(eq(events.id, id), eq(events.organizerId, actorId), eq(events.status, 'DRAFT'));
}

function activeEventMenuItem() {
  return and(eq(menuItems.eventId, events.id), eq(menuItems.isActive, true));
}

// SQLite trim defaults to ASCII space. Match JavaScript trim used by the draft and restaurant editors.
const whitespace = '\t\n\v\f\r \u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000\ufeff';
const validTitle = sql<boolean>`typeof(${events.title}) = 'text' and trim(${events.title}, ${whitespace}) <> ''`.mapWith(Boolean);
const validDate = sql<boolean>`typeof(${events.eventDatetime}) = 'integer'
  and ${events.eventDatetime} >= ${eventDateTimeBounds.start}
  and ${events.eventDatetime} < ${eventDateTimeBounds.end}`.mapWith(Boolean);
const validRestaurant = sql<boolean>`typeof(${events.restaurantName}) = 'text' and trim(${events.restaurantName}, ${whitespace}) <> ''`.mapWith(Boolean);

export function publicationRequirements(db: DrizzleD1Database) {
  const activeMenu = db.select({ id: menuItems.id }).from(menuItems).where(activeEventMenuItem());
  return and(validTitle, validDate, or(eq(events.enableFoodOrdering, false), and(validRestaurant, exists(activeMenu))));
}

export function publicationFields(event: { titleOk: boolean; dateOk: boolean; restaurantOk: boolean; enableFoodOrdering: boolean },
  hasActiveMenu: boolean) {
  const fields: PublicationFields = {};
  if (!event.titleOk) fields.title = 'กรุณากรอกชื่อนัด';
  if (!event.dateOk) fields.eventDateTime = 'กรุณาระบุวันที่และเวลานัดให้ถูกต้อง';
  if (event.enableFoodOrdering) {
    if (!event.restaurantOk) fields.restaurantName = 'กรุณากรอกชื่อร้านอาหาร';
    if (!hasActiveMenu) fields.activeMenu = 'กรุณาเปิดใช้งานเมนูอย่างน้อย 1 รายการ';
  }
  return fields;
}

export function publicationLocation(event: Pick<typeof events.$inferSelect,
  'locationName' | 'locationUrl' | 'restaurantName' | 'restaurantMapUrl' | 'enableFoodOrdering'>) {
  if (event.locationName?.trim()) return event.locationName.trim();
  if (isHttpUrl(event.locationUrl)) return event.locationUrl;
  if (!event.enableFoodOrdering) return null;
  return event.restaurantName?.trim() || (isHttpUrl(event.restaurantMapUrl) ? event.restaurantMapUrl : null);
}

export function draftSnapshot(db: DrizzleD1Database, id: string, actorId: string) {
  return db.select({
    revision: events.revision,
    title: events.title,
    description: events.description,
    eventDatetime: events.eventDatetime,
    locationName: events.locationName,
    locationUrl: events.locationUrl,
    restaurantName: events.restaurantName,
    restaurantMapUrl: events.restaurantMapUrl,
    enableFoodOrdering: events.enableFoodOrdering,
    titleOk: validTitle,
    dateOk: validDate,
    restaurantOk: validRestaurant,
    menuItem: menuColumns,
  }).from(events).leftJoin(menuItems, activeEventMenuItem()).where(ownedDraft(id, actorId))
    .orderBy(asc(menuItems.displayOrder), asc(menuItems.id));
}

export async function previewEvent(c: Context<ApiEnv>) {
  const rows = await draftSnapshot(drizzle(c.env.DB), c.req.param('id') ?? '', c.get('session').user.id);
  const event = rows[0];
  if (!event) return notFound(c);
  const activeMenu = rows.flatMap(({ menuItem }) => menuItem ? [menuView(menuItem)] : []);
  const data: EventPreviewData = {
    revision: event.revision,
    title: event.title,
    description: event.description,
    eventDateTime: event.dateOk ? eventDateTimeIso(event.eventDatetime) : null,
    locationName: publicationLocation(event),
    restaurantName: event.restaurantName,
    enableFoodOrdering: event.enableFoodOrdering,
    activeMenu,
    fields: publicationFields(event, activeMenu.length > 0),
  };
  return c.json({ data });
}
