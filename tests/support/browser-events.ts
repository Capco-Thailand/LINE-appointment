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
