import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "../lib/utils";
import { Button } from "./ui/Button";

interface PaginationProps {
    page: number;
    totalPages: number;
    totalNotes: number;
    pageSize: number;
    onPageChange: (page: number) => void;
}

function getPageNumbers(current: number, total: number): (number | "ellipsis")[] {
    if (total <= 7) {
        return Array.from({ length: total }, (_, i) => i + 1);
    }

    const pages: (number | "ellipsis")[] = [1];

    if (current > 3) {
        pages.push("ellipsis");
    }

    const start = Math.max(2, current - 1);
    const end = Math.min(total - 1, current + 1);

    for (let i = start; i <= end; i++) {
        pages.push(i);
    }

    if (current < total - 2) {
        pages.push("ellipsis");
    }

    pages.push(total);
    return pages;
}

export function Pagination({
    page,
    totalPages,
    totalNotes,
    pageSize,
    onPageChange,
}: PaginationProps) {
    if (totalNotes === 0 || totalPages <= 1) {
        return null;
    }

    const startItem = (page - 1) * pageSize + 1;
    const endItem = Math.min(page * pageSize, totalNotes);
    const pageNumbers = getPageNumbers(page, totalPages);

    return (
        <nav
            aria-label="Pagination"
            className="max-w-7xl mx-auto w-full px-4 md:px-6 pb-24 md:pb-10 pt-2 flex flex-col sm:flex-row items-center justify-between gap-4"
        >
            <p className="text-xs font-medium text-on-surface-variant">
                Showing <span className="text-on-surface font-semibold">{startItem}–{endItem}</span> of{" "}
                <span className="text-on-surface font-semibold">{totalNotes}</span> notes
            </p>

            <div className="flex items-center gap-1.5 bg-surface-container rounded-full p-1.5 border border-outline-variant/20 shadow-sm">
                <Button
                    type="button"
                    variant="icon"
                    size="sm"
                    disabled={page <= 1}
                    onClick={() => onPageChange(page - 1)}
                    aria-label="Previous page"
                    title="Previous page"
                    icon={<ChevronLeft className="w-4 h-4" />}
                />

                {/* Desktop page numbers */}
                <div className="hidden sm:flex items-center gap-1">
                    {pageNumbers.map((item, idx) =>
                        item === "ellipsis" ? (
                            <span
                                key={`ellipsis-${idx}`}
                                className="px-2 text-sm text-on-surface-variant select-none"
                            >
                                …
                            </span>
                        ) : (
                            <button
                                key={item}
                                type="button"
                                onClick={() => onPageChange(item)}
                                aria-current={item === page ? "page" : undefined}
                                className={cn(
                                    "h-8 min-w-8 px-2.5 rounded-full text-sm font-semibold transition-all duration-200 cursor-pointer",
                                    item === page
                                        ? "bg-primary text-on-primary shadow-sm"
                                        : "text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface"
                                )}
                            >
                                {item}
                            </button>
                        )
                    )}
                </div>

                {/* Mobile compact indicator */}
                <span className="sm:hidden px-3 text-xs font-semibold text-on-surface">
                    Page {page} / {totalPages}
                </span>

                <Button
                    type="button"
                    variant="icon"
                    size="sm"
                    disabled={page >= totalPages}
                    onClick={() => onPageChange(page + 1)}
                    aria-label="Next page"
                    title="Next page"
                    icon={<ChevronRight className="w-4 h-4" />}
                />
            </div>
        </nav>
    );
}
