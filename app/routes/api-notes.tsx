import { sql } from "drizzle-orm";
import { notes } from "../drizzle/schema";
import { getDB } from "../services/db.server";
import { requireAuth } from "../services/session.server";
import { getNotesList } from "../services/notes.server";
import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";

export async function loader({ request, context }: LoaderFunctionArgs) {
    await requireAuth(request, context.cloudflare.env);
    const db = getDB(context.cloudflare.env);
    const url = new URL(request.url);

    const q = url.searchParams.get("q");
    const privacy = url.searchParams.get("privacy");
    const category = url.searchParams.get("category");
    const page = parseInt(url.searchParams.get("page") || "1", 10);
    const limit = 20;
    const offset = url.searchParams.has("page")
        ? Math.max(0, (isNaN(page) ? 1 : page - 1) * limit)
        : parseInt(url.searchParams.get("offset") || "0", 10);

    const notesResult = await getNotesList(db, { q, privacy, category, offset, limit });

    return {
        notes: notesResult.notes,
        hasMore: notesResult.hasMore,
        nextOffset: notesResult.nextOffset
    };
}

export async function action({ request, context }: ActionFunctionArgs) {
    await requireAuth(request, context.cloudflare.env);
    const db = getDB(context.cloudflare.env);
    const formData = await request.formData();
    const intent = formData.get("intent");

    if (intent === "export_batch") {
        const ids = formData.getAll("id")
            .map((id) => parseInt(String(id), 10))
            .filter((id) => !isNaN(id));

        if (ids.length === 0) {
            return Response.json({ notes: [] });
        }

        const rows = await db
            .select({
                id: notes.id,
                title: notes.title,
                slug: notes.slug,
                content: notes.content,
            })
            .from(notes)
            .where(sql`id IN (SELECT value FROM json_each(${JSON.stringify(ids)}))`);

        return Response.json({ notes: rows });
    }

    return Response.json({ error: "Invalid intent" }, { status: 400 });
}
