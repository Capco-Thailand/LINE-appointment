import type { D1Database } from '@cloudflare/workers-types';

export const browserEvents = {
  signIn: { id: '00000000-0000-4000-8000-000000000111', token: 'synthetic-invite', title: 'กิจกรรม', status: 'PUBLISHED', published: true },
  routing: { id: '00000000-0000-4000-8000-000000000112', token: 'test-token', title: 'กิจกรรม', status: 'PUBLISHED', published: true },
  active: { id: '00000000-0000-4000-8000-000000000113', token: 'a03-fixture-chromium-5Us80R', title: 'นัดกินข้าวตัวอย่าง', status: 'PUBLISHED', published: true },
  cancelled: { id: '00000000-0000-4000-8000-000000000114', token: 'a03-fixture-cancelled-7sDh8A', title: 'นัดที่ยกเลิกตัวอย่าง', status: 'CANCELLED', published: true },
  draft: { id: '00000000-0000-4000-8000-000000000115', token: 'a03-fixture-draft-n29QUw', title: 'นัดร่างส่วนตัว', status: 'DRAFT', published: false },
  unpublished: { id: '00000000-0000-4000-8000-000000000116', token: 'a03-fixture-unpublished-r8LuW0', title: 'นัดส่วนตัวที่ยกเลิก', status: 'CANCELLED', published: false },
  unrelated: { id: '00000000-0000-4000-8000-000000000117', token: 'a03-fixture-unrelated-9aWb3g', title: 'นัดอื่นที่ไม่ได้รับเชิญ', status: 'PUBLISHED', published: true },
} as const;

export async function seedBrowserEvents(db: D1Database) {
  const organizer = '00000000-0000-4000-8000-000000000001';
  const now = Date.now();
  const insertOrganizer = db.prepare(
    'INSERT INTO users (id, line_user_id, display_name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
  ).bind(organizer, 'synthetic-organizer', 'Synthetic Organizer', now, now);
  const insertEvent = db.prepare(`INSERT INTO events (id, organizer_id, share_token, title, status,
    published_at, cancelled_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const fixtures = Object.values(browserEvents).map(({ id, token, title, status, published }) => insertEvent.bind(
    id, organizer, token, title, status, published ? now : null, status === 'CANCELLED' ? now : null, now, now,
  ));
  await db.batch([insertOrganizer, ...fixtures]);
}

export const homeEvents = {
  draft: { id: '00000000-0000-4000-8000-000000000121', title: 'มื้อกลางวันทีมวันศุกร์' },
  joined: { id: '00000000-0000-4000-8000-000000000122', title: 'มื้อเย็นหลังเลิกงาน' },
  completed: { id: '00000000-0000-4000-8000-000000000123', title: 'กาแฟเช้าวันอาทิตย์' },
  cancelled: { id: '00000000-0000-4000-8000-000000000124', title: 'นัดพบทีมช่วงบ่าย' },
  privatePast: { id: '00000000-0000-4000-8000-000000000125', title: 'นัดที่ผ่านมาแบบส่วนตัว' },
  invited: { id: '00000000-0000-4000-8000-000000000126', title: 'นัดที่ได้รับเชิญ' },
} as const;

export async function seedHomeEvents(db: D1Database) {
  const participant = await db.prepare('SELECT id FROM users WHERE line_user_id = ?')
    .bind('synthetic-line-user').first<string>('id');
  const organizer = await db.prepare('SELECT organizer_id FROM events WHERE id = ?')
    .bind(browserEvents.active.id).first<string>('organizer_id');
  if (!participant || !organizer) throw new Error('Expected the signed-in participant and fixture organizer');

  const now = Date.now();
  const insertEvent = db.prepare(`INSERT INTO events (id, organizer_id, title, status, event_datetime, location_name,
    published_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const insertGrant = db.prepare('INSERT INTO event_access (event_id, user_id, granted_at) VALUES (?, ?, ?)');
  const insertResponse = db.prepare(`INSERT INTO event_responses (id, event_id, user_id, rsvp_status, guest_count,
    created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)`);
  await db.batch([
    ...([
      [homeEvents.draft, participant, 'DRAFT', '2026-12-11T05:15:00Z', 'ร้านตัวอย่าง'],
      [homeEvents.joined, organizer, 'PUBLISHED', '2026-12-11T11:30:00Z', 'ร้านตัวอย่าง'],
      [homeEvents.completed, organizer, 'COMPLETED', '2026-11-29T03:00:00Z', 'ร้านตัวอย่าง'],
      [homeEvents.cancelled, organizer, 'CANCELLED', '2026-12-02T08:00:00Z', 'ห้องประชุมตัวอย่าง'],
      [homeEvents.privatePast, organizer, 'COMPLETED', '2026-11-01T03:00:00Z', null],
      [homeEvents.invited, organizer, 'PUBLISHED', '2026-12-13T03:00:00Z', null],
    ] as const).map(([event, owner, status, datetime, location]) => {
      const { id, title } = event;
      return insertEvent.bind(id, owner, title, status, Date.parse(datetime), location, status === 'DRAFT' ? null : now, now, now);
    }),
    ...[homeEvents.joined, homeEvents.completed, homeEvents.cancelled, homeEvents.invited]
      .map((event) => insertGrant.bind(event.id, participant, now)),
    ...[
      [homeEvents.joined.id, participant, 'GOING', 2],
      [homeEvents.joined.id, organizer, 'GOING', 3],
      [homeEvents.completed.id, participant, 'GOING', 4],
      [homeEvents.cancelled.id, participant, 'MAYBE', 0],
      [homeEvents.cancelled.id, organizer, 'GOING', 2],
    ].map(([event, user, status, count]) => insertResponse.bind(crypto.randomUUID(), event, user, status, count, now, now)),
  ]);
}
