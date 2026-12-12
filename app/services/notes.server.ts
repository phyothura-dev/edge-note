import { and, count, desc, eq, isNull, like, or, sql } from "drizzle-orm";
import { categories, notes } from "../drizzle/schema";
import { formatMarkdownExcerpt } from "../lib/markdown";
import type { AppDB } from "./db.server";

export async function getNotesList(
  db: AppDB,
  {
    q,
    privacy,
    category,
    offset = 0,
    limit = 20,
  }: {
    q?: string | null;
    privacy?: string | null;
    category?: string | null;
    offset?: number;
    limit?: number;
  }
) {
  let query = db
    .select({
      id: notes.id,
      title: notes.title,
      createdAt: notes.createdAt,
      slug: notes.slug,
      isPublic: notes.isPublic,
      categoryId: notes.categoryId,
      categoryName: categories.name,
      categoryColor: categories.color,
      excerpt: sql<string>`SUBSTR(${notes.content}, 1, 500)`,
    })
    .from(notes)
    .leftJoin(categories, eq(notes.categoryId, categories.id))
    .$dynamic();

  let countQuery = db.select({ value: count() }).from(notes).$dynamic();

  const conditions = [];

  if (q) {
    conditions.push(
      or(
        like(notes.title, `%${q}%`),
        like(notes.content, `%${q}%`),
        like(notes.slug, `%${q}%`)
      )
    );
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

  if (conditions.length > 0) {
    const combined =
      conditions.length > 1 ? and(...conditions) : conditions[0];
    query = query.where(combined!);
    countQuery = countQuery.where(combined!);
  }

  const [resultNotes, totalCountResult] = await Promise.all([
    query.orderBy(desc(notes.createdAt)).limit(limit).offset(offset),
    countQuery,
  ]);

  const totalNotes = totalCountResult[0]?.value || 0;
  const hasMore = offset + resultNotes.length < totalNotes;

  const formattedNotes = resultNotes.map((n: any) => ({
    id: n.id,
    title: n.title || "Untitled",
    excerpt: formatMarkdownExcerpt(n.excerpt || "", 200),
    date: n.createdAt
      ? new Date(n.createdAt).toISOString()
      : new Date().toISOString(),
    slug: n.slug,
    isPublic: !!n.isPublic,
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
