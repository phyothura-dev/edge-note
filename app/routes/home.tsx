import { sql } from "drizzle-orm";
import { Plus, Trash2 } from "lucide-react";
import { getNotesList, getTrashCount, purgeExpiredTrash } from "../services/notes.server";
import { useEffect, useRef, useState } from "react";
import { redirect, useActionData, useFetcher, useSearchParams, useSubmit } from "react-router";
import { HomeHeader } from "../components/HomeHeader";
import { NoteList } from "../components/NoteList";
import { SelectionToolbar } from "../components/SelectionToolbar";
import { useUI } from "../components/ui/UIProvider";
import { notes } from "../drizzle/schema";
import { useSelectionMode } from "../hooks/useSelection";
import { getDB } from "../services/db.server";
import { requireAuth } from "../services/session.server";
import type { Route } from "./+types/home";
import type { Note } from "../components/NoteCard";
import { Link } from "react-router";
import { Button } from "../components/ui/Button";
import { APP_CONFIG } from "~/config";
import {
  cacheCategoriesList,
  cacheNotesList,
  getCachedCategoriesList,
  getOfflineNote,
  getOfflineNotesList,
  isOfflineFallbackError,
  saveOfflineCreate,
  saveOfflineDelete,
} from "~/lib/offline-db";
import { buildMarkdownFilename, downloadTextFile } from "~/lib/markdown";
import { getCategoriesList } from "../services/categories.server";
import { CategoryManagerModal } from "../components/CategoryManagerModal";
import { useOffline } from "../components/OfflineProvider";

export function meta({ }: Route.MetaArgs) {
  return [
    { title: APP_CONFIG.name },
    { name: "description", content: APP_CONFIG.description },
  ];
}

export async function loader({ request, context }: Route.LoaderArgs) {
  await requireAuth(request, context.cloudflare.env);
  const db = getDB(context.cloudflare.env);
  const url = new URL(request.url);
  const q = url.searchParams.get("q");
  const privacy = url.searchParams.get("privacy") || "all";
  const category = url.searchParams.get("category") || "all";
  const sort = url.searchParams.get("sort") || "created";
  const isTrashView = url.searchParams.get("view") === "trash";
  const rawPage = parseInt(url.searchParams.get("page") || "1", 10);
  const page = isNaN(rawPage) || rawPage < 1 ? 1 : rawPage;
  const limit = 20;
  const offset = (page - 1) * limit;

  if (isTrashView) {
    await purgeExpiredTrash(db);
  } else {
    context.cloudflare.ctx.waitUntil(purgeExpiredTrash(db));
  }

  const [notesResult, categoriesList, trashCount] = await Promise.all([
    getNotesList(db, { q, privacy, category, sort, trashed: isTrashView, offset, limit }),
    getCategoriesList(db),
    getTrashCount(db),
  ]);
  const totalPages = Math.max(1, Math.ceil(notesResult.totalNotes / limit));

  if (page > totalPages && notesResult.totalNotes > 0) {
    const nextUrl = new URL(url);
    nextUrl.searchParams.set("page", totalPages.toString());
    return redirect(`${nextUrl.pathname}${nextUrl.search}`);
  }

  return {
    notes: notesResult.notes,
    totalNotes: notesResult.totalNotes,
    categories: categoriesList,
    trashCount,
    q: q || "",
    privacy,
    category,
    sort,
    isTrashView,
    page,
    totalPages,
    pageSize: limit,
  };
}

export async function clientLoader({
  request,
  serverLoader,
}: Route.ClientLoaderArgs) {
  const url = new URL(request.url);
  const q = url.searchParams.get("q");
  const privacy = url.searchParams.get("privacy") || "all";
  const category = url.searchParams.get("category") || "all";
  const sort = url.searchParams.get("sort") || "created";
  const isTrashView = url.searchParams.get("view") === "trash";
  const rawPage = parseInt(url.searchParams.get("page") || "1", 10);
  const page = isNaN(rawPage) || rawPage < 1 ? 1 : rawPage;

  if (typeof navigator !== "undefined" && !navigator.onLine) {
    const offline = await getOfflineNotesList({ q, privacy, category, sort, page, limit: 20 });
    return {
      ...offline,
      categories: getCachedCategoriesList(),
      trashCount: 0,
      q: q || "",
      privacy,
      category,
      sort,
      isTrashView: false,
    };
  }

  try {
    const data = await serverLoader();
    if (!data.isTrashView) {
      await cacheNotesList(data.notes);
    }
    cacheCategoriesList(data.categories);
    return data;
  } catch (err) {
    if (!isOfflineFallbackError(err)) throw err;
    const offline = await getOfflineNotesList({ q, privacy, category, sort, page, limit: 20 });
    return {
      ...offline,
      categories: getCachedCategoriesList(),
      trashCount: 0,
      q: q || "",
      privacy,
      category,
      sort,
      isTrashView: false,
    };
  }
}

export async function action({ request, context }: Route.ActionArgs) {
  await requireAuth(request, context.cloudflare.env);
  const formData = await request.formData();
  const intent = formData.get("intent");
  const db = getDB(context.cloudflare.env);

  if (intent === "delete_batch") {
    const ids = formData.getAll("id");
    const numberIds = ids.map(id => parseInt(id as string, 10)).filter(id => !isNaN(id));

    if (numberIds.length > 0) {
      await db
        .update(notes)
        .set({ deletedAt: new Date(), isPinned: false })
        .where(sql`id IN (SELECT value FROM json_each(${JSON.stringify(numberIds)}))`);
    }
    return { success: true, trashedCount: numberIds.length };
  }

  if (intent === "restore_batch") {
    const ids = formData.getAll("id");
    const numberIds = ids.map(id => parseInt(id as string, 10)).filter(id => !isNaN(id));

    if (numberIds.length > 0) {
      await db
        .update(notes)
        .set({ deletedAt: null })
        .where(sql`id IN (SELECT value FROM json_each(${JSON.stringify(numberIds)}))`);
    }
    return { success: true, restoredCount: numberIds.length };
  }

  if (intent === "delete_permanent_batch") {
    const ids = formData.getAll("id");
    const numberIds = ids.map(id => parseInt(id as string, 10)).filter(id => !isNaN(id));

    if (numberIds.length > 0) {
      await db.delete(notes).where(
        sql`id IN (SELECT value FROM json_each(${JSON.stringify(numberIds)}))`
      );
    }
    return { success: true, deletedCount: numberIds.length };
  }

  if (intent === "import_notes") {
    const rawNotes = formData.get("notes") as string | null;
    if (!rawNotes) {
      return { error: "No notes provided" };
    }

    try {
      const parsed = JSON.parse(rawNotes) as Array<{ title?: string; content?: string }>;
      if (!Array.isArray(parsed)) {
        return { error: "Invalid import payload" };
      }

      const validNotes = parsed
        .slice(0, 50)
        .filter((n) => typeof n.content === "string" && n.content.trim().length > 0)
        .map((n) => ({
          title: (typeof n.title === "string" ? n.title.trim() : "") || "Untitled",
          content: n.content!,
          isPublic: false,
        }));

      if (validNotes.length === 0) {
        return { error: "No non-empty Markdown files to import" };
      }

      await db.insert(notes).values(validNotes);
      return { success: true, importedCount: validNotes.length };
    } catch {
      return { error: "Failed to import notes" };
    }
  }

  return { error: "Invalid intent" };
}

export async function clientAction({
  request,
  serverAction,
}: Route.ClientActionArgs) {
  const cloned = request.clone();
  const runOfflineAction = async () => {
    const formData = await cloned.formData();
    const intent = formData.get("intent");

    if (intent === "delete_batch") {
      const ids = formData.getAll("id").map((id) => String(id));
      if (ids.length > 0) {
        await saveOfflineDelete(ids);
      }
      return { success: true, deletedCount: ids.length };
    }

    if (intent === "import_notes") {
      const rawNotes = formData.get("notes") as string | null;
      if (!rawNotes) return { error: "No notes provided" };
      const parsed = JSON.parse(rawNotes) as Array<{
        title?: string;
        content?: string;
      }>;
      const valid = parsed
        .slice(0, 50)
        .filter((n) => typeof n.content === "string" && n.content.trim().length > 0);
      for (const n of valid) {
        await saveOfflineCreate({
          title: n.title?.trim() || "Untitled",
          slug: "",
          content: n.content!,
          isPublic: false,
        });
      }
      return { success: true, importedCount: valid.length };
    }

    return { error: "Action unavailable offline" };
  };

  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return runOfflineAction();
  }

  try {
    return await serverAction();
  } catch (err) {
    if (!isOfflineFallbackError(err)) throw err;
    return runOfflineAction();
  }
}

export default function Home({ loaderData }: Route.ComponentProps) {
  const submit = useSubmit();
  const fetcher = useFetcher<any>();
  const containerRef = useRef<HTMLDivElement>(null);
  const { refreshPendingCount } = useOffline();

  const notesList: Note[] = loaderData.notes;

  useEffect(() => {
    if (!loaderData.isTrashView) {
      void cacheNotesList(loaderData.notes);
    }
    cacheCategoriesList(loaderData.categories);
  }, [loaderData.notes, loaderData.categories, loaderData.isTrashView]);

  useEffect(() => {
    if (fetcher.state === "idle" && fetcher.data) {
      void refreshPendingCount();
    }
  }, [fetcher.state, fetcher.data, refreshPendingCount]);

  const selection = useSelectionMode({
    items: notesList,
    containerRef,
    getItemId: (note) => note.id.toString(),
  });

  const { isSelectionMode, selectedIds, clearSelection, selectAll } = selection;

  const [q, setQ] = useState(loaderData.q || "");
  const [privacy, setPrivacy] = useState(loaderData.privacy);
  const [category, setCategory] = useState(loaderData.category || "all");
  const [sort, setSort] = useState(loaderData.sort || "created");
  const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(false);
  const [isExporting, setIsExporting] = useState(false);

  useEffect(() => {
    setCategory(loaderData.category || "all");
  }, [loaderData.category]);

  useEffect(() => {
    setSort(loaderData.sort || "created");
  }, [loaderData.sort]);

  useEffect(() => {
    if (q === loaderData.q) return;
    const timer = setTimeout(() => {
      const params = new URLSearchParams(window.location.search);
      if (q) params.set("q", q);
      else params.delete("q");
      params.delete("page");
      submit(params, { replace: true });
    }, 300);
    return () => clearTimeout(timer);
  }, [q, submit, loaderData.q]);

  useEffect(() => {
    if (privacy === loaderData.privacy) return;
    const params = new URLSearchParams(window.location.search);
    if (privacy && privacy !== "all") params.set("privacy", privacy);
    else params.delete("privacy");
    params.delete("page");
    submit(params, { replace: true });
  }, [privacy, submit, loaderData.privacy]);

  useEffect(() => {
    if (category === loaderData.category) return;
    const params = new URLSearchParams(window.location.search);
    if (category && category !== "all") params.set("category", category);
    else params.delete("category");
    params.delete("page");
    submit(params, { replace: true });
  }, [category, submit, loaderData.category]);

  useEffect(() => {
    if (sort === loaderData.sort) return;
    const params = new URLSearchParams(window.location.search);
    if (sort && sort !== "created") params.set("sort", sort);
    else params.delete("sort");
    params.delete("page");
    submit(params, { replace: true });
  }, [sort, submit, loaderData.sort]);

  const handleTrashToggle = () => {
    const params = new URLSearchParams(window.location.search);
    if (loaderData.isTrashView) {
      params.delete("view");
    } else {
      params.set("view", "trash");
    }
    params.delete("page");
    clearSelection();
    submit(params, { replace: true });
  };

  const handlePageChange = (nextPage: number) => {
    const params = new URLSearchParams(window.location.search);
    if (nextPage <= 1) params.delete("page");
    else params.set("page", nextPage.toString());
    clearSelection();
    submit(params);
    containerRef.current?.scrollTo({ top: 0, behavior: "smooth" });
  };

  const { showSnackbar, showModal } = useUI();
  const actionData = useActionData<{ success?: boolean; deletedCount?: number; importedCount?: number; error?: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const lastHandledFetcherData = useRef<unknown>(null);

  useEffect(() => {
    if (actionData?.success && actionData.deletedCount !== undefined) {
      showSnackbar("Notes deleted successfully");
    }
  }, [actionData, showSnackbar]);

  useEffect(() => {
    if (fetcher.state !== "idle" || !fetcher.data || fetcher.data === lastHandledFetcherData.current) {
      return;
    }
    lastHandledFetcherData.current = fetcher.data;
    if (fetcher.data.error) {
      showSnackbar(fetcher.data.error);
    } else if (fetcher.data.success) {
      if (fetcher.data.trashedCount !== undefined) {
        showSnackbar("Moved notes to Trash");
      } else if (fetcher.data.restoredCount !== undefined) {
        showSnackbar("Notes restored from Trash");
      } else if (fetcher.data.deletedCount !== undefined) {
        showSnackbar("Notes deleted permanently");
      } else if (fetcher.data.importedCount !== undefined) {
        const count = fetcher.data.importedCount;
        showSnackbar(`Imported ${count} note${count === 1 ? "" : "s"} successfully`);
      }
    }
  }, [fetcher.state, fetcher.data, showSnackbar]);

  const handleImportFiles = async (files: FileList) => {
    try {
      const fileArray = Array.from(files).slice(0, 50);
      const parsedNotes = await Promise.all(
        fileArray.map(async (file) => ({
          title: file.name.replace(/\.(md|markdown|txt)$/i, ""),
          content: await file.text(),
        }))
      );

      const nonEmptyNotes = parsedNotes.filter((n) => n.content.trim().length > 0);
      if (nonEmptyNotes.length === 0) {
        showSnackbar("Selected file(s) are empty");
        return;
      }

      const formData = new FormData();
      formData.append("intent", "import_notes");
      formData.append("notes", JSON.stringify(nonEmptyNotes));
      fetcher.submit(formData, { method: "post" });
    } catch {
      showSnackbar("Failed to read selected file(s)");
    }
  };

  useEffect(() => {
    if (searchParams.has("deleted") || searchParams.has("trashed")) {
      showSnackbar(searchParams.has("trashed") ? "Moved note to Trash" : "Note deleted permanently");
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        next.delete("deleted");
        next.delete("trashed");
        return next;
      }, { replace: true });
    }
  }, [searchParams, showSnackbar, setSearchParams]);

  const handleExportSelected = async () => {
    if (selectedIds.size === 0 || isExporting) return;
    setIsExporting(true);
    try {
      const ids = Array.from(selectedIds);
      const localIds = ids.filter((id) => id.startsWith("local-"));
      const serverIds = ids.filter((id) => !id.startsWith("local-"));

      const exported: Array<{ title: string | null; slug: string | null; content: string }> = [];

      for (const id of localIds) {
        const cached = await getOfflineNote(id);
        if (cached?.content !== undefined) {
          exported.push({ title: cached.title, slug: cached.slug, content: cached.content });
        }
      }

      if (serverIds.length > 0) {
        if (typeof navigator !== "undefined" && !navigator.onLine) {
          for (const id of serverIds) {
            const cached = await getOfflineNote(id);
            if (cached?.content !== undefined) {
              exported.push({ title: cached.title, slug: cached.slug, content: cached.content });
            }
          }
        } else {
          const formData = new FormData();
          formData.append("intent", "export_batch");
          serverIds.forEach((id) => formData.append("id", id));
          const res = await fetch("/api-notes", { method: "POST", body: formData });
          if (res.ok) {
            const payload = (await res.json()) as {
              notes?: Array<{ title: string | null; slug: string | null; content: string }>;
            };
            if (payload.notes) {
              exported.push(...payload.notes);
            }
          }
        }
      }

      if (exported.length === 0) {
        showSnackbar("No note content available to export");
        return;
      }

      if (exported.length === 1) {
        const note = exported[0];
        const filename = buildMarkdownFilename(note.title, note.slug);
        downloadTextFile(filename, note.content);
        showSnackbar(`Exported ${filename}`);
      } else {
        const dateTag = new Date().toISOString().slice(0, 10);
        const filename = `edge-notes-export-${dateTag}.md`;
        const combined = exported
          .map((n) => `# ${n.title || "Untitled"}\n\n${n.content}`)
          .join("\n\n---\n\n");
        downloadTextFile(filename, combined);
        showSnackbar(`Exported ${exported.length} notes to ${filename}`);
      }
      clearSelection();
    } catch {
      showSnackbar("Failed to export selected notes");
    } finally {
      setIsExporting(false);
    }
  };

  const handleRestoreSelected = () => {
    const formData = new FormData();
    formData.append("intent", "restore_batch");
    selectedIds.forEach(id => formData.append("id", id));
    fetcher.submit(formData, { method: "post" });
    clearSelection();
  };

  const handleDelete = () => {
    const isTrash = loaderData.isTrashView;
    showModal({
      title: isTrash ? `Delete ${selectedIds.size} notes forever?` : `Move ${selectedIds.size} notes to Trash?`,
      description: isTrash
        ? `Are you sure you want to permanently delete these ${selectedIds.size} notes? This action cannot be undone.`
        : `These ${selectedIds.size} notes will be moved to Trash and can be restored later.`,
      confirmText: isTrash ? "Delete Forever" : "Move to Trash",
      isDestructive: true,
      icon: <Trash2 className="w-6 h-6" />,
      onConfirm: () => {
        const formData = new FormData();
        formData.append("intent", isTrash ? "delete_permanent_batch" : "delete_batch");
        selectedIds.forEach(id => formData.append("id", id));
        fetcher.submit(formData, { method: "post" });
        clearSelection();
      }
    });
  };

  return (
    <div className="flex flex-col h-screen bg-background text-on-background overflow-hidden" style={{ viewTransitionName: 'home-page' }}>
      <div className="relative h-18 md:h-16 shrink-0 z-50">
        <HomeHeader
          isVisible={!isSelectionMode}
          totalNotes={loaderData.totalNotes}
          q={q}
          onSearchChange={(e) => setQ(e.target.value)}
          onSearchClear={() => setQ("")}
          onImportFiles={handleImportFiles}
          isImporting={fetcher.state !== "idle" && fetcher.formData?.get("intent") === "import_notes"}
        />

        <SelectionToolbar
          isVisible={isSelectionMode}
          selectedCount={selectedIds.size}
          onClear={clearSelection}
          onSelectAll={selectAll}
          onRestore={handleRestoreSelected}
          onExport={handleExportSelected}
          isExporting={isExporting}
          isTrashView={loaderData.isTrashView}
          onDelete={handleDelete}
        />
      </div>

      <div className="flex-1 w-full overflow-hidden flex flex-col relative">
        <NoteList
          notes={notesList}
          page={loaderData.page}
          totalPages={loaderData.totalPages}
          totalNotes={loaderData.totalNotes}
          pageSize={loaderData.pageSize}
          containerRef={containerRef}
          selection={selection}
          onPageChange={handlePageChange}
        >
          <HomeHeader.Filters
            q={q}
            onSearchChange={(e) => setQ(e.target.value)}
            onSearchClear={() => setQ("")}
            privacy={privacy}
            onPrivacyChange={setPrivacy}
            categories={loaderData.categories}
            category={category}
            onCategoryChange={setCategory}
            onManageCategories={() => setIsCategoryModalOpen(true)}
            sort={sort}
            onSortChange={setSort}
            isTrashView={loaderData.isTrashView}
            onTrashToggle={handleTrashToggle}
            trashCount={loaderData.trashCount}
          />
        </NoteList>
      </div>

      <CategoryManagerModal
        isOpen={isCategoryModalOpen}
        onClose={() => setIsCategoryModalOpen(false)}
        categories={loaderData.categories}
      />

      {!isSelectionMode && (
        <Link to="/new" className="fixed bottom-7 right-7 z-40 md:hidden">
          <Button variant="filled" className="h-16 w-16 rounded-2xl bg-primary-container text-on-primary-container shadow-md flex items-center justify-center p-0" icon={<Plus className="w-8 h-8" />} />
        </Link>
      )}
    </div>
  );
}
