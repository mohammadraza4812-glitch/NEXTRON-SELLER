import {
  boolean,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const gameTypeEnum = pgEnum('game_type', ['free_fire', 'roblox']);
export const listingStatusEnum = pgEnum('listing_status', ['available', 'sold']);
export const buyerStatusEnum = pgEnum('buyer_status', ['active', 'suspended']);
export const orderStatusEnum = pgEnum('order_status', [
  'pending',
  'accepted',
  'payment_verification',
  'processing',
  'completed',
  'rejected',
]);
export const paymentMethodEnum = pgEnum('payment_method', [
  'upi',
  'google_play_redeem',
  'bank_transfer',
]);
export const autoVerifyStatusEnum = pgEnum('auto_verify_status', [
  'auto_verified_format',
  'flagged_duplicate',
  'format_invalid',
  'amount_mismatch',
  'needs_manual_review',
]);
export const verificationStatusEnum = pgEnum('verification_status', [
  'pending_review',
  'approved',
  'rejected',
]);
export const senderTypeEnum = pgEnum('sender_type', ['buyer', 'admin']);
export const resetStatusEnum = pgEnum('reset_status', ['pending', 'approved', 'rejected']);
export const notificationTypeEnum = pgEnum('notification_type', [
  'order_accepted',
  'order_rejected',
  'order_status',
  'chat_message',
  'password_reset',
  'payment_verified',
]);

export interface HistoryEntry {
  at: string;
  actor: string;
  action: string;
}

export interface AutoVerifyCheck {
  check: string;
  passed: boolean;
  detail: string;
}

export const users = pgTable(
  'users',
  {
    id: serial('id').primaryKey(),
    uid: text('uid').unique(),
    username: text('username').notNull().unique(),
    displayName: text('display_name').notNull(),
    email: text('email'),
    passwordHash: text('password_hash'),
    avatarUrl: text('avatar_url'),
    status: buyerStatusEnum('status').notNull().default('active'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [uniqueIndex('users_username_idx').on(t.username)],
);

export const admins = pgTable(
  'admins',
  {
    id: serial('id').primaryKey(),
    username: text('username').notNull().unique(),
    displayName: text('display_name').notNull(),
    passwordHash: text('password_hash').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [uniqueIndex('admins_username_idx').on(t.username)],
);

export const sessions = pgTable(
  'sessions',
  {
    id: serial('id').primaryKey(),
    tokenHash: text('token_hash').notNull().unique(),
    principalType: text('principal_type').notNull(), // 'buyer' | 'admin'
    principalId: integer('principal_id').notNull(),
    expiresAt: timestamp('expires_at').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('sessions_principal_idx').on(t.principalType, t.principalId)],
);

export const listings = pgTable(
  'listings',
  {
    id: serial('id').primaryKey(),
    gameType: gameTypeEnum('game_type').notNull().default('free_fire'),
    title: text('title').notNull(),
    description: text('description').notNull(),
    priceInr: integer('price_inr').notNull(),
    status: listingStatusEnum('status').notNull().default('available'),
    published: boolean('published').notNull().default(true),
    featured: boolean('featured').notNull().default(false),
    level: integer('level').notNull().default(1),
    rank: text('rank').notNull().default('Unranked'),
    diamondsOrRobux: integer('diamonds_or_robux').notNull().default(0),
    rareItems: text('rare_items').notNull().default(''),
    region: text('region').notNull().default('India'),
    screenshots: jsonb('screenshots').$type<string[]>().notNull().default([]),
    history: jsonb('history').$type<HistoryEntry[]>().notNull().default([]),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [
    index('listings_game_status_idx').on(t.gameType, t.status, t.published),
    index('listings_created_at_idx').on(t.createdAt),
  ],
);

export const orders = pgTable(
  'orders',
  {
    id: serial('id').primaryKey(),
    orderCode: text('order_code').notNull().unique(),
    listingId: integer('listing_id')
      .references(() => listings.id, { onDelete: 'set null' }),
    buyerId: integer('buyer_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    buyerContact: text('buyer_contact').notNull(),
    buyerNote: text('buyer_note').notNull().default(''),
    priceInrSnapshot: integer('price_inr_snapshot').notNull(),
    gameTypeSnapshot: gameTypeEnum('game_type_snapshot').notNull(),
    listingTitleSnapshot: text('listing_title_snapshot').notNull(),
    status: orderStatusEnum('status').notNull().default('pending'),
    adminNote: text('admin_note').notNull().default(''),
    chatEnabled: boolean('chat_enabled').notNull().default(false),
    history: jsonb('history').$type<HistoryEntry[]>().notNull().default([]),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [
    index('orders_buyer_idx').on(t.buyerId),
    index('orders_status_idx').on(t.status),
  ],
);

export const paymentSubmissions = pgTable(
  'payment_submissions',
  {
    id: serial('id').primaryKey(),
    orderId: integer('order_id')
      .references(() => orders.id, { onDelete: 'cascade' })
      .notNull(),
    buyerId: integer('buyer_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    method: paymentMethodEnum('method').notNull(),
    referenceMasked: text('reference_masked').notNull(),
    referenceValue: text('reference_value').notNull(),
    referenceHash: text('reference_hash').notNull(),
    submittedAmountInr: integer('submitted_amount_inr').notNull(),
    consentAcknowledged: boolean('consent_acknowledged').notNull().default(false),
    autoVerifyStatus: autoVerifyStatusEnum('auto_verify_status')
      .notNull()
      .default('needs_manual_review'),
    autoVerifyScore: integer('auto_verify_score').notNull().default(0),
    autoVerifyChecks: jsonb('auto_verify_checks').$type<AutoVerifyCheck[]>().notNull().default([]),
    verificationStatus: verificationStatusEnum('verification_status')
      .notNull()
      .default('pending_review'),
    verifiedByAdminId: integer('verified_by_admin_id').references(() => admins.id, {
      onDelete: 'set null',
    }),
    verifiedAt: timestamp('verified_at'),
    verificationNote: text('verification_note').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [
    index('payment_order_idx').on(t.orderId),
    index('payment_ref_hash_idx').on(t.referenceHash),
    index('payment_status_idx').on(t.verificationStatus),
  ],
);

export const conversations = pgTable(
  'conversations',
  {
    id: serial('id').primaryKey(),
    orderId: integer('order_id')
      .references(() => orders.id, { onDelete: 'cascade' })
      .notNull()
      .unique(),
    buyerId: integer('buyer_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    lastMessagePreview: text('last_message_preview').notNull().default(''),
    lastMessageAt: timestamp('last_message_at').defaultNow().notNull(),
    unreadForBuyer: integer('unread_for_buyer').notNull().default(0),
    unreadForAdmin: integer('unread_for_admin').notNull().default(0),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('conversations_buyer_idx').on(t.buyerId)],
);

export const messages = pgTable(
  'messages',
  {
    id: serial('id').primaryKey(),
    conversationId: integer('conversation_id')
      .references(() => conversations.id, { onDelete: 'cascade' })
      .notNull(),
    senderType: senderTypeEnum('sender_type').notNull(),
    senderId: integer('sender_id').notNull(),
    body: text('body').notNull(),
    readAt: timestamp('read_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('messages_conversation_idx').on(t.conversationId, t.createdAt)],
);

export const notifications = pgTable(
  'notifications',
  {
    id: serial('id').primaryKey(),
    buyerId: integer('buyer_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    type: notificationTypeEnum('type').notNull(),
    title: text('title').notNull(),
    message: text('message').notNull(),
    linkOrderId: integer('link_order_id'),
    isRead: boolean('is_read').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('notifications_buyer_idx').on(t.buyerId, t.createdAt)],
);

export const passwordResetRequests = pgTable(
  'password_reset_requests',
  {
    id: serial('id').primaryKey(),
    buyerId: integer('buyer_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    username: text('username').notNull(),
    reason: text('reason').notNull().default(''),
    status: resetStatusEnum('status').notNull().default('pending'),
    resetCodeHash: text('reset_code_hash'),
    resetExpiresAt: timestamp('reset_expires_at'),
    adminNote: text('admin_note').notNull().default(''),
    resolvedAt: timestamp('resolved_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('reset_buyer_idx').on(t.buyerId)],
);

export const siteSettings = pgTable('site_settings', {
  id: serial('id').primaryKey(),
  key: text('key').notNull().unique(),
  value: text('value').notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});
