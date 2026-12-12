/**
 * Converts raw Markdown content into a clean, readable plain-text excerpt
 * suitable for note list cards.
 */
export function formatMarkdownExcerpt(markdown: string, maxLength = 200): string {
    if (!markdown) return "";

    let text = markdown
        // Normalize line endings
        .replace(/\r\n?/g, "\n")
        // Remove fenced code block markers (keep inner content)
        .replace(/^```[^\n]*$/gm, "")
        // Remove Markdown table separator rows (e.g. | :--- | :---: |) without eating newlines
        .replace(/^[ \t]*\|?(?:[ \t]*:?-{2,}:?[ \t]*\|)+[ \t]*:?-{2,}:?[ \t]*\|?[ \t]*$/gm, " ")
        // Format table rows cleanly: "| a | b |" -> "a · b "
        .replace(/^[ \t]*\|(.+)\|[ \t]*$/gm, (_, row: string) =>
            `${row
                .split("|")
                .map((cell) => cell.trim())
                .filter(Boolean)
                .join(" · ")} `
        )
        // Remove horizontal rules
        .replace(/^\s*([-*_])(?:\s*\1){2,}\s*$/gm, "")
        // Remove images ![alt](url) -> alt
        .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
        // Convert links [text](url) -> text
        .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
        // Strip HTML tags
        .replace(/<[^>]+>/g, " ")
        // Strip heading prefixes
        .replace(/^\s{0,3}#{1,6}\s+/gm, "")
        // Strip blockquote prefixes
        .replace(/^\s{0,3}>\s?/gm, "")
        // Strip task list checkboxes
        .replace(/^\s*[-*+]\s+\[[ xX]\]\s+/gm, "")
        // Strip unordered/ordered list prefixes
        .replace(/^\s*(?:[-*+]|\d+\.)\s+/gm, "")
        // Strip inline emphasis, strikethrough, and code backticks
        .replace(/(\*\*|__|~~|`)/g, "")
        .replace(/(^|\s)\*([^*]+)\*(\s|$)/g, "$1$2$3")
        .replace(/(^|\s)_([^_]+)_(\s|$)/g, "$1$2$3")
        // Collapse whitespace and newlines
        .replace(/\s+/g, " ")
        .trim();

    if (text.length > maxLength) {
        return `${text.slice(0, maxLength).trimEnd()}...`;
    }

    return text;
}

/**
 * Sanitizes a note title or slug into a safe `.md` filename.
 */
export function buildMarkdownFilename(title?: string | null, slug?: string | null): string {
    const raw = (slug?.trim() || title?.trim() || "untitled-note")
        .replace(/[\\/:*?"<>|]+/g, "-")
        .replace(/\s+/g, "-")
        .replace(/-+/g, "-")
        .replace(/^-|-$/g, "");

    const base = raw || "untitled-note";
    return base.toLowerCase().endsWith(".md") ? base : `${base}.md`;
}

/**
 * Triggers a browser file download for a Markdown string.
 */
export function downloadTextFile(filename: string, content: string, mimeType = "text/markdown;charset=utf-8"): void {
    if (typeof window === "undefined" || typeof document === "undefined") return;

    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
}
