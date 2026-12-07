import React, {
    createContext,
    useCallback,
    useContext,
    useEffect,
    useRef,
    useState,
} from "react";
import { useRevalidator } from "react-router";
import {
    getSyncQueue,
    markNoteSynced,
    removeSyncQueueItem,
} from "../lib/offline-db";
import { useUI } from "./ui/UIProvider";

interface BeforeInstallPromptEvent extends Event {
    prompt: () => Promise<void>;
    userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

interface OfflineContextType {
    isOnline: boolean;
    pendingCount: number;
    isSyncing: boolean;
    canInstall: boolean;
    promptInstall: () => Promise<void>;
    refreshPendingCount: () => Promise<void>;
    syncNow: () => Promise<void>;
}

const OfflineContext = createContext<OfflineContextType | undefined>(undefined);

export function OfflineProvider({ children }: { children: React.ReactNode }) {
    const [isOnline, setIsOnline] = useState(true);
    const [pendingCount, setPendingCount] = useState(0);
    const [isSyncing, setIsSyncing] = useState(false);
    const [installPrompt, setInstallPrompt] =
        useState<BeforeInstallPromptEvent | null>(null);
    const isSyncingRef = useRef(false);
    const revalidator = useRevalidator();
    const { showSnackbar } = useUI();

    const refreshPendingCount = useCallback(async () => {
        const queue = await getSyncQueue();
        setPendingCount(queue.length);
    }, []);

    const syncNow = useCallback(async () => {
        if (
            typeof window === "undefined" ||
            !navigator.onLine ||
            isSyncingRef.current
        ) {
            return;
        }

        const queue = await getSyncQueue();
        if (queue.length === 0) {
            setPendingCount(0);
            return;
        }

        isSyncingRef.current = true;
        setIsSyncing(true);
        let syncedCount = 0;

        try {
            // Track local-id -> server-id mappings within the same batch
            const idMap = new Map<string, string>();

            for (const item of queue) {
                const resolvedId = idMap.get(item.noteId) ?? item.noteId;

                const response = await fetch("/api-sync", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        type: item.type,
                        noteId: resolvedId,
                        payload: item.payload,
                    }),
                });

                if (!response.ok) {
                    // Stop if unauthorized or server error; retry on next online cycle
                    if (response.status === 401 || response.status === 302) {
                        break;
                    }
                    continue;
                }

                const result = (await response.json()) as {
                    ok?: boolean;
                    id?: string;
                };

                if (result.ok && item.queueId !== undefined) {
                    if (item.type === "create" && result.id) {
                        idMap.set(item.noteId, result.id);
                        await removeSyncQueueItem(item.queueId, {
                            oldId: item.noteId,
                            newId: result.id,
                        });
                    } else {
                        await removeSyncQueueItem(item.queueId);
                        if (item.type === "update") {
                            await markNoteSynced(resolvedId);
                        }
                    }
                    syncedCount++;
                }
            }

            if (syncedCount > 0) {
                showSnackbar(
                    `Synced ${syncedCount} offline change${syncedCount === 1 ? "" : "s"}`
                );
                revalidator.revalidate();
            }
        } catch {
            // Network dropped during sync; will retry on next online event
        } finally {
            isSyncingRef.current = false;
            setIsSyncing(false);
            await refreshPendingCount();
        }
    }, [refreshPendingCount, revalidator, showSnackbar]);

    useEffect(() => {
        if (typeof window === "undefined") return;

        setIsOnline(navigator.onLine);
        void refreshPendingCount();

        // Register Service Worker
        if ("serviceWorker" in navigator) {
            navigator.serviceWorker.register("/sw.js").catch(() => {
                // Ignore registration failures in unsupported environments
            });
        }

        const handleOnline = () => {
            setIsOnline(true);
            void syncNow();
        };

        const handleOffline = () => {
            setIsOnline(false);
        };

        const handleBeforeInstall = (e: Event) => {
            e.preventDefault();
            setInstallPrompt(e as BeforeInstallPromptEvent);
        };

        const handleAppInstalled = () => {
            setInstallPrompt(null);
            showSnackbar("Edge Note installed!");
        };

        window.addEventListener("online", handleOnline);
        window.addEventListener("offline", handleOffline);
        window.addEventListener("beforeinstallprompt", handleBeforeInstall);
        window.addEventListener("appinstalled", handleAppInstalled);

        // Attempt initial sync if online with pending items
        if (navigator.onLine) {
            void syncNow();
        }

        return () => {
            window.removeEventListener("online", handleOnline);
            window.removeEventListener("offline", handleOffline);
            window.removeEventListener("beforeinstallprompt", handleBeforeInstall);
            window.removeEventListener("appinstalled", handleAppInstalled);
        };
    }, [refreshPendingCount, showSnackbar, syncNow]);

    const promptInstall = useCallback(async () => {
        if (!installPrompt) return;
        await installPrompt.prompt();
        const choice = await installPrompt.userChoice;
        if (choice.outcome === "accepted") {
            setInstallPrompt(null);
        }
    }, [installPrompt]);

    return (
        <OfflineContext.Provider
            value={{
                isOnline,
                pendingCount,
                isSyncing,
                canInstall: !!installPrompt,
                promptInstall,
                refreshPendingCount,
                syncNow,
            }}
        >
            {children}
        </OfflineContext.Provider>
    );
}

export function useOffline() {
    const context = useContext(OfflineContext);
    if (!context) {
        throw new Error("useOffline must be used within an OfflineProvider");
    }
    return context;
}
