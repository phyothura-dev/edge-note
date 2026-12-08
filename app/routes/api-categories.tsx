import { and, eq, ne } from "drizzle-orm";
import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";
import { categories, notes } from "../drizzle/schema";
import { getCategoriesList } from "../services/categories.server";
import { getDB } from "../services/db.server";
import { requireAuth } from "../services/session.server";

export async function loader({ request, context }: LoaderFunctionArgs) {
    await requireAuth(request, context.cloudflare.env);
    const db = getDB(context.cloudflare.env);
    const list = await getCategoriesList(db);
    return Response.json({ categories: list });
}

export async function action({ request, context }: ActionFunctionArgs) {
    await requireAuth(request, context.cloudflare.env);
    const db = getDB(context.cloudflare.env);
    const formData = await request.formData();
    const intent = formData.get("intent") as string;

    if (intent === "create") {
        const name = (formData.get("name") as string | null)?.trim() || "";
        const color = (formData.get("color") as string | null)?.trim() || "#005f02";

        if (!name) {
            return Response.json({ ok: false, error: "Category name is required" }, { status: 400 });
        }

        try {
            const result = await db
                .insert(categories)
                .values({ name, color })
                .returning({
                    id: categories.id,
                    name: categories.name,
                    color: categories.color,
                });
            return Response.json({ ok: true, category: result[0] });
        } catch (err: any) {
            if (err?.message?.includes("UNIQUE constraint failed")) {
                return Response.json({ ok: false, error: "Category already exists" }, { status: 409 });
            }
            return Response.json({ ok: false, error: "Failed to create category" }, { status: 500 });
        }
    }

    if (intent === "update") {
        const id = parseInt(formData.get("id") as string, 10);
        const name = (formData.get("name") as string | null)?.trim() || "";
        const color = (formData.get("color") as string | null)?.trim() || "#005f02";

        if (isNaN(id) || !name) {
            return Response.json({ ok: false, error: "Valid ID and name are required" }, { status: 400 });
        }

        const existing = await db
            .select({ id: categories.id })
            .from(categories)
            .where(and(eq(categories.name, name), ne(categories.id, id)))
            .limit(1);

        if (existing.length > 0) {
            return Response.json({ ok: false, error: "Category name already exists" }, { status: 409 });
        }

        await db
            .update(categories)
            .set({ name, color })
            .where(eq(categories.id, id));

        return Response.json({ ok: true });
    }

    if (intent === "delete") {
        const id = parseInt(formData.get("id") as string, 10);
        if (isNaN(id)) {
            return Response.json({ ok: false, error: "Invalid ID" }, { status: 400 });
        }

        // Unassign notes before deleting category for guaranteed D1/SQLite safety
        await db
            .update(notes)
            .set({ categoryId: null })
            .where(eq(notes.categoryId, id));

        await db.delete(categories).where(eq(categories.id, id));
        return Response.json({ ok: true });
    }

    return Response.json({ ok: false, error: "Invalid intent" }, { status: 400 });
}
