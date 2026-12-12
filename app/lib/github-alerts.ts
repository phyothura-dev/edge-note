import type MarkdownIt from "markdown-it";

const ALERT_MAP: Record<string, { className: string; title: string }> = {
    NOTE: { className: "note", title: "Note" },
    TIP: { className: "tip", title: "Tip" },
    IMPORTANT: { className: "attention", title: "Important" },
    WARNING: { className: "warning", title: "Warning" },
    CAUTION: { className: "danger", title: "Caution" },
};

const ALERT_REGEX = /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\](?:\r?\n|\s+)?/i;

export function githubAlertsPlugin(md: MarkdownIt) {
    md.core.ruler.after("block", "github-alerts", (state) => {
        const tokens = state.tokens;

        for (let i = 0; i < tokens.length - 3; i++) {
            if (tokens[i].type !== "blockquote_open") continue;

            // Find matching blockquote_close at same nesting level
            const level = tokens[i].level;
            let closeIdx = -1;
            for (let j = i + 1; j < tokens.length; j++) {
                if (tokens[j].type === "blockquote_close" && tokens[j].level === level) {
                    closeIdx = j;
                    break;
                }
            }
            if (closeIdx === -1) continue;

            if (
                tokens[i + 1]?.type !== "paragraph_open" ||
                tokens[i + 2]?.type !== "inline"
            ) {
                continue;
            }

            const inlineToken = tokens[i + 2];
            const match = inlineToken.content.match(ALERT_REGEX);
            if (!match) continue;

            const key = match[1].toUpperCase();
            const meta = ALERT_MAP[key];
            if (!meta) continue;

            // Strip [!TYPE] marker from inline token and its first text child
            inlineToken.content = inlineToken.content.slice(match[0].length);
            if (inlineToken.children && inlineToken.children.length > 0) {
                const firstChild = inlineToken.children[0];
                if (firstChild.type === "text") {
                    firstChild.content = firstChild.content.replace(ALERT_REGEX, "");
                }
                // Remove leading softbreak if [!TYPE] was on its own line
                if (
                    firstChild.type === "text" &&
                    firstChild.content === "" &&
                    inlineToken.children[1]?.type === "softbreak"
                ) {
                    inlineToken.children.splice(0, 2);
                }
            }

            // Convert blockquote_open / close to admonition div
            const openToken = tokens[i];
            openToken.type = "admonition_open";
            openToken.tag = "div";
            openToken.attrSet(
                "class",
                `md-editor-admonition md-editor-admonition-${meta.className}`
            );

            const closeToken = tokens[closeIdx];
            closeToken.type = "admonition_close";
            closeToken.tag = "div";

            // Insert title paragraph right after openToken
            const titleOpen = new state.Token("paragraph_open", "p", 1);
            titleOpen.attrSet("class", "md-editor-admonition-title");
            const titleText = new state.Token("text", "", 0);
            titleText.content = meta.title;
            const titleClose = new state.Token("paragraph_close", "p", -1);

            tokens.splice(i + 1, 0, titleOpen, titleText, titleClose);
            i = closeIdx + 3;
        }
    });
}
