import { sql } from "drizzle-orm";
import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const categories = sqliteTable("categories", {
    id: integer("id").primaryKey({ autoIncrement: true }),
    name: text("name").notNull().unique(),
    color: text("color").default("#005f02"),
    createdAt: integer("created_at", { mode: "timestamp" }).default(
        sql`(strftime('%s', 'now'))`
    ),
});

export const notes = sqliteTable("notes", {
    id: integer("id").primaryKey({ autoIncrement: true }),
    title: text("title"),
    content: text("content").notNull(),
    isPublic: integer("is_public", { mode: "boolean" }).default(false),
    isPinned: integer("is_pinned", { mode: "boolean" }).default(false),
    slug: text("slug").unique(),
    categoryId: integer("category_id").references(() => categories.id, {
        onDelete: "set null",
    }),
    createdAt: integer("created_at", { mode: "timestamp" }).default(
        sql`(strftime('%s', 'now'))`
    ),
    updatedAt: integer("updated_at", { mode: "timestamp" }).default(
        sql`(strftime('%s', 'now'))`
    ),
    deletedAt: integer("deleted_at", { mode: "timestamp" }),
}, (table) => [
    index("created_at_idx").on(table.createdAt),
    index("updated_at_idx").on(table.updatedAt),
    index("category_id_idx").on(table.categoryId),
    index("deleted_at_idx").on(table.deletedAt),
]);