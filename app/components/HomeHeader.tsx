import { Download, FileUp, Globe, LayoutGrid, Loader2, Lock, LogOut, Pen, RefreshCw, Tag, WifiOff } from "lucide-react";
import { useRef } from "react";
import { Form, Link } from "react-router";
import { cn } from "~/lib/utils";
import { clearOfflineStore } from "~/lib/offline-db";
import { APP_CONFIG } from "~/config";
import type { CategoryItem } from "../services/categories.server";
import { useOffline } from "./OfflineProvider";
import { ThemeToggle } from "./theme-toggle";
import { AppBar } from "./ui/AppBar";
import { Button } from "./ui/Button";
import { SearchBar } from "./ui/Input";
import { SegmentedButton } from "./ui/SegmentedButton";
import { Select } from "./ui/Select";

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
                                    variant="outlined"
                                    disabled={isImporting}
                                    onClick={() => fileInputRef.current?.click()}
                                    className="rounded-xl h-11 px-4 flex items-center gap-2 font-medium"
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
}: FiltersProps) {
    const categoryOptions = [
        { label: "All Categories", value: "all", icon: <Tag className="w-4 h-4" /> },
        { label: "Uncategorized", value: "uncategorized" },
        ...categories.map((cat) => ({
            label: cat.name,
            value: cat.id.toString(),
            icon: (
                <span
                    className="w-3 h-3 rounded-full inline-block"
                    style={{ backgroundColor: cat.color || "#005f02" }}
                />
            ),
        })),
    ];

    return (
        <div className="max-w-7xl mx-auto w-full px-4 md:px-6 pt-4 md:pt-6 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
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

            <div className="flex items-center gap-2 w-full md:w-auto">
                <div className="flex-1 md:w-56">
                    <Select
                        value={category}
                        onChange={onCategoryChange}
                        options={categoryOptions}
                        icon={<Tag className="w-4 h-4" />}
                    />
                </div>
                <Button
                    type="button"
                    variant="tonal"
                    onClick={onManageCategories}
                    title="Manage Categories"
                    className="h-14 px-4 rounded-xl shrink-0"
                    icon={<Tag className="w-4 h-4" />}
                >
                    <span className="hidden sm:inline">Manage</span>
                </Button>
            </div>

            <SegmentedButton
                value={privacy}
                onChange={onPrivacyChange}
                className="w-full md:w-auto"
                options={[
                    { label: "All", value: "all", icon: <LayoutGrid className="w-4 h-4" /> },
                    { label: "Private", value: "private", icon: <Lock className="w-4 h-4" /> },
                    { label: "Public", value: "public", icon: <Globe className="w-4 h-4" /> },
                ]}
            />
        </div>
    );
};
