import { sql } from 'drizzle-orm';
import { type AnySQLiteColumn, check, index, integer, primaryKey, sqliteTable, text, unique } from 'drizzle-orm/sqlite-core';

const timestamps = () => ({
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
});

export const users = sqliteTable('users', {
  id: text('id').primaryKey().notNull(),
  lineUserId: text('line_user_id').notNull().unique(),
  displayName: text('display_name').notNull(),
  pictureUrl: text('picture_url'),
  ...timestamps(),
});

export const sessions = sqliteTable('sessions', {
  tokenHash: text('token_hash').primaryKey().notNull(),
  userId: text('user_id').notNull().references(() => users.id),
  csrfTokenHash: text('csrf_token_hash').notNull(),
  confirmationKey: text('confirmation_key').notNull().default(''),
  createdAt: integer('created_at').notNull(),
  expiresAt: integer('expires_at').notNull(),
  revokedAt: integer('revoked_at'),
}, (table) => [
  index('sessions_user_idx').on(table.userId),
  index('sessions_expiry_idx').on(table.expiresAt),
  check('sessions_token_hash_valid', sql`length(${table.tokenHash}) = 64 AND ${table.tokenHash} NOT GLOB '*[^0-9a-f]*'`),
  check('sessions_csrf_hash_valid', sql`length(${table.csrfTokenHash}) = 64 AND ${table.csrfTokenHash} NOT GLOB '*[^0-9a-f]*'`),
  check('sessions_duration_valid', sql`typeof(${table.createdAt}) = 'integer'
    AND typeof(${table.expiresAt}) = 'integer' AND ${table.expiresAt} > ${table.createdAt}`),
]);

export const events = sqliteTable('events', {
  id: text('id').primaryKey().notNull(),
  organizerId: text('organizer_id').notNull().references(() => users.id),
  sourceEventId: text('source_event_id').references((): AnySQLiteColumn => events.id),
  shareToken: text('share_token').unique(),
  title: text('title').notNull(),
  description: text('description'),
  eventDatetime: integer('event_datetime'),
  locationName: text('location_name'),
  locationUrl: text('location_url'),
  restaurantName: text('restaurant_name'),
  restaurantAddress: text('restaurant_address'),
  restaurantMapUrl: text('restaurant_map_url'),
  restaurantContact: text('restaurant_contact'),
  responseDeadline: integer('response_deadline'),
  maxParticipants: integer('max_participants'),
  allowAdditionalGuests: integer('allow_additional_guests', { mode: 'boolean' }).notNull().default(true),
  maxGuestsPerResponse: integer('max_guests_per_response'),
  enableFoodOrdering: integer('enable_food_ordering', { mode: 'boolean' }).notNull().default(true),
  enablePaymentTracking: integer('enable_payment_tracking', { mode: 'boolean' }).notNull().default(true),
  paymentInstructions: text('payment_instructions'),
  status: text('status', { enum: ['DRAFT', 'PUBLISHED', 'CLOSED', 'COMPLETED', 'CANCELLED'] }).notNull().default('DRAFT'),
  publishedAt: integer('published_at'),
  completedAt: integer('completed_at'),
  cancelledAt: integer('cancelled_at'),
  revision: integer('revision').notNull().default(0),
  createRequestHash: text('create_request_hash'),
  ...timestamps(),
}, (table) => [
  index('events_organizer_datetime_idx').on(table.organizerId, table.eventDatetime),
  check('events_status_valid', sql`${table.status} IN ('DRAFT', 'PUBLISHED', 'CLOSED', 'COMPLETED', 'CANCELLED')`),
  check('events_capacity_positive', sql`${table.maxParticipants} IS NULL OR (typeof(${table.maxParticipants}) = 'integer' AND ${table.maxParticipants} > 0)`),
  check('events_guest_limit_positive', sql`${table.maxGuestsPerResponse} IS NULL OR (typeof(${table.maxGuestsPerResponse}) = 'integer' AND ${table.maxGuestsPerResponse} > 0)`),
  check('events_additional_guests_boolean', sql`${table.allowAdditionalGuests} IN (0, 1)`),
  check('events_food_ordering_boolean', sql`${table.enableFoodOrdering} IN (0, 1)`),
  check('events_payment_tracking_boolean', sql`${table.enablePaymentTracking} IN (0, 1)`),
  check('events_revision_nonnegative_integer', sql`typeof(${table.revision}) = 'integer' AND ${table.revision} >= 0`),
]);

export const eventAccess = sqliteTable('event_access', {
  eventId: text('event_id').notNull().references(() => events.id),
  userId: text('user_id').notNull().references(() => users.id),
  grantedAt: integer('granted_at').notNull(),
}, (table) => [
  primaryKey({ columns: [table.eventId, table.userId] }),
  index('event_access_user_event_idx').on(table.userId, table.eventId),
]);

export const menuItems = sqliteTable('menu_items', {
  id: text('id').primaryKey().notNull(),
  eventId: text('event_id').notNull().references(() => events.id),
  name: text('name').notNull(),
  description: text('description'),
  priceSatang: integer('price_satang'),
  isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
  displayOrder: integer('display_order').notNull(),
  ...timestamps(),
}, (table) => [
  index('menu_items_event_order_idx').on(table.eventId, table.displayOrder),
  check('menu_items_price_nonnegative_integer', sql`${table.priceSatang} IS NULL OR (typeof(${table.priceSatang}) = 'integer' AND ${table.priceSatang} >= 0)`),
  check('menu_items_active_boolean', sql`${table.isActive} IN (0, 1)`),
  check('menu_items_display_order_nonnegative_integer', sql`typeof(${table.displayOrder}) = 'integer' AND ${table.displayOrder} >= 0`),
]);

export const eventResponses = sqliteTable('event_responses', {
  id: text('id').primaryKey().notNull(),
  eventId: text('event_id').notNull().references(() => events.id),
  userId: text('user_id').notNull().references(() => users.id),
  rsvpStatus: text('rsvp_status', { enum: ['GOING', 'MAYBE', 'NOT_GOING'] }).notNull(),
  guestCount: integer('guest_count').notNull().default(0),
  isPaid: integer('is_paid', { mode: 'boolean' }).notNull().default(false),
  paymentUpdatedAt: integer('payment_updated_at'),
  paymentResetAt: integer('payment_reset_at'),
  paymentRevision: integer('payment_revision').notNull().default(0),
  ...timestamps(),
}, (table) => [
  unique('event_responses_event_user_unique').on(table.eventId, table.userId),
  index('event_responses_event_rsvp_idx').on(table.eventId, table.rsvpStatus),
  index('event_responses_user_event_idx').on(table.userId, table.eventId),
  check('event_responses_rsvp_status_valid', sql`${table.rsvpStatus} IN ('GOING', 'MAYBE', 'NOT_GOING')`),
  check('event_responses_guest_count_valid', sql`typeof(${table.guestCount}) = 'integer' AND
    ((${table.rsvpStatus} = 'GOING' AND ${table.guestCount} >= 1)
    OR (${table.rsvpStatus} <> 'GOING' AND ${table.guestCount} = 0))`),
  check('event_responses_paid_boolean', sql`${table.isPaid} IN (0, 1)`),
  check('event_responses_payment_revision_nonnegative_integer', sql`typeof(${table.paymentRevision}) = 'integer' AND ${table.paymentRevision} >= 0`),
]);

export const foodOrders = sqliteTable('food_orders', {
  id: text('id').primaryKey().notNull(),
  responseId: text('response_id').notNull().references(() => eventResponses.id),
  menuItemId: text('menu_item_id').notNull().references(() => menuItems.id),
  quantity: integer('quantity').notNull(),
  notes: text('notes'),
  ...timestamps(),
}, (table) => [
  unique('food_orders_response_menu_unique').on(table.responseId, table.menuItemId),
  index('food_orders_menu_idx').on(table.menuItemId),
  check('food_orders_quantity_positive_integer', sql`typeof(${table.quantity}) = 'integer' AND ${table.quantity} > 0`),
]);

export const mutationGuards = sqliteTable('mutation_guards', {
  operationId: text('operation_id').primaryKey().notNull(),
  ok: integer('ok').notNull(),
}, (table) => [
  check('mutation_guards_ok', sql`${table.ok} = 1`),
]);
