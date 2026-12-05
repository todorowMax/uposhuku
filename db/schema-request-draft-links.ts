import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { users } from "./schema";

export const requestDraftLinks = sqliteTable("request_draft_links", {
  id: text("id").primaryKey(),
  tokenHash: text("token_hash").notNull().unique(),
  draftJson: text("draft_json").notNull(),
  createdByUserId: text("created_by_user_id").references(() => users.id, { onDelete: "set null" }),
  createdAt: integer("created_at").notNull(),
  expiresAt: integer("expires_at").notNull(),
  revokedAt: integer("revoked_at"),
}, (table) => [index("request_draft_links_expiry_idx").on(table.expiresAt)]);
