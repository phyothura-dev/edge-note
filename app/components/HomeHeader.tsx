import { ArrowUpDown, Check, ChevronDown, Download, Eraser, FileUp, Globe, LayoutGrid, Loader2, Lock, LogOut, Pen, RefreshCw, SlidersHorizontal, Tag, Trash2, WifiOff } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Form, Link } from "react-router";
import { cn } from "~/lib/utils";
import { clearOfflineStore, clearSafeOfflineCache } from "~/lib/offline-db";
import { APP_CONFIG } from "~/config";
import type { CategoryItem } from "../services/categories.server";
import { useOffline } from "./OfflineProvider";
import { ThemeToggle } from "./theme-toggle";
import { AppBar } from "./ui/AppBar";
import { Button } from "./ui/Button";
import { SearchBar } from "./ui/Input";
import { SegmentedButton } from "./ui/SegmentedButton";
import { useUI } from "./ui/UIProvider";

interface HomeHeaderProps {
    isVisible: boolean;
    totalNotes: number;
    q: string;
    onSearchChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
    onSearchClear: () => void;
    onImportFiles?: (files: FileList) => void;
    isImporting?: boolean;
}

export function HomeHeader({
    isVisible,
    totalNotes,
    q,
    onSearchChange,
    onSearchClear,
    onImportFiles,
    isImporting = false,
}: HomeHeaderProps) {
    const fileInputRef = useRef<HTMLInputElement>(null);
    const { isOnline, pendingCount, isSyncing, canInstall, promptInstall, syncNow } = useOffline();
    const { showSnackbar } = useUI();

    const handleClearCache = async () => {
        await clearSafeOfflineCache();
        if (typeof navigator !== "undefined" && navigator.serviceWorker?.controller) {
            navigator.serviceWorker.controller.postMessage({ type: "CLEAR_CACHE" });
        }
        showSnackbar("Offline cache cleared");
    };

    const handleLogoutSubmit = () => {
        void clearOfflineStore();
        if (typeof navigator !== "undefined" && navigator.serviceWorker?.controller) {
            navigator.serviceWorker.controller.postMessage({ type: "CLEAR_CACHE" });
        }
    };

    const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const files = e.target.files;
        if (files && files.length > 0 && onImportFiles) {
            onImportFiles(files);
        }
        e.target.value = "";
    };

    return (
        <div className={cn(
            "absolute inset-0 transition-all duration-300 ease-in-out",
            !isVisible ? "opacity-0 pointer-events-none -translate-y-2" : "opacity-100 translate-y-0"
        )}>
            <AppBar
                className="bg-surface-container/50 backdrop-blur-xl border-b-0 shadow-sm"
                title={
                    <div className="flex gap-3 items-center">
                        <img src="/favicon.svg" alt={APP_CONFIG.name} className="h-10 w-10" />
                        <div className="flex flex-col">
                            <span className="font-bold text-xl leading-tight tracking-tight text-primary">{APP_CONFIG.name}</span>
                            <div className="flex items-center gap-2 mt-0.5">
                                <span className="text-xs font-medium text-on-surface-variant/70 flex items-center gap-1.5">
                                    <span className="w-1 h-1 rounded-full bg-primary/40" />
                                    {totalNotes} notes
                                </span>
                                {!isOnline && (
                                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-error-container text-on-error-container">
                                        <WifiOff className="w-3 h-3" />
                                        Offline
                                    </span>
                                )}
                                {isOnline && pendingCount > 0 && (
                                    <button
                                        type="button"
                                        onClick={() => void syncNow()}
                                        className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-tertiary-container text-on-tertiary-container cursor-pointer"
                                        title="Sync pending offline changes"
                                    >
                                        <RefreshCw className={cn("w-3 h-3", isSyncing && "animate-spin")} />
                                        {isSyncing ? "Syncing..." : `Sync (${pendingCount})`}
                                    </button>
                                )}
                            </div>
                        </div>
                    </div>
                }
                endAction={
                    <div className="flex items-center gap-2">
                        {onImportFiles && (
                            <input
                                ref={fileInputRef}
                                type="file"
                                accept=".md,.markdown,.txt,text/markdown,text/plain"
                                multiple
                                className="hidden"
                                onChange={handleFileChange}
                            />
                        )}
                        <div className="hidden md:flex items-center gap-3 mr-2">
                            <Link to="/new" viewTransition tabIndex={-1}>
                                <Button
                                    variant="tonal"
                                    className="rounded-xl h-11 px-4 flex items-center gap-2 font-medium"
                                    icon={<Pen className="w-5 h-5" />}
                                >
                                    New
                                </Button>
                            </Link>
                            {onImportFiles && (
                                <Button
                                    type="button"
                                    variant="tonal"
                                    disabled={isImporting}
                                    onClick={() => fileInputRef.current?.click()}
                                    className="rounded-xl h-11 px-4 flex items-center gap-2 font-medium bg-surface-container-high text-on-surface hover:bg-surface-container-high/80"
                                    title="Import Markdown file(s)"
                                    icon={isImporting ? <Loader2 className="w-5 h-5 animate-spin" /> : <FileUp className="w-5 h-5" />}
                                >
                                    Import
                                </Button>
                            )}
                            <div className="w-64 lg:w-80">
                                <SearchBar
                                    name="q"
                                    value={q}
                                    placeholder="Search your notes"
                                    onChange={onSearchChange}
                                    onClear={onSearchClear}
                                />
                            </div>
                        </div>
                        {onImportFiles && (
                            <Button
                                type="button"
                                variant="icon"
                                disabled={isImporting}
                                onClick={() => fileInputRef.current?.click()}
                                className="md:hidden"
                                title="Import Markdown file(s)"
                                icon={isImporting ? <Loader2 className="w-5 h-5 animate-spin" /> : <FileUp className="w-5 h-5" />}
                            />
                        )}
                        {canInstall && (
                            <Button
                                type="button"
                                variant="icon"
                                onClick={() => void promptInstall()}
                                title="Install Edge Note app"
                                icon={<Download className="w-5 h-5" />}
                            />
                        )}
                        <Button
                            type="button"
                            variant="icon"
                            onClick={() => void handleClearCache()}
                            title="Clear offline cache"
                            icon={<Eraser className="w-5 h-5" />}
                        />
                        <ThemeToggle />
                        <Form action="/logout" method="post" onSubmit={handleLogoutSubmit}>
                            <Button variant="icon" icon={<LogOut className="w-5 h-5" />} title="Logout" />
                        </Form>
                    </div>
                }
            />
        </div>
    );
}

interface FiltersProps {
    q: string;
    onSearchChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
    onSearchClear: () => void;
    privacy: string;
    onPrivacyChange: (value: string) => void;
    categories: CategoryItem[];
    category: string;
    onCategoryChange: (value: string) => void;
    onManageCategories: () => void;
    sort: string;
    onSortChange: (value: string) => void;
    isTrashView: boolean;
    onTrashToggle: () => void;
    trashCount: number;
}

HomeHeader.Filters = function HomeHeaderFilters({
    q,
    onSearchChange,
    onSearchClear,
    privacy,
    onPrivacyChange,
    categories,
    category,
    onCategoryChange,
    onManageCategories,
    sort,
    onSortChange,
    isTrashView,
    onTrashToggle,
    trashCount,
}: FiltersProps) {
    const [isCatOpen, setIsCatOpen] = useState(false);
    const [isSortOpen, setIsSortOpen] = useState(false);
    const catMenuRef = useRef<HTMLDivElement>(null);
    const sortMenuRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const handleOutside = (e: MouseEvent) => {
            if (catMenuRef.current && !catMenuRef.current.contains(e.target as Node)) {
                setIsCatOpen(false);
            }
            if (sortMenuRef.current && !sortMenuRef.current.contains(e.target as Node)) {
                setIsSortOpen(false);
            }
        };
        if (isCatOpen || isSortOpen) {
            document.addEventListener("mousedown", handleOutside);
        }
        return () => document.removeEventListener("mousedown", handleOutside);
    }, [isCatOpen, isSortOpen]);

    const sortOptions = [
        { label: "Newest", value: "created" },
        { label: "Updated", value: "updated" },
        { label: "Title A–Z", value: "title" },
    ];
    const selectedSort = sortOptions.find((o) => o.value === sort) || sortOptions[0];

    const categoryOptions = [
        { label: "All Categories", value: "all", color: null as string | null },
        { label: "Uncategorized", value: "uncategorized", color: null as string | null },
        ...categories.map((cat) => ({
            label: cat.name,
            value: cat.id.toString(),
            color: cat.color || "#005f02",
        })),
    ];

    const selectedCategory =
        categoryOptions.find((opt) => opt.value === category) || categoryOptions[0];

    return (
        <div className="max-w-7xl mx-auto w-full px-4 md:px-6 pt-4 md:pt-6 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
            {/* Mobile Search */}
            <div className="md:hidden w-full">
                <Form method="get" action="/">
                    <SearchBar
                        className="h-14"
                        name="q"
                        value={q}
                        placeholder="Search notes"
                        onChange={onSearchChange}
                        onClear={onSearchClear}
                    />
                </Form>
            </div>

            {/* Category Pill Bar matching SegmentedButton M3 style */}
            <div className="relative inline-flex items-center gap-1 p-1.5 bg-surface-container rounded-3xl border border-outline-variant/20 shadow-sm w-full md:w-auto" ref={catMenuRef}>
                <button
                    type="button"
                    onClick={() => setIsCatOpen((prev) => !prev)}
                    className={cn(
                        "flex-1 md:flex-initial flex items-center justify-between md:justify-start gap-2.5 px-4 py-2 text-sm font-semibold rounded-[20px] transition-all duration-200 cursor-pointer",
                        category !== "all"
                            ? "bg-secondary-container text-on-secondary-container"
                            : "text-on-surface hover:bg-surface-container-high"
                    )}
                >
                    <span className="flex items-center gap-2 min-w-0">
                        {selectedCategory.color ? (
                            <span
                                className="w-2.5 h-2.5 rounded-full shrink-0"
                                style={{ backgroundColor: selectedCategory.color }}
                            />
                        ) : (
                            <Tag className="w-4 h-4 shrink-0 text-on-surface-variant" />
                        )}
                        <span className="truncate">{selectedCategory.label}</span>
                    </span>
                    <ChevronDown
                        className={cn(
                            "w-4 h-4 shrink-0 text-on-surface-variant transition-transform duration-200",
                            isCatOpen && "rotate-180"
                        )}
                    />
                </button>

                <div className="w-px h-5 bg-outline-variant/30 shrink-0" />

                <button
                    type="button"
                    onClick={onManageCategories}
                    title="Manage Categories"
                    className="flex items-center justify-center gap-1.5 px-3.5 py-2 text-sm font-semibold text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high rounded-[20px] transition-colors cursor-pointer shrink-0"
                >
                    <SlidersHorizontal className="w-4 h-4" />
                    <span className="hidden sm:inline">Manage</span>
                </button>

                {isCatOpen && (
                    <div className="absolute left-0 top-full mt-2 z-50 w-64 max-h-72 overflow-y-auto rounded-2xl bg-surface-container border border-outline-variant/30 shadow-lg py-1.5 animate-in fade-in zoom-in-95 duration-150">
                        {categoryOptions.map((opt) => {
                            const isSelected = opt.value === category;
                            return (
                                <button
                                    key={opt.value}
                                    type="button"
                                    onClick={() => {
                                        onCategoryChange(opt.value);
                                        setIsCatOpen(false);
                                    }}
                                    className={cn(
                                        "flex w-full items-center justify-between gap-3 px-4 py-2.5 text-sm transition-colors text-left cursor-pointer",
                                        isSelected
                                            ? "bg-primary-container text-on-primary-container font-semibold"
                                            : "text-on-surface hover:bg-on-surface/5"
                                    )}
                                >
                                    <span className="flex items-center gap-2.5 min-w-0">
                                        {opt.color ? (
                                            <span
                                                className="w-2.5 h-2.5 rounded-full shrink-0"
                                                style={{ backgroundColor: opt.color }}
                                            />
                                        ) : (
                                            <Tag className="w-3.5 h-3.5 shrink-0 opacity-70" />
                                        )}
                                        <span className="truncate">{opt.label}</span>
                                    </span>
                                    {isSelected && <Check className="w-4 h-4 shrink-0" />}
                                </button>
                            );
                        })}
                    </div>
                )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5 w-full md:w-auto justify-end">
                {/* Sort Dropdown */}
                {!isTrashView && (
                    <div className="relative" ref={sortMenuRef}>
                        <button
                            type="button"
                            onClick={() => setIsSortOpen((prev) => !prev)}
                            title="Sort notes"
                            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 bg-surface-container rounded-3xl border border-outline-variant/20 shadow-sm text-sm font-semibold text-on-surface hover:bg-surface-container-high transition-colors cursor-pointer"
                        >
                            <ArrowUpDown className="w-4 h-4 text-on-surface-variant" />
                            <span>{selectedSort.label}</span>
                        </button>
                        {isSortOpen && (
                            <div className="absolute left-0 md:left-auto md:right-0 top-full mt-2 z-50 w-40 rounded-2xl bg-surface-container border border-outline-variant/30 shadow-lg py-1.5 animate-in fade-in zoom-in-95 duration-150">
                                {sortOptions.map((opt) => (
                                    <button
                                        key={opt.value}
                                        type="button"
                                        onClick={() => {
                                            onSortChange(opt.value);
                                            setIsSortOpen(false);
                                        }}
                                        className={cn(
                                            "flex w-full items-center justify-between px-4 py-2 text-sm text-left cursor-pointer",
                                            opt.value === sort
                                                ? "bg-primary-container text-on-primary-container font-semibold"
                                                : "text-on-surface hover:bg-on-surface/5"
                                        )}
                                    >
                                        <span>{opt.label}</span>
                                        {opt.value === sort && <Check className="w-4 h-4" />}
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>
                )}

                {/* Trash Toggle */}
                <button
                    type="button"
                    onClick={onTrashToggle}
                    title={isTrashView ? "Back to Notes" : "Open Trash"}
                    className={cn(
                        "inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-3xl border border-outline-variant/20 shadow-sm text-sm font-semibold transition-colors cursor-pointer",
                        isTrashView
                            ? "bg-error-container text-on-error-container"
                            : "bg-surface-container text-on-surface hover:bg-surface-container-high"
                    )}
                >
                    <Trash2 className="w-4 h-4" />
                    <span>Trash</span>
                    {trashCount > 0 && (
                        <span className={cn(
                            "text-[11px] font-bold px-1.5 py-0.2 rounded-full",
                            isTrashView
                                ? "bg-error text-on-error"
                                : "bg-surface-container-high text-on-surface-variant"
                        )}>
                            {trashCount}
                        </span>
                    )}
                </button>

                {!isTrashView && (
                    <SegmentedButton
                        value={privacy}
                        onChange={onPrivacyChange}
                        className="w-full sm:w-auto"
                        options={[
                            { label: "All", value: "all", icon: <LayoutGrid className="w-4 h-4" /> },
                            { label: "Private", value: "private", icon: <Lock className="w-4 h-4" /> },
                            { label: "Public", value: "public", icon: <Globe className="w-4 h-4" /> },
                        ]}
                    />
                )}
            </div>
        </div>
    );
};
