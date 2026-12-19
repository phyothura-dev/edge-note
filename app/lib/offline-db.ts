import { formatMarkdownExcerpt } from "./markdown";

export interface OfflineNote {
    id: string;
    title: string;
    excerpt: string;
    content?: string;
    date: string;
    slug: string | null;
    isPublic: boolean;
    isPinned?: boolean;
    hasSharePassword?: boolean;
    categoryId?: number | null;
    categoryName?: string | null;
    categoryColor?: string | null;
    createdAt?: string;
    updatedAt?: string;
    lastAccessedAt?: number;
    pendingSync?: boolean;
}

export interface SyncQueueItem {
    queueId?: number;
    type: "create" | "update" | "delete";
    noteId: string;
    payload?: {
        title: string;
        slug: string;
        content: string;
        isPublic: boolean;
        categoryId?: number | null;
    };
    createdAt: number;
}

export interface CachedCategory {
    id: number;
    name: string;
    color: string;
}

const CATEGORIES_STORAGE_KEY = "edge-note-categories";

export function cacheCategoriesList(cats: CachedCategory[]): void {
    if (typeof window === "undefined") return;
    try {
        localStorage.setItem(CATEGORIES_STORAGE_KEY, JSON.stringify(cats));
    } catch {
        // Ignore
    }
}

export function getCachedCategoriesList(): CachedCategory[] {
    if (typeof window === "undefined") return [];
    try {
        const raw = localStorage.getItem(CATEGORIES_STORAGE_KEY);
        return raw ? (JSON.parse(raw) as CachedCategory[]) : [];
    } catch {
        return [];
    }
}

const DB_NAME = "edge-note-offline";
const DB_VERSION = 1;
const NOTES_STORE = "notes";
const QUEUE_STORE = "syncQueue";
const MAX_CACHED_FULL_NOTES = 80;

function openDB(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
        if (typeof indexedDB === "undefined") {
            reject(new Error("IndexedDB unavailable"));
            return;
        }
        const request = indexedDB.open(DB_NAME, DB_VERSION);
        request.onupgradeneeded = () => {
            const db = request.result;
            if (!db.objectStoreNames.contains(NOTES_STORE)) {
                db.createObjectStore(NOTES_STORE, { keyPath: "id" });
            }
            if (!db.objectStoreNames.contains(QUEUE_STORE)) {
                db.createObjectStore(QUEUE_STORE, {
                    keyPath: "queueId",
                    autoIncrement: true,
                });
            }
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
}

function makeExcerpt(content: string): string {
    return formatMarkdownExcerpt(content, 200);
}

export function isOfflineFallbackError(err: unknown): boolean {
    if (typeof navigator !== "undefined" && !navigator.onLine) return true;
    if (err instanceof Response) return false;
    if (err instanceof TypeError) return true;
    return false;
}

export async function cacheNotesList(
    serverNotes: Array<{
        id: string | number;
        title: string;
        excerpt: string;
        date: string;
        slug?: string | null;
        isPublic: boolean;
        isPinned?: boolean;
        hasSharePassword?: boolean;
        categoryId?: number | null;
        categoryName?: string | null;
        categoryColor?: string | null;
    }>
): Promise<void> {
    if (typeof indexedDB === "undefined") return;
    try {
        const db = await openDB();
        const tx = db.transaction([NOTES_STORE, QUEUE_STORE], "readwrite");
        const store = tx.objectStore(NOTES_STORE);
        const queueStore = tx.objectStore(QUEUE_STORE);

        const queueItems = await new Promise<SyncQueueItem[]>((resolve) => {
            const req = queueStore.getAll();
            req.onsuccess = () => resolve((req.result as SyncQueueItem[]) || []);
            req.onerror = () => resolve([]);
        });
        const pendingDeleteIds = new Set(
            queueItems
                .filter((item) => item.type === "delete")
                .map((item) => item.noteId)
        );

        await Promise.all(
            serverNotes.map(
                (n) =>
                    new Promise<void>((resolve) => {
                        const id = n.id.toString();
                        if (pendingDeleteIds.has(id)) {
                            resolve();
                            return;
                        }
                        const getReq = store.get(id);
                        getReq.onsuccess = () => {
                            const existing = getReq.result as OfflineNote | undefined;
                            // Preserve existing full content & pendingSync state if present
                            if (existing?.pendingSync) {
                                resolve();
                                return;
                            }
                            const merged: OfflineNote = {
                                id,
                                title: n.title || "Untitled",
                                excerpt: n.excerpt || "",
                                content: existing?.content,
                                date: n.date,
                                slug: n.slug ?? existing?.slug ?? null,
                                isPublic: !!n.isPublic,
                                isPinned: n.isPinned ?? existing?.isPinned ?? false,
                                hasSharePassword: n.hasSharePassword ?? existing?.hasSharePassword ?? false,
                                categoryId: n.categoryId ?? null,
                                categoryName: n.categoryName ?? null,
                                categoryColor: n.categoryColor ?? null,
                                createdAt: existing?.createdAt ?? n.date,
                                updatedAt: existing?.updatedAt ?? n.date,
                                pendingSync: false,
                            };
                            store.put(merged);
                            resolve();
                        };
                        getReq.onerror = () => resolve();
                    })
            )
        );
    } catch {
        // Ignore IndexedDB errors
    }
}

export async function cacheFullNote(note: {
    id: string | number;
    title: string | null;
    content: string;
    slug: string | null;
    isPublic: boolean | null;
    isPinned?: boolean | null;
    hasSharePassword?: boolean | null;
    categoryId?: number | null;
    categoryName?: string | null;
    categoryColor?: string | null;
    createdAt?: Date | string | null;
    updatedAt?: Date | string | null;
}): Promise<void> {
    if (typeof indexedDB === "undefined") return;
    try {
        const db = await openDB();
        const tx = db.transaction(NOTES_STORE, "readwrite");
        const store = tx.objectStore(NOTES_STORE);
        const id = note.id.toString();

        const createdIso = note.createdAt
            ? new Date(note.createdAt).toISOString()
            : new Date().toISOString();
        const updatedIso = note.updatedAt
            ? new Date(note.updatedAt).toISOString()
            : createdIso;

        const record: OfflineNote = {
            id,
            title: note.title || "Untitled",
            excerpt: makeExcerpt(note.content),
            content: note.content,
            date: createdIso,
            slug: note.slug ?? null,
            isPublic: !!note.isPublic,
            isPinned: !!note.isPinned,
            hasSharePassword: !!note.hasSharePassword,
            categoryId: note.categoryId ?? null,
            categoryName: note.categoryName ?? null,
            categoryColor: note.categoryColor ?? null,
            createdAt: createdIso,
            updatedAt: updatedIso,
            lastAccessedAt: Date.now(),
            pendingSync: false,
        };

        store.put(record);
        await new Promise<void>((resolve) => {
            tx.oncomplete = () => resolve();
            tx.onerror = () => resolve();
        });
        await evictOldFullNotes(MAX_CACHED_FULL_NOTES);
    } catch {
        // Ignore IndexedDB errors
    }
}

async function evictOldFullNotes(maxFullNotes: number): Promise<void> {
    try {
        const db = await openDB();
        const tx = db.transaction(NOTES_STORE, "readwrite");
        const store = tx.objectStore(NOTES_STORE);
        const allNotes = await new Promise<OfflineNote[]>((resolve) => {
            const req = store.getAll();
            req.onsuccess = () => resolve((req.result as OfflineNote[]) || []);
            req.onerror = () => resolve([]);
        });

        const withContent = allNotes
            .filter((n) => n.content !== undefined && !n.pendingSync)
            .sort((a, b) => (b.lastAccessedAt ?? 0) - (a.lastAccessedAt ?? 0));

        if (withContent.length <= maxFullNotes) return;

        for (const oldNote of withContent.slice(maxFullNotes)) {
            const { content: _removed, ...metadataOnly } = oldNote;
            store.put(metadataOnly);
        }
    } catch {
        // Ignore eviction errors
    }
}

export async function getOfflineNotesList({
    q,
    privacy,
    category,
    sort = "created",
    page = 1,
    limit = 20,
}: {
    q?: string | null;
    privacy?: string | null;
    category?: string | null;
    sort?: string | null;
    page?: number;
    limit?: number;
}) {
    const db = await openDB();
    const tx = db.transaction(NOTES_STORE, "readonly");
    const store = tx.objectStore(NOTES_STORE);

    const allNotes = await new Promise<OfflineNote[]>((resolve, reject) => {
        const req = store.getAll();
        req.onsuccess = () => resolve((req.result as OfflineNote[]) || []);
        req.onerror = () => reject(req.error);
    });

    let filtered = allNotes;

    if (q) {
        const lowerQ = q.toLowerCase();
        filtered = filtered.filter(
            (n) =>
                n.title.toLowerCase().includes(lowerQ) ||
                (n.content && n.content.toLowerCase().includes(lowerQ)) ||
                n.excerpt.toLowerCase().includes(lowerQ) ||
                (n.slug && n.slug.toLowerCase().includes(lowerQ))
        );
    }

    if (privacy === "public") {
        filtered = filtered.filter((n) => n.isPublic);
    } else if (privacy === "private") {
        filtered = filtered.filter((n) => !n.isPublic);
    }

    if (category === "uncategorized") {
        filtered = filtered.filter((n) => !n.categoryId);
    } else if (category && category !== "all") {
        const parsedCatId = parseInt(category, 10);
        if (!isNaN(parsedCatId)) {
            filtered = filtered.filter((n) => n.categoryId === parsedCatId);
        }
    }

    filtered.sort((a, b) => {
        const pinDiff = Number(!!b.isPinned) - Number(!!a.isPinned);
        if (pinDiff !== 0) return pinDiff;
        if (sort === "updated") {
            return new Date(b.updatedAt || b.date).getTime() - new Date(a.updatedAt || a.date).getTime();
        }
        if (sort === "title") {
            return (a.title || "Untitled").localeCompare(b.title || "Untitled");
        }
        return new Date(b.date).getTime() - new Date(a.date).getTime();
    });

    const totalNotes = filtered.length;
    const totalPages = Math.max(1, Math.ceil(totalNotes / limit));
    const safePage = Math.min(Math.max(1, page), totalPages);
    const offset = (safePage - 1) * limit;
    const pageNotes = filtered.slice(offset, offset + limit);

    return {
        notes: pageNotes,
        totalNotes,
        page: safePage,
        totalPages,
        pageSize: limit,
    };
}

export async function getOfflineNote(id: string): Promise<OfflineNote | null> {
    if (typeof indexedDB === "undefined") return null;
    try {
        const db = await openDB();
        const tx = db.transaction(NOTES_STORE, "readonly");
        const store = tx.objectStore(NOTES_STORE);
        return await new Promise<OfflineNote | null>((resolve) => {
            const req = store.get(id);
            req.onsuccess = () => resolve((req.result as OfflineNote) || null);
            req.onerror = () => resolve(null);
        });
    } catch {
        return null;
    }
}

export async function saveOfflineCreate(payload: {
    title: string;
    slug: string;
    content: string;
    isPublic: boolean;
    categoryId?: number | null;
}): Promise<OfflineNote> {
    const db = await openDB();
    const now = new Date().toISOString();
    const localId = `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const cats = getCachedCategoriesList();
    const matchedCat = payload.categoryId
        ? cats.find((c) => c.id === payload.categoryId)
        : undefined;

    const noteRecord: OfflineNote = {
        id: localId,
        title: payload.title || "Untitled",
        excerpt: makeExcerpt(payload.content),
        content: payload.content,
        date: now,
        slug: payload.slug || null,
        isPublic: payload.isPublic,
        categoryId: payload.categoryId ?? null,
        categoryName: matchedCat?.name ?? null,
        categoryColor: matchedCat?.color ?? null,
        createdAt: now,
        updatedAt: now,
        pendingSync: true,
    };

    const queueItem: SyncQueueItem = {
        type: "create",
        noteId: localId,
        payload,
        createdAt: Date.now(),
    };

    const tx = db.transaction([NOTES_STORE, QUEUE_STORE], "readwrite");
    tx.objectStore(NOTES_STORE).put(noteRecord);
    tx.objectStore(QUEUE_STORE).add(queueItem);

    await new Promise<void>((resolve, reject) => {
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
    });

    return noteRecord;
}

export async function saveOfflineUpdate(
    noteId: string,
    payload: {
        title: string;
        slug: string;
        content: string;
        isPublic: boolean;
        categoryId?: number | null;
    }
): Promise<void> {
    const db = await openDB();
    const existing = await getOfflineNote(noteId);
    const now = new Date().toISOString();
    const cats = getCachedCategoriesList();
    const matchedCat = payload.categoryId
        ? cats.find((c) => c.id === payload.categoryId)
        : undefined;

    const updatedNote: OfflineNote = {
        id: noteId,
        title: payload.title || "Untitled",
        excerpt: makeExcerpt(payload.content),
        content: payload.content,
        date: existing?.date ?? now,
        slug: payload.slug || null,
        isPublic: payload.isPublic,
        categoryId: payload.categoryId ?? null,
        categoryName: matchedCat?.name ?? null,
        categoryColor: matchedCat?.color ?? null,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
        pendingSync: true,
    };

    const tx = db.transaction([NOTES_STORE, QUEUE_STORE], "readwrite");
    tx.objectStore(NOTES_STORE).put(updatedNote);

    // If this is a local-only note, update its pending "create" item instead of adding an "update"
    if (noteId.startsWith("local-")) {
        const queueStore = tx.objectStore(QUEUE_STORE);
        const allItems = await new Promise<SyncQueueItem[]>((resolve) => {
            const req = queueStore.getAll();
            req.onsuccess = () => resolve((req.result as SyncQueueItem[]) || []);
            req.onerror = () => resolve([]);
        });
        const existingCreate = allItems.find(
            (item) => item.type === "create" && item.noteId === noteId
        );
        if (existingCreate && existingCreate.queueId !== undefined) {
            queueStore.put({ ...existingCreate, payload });
        } else {
            queueStore.add({
                type: "create",
                noteId,
                payload,
                createdAt: Date.now(),
            });
        }
    } else {
        tx.objectStore(QUEUE_STORE).add({
            type: "update",
            noteId,
            payload,
            createdAt: Date.now(),
        } satisfies SyncQueueItem);
    }

    await new Promise<void>((resolve, reject) => {
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
    });
}

export async function saveOfflineDelete(noteIds: string[]): Promise<void> {
    const db = await openDB();
    const tx = db.transaction([NOTES_STORE, QUEUE_STORE], "readwrite");
    const notesStore = tx.objectStore(NOTES_STORE);
    const queueStore = tx.objectStore(QUEUE_STORE);

    const existingQueue = await new Promise<SyncQueueItem[]>((resolve) => {
        const req = queueStore.getAll();
        req.onsuccess = () => resolve((req.result as SyncQueueItem[]) || []);
        req.onerror = () => resolve([]);
    });

    for (const id of noteIds) {
        notesStore.delete(id);

        if (id.startsWith("local-")) {
            // Cancel any pending create/update for unsynced local note
            for (const item of existingQueue) {
                if (item.noteId === id && item.queueId !== undefined) {
                    queueStore.delete(item.queueId);
                }
            }
        } else {
            queueStore.add({
                type: "delete",
                noteId: id,
                createdAt: Date.now(),
            } satisfies SyncQueueItem);
        }
    }

    await new Promise<void>((resolve, reject) => {
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
    });
}

export async function getSyncQueue(): Promise<SyncQueueItem[]> {
    if (typeof indexedDB === "undefined") return [];
    try {
        const db = await openDB();
        const tx = db.transaction(QUEUE_STORE, "readonly");
        const store = tx.objectStore(QUEUE_STORE);
        return await new Promise<SyncQueueItem[]>((resolve) => {
            const req = store.getAll();
            req.onsuccess = () => resolve((req.result as SyncQueueItem[]) || []);
            req.onerror = () => resolve([]);
        });
    } catch {
        return [];
    }
}

export async function removeSyncQueueItem(
    queueId: number,
    replaceLocalId?: { oldId: string; newId: string }
): Promise<void> {
    const db = await openDB();
    const tx = db.transaction([NOTES_STORE, QUEUE_STORE], "readwrite");
    tx.objectStore(QUEUE_STORE).delete(queueId);

    if (replaceLocalId) {
        const notesStore = tx.objectStore(NOTES_STORE);
        const req = notesStore.get(replaceLocalId.oldId);
        req.onsuccess = () => {
            const existing = req.result as OfflineNote | undefined;
            if (existing) {
                notesStore.delete(replaceLocalId.oldId);
                notesStore.put({
                    ...existing,
                    id: replaceLocalId.newId,
                    pendingSync: false,
                });
            }
        };
    }

    await new Promise<void>((resolve, reject) => {
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
    });
}

export async function markNoteSynced(noteId: string): Promise<void> {
    if (typeof indexedDB === "undefined") return;
    try {
        const db = await openDB();
        const tx = db.transaction(NOTES_STORE, "readwrite");
        const store = tx.objectStore(NOTES_STORE);
        const req = store.get(noteId);
        req.onsuccess = () => {
            const existing = req.result as OfflineNote | undefined;
            if (existing) {
                store.put({ ...existing, pendingSync: false });
            }
        };
    } catch {
        // Ignore
    }
}

export async function clearOfflineStore(): Promise<void> {
    if (typeof indexedDB === "undefined") return;
    try {
        const db = await openDB();
        const tx = db.transaction([NOTES_STORE, QUEUE_STORE], "readwrite");
        tx.objectStore(NOTES_STORE).clear();
        tx.objectStore(QUEUE_STORE).clear();
    } catch {
        // Ignore
    }
}

/**
 * Clears cached notes that do not have pending offline sync changes.
 */
export async function clearSafeOfflineCache(): Promise<void> {
    if (typeof indexedDB === "undefined") return;
    try {
        const db = await openDB();
        const tx = db.transaction(NOTES_STORE, "readwrite");
        const store = tx.objectStore(NOTES_STORE);
        const allNotes = await new Promise<OfflineNote[]>((resolve) => {
            const req = store.getAll();
            req.onsuccess = () => resolve((req.result as OfflineNote[]) || []);
            req.onerror = () => resolve([]);
        });
        for (const note of allNotes) {
            if (!note.pendingSync) {
                store.delete(note.id);
            }
        }
    } catch {
        // Ignore
    }
}
