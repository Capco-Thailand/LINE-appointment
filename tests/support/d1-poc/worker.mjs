async function snapshot(db, eventId) {
  const read = (sql) => db.prepare(sql).bind(eventId);
  const [events, responses, menu, orders, guards, counts] = (await db.batch([
    read('SELECT * FROM events WHERE id = ?'),
    read('SELECT * FROM event_responses WHERE event_id = ? ORDER BY id'),
    read('SELECT * FROM menu_items WHERE event_id = ? ORDER BY display_order, id'),
    read(`SELECT food_orders.* FROM food_orders JOIN event_responses ON event_responses.id = food_orders.response_id
      WHERE event_responses.event_id = ? ORDER BY food_orders.id`),
    db.prepare('SELECT * FROM mutation_guards ORDER BY operation_id'),
    db.prepare('SELECT count(*) AS guard_count FROM mutation_guards'),
  ])).map(({ results }) => results);

  return { events, responses, menu, orders, guards, guardCount: counts[0].guard_count };
}

async function databaseSnapshot(db) {
  const [users, events, menu, responses, orders, guards, counts] = (await db.batch([
    ...['users', 'events', 'menu_items', 'event_responses', 'food_orders']
      .map((table) => db.prepare(`SELECT * FROM ${table} ORDER BY id`)),
    db.prepare('SELECT * FROM mutation_guards ORDER BY operation_id'),
    db.prepare('SELECT count(*) AS guard_count FROM mutation_guards'),
  ])).map(({ results }) => results);

  return { users, events, menu, responses, orders, guards, guardCount: counts[0].guard_count };
}

async function guardedWrite(db, eventId, now, { select, bindings, writes, afterRevision = [], race }) {
  const operationId = crypto.randomUUID();
  const batch = db.batch([
    db.prepare(`INSERT INTO mutation_guards (operation_id, ok) VALUES (?, EXISTS (${select}))`)
      .bind(operationId, ...bindings),
    ...writes,
    db.prepare('UPDATE events SET revision = revision + 1, updated_at = ? WHERE id = ?').bind(now, eventId),
    ...afterRevision,
    db.prepare('DELETE FROM mutation_guards WHERE operation_id = ?').bind(operationId),
  ]);
  if (race) race.submitted += 1;
  try {
    await batch;
  } finally {
    if (race) race.submittedBeforeFirstSettlement ??= race.submitted;
  }
}

const waitingRsvps = new Map();

async function waitForRsvpPeer(eventId) {
  const race = waitingRsvps.get(eventId) ?? { arrivals: 0, releaseAt: Date.now() + 150, submitted: 0 };
  waitingRsvps.set(eventId, race);
  race.arrivals += 1;

  // Each request schedules its own timer for the same release time.
  await new Promise((resolve) => setTimeout(resolve, Math.max(0, race.releaseAt - Date.now())));
  waitingRsvps.delete(eventId);
  if (race.arrivals !== 2) throw new Error('The concurrent RSVP request did not arrive');
  return race;
}

async function addResponse(db, now, { eventId, userId, guests }, race) {
  await guardedWrite(db, eventId, now, {
    race,
    select: `SELECT 1 FROM events
      WHERE id = ? AND status = 'PUBLISHED'
        AND (response_deadline IS NULL OR response_deadline > ?)
        AND NOT EXISTS (SELECT 1 FROM event_responses WHERE event_id = events.id AND user_id = ?)
        AND (
          max_participants IS NULL OR ? + coalesce((
            SELECT sum(guest_count) FROM event_responses WHERE event_id = events.id AND rsvp_status = 'GOING'
          ), 0) <= max_participants
        )`,
    bindings: [eventId, now, userId, guests],
    writes: [
      db.prepare(`INSERT INTO event_responses (id, event_id, user_id, rsvp_status, guest_count, created_at, updated_at)
        VALUES (?, ?, ?, 'GOING', ?, ?, ?)`).bind(crypto.randomUUID(), eventId, userId, guests, now, now),
    ],
  });
  return 201;
}

async function updatePrice(db, now, { eventId, menuId, priceSatang, eventRevision, fault }) {
  const afterRevision = fault === 'after-writes'
    ? [db.prepare('UPDATE menu_items SET price_satang = -1 WHERE id = ? AND event_id = ?').bind(menuId, eventId)]
    : [];

  await guardedWrite(db, eventId, now, {
    select: `SELECT 1 FROM events JOIN menu_items ON menu_items.event_id = events.id
      WHERE events.id = ? AND events.status = 'PUBLISHED' AND events.revision = ?
        AND menu_items.id = ? AND menu_items.price_satang IS NOT ?`,
    bindings: [eventId, eventRevision, menuId, priceSatang],
    writes: [
      db.prepare('UPDATE menu_items SET price_satang = ?, updated_at = ? WHERE id = ? AND event_id = ?')
        .bind(priceSatang, now, menuId, eventId),
      db.prepare(`UPDATE event_responses
        SET payment_updated_at = CASE WHEN is_paid = 1 THEN ? ELSE payment_updated_at END,
            payment_reset_at = CASE WHEN is_paid = 1 THEN ? ELSE payment_reset_at END,
            is_paid = 0, payment_revision = payment_revision + 1, updated_at = ?
        WHERE event_id = ? AND rsvp_status = 'GOING' AND EXISTS (
          SELECT 1 FROM food_orders WHERE response_id = event_responses.id AND menu_item_id = ?
        )`).bind(now, now, now, eventId, menuId),
    ],
    afterRevision,
  });
  return 200;
}

async function updatePayment(db, now, { eventId, userId, isPaid, paymentRevision }) {
  await guardedWrite(db, eventId, now, {
    select: `SELECT 1 FROM event_responses JOIN events ON events.id = event_responses.event_id
      WHERE event_id = ? AND user_id = ? AND payment_revision = ? AND rsvp_status = 'GOING'
        AND events.enable_payment_tracking = 1 AND events.status IN ('PUBLISHED', 'CLOSED')`,
    bindings: [eventId, userId, paymentRevision],
    writes: [
      db.prepare(`UPDATE event_responses SET is_paid = ?, payment_revision = payment_revision + 1,
          payment_updated_at = ?, updated_at = ? WHERE event_id = ? AND user_id = ?`)
        .bind(isPaid ? 1 : 0, now, now, eventId, userId),
    ],
  });
  return 200;
}

async function calculateTotal(db, eventId, userId) {
  const totals = await db.prepare(`SELECT
      coalesce(sum(food_orders.quantity * menu_items.price_satang), 0) AS knownSubtotalSatang,
      coalesce(sum(CASE WHEN menu_items.price_satang IS NULL THEN food_orders.quantity ELSE 0 END), 0) AS unknownQuantity
    FROM food_orders
    JOIN menu_items ON menu_items.id = food_orders.menu_item_id
    JOIN event_responses ON event_responses.id = food_orders.response_id
    WHERE event_responses.event_id = ? AND event_responses.user_id = ?`).bind(eventId, userId).first();
  const digits = String(totals.knownSubtotalSatang).padStart(3, '0');
  return { ...totals, knownSubtotalBaht: `${digits.slice(0, -2)}.${digits.slice(-2)}` };
}

const mutations = new Map([
  ['/rsvp', addResponse],
  ['/price', updatePrice],
  ['/payment', updatePayment],
]);

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === 'GET' && url.pathname === '/snapshot') {
      return Response.json(await snapshot(env.DB, url.searchParams.get('event')));
    }

    if (request.method === 'GET' && url.pathname === '/database-snapshot') {
      return Response.json(await databaseSnapshot(env.DB));
    }

    if (request.method === 'GET' && url.pathname === '/total') {
      return Response.json(await calculateTotal(env.DB, url.searchParams.get('event'), url.searchParams.get('user')));
    }

    const mutate = mutations.get(url.pathname);
    if (request.method === 'POST' && mutate) {
      const input = await request.json();
      let race;
      const reply = (body, status) => Response.json(body, {
        status,
        headers: race && { 'x-d1-submissions-before-first-settlement': String(race.submittedBeforeFirstSettlement) },
      });
      try {
        if (url.pathname === '/rsvp' && input.race) race = await waitForRsvpPeer(input.eventId);
        const status = await mutate(env.DB, env.FIXTURE_NOW, input, race);
        return reply({ ok: true }, status);
      } catch (error) {
        const message = error instanceof Error ? error.message : '';
        if (message.includes('CHECK constraint failed: mutation_guards_ok')) {
          return reply({ error: 'conflict' }, 409);
        }
        if (input.fault === 'after-writes' && message.includes('CHECK constraint failed: menu_items_price_nonnegative_integer')) {
          return reply({ error: 'injected-constraint' }, 500);
        }
        return reply({ error: 'write-failed' }, 500);
      }
    }

    return Response.json({ error: 'not-found' }, { status: 404 });
  },
};
