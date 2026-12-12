import { asc } from "drizzle-orm";
import { categories } from "../drizzle/schema";
import type { AppDB } from "./db.server";

export interface CategoryItem {
    id: number;
    name: string;
    color: string;
}

export async function getCategoriesList(db: AppDB): Promise<CategoryItem[]> {
    const rows = await db
        .select({
            id: categories.id,
            name: categories.name,
            color: categories.color,
        })
        .from(categories)
        .orderBy(asc(categories.name));

    return rows.map((row: any) => ({
        id: row.id,
        name: row.name,
        color: row.color || "#005f02",
    }));
}
