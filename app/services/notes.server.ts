import { and, asc, count, desc, eq, isNotNull, isNull, like, lt, or, sql } from "drizzle-orm";
import { categories, notes } from "../drizzle/schema";
import { formatMarkdownExcerpt } from "../lib/markdown";
import type { AppDB } from "./db.server";

export type NoteSortOption = "created" | "updated" | "title";

function buildFtsQuery(raw: string): string {
  const tokens = raw
    .trim()
    .split(/\s+/)
    .map((t) => t.replace(/["'*^()[\]{}:]/g, "").trim())
    .filter(Boolean);

  if (tokens.length === 0) return "";
  return tokens.map((t) => `"${t}"*`).join(" ");
}

export async function getTrashCount(db: AppDB): Promise<number> {
  const res = await db
    .select({ value: count() })
    .from(notes)
    .where(isNotNull(notes.deletedAt));
  return res[0]?.value || 0;
}

const TRASH_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * Permanently deletes notes that have been in Trash for more than 30 days.
 */
export async function purgeExpiredTrash(db: AppDB): Promise<void> {
  const cutoff = new Date(Date.now() - TRASH_RETENTION_MS);
  await db
    .delete(notes)
    .where(and(isNotNull(notes.deletedAt), lt(notes.deletedAt, cutoff)));
}

export async function getNotesList(
  db: AppDB,
  {
    q,
    privacy,
    category,
    sort = "created",
    trashed = false,
    offset = 0,
    limit = 20,
  }: {
    q?: string | null;
    privacy?: string | null;
    category?: string | null;
    sort?: string | null;
    trashed?: boolean;
    offset?: number;
    limit?: number;
  }
) {
  let query = db
    .select({
      id: notes.id,
      title: notes.title,
      createdAt: notes.createdAt,
      updatedAt: notes.updatedAt,
      deletedAt: notes.deletedAt,
      slug: notes.slug,
      isPublic: notes.isPublic,
      isPinned: notes.isPinned,
      categoryId: notes.categoryId,
      categoryName: categories.name,
      categoryColor: categories.color,
      excerpt: sql<string>`SUBSTR(${notes.content}, 1, 500)`,
    })
    .from(notes)
    .leftJoin(categories, eq(notes.categoryId, categories.id))
    .$dynamic();

  let countQuery = db.select({ value: count() }).from(notes).$dynamic();

  const conditions = [
    trashed ? isNotNull(notes.deletedAt) : isNull(notes.deletedAt),
  ];

  if (q) {
    const ftsQuery = buildFtsQuery(q);
    if (ftsQuery) {
      conditions.push(
        sql`${notes.id} IN (SELECT rowid FROM notes_fts WHERE notes_fts MATCH ${ftsQuery})`
      );
    } else {
      conditions.push(
        or(
          like(notes.title, `%${q}%`),
          like(notes.content, `%${q}%`),
          like(notes.slug, `%${q}%`)
        )!
      );
    }
  }

  if (privacy === "public") {
    conditions.push(eq(notes.isPublic, true));
  } else if (privacy === "private") {
    conditions.push(eq(notes.isPublic, false));
  }

  if (category === "uncategorized") {
    conditions.push(isNull(notes.categoryId));
  } else if (category && category !== "all") {
    const parsedCatId = parseInt(category, 10);
    if (!isNaN(parsedCatId)) {
      conditions.push(eq(notes.categoryId, parsedCatId));
    }
  }

  const combined =
    conditions.length > 1 ? and(...conditions) : conditions[0];
  query = query.where(combined!);
  countQuery = countQuery.where(combined!);

  const orderByClauses = trashed
    ? [desc(notes.deletedAt)]
    : [
        desc(notes.isPinned),
        sort === "updated"
          ? desc(notes.updatedAt)
          : sort === "title"
            ? asc(sql`LOWER(COALESCE(${notes.title}, 'Untitled'))`)
            : desc(notes.createdAt),
      ];

  const [resultNotes, totalCountResult] = await Promise.all([
    query.orderBy(...orderByClauses).limit(limit).offset(offset),
    countQuery,
  ]);

  const totalNotes = totalCountResult[0]?.value || 0;
  const hasMore = offset + resultNotes.length < totalNotes;

  const formattedNotes = resultNotes.map((n) => ({
    id: n.id,
    title: n.title || "Untitled",
    excerpt: formatMarkdownExcerpt(n.excerpt || "", 200),
    date: n.createdAt
      ? new Date(n.createdAt).toISOString()
      : new Date().toISOString(),
    updatedAt: n.updatedAt
      ? new Date(n.updatedAt).toISOString()
      : new Date().toISOString(),
    deletedAt: n.deletedAt ? new Date(n.deletedAt).toISOString() : null,
    slug: n.slug,
    isPublic: !!n.isPublic,
    isPinned: !!n.isPinned,
    categoryId: n.categoryId ?? null,
    categoryName: n.categoryName ?? null,
    categoryColor: n.categoryColor ?? null,
  }));

  return {
    notes: formattedNotes,
    totalNotes,
    hasMore,
    nextOffset: offset + resultNotes.length,
  };
}
