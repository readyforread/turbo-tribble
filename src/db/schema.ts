import {
  pgTable,
  serial,
  bigint,
  varchar,
  text,
  integer,
  boolean,
  timestamp,
  char,
  uuid,
  uniqueIndex,
  index,
} from "drizzle-orm/pg-core";

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  telegramId: bigint("telegram_id", { mode: "number" }).notNull().unique(),
  username: varchar("username", { length: 128 }),
  firstName: varchar("first_name", { length: 128 }).notNull(),
  lastName: varchar("last_name", { length: 128 }),
  languageCode: varchar("language_code", { length: 16 }).default("ru"),
  role: varchar("role", { length: 16 }).notNull().default("buyer"),
  isTelegramVerified: boolean("is_telegram_verified").notNull().default(false),
  workshopName: varchar("workshop_name", { length: 120 }),
  city: varchar("city", { length: 80 }),
  phone: varchar("phone", { length: 32 }),
  email: varchar("email", { length: 160 }),
  notifyOrders: boolean("notify_orders").notNull().default(true),
  notifyReplies: boolean("notify_replies").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).defaultNow().notNull(),
});

export const calibrators = pgTable("calibrators", {
  id: serial("id").primaryKey(),
  slug: varchar("slug", { length: 64 }).notNull().unique(),
  fullName: varchar("full_name", { length: 120 }).notNull(),
  shortName: varchar("short_name", { length: 64 }).notNull(),
  city: varchar("city", { length: 80 }).notNull(),
  sinceYear: integer("since_year").notNull(),
  bio: text("bio").notNull(),
  specialties: text("specialties").array().notNull(),
  tools: text("tools").array().notNull(),
  responseHours: integer("response_hours").notNull().default(2),
  isVerified: boolean("is_verified").notNull().default(true),
  accent: varchar("accent", { length: 16 }).notNull().default("blue"),
  contact: varchar("contact", { length: 80 }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const comments = pgTable(
  "comments",
  {
    id: serial("id").primaryKey(),
    tuneId: integer("tune_id").references(() => tunes.id, { onDelete: "cascade" }),
    calibratorId: integer("calibrator_id").references(() => calibrators.id, {
      onDelete: "cascade",
    }),
    userId: integer("user_id").references(() => users.id, { onDelete: "set null" }),
    authorName: varchar("author_name", { length: 80 }).notNull(),
    authorContact: varchar("author_contact", { length: 80 }),
    rating: integer("rating").notNull().default(5),
    body: text("body").notNull(),
    isVerifiedPurchase: boolean("is_verified_purchase").notNull().default(false),
    helpfulCount: integer("helpful_count").notNull().default(0),
    status: varchar("status", { length: 16 }).notNull().default("published"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("idx_comments_tune_id").on(table.tuneId),
    index("idx_comments_calibrator_id").on(table.calibratorId),
    index("idx_comments_created_at").on(table.createdAt),
  ]
);

export const brands = pgTable("brands", {
  id: serial("id").primaryKey(),
  name: varchar("name", { length: 100 }).notNull().unique(),
  slug: varchar("slug", { length: 100 }).notNull().unique(),
  country: varchar("country", { length: 64 }).notNull().default("Germany"),
});

export const models = pgTable(
  "models",
  {
    id: serial("id").primaryKey(),
    brandId: integer("brand_id")
      .notNull()
      .references(() => brands.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 120 }).notNull(),
    generation: varchar("generation", { length: 140 }).notNull(),
    engineCode: varchar("engine_code", { length: 64 }),
    fuelType: varchar("fuel_type", { length: 32 }).notNull().default("diesel"),
    powerStockHp: integer("power_stock_hp"),
    torqueStockNm: integer("torque_stock_nm"),
  },
  (table) => [
    uniqueIndex("uq_models_brand_name_gen").on(
      table.brandId,
      table.name,
      table.generation
    ),
    index("idx_models_brand_id").on(table.brandId),
  ]
);

export const ecus = pgTable("ecus", {
  id: serial("id").primaryKey(),
  vendor: varchar("vendor", { length: 64 }).notNull(),
  name: varchar("name", { length: 120 }).notNull().unique(),
  family: varchar("family", { length: 64 }).notNull().default("TriCore"),
  readMethods: text("read_methods").notNull().default("PCMflash, BitBox, KTAG"),
});

export const stocks = pgTable(
  "stocks",
  {
    id: serial("id").primaryKey(),
    modelId: integer("model_id")
      .notNull()
      .references(() => models.id, { onDelete: "cascade" }),
    ecuId: integer("ecu_id")
      .notNull()
      .references(() => ecus.id, { onDelete: "restrict" }),
    swRaw: varchar("sw_raw", { length: 128 }).notNull(),
    swNorm: varchar("sw_norm", { length: 128 }).notNull(),
    hwRaw: varchar("hw_raw", { length: 128 }).notNull(),
    hwNorm: varchar("hw_norm", { length: 128 }).notNull(),
    calId: varchar("cal_id", { length: 128 }),
    stockSha256: char("stock_sha256", { length: 64 }).notNull().unique(),
    fileSizeBytes: bigint("file_size_bytes", { mode: "number" }).notNull(),
    displaySizeBytes: bigint("display_size_bytes", { mode: "number" }).notNull(),
    fileName: varchar("file_name", { length: 255 }).notNull(),
    filePath: varchar("file_path", { length: 512 }).notNull(),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("idx_stocks_model_id").on(table.modelId),
    index("idx_stocks_ecu_id").on(table.ecuId),
    index("idx_stocks_sw_norm_btree").on(table.swNorm),
    index("idx_stocks_hw_norm_btree").on(table.hwNorm),
  ]
);

export const tunes = pgTable(
  "tunes",
  {
    id: serial("id").primaryKey(),
    stockId: integer("stock_id")
      .notNull()
      .references(() => stocks.id, { onDelete: "cascade" }),
    title: varchar("title", { length: 200 }).notNull(),
    tags: text("tags").array().notNull(),
    isCsCalculated: boolean("is_cs_calculated").notNull().default(true),
    powerAfterHp: integer("power_after_hp"),
    torqueAfterNm: integer("torque_after_nm"),
    priceRub: integer("price_rub").notNull(),
    fileName: varchar("file_name", { length: 255 }).notNull(),
    filePath: varchar("file_path", { length: 512 }).notNull(),
    tuneSha256: char("tune_sha256", { length: 64 }).notNull().unique(),
    fileSizeBytes: bigint("file_size_bytes", { mode: "number" }).notNull(),
    displaySizeBytes: bigint("display_size_bytes", { mode: "number" }).notNull(),
    authorName: varchar("author_name", { length: 64 }).notNull(),
    calibratorId: integer("calibrator_id").references(() => calibrators.id, {
      onDelete: "set null",
    }),
    description: text("description"),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("idx_tunes_stock_id").on(table.stockId),
    index("idx_tunes_active_price").on(table.isActive, table.priceRub),
    index("idx_tunes_calibrator_id").on(table.calibratorId),
  ]
);

export const orders = pgTable(
  "orders",
  {
    id: serial("id").primaryKey(),
    invId: integer("inv_id").notNull().unique(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tuneId: integer("tune_id")
      .notNull()
      .references(() => tunes.id, { onDelete: "restrict" }),
    amountRub: integer("amount_rub").notNull(),
    basePriceRub: integer("base_price_rub"),
    discountPct: integer("discount_pct").notNull().default(0),
    clientNote: text("client_note"),
    status: varchar("status", { length: 24 }).notNull().default("pending"),
    paymentProvider: varchar("payment_provider", { length: 32 })
      .notNull()
      .default("robokassa"),
    paymentUrl: text("payment_url"),
    robokassaSignature: varchar("robokassa_signature", { length: 128 }),
    botNotifiedAt: timestamp("bot_notified_at", { withTimezone: true }),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("idx_orders_user_id").on(table.userId),
    index("idx_orders_status").on(table.status),
  ]
);

export const downloadTokens = pgTable(
  "download_tokens",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    token: varchar("token", { length: 128 }).notNull().unique(),
    orderId: integer("order_id")
      .notNull()
      .unique()
      .references(() => orders.id, { onDelete: "cascade" }),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    maxDownloads: integer("max_downloads").notNull().default(2),
    downloadsCount: integer("downloads_count").notNull().default(0),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    lastDownloadedAt: timestamp("last_downloaded_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("idx_download_tokens_user_id").on(table.userId),
    index("idx_download_tokens_expires_at").on(table.expiresAt),
  ]
);

export const downloadLogs = pgTable(
  "download_logs",
  {
    id: serial("id").primaryKey(),
    tokenId: uuid("token_id")
      .notNull()
      .references(() => downloadTokens.id, { onDelete: "cascade" }),
    attemptNumber: integer("attempt_number").notNull(),
    statusCode: integer("status_code").notNull(),
    ipAddress: varchar("ip_address", { length: 64 }),
    deliveryMode: varchar("delivery_mode", { length: 32 }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("idx_download_logs_token_id").on(table.tokenId)]
);

export const customRequests = pgTable(
  "custom_requests",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    swQuery: varchar("sw_query", { length: 128 }),
    hwQuery: varchar("hw_query", { length: 128 }),
    vehicleInfo: varchar("vehicle_info", { length: 255 }),
    requestedOptions: text("requested_options").array().notNull(),
    comment: text("comment"),
    fileName: varchar("file_name", { length: 255 }),
    filePath: varchar("file_path", { length: 512 }),
    fileSizeBytes: bigint("file_size_bytes", { mode: "number" }),
    fileSha256: char("file_sha256", { length: 64 }),
    detectedIds: text("detected_ids").array(),
    contactInfo: varchar("contact_info", { length: 128 }),
    status: varchar("status", { length: 24 }).notNull().default("new"),
    forwardedToTelegram: boolean("forwarded_to_telegram").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("idx_custom_requests_user_id").on(table.userId),
    index("idx_custom_requests_status").on(table.status),
  ]
);

export const botMessages = pgTable(
  "bot_messages",
  {
    id: serial("id").primaryKey(),
    recipientType: varchar("recipient_type", { length: 16 }).notNull(),
    userId: integer("user_id").references(() => users.id, { onDelete: "set null" }),
    orderId: integer("order_id").references(() => orders.id, { onDelete: "set null" }),
    requestId: integer("request_id").references(() => customRequests.id, {
      onDelete: "set null",
    }),
    title: varchar("title", { length: 200 }).notNull(),
    body: text("body").notNull(),
    actionUrl: text("action_url"),
    actionLabel: varchar("action_label", { length: 120 }),
    deliveryStatus: varchar("delivery_status", { length: 24 })
      .notNull()
      .default("simulated"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("idx_bot_messages_user_id").on(table.userId)]
);
