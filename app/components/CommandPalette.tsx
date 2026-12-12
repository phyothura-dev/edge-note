import { FileText, Globe, Home, Lock, Moon, Pen, Pin, Search, Sun, Trash2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { getOfflineNotesList } from "../lib/offline-db";
import { cn } from "../lib/utils";
import { useTheme } from "./theme-provider";

interface SearchNoteItem {
    id: string | number;
    title: string;
    excerpt: string;
    isPublic: boolean;
    isPinned?: boolean;
    categoryName?: string | null;
}

interface PaletteAction {
    id: string;
    label: string;
    hint?: string;
    icon: React.ReactNode;
    onSelect: () => void;
}

export function CommandPalette() {
    const [isOpen, setIsOpen] = useState(false);
    const [query, setQuery] = useState("");
    const [notes, setNotes] = useState<SearchNoteItem[]>([]);
    const [isSearching, setIsSearching] = useState(false);
    const [activeIndex, setActiveIndex] = useState(0);

    const navigate = useNavigate();
    const location = useLocation();
    const { theme, setTheme } = useTheme();
    const inputRef = useRef<HTMLInputElement>(null);

    const isPublicOrLogin =
        location.pathname === "/login" || location.pathname.startsWith("/s/");

    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
                e.preventDefault();
                setIsOpen((prev) => !prev);
            } else if (e.key === "Escape" && isOpen) {
                setIsOpen(false);
            }
        };
        window.addEventListener("keydown", handleKeyDown);
        return () => window.removeEventListener("keydown", handleKeyDown);
    }, [isOpen]);

    useEffect(() => {
        if (isOpen) {
            setQuery("");
            setActiveIndex(0);
            setTimeout(() => inputRef.current?.focus(), 20);
        }
    }, [isOpen]);

    useEffect(() => {
        if (!isOpen || isPublicOrLogin) {
            setNotes([]);
            return;
        }

        const controller = new AbortController();
        const timer = setTimeout(async () => {
            setIsSearching(true);
            try {
                if (typeof navigator !== "undefined" && !navigator.onLine) {
                    const offline = await getOfflineNotesList({ q: query || null, limit: 8 });
                    setNotes(offline.notes);
                    return;
                }

                const params = new URLSearchParams({ page: "1" });
                if (query.trim()) params.set("q", query.trim());

                const res = await fetch(`/api-notes?${params.toString()}`, {
                    signal: controller.signal,
                    redirect: "manual",
                });
                if (res.ok && res.headers.get("content-type")?.includes("application/json")) {
                    const data = (await res.json()) as { notes?: SearchNoteItem[] };
                    setNotes((data.notes || []).slice(0, 8));
                } else {
                    setNotes([]);
                }
            } catch {
                if (!controller.signal.aborted) {
                    try {
                        const offline = await getOfflineNotesList({ q: query || null, limit: 8 });
                        setNotes(offline.notes);
                    } catch {
                        setNotes([]);
                    }
                }
            } finally {
                if (!controller.signal.aborted) {
                    setIsSearching(false);
                }
            }
        }, 180);

        return () => {
            clearTimeout(timer);
            controller.abort();
        };
    }, [isOpen, query, isPublicOrLogin]);

    const actions = useMemo<PaletteAction[]>(() => {
        const list: PaletteAction[] = [];

        if (!isPublicOrLogin) {
            list.push(
                {
                    id: "new-note",
                    label: "Create New Note",
                    hint: "New",
                    icon: <Pen className="w-4 h-4 text-primary" />,
                    onSelect: () => navigate("/new"),
                },
                {
                    id: "go-home",
                    label: "All Notes",
                    hint: "Home",
                    icon: <Home className="w-4 h-4" />,
                    onSelect: () => navigate("/"),
                },
                {
                    id: "open-trash",
                    label: "Open Trash Bin",
                    hint: "Trash",
                    icon: <Trash2 className="w-4 h-4 text-error" />,
                    onSelect: () => navigate("/?view=trash"),
                }
            );
        }

        const nextTheme = theme === "dark" ? "light" : "dark";
        list.push({
            id: "toggle-theme",
            label: `Switch to ${nextTheme === "dark" ? "Dark" : "Light"} Theme`,
            hint: "Theme",
            icon: nextTheme === "dark" ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />,
            onSelect: () => setTheme(nextTheme),
        });

        const lower = query.trim().toLowerCase();
        if (!lower) return list;
        return list.filter(
            (a) =>
                a.label.toLowerCase().includes(lower) ||
                (a.hint && a.hint.toLowerCase().includes(lower))
        );
    }, [isPublicOrLogin, navigate, query, setTheme, theme]);

    const allItems = useMemo(() => {
        const noteItems = notes.map((n) => ({
            key: `note-${n.id}`,
            type: "note" as const,
            note: n,
            onSelect: () => navigate(`/${n.id}`),
        }));
        const actionItems = actions.map((a) => ({
            key: `action-${a.id}`,
            type: "action" as const,
            action: a,
            onSelect: a.onSelect,
        }));
        return [...noteItems, ...actionItems];
    }, [notes, actions, navigate]);

    useEffect(() => {
        setActiveIndex(0);
    }, [allItems.length]);

    if (!isOpen) return null;

    const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (allItems.length === 0) return;
        if (e.key === "ArrowDown") {
            e.preventDefault();
            setActiveIndex((prev) => (prev + 1) % allItems.length);
        } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActiveIndex((prev) => (prev - 1 + allItems.length) % allItems.length);
        } else if (e.key === "Enter") {
            e.preventDefault();
            const chosen = allItems[activeIndex];
            if (chosen) {
                setIsOpen(false);
                chosen.onSelect();
            }
        }
    };

    return (
        <div className="fixed inset-0 z-100 flex items-start justify-center pt-[12vh] px-4">
            <div
                className="absolute inset-0 bg-black/45 backdrop-blur-sm animate-in fade-in duration-150"
                onClick={() => setIsOpen(false)}
            />
            <div className="relative w-full max-w-xl rounded-3xl bg-surface-container-high border border-outline-variant/30 shadow-2xl overflow-hidden animate-in zoom-in-95 fade-in duration-150">
                <div className="flex items-center gap-3 px-5 py-4 border-b border-outline-variant/20">
                    <Search className="w-5 h-5 text-on-surface-variant shrink-0" />
                    <input
                        ref={inputRef}
                        type="text"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        onKeyDown={handleInputKeyDown}
                        placeholder="Search notes or jump to action..."
                        className="flex-1 bg-transparent text-base text-on-surface placeholder:text-on-surface-variant/60 outline-none"
                    />
                    <kbd className="hidden sm:inline-block px-2 py-0.5 text-[11px] font-semibold rounded-md bg-surface-container text-on-surface-variant border border-outline-variant/30">
                        ESC
                    </kbd>
                </div>

                <div className="max-h-[55vh] overflow-y-auto p-2 space-y-1">
                    {isSearching && notes.length === 0 && (
                        <p className="text-xs text-on-surface-variant px-3 py-2">Searching...</p>
                    )}

                    {allItems.length === 0 && !isSearching && (
                        <p className="text-sm text-on-surface-variant text-center py-6">
                            No matching notes or commands.
                        </p>
                    )}

                    {allItems.map((item, idx) => {
                        const isActive = idx === activeIndex;
                        if (item.type === "note") {
                            const n = item.note;
                            return (
                                <button
                                    key={item.key}
                                    type="button"
                                    onMouseEnter={() => setActiveIndex(idx)}
                                    onClick={() => {
                                        setIsOpen(false);
                                        item.onSelect();
                                    }}
                                    className={cn(
                                        "w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-2xl text-left transition-colors cursor-pointer",
                                        isActive
                                            ? "bg-primary-container text-on-primary-container"
                                            : "text-on-surface hover:bg-surface-container"
                                    )}
                                >
                                    <div className="flex items-center gap-3 min-w-0">
                                        {n.isPinned ? (
                                            <Pin className="w-4 h-4 shrink-0 fill-current text-primary" />
                                        ) : (
                                            <FileText className="w-4 h-4 shrink-0 opacity-70" />
                                        )}
                                        <div className="min-w-0">
                                            <div className="text-sm font-semibold truncate">{n.title || "Untitled"}</div>
                                            {n.excerpt && (
                                                <div className="text-xs opacity-75 truncate">{n.excerpt}</div>
                                            )}
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-2 shrink-0">
                                        {n.categoryName && (
                                            <span className="text-[11px] px-2 py-0.5 rounded-full bg-surface-container text-on-surface-variant">
                                                {n.categoryName}
                                            </span>
                                        )}
                                        {n.isPublic ? (
                                            <Globe className="w-3.5 h-3.5 opacity-70" />
                                        ) : (
                                            <Lock className="w-3.5 h-3.5 opacity-60" />
                                        )}
                                    </div>
                                </button>
                            );
                        }

                        const act = item.action;
                        return (
                            <button
                                key={item.key}
                                type="button"
                                onMouseEnter={() => setActiveIndex(idx)}
                                onClick={() => {
                                    setIsOpen(false);
                                    item.onSelect();
                                }}
                                className={cn(
                                    "w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-2xl text-left transition-colors cursor-pointer",
                                    isActive
                                        ? "bg-primary-container text-on-primary-container"
                                        : "text-on-surface hover:bg-surface-container"
                                )}
                            >
                                <span className="flex items-center gap-3 text-sm font-medium">
                                    {act.icon}
                                    <span>{act.label}</span>
                                </span>
                                {act.hint && (
                                    <span className="text-[11px] font-medium opacity-70">{act.hint}</span>
                                )}
                            </button>
                        );
                    })}
                </div>
            </div>
        </div>
    );
}
