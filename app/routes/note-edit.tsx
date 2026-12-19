import { eq, ne, and } from "drizzle-orm";
import { useEffect } from "react";
import { redirect, useActionData, useNavigation } from "react-router";
import { NoteEditorLayout } from "../components/NoteEditorLayout";
import { useOffline } from "../components/OfflineProvider";
import { notes } from "../drizzle/schema";
import { getCategoriesList } from "../services/categories.server";
import { getDB } from "../services/db.server";
import { requireAuth } from "../services/session.server";
import type { Route } from "./+types/note-edit";
import { APP_CONFIG } from "~/config";
import { cacheCategoriesList, cacheFullNote, getCachedCategoriesList, getOfflineNote, isOfflineFallbackError, saveOfflineUpdate } from "~/lib/offline-db";
import { hashSharePassword } from "~/lib/crypto.server";

export function meta({ data }: Route.MetaArgs) {
    if (!data || !data.note) {
        return [{ title: `Note Not Found - ${APP_CONFIG.name}` }];
    }
    return [
        { title: `Editing: ${data.note.title} - ${APP_CONFIG.name}` },
        { name: "description", content: `Editing note: ${data.note.title}` },
    ];
}

export async function loader({ request, params, context }: Route.LoaderArgs) {
    await requireAuth(request, context.cloudflare.env);
    const db = getDB(context.cloudflare.env);
    const noteId = parseInt(params.id, 10);

    if (isNaN(noteId)) {
        throw new Response("Not Found", { status: 404 });
    }

    const [result, categories] = await Promise.all([
        db.select().from(notes).where(eq(notes.id, noteId)),
        getCategoriesList(db),
    ]);
    const note = result[0];

    if (!note) {
        throw new Response("Not Found", { status: 404 });
    }

    return {
        note: {
            id: note.id,
            title: note.title,
            content: note.content,
            isPublic: note.isPublic,
            slug: note.slug,
            categoryId: note.categoryId,
            createdAt: note.createdAt,
            updatedAt: note.updatedAt,
            hasSharePassword: !!note.sharePasswordHash,
        },
        categories,
    };
}

export async function clientLoader({
    params,
    serverLoader,
}: Route.ClientLoaderArgs) {
    const loadFromOffline = async () => {
        const cached = await getOfflineNote(params.id);
        if (!cached || cached.content === undefined) {
            throw new Response("Not Found", { status: 404 });
        }
        return {
            note: {
                id: cached.id as unknown as number,
                title: cached.title,
                content: cached.content,
                isPublic: cached.isPublic,
                slug: cached.slug,
                categoryId: cached.categoryId ?? null,
                createdAt: cached.createdAt ? new Date(cached.createdAt) : null,
                updatedAt: cached.updatedAt ? new Date(cached.updatedAt) : null,
                hasSharePassword: false,
            },
            categories: getCachedCategoriesList(),
        };
    };

    if (params.id.startsWith("local-") || (typeof navigator !== "undefined" && !navigator.onLine)) {
        return loadFromOffline();
    }

    try {
        const result = await serverLoader();
        await cacheFullNote(result.note);
        cacheCategoriesList(result.categories);
        return result;
    } catch (err) {
        if (!isOfflineFallbackError(err)) throw err;
        return loadFromOffline();
    }
}

export async function action({ request, params, context }: Route.ActionArgs) {
    await requireAuth(request, context.cloudflare.env);
    const noteId = parseInt(params.id, 10);

    if (isNaN(noteId)) {
        return { error: "Invalid ID" };
    }

    const formData = await request.formData();

    const title = formData.get("title") as string;
    const slug = (formData.get("slug") as string | null)?.trim() || "";
    const content = formData.get("content") as string;
    const isPublic = formData.get("isPublic") === "true";
    const sharePassword = ((formData.get("sharePassword") as string | null) || "").trim();
    const removeSharePassword = formData.get("removeSharePassword") === "true";
    const rawCategoryId = formData.get("categoryId") as string | null;
    const parsedCatId = rawCategoryId ? parseInt(rawCategoryId, 10) : NaN;
    const categoryId = !isNaN(parsedCatId) ? parsedCatId : null;

    if (!content) {
        return { errors: { content: "Content is required" } };
    }

    const db = getDB(context.cloudflare.env);

    const currentRows = await db
        .select({ sharePasswordHash: notes.sharePasswordHash })
        .from(notes)
        .where(eq(notes.id, noteId))
        .limit(1);
    const existingPasswordHash = currentRows[0]?.sharePasswordHash ?? null;

    let nextSharePasswordHash: string | null = existingPasswordHash;
    if (isPublic) {
        nextSharePasswordHash = null;
    } else if (sharePassword) {
        nextSharePasswordHash = await hashSharePassword(sharePassword);
    } else if (removeSharePassword) {
        nextSharePasswordHash = null;
    }

    if (isPublic && !slug) {
        return { errors: { slug: "Slug is required for public notes" } };
    }

    if (!isPublic && nextSharePasswordHash && !slug) {
        return { errors: { slug: "Slug is required for password-protected share links" } };
    }

    if (slug) {
        const existing = await db.select().from(notes)
            .where(and(eq(notes.slug, slug), ne(notes.id, noteId)))
            .limit(1);

        if (existing.length > 0) {
            return { errors: { slug: "Slug already exists" } };
        }
    }

    try {
        await db.update(notes)
            .set({
                title,
                slug: slug || null,
                content,
                isPublic,
                sharePasswordHash: nextSharePasswordHash,
                categoryId,
                updatedAt: new Date()
            })
            .where(eq(notes.id, noteId));
    } catch (error: any) {
        if (error.message.includes("UNIQUE constraint failed: notes.slug")) {
            return { errors: { slug: "Slug already exists" } };
        }
        return { errors: { global: "Failed to update note" } };
    }

    return redirect(`/${noteId}`);
}

export async function clientAction({
    params,
    request,
    serverAction,
}: Route.ClientActionArgs) {
    const cloned = request.clone();

    const saveOffline = async () => {
        const formData = await cloned.formData();
        const title = (formData.get("title") as string) || "";
        const slug = (formData.get("slug") as string | null)?.trim() || "";
        const content = (formData.get("content") as string) || "";
        const isPublic = formData.get("isPublic") === "true";
        const sharePassword = ((formData.get("sharePassword") as string | null) || "").trim();
        const removeSharePassword = formData.get("removeSharePassword") === "true";
        const rawCategoryId = formData.get("categoryId") as string | null;
        const parsedCatId = rawCategoryId ? parseInt(rawCategoryId, 10) : NaN;
        const categoryId = !isNaN(parsedCatId) ? parsedCatId : null;

        if (!isPublic && (sharePassword || removeSharePassword)) {
            return { errors: { sharePassword: "Share password can only be changed while online." } };
        }
        if (!content) {
            return { errors: { content: "Content is required" } };
        }
        if (isPublic && !slug) {
            return { errors: { slug: "Slug is required for public notes" } };
        }

        await saveOfflineUpdate(params.id, { title, slug, content, isPublic, categoryId });
        return redirect(`/${params.id}`);
    };

    if (params.id.startsWith("local-") || (typeof navigator !== "undefined" && !navigator.onLine)) {
        return saveOffline();
    }

    try {
        return await serverAction();
    } catch (err) {
        if (!isOfflineFallbackError(err)) throw err;
        return saveOffline();
    }
}

export default function EditNote({ loaderData }: Route.ComponentProps) {
    const { note, categories } = loaderData;
    const navigation = useNavigation();
    const actionData = useActionData<typeof action>();
    const isSubmitting = navigation.state === "submitting";
    const { refreshPendingCount } = useOffline();

    useEffect(() => {
        if (!String(note.id).startsWith("local-")) {
            void cacheFullNote(note);
        }
        cacheCategoriesList(categories);
        void refreshPendingCount();
    }, [note, categories, refreshPendingCount]);

    return (
        <NoteEditorLayout
            key={note.id}
            title="Edit Note"
            backLink={`/${note.id}`}
            formId="edit-note-form"
            draftKey={`edit-${note.id}`}
            isSubmitting={isSubmitting}
            initialTitle={note.title ?? undefined}
            initialSlug={note.slug || ""}
            initialContent={note.content}
            initialIsPublic={!!note.isPublic}
            initialCategoryId={note.categoryId ? note.categoryId.toString() : ""}
            initialHasSharePassword={!!note.hasSharePassword}
            categories={categories}
            errors={actionData?.errors}
        />
    );
}
