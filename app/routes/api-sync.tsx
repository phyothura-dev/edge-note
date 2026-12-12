import { and, eq, ne } from "drizzle-orm";
import type { ActionFunctionArgs } from "react-router";
import { notes } from "../drizzle/schema";
import { getDB } from "../services/db.server";
import { requireAuth } from "../services/session.server";

interface SyncRequestBody {
    type: "create" | "update" | "delete";
    noteId: string;
    payload?: {
        title?: string;
        slug?: string;
        content?: string;
        isPublic?: boolean;
        categoryId?: number | null;
    };
}

export async function action({ request, context }: ActionFunctionArgs) {
    await requireAuth(request, context.cloudflare.env);
    const db = getDB(context.cloudflare.env);

    let body: SyncRequestBody;
    try {
        body = (await request.json()) as SyncRequestBody;
    } catch {
        return Response.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
    }

    if (body.type === "create") {
        const title = body.payload?.title ?? "";
        const slug = body.payload?.slug?.trim() || "";
        const content = body.payload?.content ?? "";
        const isPublic = !!body.payload?.isPublic;
        const categoryId = body.payload?.categoryId ?? null;

        if (!content) {
            return Response.json({ ok: false, error: "Content is required" }, { status: 400 });
        }

        // If public slug collides during offline sync, fall back to private without slug rather than dropping data
        let finalSlug: string | null = slug || null;
        let finalIsPublic = isPublic;

        if (finalSlug) {
            const existing = await db
                .select({ id: notes.id })
                .from(notes)
                .where(eq(notes.slug, finalSlug))
                .limit(1);
            if (existing.length > 0) {
                finalSlug = null;
                finalIsPublic = false;
            }
        }

        const result = await db
            .insert(notes)
            .values({
                title,
                slug: finalSlug,
                content,
                isPublic: finalIsPublic,
                categoryId,
            })
            .returning({ id: notes.id });

        return Response.json({ ok: true, id: result[0].id.toString() });
    }

    if (body.type === "update") {
        const noteId = parseInt(body.noteId, 10);
        if (isNaN(noteId)) {
            return Response.json({ ok: false, error: "Invalid ID" }, { status: 400 });
        }

        const title = body.payload?.title ?? "";
        const slug = body.payload?.slug?.trim() || "";
        const content = body.payload?.content ?? "";
        const isPublic = !!body.payload?.isPublic;
        const categoryId = body.payload?.categoryId ?? null;

        if (!content) {
            return Response.json({ ok: false, error: "Content is required" }, { status: 400 });
        }

        let finalSlug: string | null = slug || null;
        let finalIsPublic = isPublic;

        if (finalSlug) {
            const existing = await db
                .select({ id: notes.id })
                .from(notes)
                .where(and(eq(notes.slug, finalSlug), ne(notes.id, noteId)))
                .limit(1);
            if (existing.length > 0) {
                finalSlug = null;
                finalIsPublic = false;
            }
        }

        await db
            .update(notes)
            .set({
                title,
                slug: finalSlug,
                content,
                isPublic: finalIsPublic,
                categoryId,
                updatedAt: new Date(),
            })
            .where(eq(notes.id, noteId));

        return Response.json({ ok: true, id: noteId.toString() });
    }

    if (body.type === "delete") {
        const noteId = parseInt(body.noteId, 10);
        if (isNaN(noteId)) {
            return Response.json({ ok: true });
        }
        await db
            .update(notes)
            .set({ deletedAt: new Date(), isPinned: false })
            .where(eq(notes.id, noteId));
        return Response.json({ ok: true });
    }

    return Response.json({ ok: false, error: "Unknown sync type" }, { status: 400 });
}
