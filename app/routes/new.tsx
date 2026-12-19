import { eq } from "drizzle-orm";
import { useActionData, useNavigation } from "react-router";
import { NoteEditorLayout } from "../components/NoteEditorLayout";
import { notes } from "../drizzle/schema";
import { getCategoriesList } from "../services/categories.server";
import { getDB } from "../services/db.server";
import { requireAuth } from "../services/session.server";
import type { Route } from "./+types/new";
import { redirect } from "react-router";
import { cacheCategoriesList, getCachedCategoriesList, isOfflineFallbackError, saveOfflineCreate } from "~/lib/offline-db";
import { hashSharePassword } from "~/lib/crypto.server";

export async function loader({ request, context }: Route.LoaderArgs) {
    await requireAuth(request, context.cloudflare.env);
    const db = getDB(context.cloudflare.env);
    const categories = await getCategoriesList(db);
    return { categories };
}

export async function clientLoader({ serverLoader }: Route.ClientLoaderArgs) {
    if (typeof navigator !== "undefined" && !navigator.onLine) {
        return { categories: getCachedCategoriesList() };
    }
    try {
        const data = await serverLoader();
        cacheCategoriesList(data.categories);
        return data;
    } catch (err) {
        if (!isOfflineFallbackError(err)) throw err;
        return { categories: getCachedCategoriesList() };
    }
}

export async function action({ request, context }: Route.ActionArgs) {
    await requireAuth(request, context.cloudflare.env);
    const formData = await request.formData();

    const title = formData.get("title") as string;
    const slug = (formData.get("slug") as string | null)?.trim() || "";
    const content = formData.get("content") as string;
    const isPublic = formData.get("isPublic") === "true";
    const sharePassword = ((formData.get("sharePassword") as string | null) || "").trim();
    const rawCategoryId = formData.get("categoryId") as string | null;
    const parsedCatId = rawCategoryId ? parseInt(rawCategoryId, 10) : NaN;
    const categoryId = !isNaN(parsedCatId) ? parsedCatId : null;

    if (!content) {
        return { errors: { content: "Content is required" } };
    }

    if (isPublic && !slug) {
        return { errors: { slug: "Slug is required for public notes" } };
    }

    if (!isPublic && sharePassword && !slug) {
        return { errors: { slug: "Slug is required for password-protected share links" } };
    }

    const sharePasswordHash = !isPublic && sharePassword
        ? await hashSharePassword(sharePassword)
        : null;

    const db = getDB(context.cloudflare.env);

    if (slug) {
        const existingNote = await db.select().from(notes).where(eq(notes.slug, slug)).limit(1);
        if (existingNote.length > 0) {
            return { errors: { slug: "Slug already exists" } };
        }
    }

    try {
        const result = await db.insert(notes).values({
            title,
            slug: slug || null,
            content,
            isPublic: isPublic,
            sharePasswordHash,
            categoryId,
        }).returning({ id: notes.id });

        const newNote = result[0];

        return redirect(`/${newNote.id}`);
    } catch (error: any) {
        if (error.message.includes("UNIQUE constraint failed: notes.slug")) {
            return { errors: { slug: "Slug already exists" } };
        }
        return { errors: { global: "Failed to create note" } };
    }
}

export async function clientAction({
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
        const rawCategoryId = formData.get("categoryId") as string | null;
        const parsedCatId = rawCategoryId ? parseInt(rawCategoryId, 10) : NaN;
        const categoryId = !isNaN(parsedCatId) ? parsedCatId : null;

        if (!isPublic && sharePassword) {
            return { errors: { sharePassword: "Share password can only be set while online." } };
        }
        if (!content) {
            return { errors: { content: "Content is required" } };
        }
        if (isPublic && !slug) {
            return { errors: { slug: "Slug is required for public notes" } };
        }

        const created = await saveOfflineCreate({ title, slug, content, isPublic, categoryId });
        return redirect(`/${created.id}`);
    };

    if (typeof navigator !== "undefined" && !navigator.onLine) {
        return saveOffline();
    }

    try {
        return await serverAction();
    } catch (err) {
        if (!isOfflineFallbackError(err)) throw err;
        return saveOffline();
    }
}

export default function NewNote({ loaderData }: Route.ComponentProps) {
    const navigation = useNavigation();
    const actionData = useActionData<typeof action>();
    const isSubmitting = navigation.state === "submitting";

    return (
        <NoteEditorLayout
            title="New Note"
            backLink="/"
            formId="new-note-form"
            draftKey="new"
            isSubmitting={isSubmitting}
            categories={loaderData.categories}
            errors={actionData?.errors}
        />
    );
}
