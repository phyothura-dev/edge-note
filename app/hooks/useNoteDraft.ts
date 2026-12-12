import { useCallback, useEffect, useRef, useState } from "react";

export interface NoteDraftData {
    title: string;
    slug: string;
    content: string;
    isPublic: boolean;
    categoryId?: string;
    savedAt?: number;
}

interface UseNoteDraftOptions {
    draftKey: string;
    initialValues: NoteDraftData;
    currentValues: NoteDraftData;
    onRestore: (draft: NoteDraftData) => void;
}

const DRAFT_PREFIX = "edge-note-draft:";
const DRAFT_MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;

function pruneExpiredDrafts() {
    if (typeof window === "undefined") return;
    try {
        const now = Date.now();
        for (let i = localStorage.length - 1; i >= 0; i--) {
            const key = localStorage.key(i);
            if (!key || !key.startsWith(DRAFT_PREFIX)) continue;
            const raw = localStorage.getItem(key);
            if (!raw) continue;
            const parsed = JSON.parse(raw) as { savedAt?: number };
            if (parsed?.savedAt && now - parsed.savedAt > DRAFT_MAX_AGE_MS) {
                localStorage.removeItem(key);
            }
        }
    } catch {
        // Ignore storage errors
    }
}

function isSameDraft(a: NoteDraftData, b: NoteDraftData): boolean {
    return (
        a.title === b.title &&
        a.slug === b.slug &&
        a.content === b.content &&
        a.isPublic === b.isPublic &&
        (a.categoryId ?? "") === (b.categoryId ?? "")
    );
}

function isEmptyDraft(data: NoteDraftData): boolean {
    return !data.title.trim() && !data.slug.trim() && !data.content.trim() && !data.categoryId;
}

export function useNoteDraft({
    draftKey,
    initialValues,
    currentValues,
    onRestore,
}: UseNoteDraftOptions) {
    const storageKey = `${DRAFT_PREFIX}${draftKey}`;
    const [hasDraft, setHasDraft] = useState(false);
    const [restoredFromCache, setRestoredFromCache] = useState(false);
    const [lastSavedAt, setLastSavedAt] = useState<number | null>(null);
    const isInitializedRef = useRef(false);
    const initialValuesRef = useRef(initialValues);
    const onRestoreRef = useRef(onRestore);

    initialValuesRef.current = initialValues;
    onRestoreRef.current = onRestore;

    // Restore draft on mount (client-side only)
    useEffect(() => {
        if (typeof window === "undefined") return;

        pruneExpiredDrafts();

        try {
            const raw = localStorage.getItem(storageKey);
            if (raw) {
                const parsed = JSON.parse(raw) as NoteDraftData;
                if (
                    parsed &&
                    typeof parsed.content === "string" &&
                    !isSameDraft(parsed, initialValuesRef.current) &&
                    !isEmptyDraft(parsed)
                ) {
                    onRestoreRef.current({
                        title: parsed.title ?? "",
                        slug: parsed.slug ?? "",
                        content: parsed.content ?? "",
                        isPublic: !!parsed.isPublic,
                        categoryId: parsed.categoryId ?? "",
                    });
                    setHasDraft(true);
                    setRestoredFromCache(true);
                    setLastSavedAt(parsed.savedAt ?? null);
                }
            }
        } catch {
            // Ignore malformed draft in localStorage
        } finally {
            isInitializedRef.current = true;
        }
    }, [storageKey]);

    // Debounced save to localStorage whenever currentValues change
    useEffect(() => {
        if (!isInitializedRef.current || typeof window === "undefined") return;

        const timer = setTimeout(() => {
            try {
                if (
                    isSameDraft(currentValues, initialValuesRef.current) ||
                    isEmptyDraft(currentValues)
                ) {
                    localStorage.removeItem(storageKey);
                    setHasDraft(false);
                    setLastSavedAt(null);
                } else {
                    const now = Date.now();
                    const payload: NoteDraftData = {
                        ...currentValues,
                        savedAt: now,
                    };
                    localStorage.setItem(storageKey, JSON.stringify(payload));
                    setHasDraft(true);
                    setLastSavedAt(now);
                }
            } catch {
                // Ignore storage quota errors
            }
        }, 400);

        return () => clearTimeout(timer);
    }, [currentValues, storageKey]);

    const clearDraft = useCallback(() => {
        if (typeof window === "undefined") return;
        try {
            localStorage.removeItem(storageKey);
        } catch {
            // Ignore
        }
        setHasDraft(false);
        setRestoredFromCache(false);
        setLastSavedAt(null);
    }, [storageKey]);

    const discardDraft = useCallback(() => {
        clearDraft();
        onRestoreRef.current(initialValuesRef.current);
    }, [clearDraft]);

    return {
        hasDraft,
        restoredFromCache,
        lastSavedAt,
        clearDraft,
        discardDraft,
    };
}
