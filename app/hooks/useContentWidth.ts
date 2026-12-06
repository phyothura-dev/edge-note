import { useCallback, useEffect, useState } from "react";

export type ContentWidth = "compact" | "standard" | "wide" | "full";

export const CONTENT_WIDTH_OPTIONS: Record<
    ContentWidth,
    { label: string; maxWidthClass: string; description: string }
> = {
    compact: {
        label: "Compact",
        maxWidthClass: "max-w-3xl",
        description: "Narrow reading",
    },
    standard: {
        label: "Standard",
        maxWidthClass: "max-w-5xl",
        description: "Default width",
    },
    wide: {
        label: "Wide",
        maxWidthClass: "max-w-7xl",
        description: "Wide layout",
    },
    full: {
        label: "Full",
        maxWidthClass: "max-w-full",
        description: "Full screen",
    },
};

const STORAGE_KEY = "edge-note-content-width";
const WIDTH_CHANGE_EVENT = "edge-note-width-change";

export function useContentWidth(defaultWidth: ContentWidth = "standard") {
    const [width, setWidthState] = useState<ContentWidth>(defaultWidth);

    useEffect(() => {
        if (typeof window === "undefined") return;

        const syncFromStorage = () => {
            try {
                const stored = localStorage.getItem(STORAGE_KEY) as ContentWidth | null;
                if (stored && stored in CONTENT_WIDTH_OPTIONS) {
                    setWidthState(stored);
                }
            } catch {
                // Ignore storage access errors
            }
        };

        syncFromStorage();

        const handleCustomEvent = (e: Event) => {
            const customEvent = e as CustomEvent<ContentWidth>;
            if (customEvent.detail && customEvent.detail in CONTENT_WIDTH_OPTIONS) {
                setWidthState(customEvent.detail);
            }
        };

        window.addEventListener(WIDTH_CHANGE_EVENT, handleCustomEvent);
        window.addEventListener("storage", syncFromStorage);

        return () => {
            window.removeEventListener(WIDTH_CHANGE_EVENT, handleCustomEvent);
            window.removeEventListener("storage", syncFromStorage);
        };
    }, []);

    const setWidth = useCallback((nextWidth: ContentWidth) => {
        setWidthState(nextWidth);
        if (typeof window !== "undefined") {
            try {
                localStorage.setItem(STORAGE_KEY, nextWidth);
            } catch {
                // Ignore storage access errors
            }
            window.dispatchEvent(
                new CustomEvent<ContentWidth>(WIDTH_CHANGE_EVENT, { detail: nextWidth })
            );
        }
    }, []);

    return {
        width,
        setWidth,
        maxWidthClass: CONTENT_WIDTH_OPTIONS[width].maxWidthClass,
    };
}
