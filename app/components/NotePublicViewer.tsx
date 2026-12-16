import { List, PanelRightClose, X } from "lucide-react";
import { MdCatalog, MdPreview } from "md-editor-rt";
import "md-editor-rt/lib/preview.css";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useContentWidth } from "../hooks/useContentWidth";
import { useResolvedTheme } from "../hooks/useResolvedTheme";
import { cn } from "../lib/utils";
import { Button } from "./ui/Button";

interface NotePublicViewerProps {
    title: string;
    content: string;
}

const TOC_STORAGE_KEY = "edge-note-toc-visible";

export function NotePublicViewer({ title, content }: NotePublicViewerProps) {
    const resolvedTheme = useResolvedTheme();
    const { maxWidthClass } = useContentWidth("standard");
    const [isTocOpen, setIsTocOpen] = useState(false);
    const [isDesktopTocVisible, setIsDesktopTocVisible] = useState(true);
    const [hasCatalog, setHasCatalog] = useState(false);
    const scrollElement = typeof document !== 'undefined' ? document.documentElement : 'html';

    useEffect(() => {
        if (typeof window === "undefined") return;
        try {
            const stored = localStorage.getItem(TOC_STORAGE_KEY);
            if (stored === "false") {
                setIsDesktopTocVisible(false);
            }
        } catch {
            // Ignore storage access errors
        }
    }, []);

    const toggleDesktopToc = (visible: boolean) => {
        setIsDesktopTocVisible(visible);
        if (typeof window !== "undefined") {
            try {
                localStorage.setItem(TOC_STORAGE_KEY, String(visible));
            } catch {
                // Ignore storage access errors
            }
        }
    };

    useEffect(() => {
        if (!isTocOpen) return;
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === "Escape") setIsTocOpen(false);
        };
        window.addEventListener("keydown", onKeyDown);
        return () => window.removeEventListener("keydown", onKeyDown);
    }, [isTocOpen]);

    return (
        <div className={cn(
            "flex-1 w-full mx-auto flex flex-col md:flex-row gap-8 p-6 md:p-8 animate-in fade-in duration-500 delay-100 transition-all duration-300",
            maxWidthClass
        )}>
            <article className="flex-1 min-w-0 prose prose-lg dark:prose-invert max-w-none prose-headings:font-sans prose-p:text-on-surface-variant prose-headings:text-on-surface">
                {/* Header for Public View (just the title since AppBar is separate) */}
                <h1 className="mb-8 text-4xl font-extrabold tracking-tight text-on-surface">{title}</h1>

                <MdPreview
                    key={resolvedTheme}
                    id="preview-only"
                    value={content}
                    theme={resolvedTheme}
                    className="bg-transparent prose"
                    language="en-US"
                    codeTheme="github"
                    previewTheme="github"
                    onGetCatalog={(list) => setHasCatalog(list.length > 0)}
                />
            </article>

            {/* Desktop Sticky Sidebar TOC (only when note has headings & visible) */}
            {hasCatalog && isDesktopTocVisible && (
                <aside className="hidden lg:block items-center w-72 shrink-0 sticky top-24 h-[calc(100vh-8rem)] overflow-y-auto custom-scrollbar">
                    <div className="flex items-center justify-between mb-4 px-2">
                        <div className="text-xs font-bold text-primary uppercase tracking-widest">Table of Contents</div>
                        <Button
                            type="button"
                            variant="icon"
                            size="sm"
                            onClick={() => toggleDesktopToc(false)}
                            aria-label="Hide Table of Contents"
                            title="Hide Table of Contents"
                            icon={<PanelRightClose className="w-4 h-4" />}
                        />
                    </div>
                    <div className="rounded-2xl p-4 w-full">
                        <MdCatalog
                            editorId="preview-only"
                            scrollElement={scrollElement}
                            scrollElementOffsetTop={80}
                            theme={resolvedTheme}
                        />
                    </div>
                </aside>
            )}

            {/* Desktop Floating Show TOC Button when hidden */}
            {hasCatalog && !isDesktopTocVisible && (
                <button
                    type="button"
                    onClick={() => toggleDesktopToc(true)}
                    aria-label="Show Table of Contents"
                    title="Show Table of Contents"
                    className="hidden lg:flex fixed bottom-6 right-6 z-40 h-12 w-12 rounded-2xl bg-surface-container-high text-on-surface border border-outline-variant/30 shadow-md hover:bg-surface-container items-center justify-center active:scale-95 transition-all cursor-pointer"
                >
                    <List className="w-5 h-5" />
                </button>
            )}

            {/* Mobile/Tablet Floating TOC Button */}
            {hasCatalog && (
                <button
                    type="button"
                    onClick={() => setIsTocOpen(true)}
                    aria-label="Open Table of Contents"
                    title="Table of Contents"
                    className="lg:hidden fixed bottom-6 right-6 z-40 h-14 w-14 rounded-2xl bg-primary-container text-on-primary-container shadow-lg flex items-center justify-center active:scale-95 transition-transform cursor-pointer"
                >
                    <List className="w-6 h-6" />
                </button>
            )}

            {/* Mobile/Tablet TOC Bottom Sheet (Portal + z-[9999] above md-editor code headers) */}
            {isTocOpen && typeof document !== "undefined" && createPortal(
                <div className="lg:hidden fixed inset-0 z-[9999] flex flex-col justify-end">
                    <div
                        className="absolute inset-0 bg-black/40 backdrop-blur-sm animate-in fade-in duration-200"
                        onClick={() => setIsTocOpen(false)}
                    />
                    <div className="relative bg-surface-container-high rounded-t-3xl shadow-2xl max-h-[75vh] flex flex-col animate-in slide-in-from-bottom-4 duration-200">
                        <div className="flex justify-center pt-3 pb-1">
                            <div className="w-10 h-1 rounded-full bg-outline-variant/60" />
                        </div>
                        <div className="flex items-center justify-between px-6 py-3 border-b border-outline-variant/20">
                            <span className="text-xs font-bold text-primary uppercase tracking-widest">
                                Table of Contents
                            </span>
                            <Button
                                type="button"
                                variant="icon"
                                size="sm"
                                onClick={() => setIsTocOpen(false)}
                                aria-label="Close Table of Contents"
                                icon={<X className="w-5 h-5" />}
                            />
                        </div>
                        <div className="overflow-y-auto p-5 pb-8">
                            <MdCatalog
                                editorId="preview-only"
                                scrollElement={scrollElement}
                                scrollElementOffsetTop={80}
                                theme={resolvedTheme}
                                onClick={() => setIsTocOpen(false)}
                            />
                        </div>
                    </div>
                </div>,
                document.body
            )}
        </div>
    );
}
