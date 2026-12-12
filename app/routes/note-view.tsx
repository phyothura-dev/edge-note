import { eq } from "drizzle-orm";
import { ArrowLeft, Copy, Download, ExternalLink, Globe, Lock, MoreVertical, Pen, Pin, RotateCcw, Trash2, FileText } from "lucide-react";
import { useEffect, useMemo } from "react";
import { data, Link, redirect, useSubmit } from "react-router";
import { NotePublicViewer } from "../components/NotePublicViewer";
import { useOffline } from "../components/OfflineProvider";
import { ThemeToggle } from "../components/theme-toggle";
import { WidthToggle } from "../components/WidthToggle";
import { AppBar } from "../components/ui/AppBar";
import { Button } from "../components/ui/Button";
import { ButtonGroup } from "../components/ui/ButtonGroup";
import { DropdownItem, DropdownMenu } from "../components/ui/DropdownMenu";
import { useUI } from "../components/ui/UIProvider";
import { categories, notes } from "../drizzle/schema";
import { getDB } from "../services/db.server";
import { requireAuth } from "../services/session.server";
import { useContentWidth } from "../hooks/useContentWidth";
import { cn } from "../lib/utils";
import type { Route } from "./+types/note-view";
import { formatDate } from "~/lib/date";
import { APP_CONFIG } from "~/config";
import { cacheFullNote, getOfflineNote, isOfflineFallbackError, saveOfflineDelete } from "~/lib/offline-db";
import { buildMarkdownFilename, downloadTextFile } from "~/lib/markdown";

export function meta({ data }: Route.MetaArgs) {
    if (!data || !data.note) {
        return [{ title: `Note Not Found - ${APP_CONFIG.name}` }];
    }
    return [
        { title: `${data.note.title} - ${APP_CONFIG.name}` },
        { name: "description", content: `Viewing note: ${data.note.title}` },
    ];
}

export async function loader({ request, params, context }: Route.LoaderArgs) {
    await requireAuth(request, context.cloudflare.env);
    const db = getDB(context.cloudflare.env);
    const noteId = parseInt(params.id, 10);

    if (isNaN(noteId)) {
        throw new Response("Not Found", { status: 404 });
    }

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
        .where(eq(notes.id, noteId));
    const note = result[0];

    if (!note) {
        throw new Response("Not Found", { status: 404 });
    }

    return { note };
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
                isPinned: !!cached.isPinned,
                slug: cached.slug,
                categoryId: cached.categoryId ?? null,
                categoryName: cached.categoryName ?? null,
                categoryColor: cached.categoryColor ?? null,
                createdAt: cached.createdAt ? new Date(cached.createdAt) : null,
                updatedAt: cached.updatedAt ? new Date(cached.updatedAt) : null,
                deletedAt: null,
            },
        };
    };

    if (params.id.startsWith("local-") || (typeof navigator !== "undefined" && !navigator.onLine)) {
        return loadFromOffline();
    }

    try {
        const result = await serverLoader();
        await cacheFullNote(result.note);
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
        return data({ error: "Invalid ID" }, { status: 400 });
    }

    const formData = await request.formData();
    const intent = formData.get("intent");
    const db = getDB(context.cloudflare.env);

    if (intent === "toggle_pin") {
        const nextPinned = formData.get("isPinned") === "true";
        await db
            .update(notes)
            .set({ isPinned: nextPinned })
            .where(eq(notes.id, noteId));
        return { ok: true, isPinned: nextPinned };
    }

    if (intent === "restore") {
        await db
            .update(notes)
            .set({ deletedAt: null })
            .where(eq(notes.id, noteId));
        return redirect(`/${noteId}`);
    }

    if (intent === "delete_permanent") {
        await db.delete(notes).where(eq(notes.id, noteId));
        return redirect("/?deleted=1");
    }

    // Default: soft delete (move to Trash)
    await db
        .update(notes)
        .set({ deletedAt: new Date(), isPinned: false })
        .where(eq(notes.id, noteId));

    return redirect("/?trashed=1");
}

export async function clientAction({
    params,
    serverAction,
}: Route.ClientActionArgs) {
    if (params.id.startsWith("local-") || (typeof navigator !== "undefined" && !navigator.onLine)) {
        await saveOfflineDelete([params.id]);
        return redirect("/?deleted=1");
    }

    try {
        return await serverAction();
    } catch (err) {
        if (!isOfflineFallbackError(err)) throw err;
        await saveOfflineDelete([params.id]);
        return redirect("/?deleted=1");
    }
}

export default function NoteView({ loaderData }: Route.ComponentProps) {
    const { note } = loaderData;
    const submit = useSubmit();
    const { showModal, showSnackbar } = useUI();
    const { maxWidthClass } = useContentWidth("standard");
    const { refreshPendingCount } = useOffline();

    useEffect(() => {
        if (!String(note.id).startsWith("local-")) {
            void cacheFullNote(note);
        }
        void refreshPendingCount();
    }, [note, refreshPendingCount]);

    const formattedCreatedAt = useMemo(() => formatDate(note.createdAt), [note.createdAt]);
    const formattedUpdatedAt = useMemo(() => formatDate(note.updatedAt), [note.updatedAt]);

    const isTrashed = !!note.deletedAt;

    const handleTogglePin = () => {
        const formData = new FormData();
        formData.append("intent", "toggle_pin");
        formData.append("isPinned", (!note.isPinned).toString());
        submit(formData, { method: "post" });
        showSnackbar(note.isPinned ? "Unpinned note" : "Pinned note");
    };

    const handleRestore = () => {
        const formData = new FormData();
        formData.append("intent", "restore");
        submit(formData, { method: "post" });
        showSnackbar("Note restored");
    };

    const handleDelete = () => {
        showModal({
            title: isTrashed ? "Delete permanently?" : "Move note to Trash?",
            description: isTrashed
                ? "This note will be permanently deleted and cannot be recovered."
                : "You can restore this note later from Trash.",
            confirmText: isTrashed ? "Delete Permanently" : "Move to Trash",
            isDestructive: true,
            icon: <Trash2 className="w-6 h-6" />,
            onConfirm: () => {
                const formData = new FormData();
                formData.append("intent", isTrashed ? "delete_permanent" : "trash");
                submit(formData, { method: "post" });
            }
        });
    }

    const publicUrl = note.slug ? `/s/${note.slug}` : "";

    const handleCopyLink = () => {
        const fullUrl = `${window.location.origin}${publicUrl}`;
        navigator.clipboard.writeText(fullUrl);
        showSnackbar("Link copied to clipboard");
    }

    const handleOpenLink = () => {
        window.open(publicUrl, '_blank');
    }

    const handleExport = () => {
        const filename = buildMarkdownFilename(note.title, note.slug);
        downloadTextFile(filename, note.content);
        showSnackbar(`Exported ${filename}`);
    };

    return (
        <div className="min-h-screen flex flex-col">
            <AppBar
                className="bg-background/80 backdrop-blur-md px-4"
                title={
                    <span className="font-semibold text-lg">{note.title || "Untitled"}</span>
                }
                startAction={
                    <Link to="/" viewTransition tabIndex={-1}>
                        <Button variant="icon" icon={<ArrowLeft className="w-6 h-6" />} />
                    </Link>
                }
                endAction={
                    <div className="flex items-center gap-2">
                        {/* Desktop Actions */}
                        <div className="hidden md:flex items-center gap-1.5 lg:gap-2">
                            {!isTrashed && note.slug && (
                                <ButtonGroup className="mr-1 lg:mr-2">
                                    {note.isPublic && (
                                        <>
                                            <Button
                                                variant="icon"
                                                icon={<Copy className="w-4 h-4" />}
                                                title="Copy shareable link"
                                                onClick={handleCopyLink}
                                                className="px-3! lg:px-5!"
                                            />
                                            <Button
                                                variant="icon"
                                                icon={<ExternalLink className="w-4 h-4" />}
                                                title="Open shareable link"
                                                onClick={handleOpenLink}
                                                className="px-3! lg:px-5!"
                                            />
                                        </>
                                    )}
                                    <Button
                                        variant="icon"
                                        icon={<FileText className="w-4 h-4" />}
                                        title="View Raw"
                                        onClick={() => window.open(`/raw/s/${note.slug}`, '_blank')}
                                        className="px-3! lg:px-5!"
                                    />
                                </ButtonGroup>
                            )}
                            {isTrashed ? (
                                <>
                                    <Button
                                        variant="filled"
                                        icon={<RotateCcw className="w-4 h-4" />}
                                        onClick={handleRestore}
                                    >
                                        Restore
                                    </Button>
                                    <Button variant="tonal" size="md" onClick={handleDelete}>
                                        Delete Forever
                                    </Button>
                                </>
                            ) : (
                                <>
                                    <Button
                                        variant="icon"
                                        icon={<Pin className={cn("w-4 h-4", note.isPinned && "fill-current text-primary")} />}
                                        title={note.isPinned ? "Unpin note" : "Pin note"}
                                        onClick={handleTogglePin}
                                    />
                                    <Link to={`/${note.id}/edit`} viewTransition tabIndex={-1}>
                                        <Button variant="filled" icon={<Pen className="w-4 h-4" />}>Edit</Button>
                                    </Link>
                                    <Button
                                        variant="tonal"
                                        size="md"
                                        icon={<Download className="w-4 h-4" />}
                                        title="Export as Markdown (.md)"
                                        onClick={handleExport}
                                    >
                                        <span className="hidden lg:inline">Export</span>
                                    </Button>
                                    <Button
                                        variant="tonal"
                                        size="md"
                                        icon={<Trash2 className="w-4 h-4 lg:hidden" />}
                                        title="Move to Trash"
                                        onClick={handleDelete}
                                    >
                                        <span className="hidden lg:inline">Trash</span>
                                    </Button>
                                </>
                            )}
                        </div>

                        <WidthToggle defaultWidth="standard" />
                        <ThemeToggle />

                        {/* Mobile Actions */}
                        <div className="md:hidden">
                            {!isTrashed && (
                                <Link to={`/${note.id}/edit`} viewTransition>
                                    <Button variant="icon" icon={<Pen className="w-5 h-5" />} />
                                </Link>
                            )}
                            <DropdownMenu trigger={<Button variant="icon" icon={<MoreVertical className="w-5 h-5" />} />}>
                                {!isTrashed && (
                                    <DropdownItem onClick={handleTogglePin}>
                                        <Pin className={cn("w-4 h-4 mr-2", note.isPinned && "fill-current text-primary")} />
                                        {note.isPinned ? "Unpin Note" : "Pin Note"}
                                    </DropdownItem>
                                )}
                                {!isTrashed && note.slug && (
                                    <>
                                        {note.isPublic && (
                                            <>
                                                <DropdownItem onClick={handleCopyLink}>
                                                    <Copy className="w-4 h-4 mr-2" /> Copy Link
                                                </DropdownItem>
                                                <DropdownItem onClick={handleOpenLink}>
                                                    <ExternalLink className="w-4 h-4 mr-2" /> View Publicly
                                                </DropdownItem>
                                            </>
                                        )}
                                        <DropdownItem onClick={() => window.open(`/raw/s/${note.slug}`, '_blank')}>
                                            <FileText className="w-4 h-4 mr-2" /> View Raw
                                        </DropdownItem>
                                        <div className="h-px bg-outline-variant/30 my-1 mx-2" />
                                    </>
                                )}
                                {isTrashed && (
                                    <DropdownItem onClick={handleRestore}>
                                        <RotateCcw className="w-4 h-4 mr-2" /> Restore Note
                                    </DropdownItem>
                                )}
                                <DropdownItem onClick={handleExport}>
                                    <Download className="w-4 h-4 mr-2" /> Export (.md)
                                </DropdownItem>
                                <DropdownItem onClick={handleDelete}>
                                    <Trash2 className="w-4 h-4 mr-2" /> {isTrashed ? "Delete Forever" : "Move to Trash"}
                                </DropdownItem>
                            </DropdownMenu>
                        </div>
                    </div>
                }
            />

            {/* Trash Banner */}
            {isTrashed && (
                <div className={cn("w-full mx-auto px-6 md:px-8 pt-4", maxWidthClass)}>
                    <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-error-container text-on-error-container text-sm font-medium">
                        <span className="flex items-center gap-2">
                            <Trash2 className="w-4 h-4 shrink-0" />
                            This note is in Trash.
                        </span>
                        <div className="flex items-center gap-2">
                            <Button size="sm" variant="tonal" icon={<RotateCcw className="w-3.5 h-3.5" />} onClick={handleRestore}>
                                Restore
                            </Button>
                            <Button size="sm" variant="text" className="text-error" onClick={handleDelete}>
                                Delete Forever
                            </Button>
                        </div>
                    </div>
                </div>
            )}

            {/* Metadata Bar */}
            <div className={cn(
                "w-full mx-auto px-6 md:px-8 pt-6 flex flex-wrap items-center gap-x-8 gap-y-3 text-[11px] font-medium animate-in fade-in slide-in-from-top-2 duration-500 transition-all duration-300",
                maxWidthClass
            )}>
                <div className="flex items-center gap-2.5">
                    <div className="w-1.5 h-1.5 rounded-full bg-primary/40" />
                    <span className="text-on-surface-variant/70 uppercase tracking-wider font-bold">Created:</span>
                    <span suppressHydrationWarning className="text-on-surface">{formattedCreatedAt}</span>
                </div>
                <div className="flex items-center gap-2.5">
                    <div className="w-1.5 h-1.5 rounded-full bg-primary/40" />
                    <span className="text-on-surface-variant/70 uppercase tracking-wider font-bold">Updated:</span>
                    <span suppressHydrationWarning className="text-on-surface">{formattedUpdatedAt}</span>
                </div>
                <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-surface-container-high/50 border border-outline-variant/30 text-on-surface">
                    {note.isPublic ? (
                        <>
                            <Globe className="w-3.5 h-3.5 text-primary" />
                            <span>Public</span>
                        </>
                    ) : (
                        <>
                            <Lock className="w-3.5 h-3.5 text-secondary" />
                            <span>Private</span>
                        </>
                    )}
                </div>
                {note.categoryName && (
                    <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-surface-container-high/50 border border-outline-variant/30 text-on-surface">
                        <span
                            className="w-2.5 h-2.5 rounded-full"
                            style={{ backgroundColor: note.categoryColor || "#005f02" }}
                        />
                        <span>{note.categoryName}</span>
                    </div>
                )}
            </div>

            <NotePublicViewer title={note.title || "Untitled"} content={note.content} />
        </div>
    );
}
