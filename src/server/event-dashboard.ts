import { and, asc, eq, gt, sql, type SQL } from 'drizzle-orm';
import type { DrizzleD1Database } from 'drizzle-orm/d1';
import type { DashboardOrder, EventDashboard } from '../shared/event-dashboard.ts';
import { foodAmount, formatSatang } from '../shared/event-response.ts';
import { publicPictureUrl } from './auth/line-identity.ts';
import { eventResponses, events, foodOrders, menuItems, users } from './db/schema.ts';
import { eventDateTimeIso } from './event-drafts.ts';
import { effectiveStatus, writeTime } from './event-lifecycle.ts';

const cursorPart = /^[A-Za-z0-9_-]{1,256}$/;

function exactSum(value: SQL | typeof foodOrders.quantity) {
  // Each half of a nonnegative SQLite integer is at most 32 bits. Summing the
  // halves separately avoids SQLite overflow at D1 database sizes.
  return {
    high: sql<string>`cast(coalesce(sum(${value} >> 32), 0) as text)`,
    low: sql<string>`cast(coalesce(sum(${value} & 4294967295), 0) as text)`,
  };
}

function sumParts({ high, low }: { high: string; low: string }) {
  return (BigInt(high) << 32n) + BigInt(low);
}

function encodeCursor(eventId: string, responseId: string) {
  return btoa(JSON.stringify([eventId, responseId])).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

function decodeCursor(eventId: string, value: string) {
  if (value.length > 704 || !/^[A-Za-z0-9_-]+$/.test(value)) return;
  try {
    const cursor: unknown = JSON.parse(atob(value.replaceAll('-', '+').replaceAll('_', '/')));
    if (Array.isArray(cursor) && cursor.length === 2 && cursor[0] === eventId
      && typeof cursor[1] === 'string' && cursorPart.test(cursor[1])
      && value === encodeCursor(eventId, cursor[1])) return cursor[1];
  } catch {
    // Invalid cursor.
  }
}

export function dashboardPage(eventId: string, { limit: limits = [], cursor: cursors = [] }: Record<string, string[] | undefined>) {
  const pageSize = limits?.[0] ?? '20';
  const limit = Number(pageSize);
  if (limits.length > 1 || cursors.length > 1 || !/^[1-9][0-9]?$/.test(pageSize) || limit > 50) return;
  const after = cursors[0] === undefined ? undefined : decodeCursor(eventId, cursors[0]);
  if (cursors.length && !after) return;
  return { limit, after };
}

export function dashboardQueries(db: DrizzleD1Database, eventId: string, actorId: string, access: SQL | undefined) {
  const accessible = db.$with('dashboard_event').as(db.select({
    id: events.id,
    organizerId: events.organizerId,
    title: events.title,
    eventDatetime: events.eventDatetime,
    restaurantName: events.restaurantName,
    locationName: events.locationName,
    status: events.status,
    responseDeadline: events.responseDeadline,
    enableFoodOrdering: events.enableFoodOrdering,
    enablePaymentTracking: events.enablePaymentTracking,
    now: sql<number>`${writeTime}`.as('now'),
  }).from(events).where(and(eq(events.id, eventId), access)));
  const event = db.with(accessible).select().from(accessible);

  function participantRows({ limit, after }: NonNullable<ReturnType<typeof dashboardPage>>) {
    return db.with(accessible).select({
      id: eventResponses.id,
      displayName: users.displayName,
      pictureUrl: users.pictureUrl,
      rsvpStatus: eventResponses.rsvpStatus,
      guestCount: sql<string>`cast(${eventResponses.guestCount} as text)`,
      updatedAt: eventResponses.updatedAt,
      isPaid: sql<number | null>`case when ${accessible.enablePaymentTracking} and ${eventResponses.rsvpStatus} = 'GOING'
        then ${eventResponses.isPaid} end`,
      orders: sql<string | null>`case when ${accessible.enableFoodOrdering} and ${eventResponses.rsvpStatus} = 'GOING' then (
        select json_group_array(case when ${eventResponses.userId} = ${actorId} or ${accessible.organizerId} = ${actorId}
          then json_object('menuItemId', ${menuItems.id}, 'name', ${menuItems.name},
            'quantity', cast(${foodOrders.quantity} as text), 'priceSatang', cast(${menuItems.priceSatang} as text),
            'notes', ${foodOrders.notes})
          else json_object('menuItemId', ${menuItems.id}, 'name', ${menuItems.name},
            'quantity', cast(${foodOrders.quantity} as text), 'priceSatang', cast(${menuItems.priceSatang} as text))
          end order by ${menuItems.displayOrder}, ${menuItems.id})
        from ${foodOrders}
        join ${menuItems} on ${menuItems.id} = ${foodOrders.menuItemId} and ${menuItems.eventId} = ${accessible.id}
        where ${foodOrders.responseId} = ${eventResponses.id}
      ) end`,
    }).from(accessible)
      .innerJoin(eventResponses, eq(eventResponses.eventId, accessible.id))
      .innerJoin(users, eq(users.id, eventResponses.userId))
      .where(after ? gt(eventResponses.id, after) : undefined)
      .orderBy(asc(eventResponses.id)).limit(limit + 1);
  }

  const going = eq(eventResponses.rsvpStatus, 'GOING');
  const totals = db.with(accessible).select({
    ...exactSum(sql`case when ${going} then ${eventResponses.guestCount} else 0 end`),
    goingAccountCount: sql<number>`count(*) filter (where ${going})`,
    maybeAccountCount: sql<number>`count(*) filter (where ${eventResponses.rsvpStatus} = 'MAYBE')`,
    notGoingAccountCount: sql<number>`count(*) filter (where ${eventResponses.rsvpStatus} = 'NOT_GOING')`,
    responseAccountCount: sql<number>`count(*)`,
    paidCount: sql<number>`count(*) filter (where ${accessible.enablePaymentTracking}
      and ${going} and ${eventResponses.isPaid})`,
  }).from(accessible).innerJoin(eventResponses, eq(eventResponses.eventId, accessible.id));
  const groupedFood = db.with(accessible).select({
    menuItemId: menuItems.id,
    name: menuItems.name,
    priceSatang: sql<string | null>`cast(${menuItems.priceSatang} as text)`,
    ...exactSum(foodOrders.quantity),
  }).from(accessible)
    .innerJoin(eventResponses, and(eq(eventResponses.eventId, accessible.id), going))
    .innerJoin(foodOrders, eq(foodOrders.responseId, eventResponses.id))
    .innerJoin(menuItems, and(eq(menuItems.id, foodOrders.menuItemId), eq(menuItems.eventId, accessible.id)))
    .where(eq(accessible.enableFoodOrdering, true))
    .groupBy(menuItems.id).orderBy(asc(menuItems.displayOrder), asc(menuItems.id));

  function overview(info: Awaited<typeof event>[number] | undefined, counts: Awaited<typeof totals>[number] | undefined,
    foodRows: Awaited<typeof groupedFood>): Omit<EventDashboard, 'participants'> | undefined {
    if (!info) return;
    if (!counts) throw new Error('Dashboard totals missing');
    const { high, low, paidCount, ...accountCounts } = counts;
    const goingAccounts = accountCounts.goingAccountCount;
    let totalQuantity = 0n;
    let knownSatang = 0n;
    let unknownItemCount = 0;
    const foodItems = foodRows.map(({ menuItemId, name, priceSatang, ...parts }) => {
      const quantity = sumParts(parts);
      const amount = priceSatang === null ? null : BigInt(priceSatang) * quantity;
      totalQuantity += quantity;
      if (amount === null) unknownItemCount++;
      else knownSatang += amount;
      return { menuItemId, name, quantity: String(quantity), knownAmount: amount === null ? null : formatSatang(amount) };
    });

    return {
      title: info.title,
      eventDateTime: eventDateTimeIso(info.eventDatetime),
      restaurantName: info.restaurantName,
      locationName: info.locationName,
      responseDeadline: eventDateTimeIso(info.responseDeadline),
      effectiveStatus: effectiveStatus(info.status, info.responseDeadline, info.now),
      viewerRole: info.organizerId === actorId ? 'organizer' : 'participant',
      snapshotAt: new Date(info.now).toISOString(),
      summary: { goingCount: String(sumParts({ high, low })), ...accountCounts },
      ...(info.enableFoodOrdering ? { food: {
        items: foodItems,
        totalQuantity: String(totalQuantity),
        knownSubtotal: unknownItemCount > 0 && unknownItemCount === foodItems.length ? null : formatSatang(knownSatang),
        unknownItemCount,
      } } : {}),
      ...(info.enablePaymentTracking ? { payments: {
        paidAccountCount: paidCount,
        unpaidAccountCount: goingAccounts - paidCount,
        completionPercent: goingAccounts ? 100 * paidCount / goingAccounts : null,
      } } : {}),
    };
  }

  async function readOverview() {
    const [[info], [counts], foodRows] = await db.batch([event, totals, groupedFood]);
    return overview(info, counts, foodRows);
  }

  async function read(pagination: NonNullable<ReturnType<typeof dashboardPage>>): Promise<EventDashboard | undefined> {
    // Authorization, participant page and whole-event totals share one D1 snapshot.
    const [[info], page, [counts], foodRows] = await db.batch([event, participantRows(pagination), totals, groupedFood]);
    const data = overview(info, counts, foodRows);
    if (!data) return;
    const { limit } = pagination;
    const items = page.slice(0, limit).map(({ orders, pictureUrl, updatedAt, isPaid, ...row }) => {
      const foodOrders: DashboardOrder[] = [];
      const prices: Parameters<typeof foodAmount>[0] = [];
      const selections = orders ? JSON.parse(orders) as (DashboardOrder & { priceSatang: string | null })[] : [];
      for (const { priceSatang, ...order } of selections) {
        foodOrders.push(order);
        prices.push({ quantity: BigInt(order.quantity), price: priceSatang === null ? null : formatSatang(BigInt(priceSatang)) });
      }
      return {
        ...row, pictureUrl: publicPictureUrl(pictureUrl) ?? null, updatedAt: eventDateTimeIso(updatedAt),
        ...(data.food ? { foodOrders } : {}),
        ...(data.food && row.rsvpStatus === 'GOING' ? { foodAmount: foodAmount(prices) } : {}),
        ...(isPaid === null ? {} : { isPaid: Boolean(isPaid) }),
      };
    });
    const last = items.at(-1);
    return {
      ...data,
      participants: { items, nextCursor: last && page.length > limit ? encodeCursor(eventId, last.id) : null },
    };
  }

  return { event, read, readOverview };
}
