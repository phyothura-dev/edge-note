import { eq } from "drizzle-orm";
import type { LoaderFunctionArgs } from "react-router";
import { notes } from "../drizzle/schema";
import { getDB } from "../services/db.server";
import {
    getSession,
    getShareAccessSession,
    hasShareAccess,
} from "../services/session.server";

export async function loader({ request, params, context }: LoaderFunctionArgs) {
    const db = getDB(context.cloudflare.env);
    const slug = params.slug;

    if (!slug) {
        throw new Response("Not Found", { status: 404 });
    }

    const result = await db
        .select({
            content: notes.content,
            isPublic: notes.isPublic,
            sharePasswordHash: notes.sharePasswordHash,
        })
        .from(notes)
        .where(eq(notes.slug, slug))
        .limit(1);

    const note = result[0];

    if (!note) {
        throw new Response("Not Found", { status: 404 });
    }

    const session = await getSession(request, context.cloudflare.env);

    if (session.isLoggedIn || note.isPublic) {
        return new Response(note.content, {
            headers: {
                "Content-Type": "text/markdown; charset=utf-8",
                "X-Content-Type-Options": "nosniff",
            },
        });
    }

    if (!note.sharePasswordHash) {
        throw new Response("Not Found", { status: 404 });
    }

    const shareSession = await getShareAccessSession(request, context.cloudflare.env);
    if (!hasShareAccess(shareSession, slug, note.sharePasswordHash)) {
        return new Response("Unauthorized", {
            status: 401,
            headers: {
                "Content-Type": "text/plain; charset=utf-8",
                "Cache-Control": "private, no-store",
            },
        });
    }

    return new Response(note.content, {
        headers: {
            "Content-Type": "text/markdown; charset=utf-8",
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "private, no-store",
        },
    });
}
