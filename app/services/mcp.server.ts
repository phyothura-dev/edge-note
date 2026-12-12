import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { CfWorkerJsonSchemaValidator } from "@modelcontextprotocol/sdk/validation/cfworker";
import { and, eq, ne } from "drizzle-orm";
import { z } from "zod";
import { APP_CONFIG } from "../config";
import { categories, notes } from "../drizzle/schema";
import { safeCompare } from "../lib/crypto.server";
import { getCategoriesList } from "./categories.server";
import { getDB } from "./db.server";
import { getNotesList } from "./notes.server";

function textResult(data: unknown, isError = false) {
    return {
        content: [
            {
                type: "text" as const,
                text: typeof data === "string" ? data : JSON.stringify(data, null, 2),
            },
        ],
        ...(isError ? { isError: true } : {}),
    };
}

/**
 * Validates the incoming Authorization: Bearer <token> header against env.MCP_API_KEY.
 */
export function verifyMcpAuth(request: Request, env: Env): boolean {
    const expectedKey = env.MCP_API_KEY;
    if (!expectedKey) {
        return false;
    }

    const authHeader = request.headers.get("Authorization");
    if (!authHeader) {
        return false;
    }

    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    if (!match) {
        return false;
    }

    return safeCompare(match[1].trim(), expectedKey);
}

/**
 * Creates a stateless McpServer instance wired to Cloudflare D1 via Drizzle.
 */
export function createEdgeNoteMcpServer(env: Env): McpServer {
    const db = getDB(env);

    const server = new McpServer(
        {
            name: "edge-note",
            version: APP_CONFIG.version,
        },
        {
            capabilities: {
                tools: {},
            },
            instructions:
                "Edge Note is a Markdown note-taking app. Use these tools to search, read, create, update, and delete notes and categories. Notes can be private or public (public notes require a unique slug).",
            jsonSchemaValidator: new CfWorkerJsonSchemaValidator(),
        }
    );

    server.registerTool(
        "search_notes",
        {
            title: "Search Notes",
            description:
                "Search and list notes in Edge Note with optional keyword query, privacy filter, category filter, and pagination.",
            inputSchema: {
                q: z.string().optional().describe("Keyword to match against note title, content, or slug."),
                privacy: z
                    .enum(["all", "public", "private"])
                    .optional()
                    .describe("Filter by visibility: 'all', 'public', or 'private'. Defaults to 'all'."),
                category: z
                    .string()
                    .optional()
                    .describe("Filter by category ID (number as string), 'uncategorized', or 'all'."),
                sort: z
                    .enum(["created", "updated", "title"])
                    .optional()
                    .describe("Sort order: 'created', 'updated', or 'title'. Pinned notes always appear first."),
                trashed: z
                    .boolean()
                    .optional()
                    .describe("If true, list only soft-deleted notes in Trash (default false)."),
                limit: z
                    .number()
                    .int()
                    .min(1)
                    .max(50)
                    .optional()
                    .describe("Maximum number of notes to return (1-50, default 20)."),
                offset: z
                    .number()
                    .int()
                    .min(0)
                    .optional()
                    .describe("Pagination offset (default 0)."),
            },
            annotations: {
                readOnlyHint: true,
                idempotentHint: true,
            },
        },
        async ({ q, privacy, category, sort, trashed, limit, offset }) => {
            const result = await getNotesList(db, {
                q: q ?? null,
                privacy: privacy ?? "all",
                category: category ?? "all",
                sort: sort ?? "created",
                trashed: !!trashed,
                offset: offset ?? 0,
                limit: limit ?? 20,
            });
            return textResult(result);
        }
    );

    server.registerTool(
        "get_note",
        {
            title: "Get Note",
            description: "Retrieve the full Markdown content and metadata of a single note by its numeric ID or slug.",
            inputSchema: {
                id: z.number().int().positive().optional().describe("Numeric ID of the note."),
                slug: z.string().min(1).optional().describe("Unique slug of the note."),
            },
            annotations: {
                readOnlyHint: true,
                idempotentHint: true,
            },
        },
        async ({ id, slug }) => {
            if (id === undefined && !slug) {
                return textResult("Either 'id' or 'slug' must be provided.", true);
            }

            const condition = id !== undefined ? eq(notes.id, id) : eq(notes.slug, slug!);
            const result = await db
                .select({
                    id: notes.id,
                    title: notes.title,
                    content: notes.content,
                    isPublic: notes.isPublic,
                    isPinned: notes.isPinned,
                    slug: notes.slug,
                    categoryId: notes.categoryId,
                    categoryName: categories.name,
                    categoryColor: categories.color,
                    createdAt: notes.createdAt,
                    updatedAt: notes.updatedAt,
                    deletedAt: notes.deletedAt,
                })
                .from(notes)
                .leftJoin(categories, eq(notes.categoryId, categories.id))
                .where(condition)
                .limit(1);

            const note = result[0];
            if (!note) {
                return textResult("Note not found.", true);
            }

            return textResult({
                ...note,
                isPublic: !!note.isPublic,
                isPinned: !!note.isPinned,
                createdAt: note.createdAt ? new Date(note.createdAt).toISOString() : null,
                updatedAt: note.updatedAt ? new Date(note.updatedAt).toISOString() : null,
                deletedAt: note.deletedAt ? new Date(note.deletedAt).toISOString() : null,
            });
        }
    );

    server.registerTool(
        "create_note",
        {
            title: "Create Note",
            description: "Create a new Markdown note in Edge Note.",
            inputSchema: {
                title: z.string().optional().describe("Title of the note."),
                content: z.string().min(1).describe("Markdown content of the note (required)."),
                isPublic: z.boolean().optional().describe("Whether the note is publicly shareable (default false)."),
                slug: z
                    .string()
                    .optional()
                    .describe("Unique URL slug. Required if isPublic is true."),
                categoryId: z
                    .number()
                    .int()
                    .positive()
                    .nullable()
                    .optional()
                    .describe("Optional category ID to assign to this note."),
            },
        },
        async ({ title, content, isPublic = false, slug, categoryId }) => {
            const trimmedSlug = slug?.trim() || "";
            if (isPublic && !trimmedSlug) {
                return textResult("A unique 'slug' is required when 'isPublic' is true.", true);
            }

            if (trimmedSlug) {
                const existing = await db
                    .select({ id: notes.id })
                    .from(notes)
                    .where(eq(notes.slug, trimmedSlug))
                    .limit(1);
                if (existing.length > 0) {
                    return textResult(`Slug '${trimmedSlug}' already exists.`, true);
                }
            }

            if (categoryId !== undefined && categoryId !== null) {
                const cat = await db
                    .select({ id: categories.id })
                    .from(categories)
                    .where(eq(categories.id, categoryId))
                    .limit(1);
                if (cat.length === 0) {
                    return textResult(`Category ID ${categoryId} does not exist.`, true);
                }
            }

            const result = await db
                .insert(notes)
                .values({
                    title: title ?? "",
                    content,
                    isPublic,
                    slug: trimmedSlug || null,
                    categoryId: categoryId ?? null,
                })
                .returning({
                    id: notes.id,
                    title: notes.title,
                    slug: notes.slug,
                    isPublic: notes.isPublic,
                    categoryId: notes.categoryId,
                });

            const created = result[0];
            return textResult({
                success: true,
                note: {
                    ...created,
                    isPublic: !!created.isPublic,
                    publicPath: created.isPublic && created.slug ? `/s/${created.slug}` : null,
                },
            });
        }
    );

    server.registerTool(
        "update_note",
        {
            title: "Update Note",
            description: "Update an existing note's title, Markdown content, visibility, slug, or category.",
            inputSchema: {
                id: z.number().int().positive().describe("Numeric ID of the note to update."),
                title: z.string().optional().describe("New title."),
                content: z.string().min(1).optional().describe("New Markdown content."),
                isPublic: z.boolean().optional().describe("New visibility state."),
                isPinned: z.boolean().optional().describe("Pin or unpin the note."),
                slug: z.string().nullable().optional().describe("New unique slug (or null to clear)."),
                categoryId: z
                    .number()
                    .int()
                    .positive()
                    .nullable()
                    .optional()
                    .describe("New category ID (or null to uncategorize)."),
            },
            annotations: {
                idempotentHint: true,
            },
        },
        async ({ id, title, content, isPublic, isPinned, slug, categoryId }) => {
            const existingResult = await db
                .select()
                .from(notes)
                .where(eq(notes.id, id))
                .limit(1);
            const existing = existingResult[0];

            if (!existing) {
                return textResult(`Note ID ${id} not found.`, true);
            }

            const nextTitle = title !== undefined ? title : (existing.title ?? "");
            const nextContent = content !== undefined ? content : existing.content;
            const nextIsPublic = isPublic !== undefined ? isPublic : !!existing.isPublic;
            const nextIsPinned = isPinned !== undefined ? isPinned : !!existing.isPinned;
            const nextSlug =
                slug !== undefined
                    ? (slug?.trim() || null)
                    : existing.slug;
            const nextCategoryId =
                categoryId !== undefined ? categoryId : existing.categoryId;

            if (nextIsPublic && !nextSlug) {
                return textResult("A unique 'slug' is required when 'isPublic' is true.", true);
            }

            if (nextSlug) {
                const duplicate = await db
                    .select({ id: notes.id })
                    .from(notes)
                    .where(and(eq(notes.slug, nextSlug), ne(notes.id, id)))
                    .limit(1);
                if (duplicate.length > 0) {
                    return textResult(`Slug '${nextSlug}' already exists.`, true);
                }
            }

            if (nextCategoryId !== undefined && nextCategoryId !== null) {
                const cat = await db
                    .select({ id: categories.id })
                    .from(categories)
                    .where(eq(categories.id, nextCategoryId))
                    .limit(1);
                if (cat.length === 0) {
                    return textResult(`Category ID ${nextCategoryId} does not exist.`, true);
                }
            }

            await db
                .update(notes)
                .set({
                    title: nextTitle,
                    content: nextContent,
                    isPublic: nextIsPublic,
                    isPinned: nextIsPinned,
                    slug: nextSlug,
                    categoryId: nextCategoryId,
                    updatedAt: new Date(),
                })
                .where(eq(notes.id, id));

            return textResult({
                success: true,
                note: {
                    id,
                    title: nextTitle,
                    isPublic: nextIsPublic,
                    isPinned: nextIsPinned,
                    slug: nextSlug,
                    categoryId: nextCategoryId,
                    publicPath: nextIsPublic && nextSlug ? `/s/${nextSlug}` : null,
                },
            });
        }
    );

    server.registerTool(
        "delete_note",
        {
            title: "Delete Note",
            description: "Move a note to Trash (soft delete by default) or permanently delete it by numeric ID.",
            inputSchema: {
                id: z.number().int().positive().describe("Numeric ID of the note to delete."),
                permanent: z
                    .boolean()
                    .optional()
                    .describe("If true, permanently delete instead of moving to Trash (default false)."),
            },
            annotations: {
                destructiveHint: true,
            },
        },
        async ({ id, permanent = false }) => {
            const existingResult = await db
                .select({ id: notes.id, title: notes.title, deletedAt: notes.deletedAt })
                .from(notes)
                .where(eq(notes.id, id))
                .limit(1);
            const existing = existingResult[0];

            if (!existing) {
                return textResult(`Note ID ${id} not found.`, true);
            }

            if (permanent) {
                await db.delete(notes).where(eq(notes.id, id));
                return textResult({
                    success: true,
                    permanentlyDeleted: true,
                    deletedId: id,
                    title: existing.title || "Untitled",
                });
            }

            await db
                .update(notes)
                .set({ deletedAt: new Date(), isPinned: false })
                .where(eq(notes.id, id));

            return textResult({
                success: true,
                movedToTrash: true,
                deletedId: id,
                title: existing.title || "Untitled",
            });
        }
    );

    server.registerTool(
        "restore_note",
        {
            title: "Restore Note",
            description: "Restore a soft-deleted note from Trash by its numeric ID.",
            inputSchema: {
                id: z.number().int().positive().describe("Numeric ID of the trashed note to restore."),
            },
            annotations: {
                idempotentHint: true,
            },
        },
        async ({ id }) => {
            const existingResult = await db
                .select({ id: notes.id, title: notes.title, deletedAt: notes.deletedAt })
                .from(notes)
                .where(eq(notes.id, id))
                .limit(1);
            const existing = existingResult[0];

            if (!existing) {
                return textResult(`Note ID ${id} not found.`, true);
            }

            await db
                .update(notes)
                .set({ deletedAt: null })
                .where(eq(notes.id, id));

            return textResult({
                success: true,
                restoredId: id,
                title: existing.title || "Untitled",
            });
        }
    );

    server.registerTool(
        "list_categories",
        {
            title: "List Categories",
            description: "List all note categories in Edge Note.",
            inputSchema: {},
            annotations: {
                readOnlyHint: true,
                idempotentHint: true,
            },
        },
        async () => {
            const list = await getCategoriesList(db);
            return textResult({ categories: list });
        }
    );

    server.registerTool(
        "create_category",
        {
            title: "Create Category",
            description: "Create a new note category with a name and optional hex color.",
            inputSchema: {
                name: z.string().min(1).max(40).describe("Unique category name (1-40 chars)."),
                color: z
                    .string()
                    .regex(/^#[0-9a-fA-F]{6}$/, "Must be a 6-digit hex color like #005f02")
                    .optional()
                    .describe("Hex color code (default #005f02)."),
            },
        },
        async ({ name, color }) => {
            const trimmedName = name.trim();
            if (!trimmedName) {
                return textResult("Category name is required.", true);
            }

            try {
                const result = await db
                    .insert(categories)
                    .values({
                        name: trimmedName,
                        color: color || "#005f02",
                    })
                    .returning({
                        id: categories.id,
                        name: categories.name,
                        color: categories.color,
                    });

                return textResult({ success: true, category: result[0] });
            } catch (err: unknown) {
                const msg = err instanceof Error ? err.message : "";
                if (msg.includes("UNIQUE constraint failed")) {
                    return textResult(`Category '${trimmedName}' already exists.`, true);
                }
                return textResult("Failed to create category.", true);
            }
        }
    );

    return server;
}

/**
 * Handles an incoming HTTP request to /mcp using stateless Streamable HTTP transport.
 */
export async function handleMcpRequest(request: Request, env: Env): Promise<Response> {
    if (!env.MCP_API_KEY) {
        return Response.json(
            {
                jsonrpc: "2.0",
                error: { code: -32001, message: "MCP server is not configured (missing MCP_API_KEY)." },
                id: null,
            },
            { status: 503 }
        );
    }

    if (!verifyMcpAuth(request, env)) {
        return Response.json(
            {
                jsonrpc: "2.0",
                error: { code: -32001, message: "Unauthorized" },
                id: null,
            },
            {
                status: 401,
                headers: {
                    "WWW-Authenticate": 'Bearer realm="edge-note-mcp"',
                },
            }
        );
    }

    const server = createEdgeNoteMcpServer(env);
    const transport = new WebStandardStreamableHTTPServerTransport({
        sessionIdGenerator: undefined,
        enableJsonResponse: true,
    });

    await server.connect(transport);

    try {
        return await transport.handleRequest(request);
    } finally {
        await transport.close();
        await server.close();
    }
}
