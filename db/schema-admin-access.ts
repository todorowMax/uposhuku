import { integer, sqliteTable, text, index } from "drizzle-orm/sqlite-core";
import { sessions, users } from "./schema";

/** Доступ незалежний від списку адрес власників і одержувачів сповіщень. */
export const adminInvites = sqliteTable("admin_invites", {
  email: text("email").primaryKey(),
  id: text("id").notNull(),
  createdBy: text("created_by").notNull(),
  createdAt: integer("created_at").notNull(),
});

/** Шифротекст персонального фактора; pending прив'язаний до конкретної сесії. */
export const adminFactors = sqliteTable("admin_factors", {
  userId: text("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  active: text("active"),
  pending: text("pending"),
  pendingSession: text("pending_session"),
  pendingExpiresAt: integer("pending_expires_at"),
  lastCounter: integer("last_counter"),
  updatedAt: integer("updated_at").notNull(),
});

/** Підтвердження окремо для кожної серверної сесії, зникає при виході. */
export const adminVerifiedSessions = sqliteTable("admin_verified_sessions", {
  sessionId: text("session_id").primaryKey().references(() => sessions.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  verifiedAt: integer("verified_at").notNull(),
  accessVersion: text("access_version").notNull(),
  factorVersion: text("factor_version").notNull(),
}, table => [index("admin_verified_sessions_user_idx").on(table.userId)]);
