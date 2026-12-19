import { ArrowLeft, FileUp, Loader2, RotateCcw, Save } from "lucide-react";
import "md-editor-rt/lib/style.css";
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Form, Link, useNavigation, useSubmit } from "react-router";
import { useContentWidth } from "../hooks/useContentWidth";
import { type NoteDraftData, useNoteDraft } from "../hooks/useNoteDraft";
import { useResolvedTheme } from "../hooks/useResolvedTheme";
import { cn } from "../lib/utils";
import type { CategoryItem } from "../services/categories.server";
import { NoteMetadataEditor } from "./NoteMetadataEditor";
import { ThemeToggle } from "./theme-toggle";
import { WidthToggle } from "./WidthToggle";
import { AppBar } from "./ui/AppBar";
import { Button } from "./ui/Button";
import { useUI } from "./ui/UIProvider";

let editorConfigured = false;
const LazyMdEditor = lazy(async () => {
    const [{ MdEditor, config }, { lineNumbers }] = await Promise.all([
        import("md-editor-rt"),
        import("@codemirror/view"),
    ]);
    if (!editorConfigured) {
        editorConfigured = true;
        config({
            codeMirrorExtensions(extensions) {
                return [
                    ...extensions,
                    {
                        type: "lineNumbers",
                        extension: lineNumbers(),
                    },
                ];
            },
        });
    }
    return { default: MdEditor };
});

interface NoteEditorLayoutProps {
    title: string;
    backLink: string;
    formId: string;
    draftKey?: string;
    isSubmitting: boolean;
    initialTitle?: string;
    initialSlug?: string;
    initialContent?: string;
    initialIsPublic?: boolean;
    initialCategoryId?: string;
    initialHasSharePassword?: boolean;
    categories?: CategoryItem[];
    errors?: {
        title?: string;
        slug?: string;
        content?: string;
        sharePassword?: string;
        global?: string;
    };
}

export function NoteEditorLayout({
    title,
    backLink,
    formId,
    draftKey,
    isSubmitting,
    initialTitle = "",
    initialSlug = "",
    initialContent = "",
    initialIsPublic = false,
    initialCategoryId = "",
    initialHasSharePassword = false,
    categories = [],
    errors,
}: NoteEditorLayoutProps) {
    const [noteTitle, setNoteTitle] = useState(initialTitle);
    const [slug, setSlug] = useState(initialSlug);
    const [content, setContent] = useState(initialContent);
    const [isPublic, setIsPublic] = useState(initialIsPublic);
    const [categoryId, setCategoryId] = useState(initialCategoryId);
    const [sharePassword, setSharePassword] = useState("");
    const [removeSharePassword, setRemoveSharePassword] = useState(false);
    const [isPreviewEnabled, setIsPreviewEnabled] = useState(true);
    const [isMounted, setIsMounted] = useState(false);
    const resolvedTheme = useResolvedTheme();
    const { maxWidthClass } = useContentWidth("wide");
    const submit = useSubmit();
    const navigation = useNavigation();
    const { showSnackbar, showModal } = useUI();
    const fileInputRef = useRef<HTMLInputElement>(null);

    const initialValues = useMemo<NoteDraftData>(() => ({
        title: initialTitle,
        slug: initialSlug,
        content: initialContent,
        isPublic: initialIsPublic,
        categoryId: initialCategoryId,
    }), [initialTitle, initialSlug, initialContent, initialIsPublic, initialCategoryId]);

    const currentValues = useMemo<NoteDraftData>(() => ({
        title: noteTitle,
        slug,
        content,
        isPublic,
        categoryId,
    }), [noteTitle, slug, content, isPublic, categoryId]);

    const handleRestoreDraft = useCallback((draft: NoteDraftData) => {
        setNoteTitle(draft.title);
        setSlug(draft.slug);
        setContent(draft.content);
        setIsPublic(draft.isPublic);
        setCategoryId(draft.categoryId ?? "");
    }, []);

    const {
        hasDraft,
        restoredFromCache,
        clearDraft,
        discardDraft,
    } = useNoteDraft({
        draftKey: draftKey || formId,
        initialValues,
        currentValues,
        onRestore: handleRestoreDraft,
    });

    const restoredNotifiedRef = useRef(false);
    useEffect(() => {
        if (restoredFromCache && !restoredNotifiedRef.current) {
            restoredNotifiedRef.current = true;
            showSnackbar("Unsaved draft restored");
        }
    }, [restoredFromCache, showSnackbar]);

    // Clear draft only when form submission succeeds and redirects
    const wasSubmittingRef = useRef(false);
    useEffect(() => {
        if (navigation.state === "submitting") {
            wasSubmittingRef.current = true;
        } else if (wasSubmittingRef.current && navigation.state === "loading") {
            wasSubmittingRef.current = false;
            clearDraft();
        } else if (navigation.state === "idle") {
            wasSubmittingRef.current = false;
        }
    }, [navigation.state, clearDraft]);

    const handleDiscardDraft = () => {
        discardDraft();
        showSnackbar("Draft discarded");
    };

    const applyImportedFile = async (file: File) => {
        try {
            const text = await file.text();
            const baseName = file.name.replace(/\.(md|markdown|txt)$/i, "");
            if (!noteTitle.trim() && baseName) {
                setNoteTitle(baseName);
            }
            setContent(text);
            showSnackbar(`Imported ${file.name}`);
        } catch {
            showSnackbar("Failed to read file");
        }
    };

    const handleFileImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        e.target.value = "";
        if (!file) return;

        if (content.trim().length > 0) {
            showModal({
                title: "Replace current content?",
                description: `Importing "${file.name}" will replace the current note content in the editor.`,
                confirmText: "Replace",
                icon: <FileUp className="w-6 h-6" />,
                onConfirm: () => {
                    void applyImportedFile(file);
                },
            });
            return;
        }

        await applyImportedFile(file);
    };

    const handleSave = () => {
        const form = document.getElementById(formId) as HTMLFormElement;
        if (form) {
            submit(form);
        }
    };

    useEffect(() => {
        setIsMounted(true);
        const checkMobile = () => {
            setIsPreviewEnabled(window.innerWidth >= 768);
        };
        checkMobile();
        window.addEventListener('resize', checkMobile);
        return () => window.removeEventListener('resize', checkMobile);
    }, []);

    useEffect(() => {
        if (errors?.global) {
            showSnackbar(errors.global);
        }
    }, [errors?.global, showSnackbar]);

    return (
        <div className="flex flex-col h-screen bg-background">
            <AppBar
                className="bg-background/80 backdrop-blur-md px-4"
                title={
                    <div className="flex items-center gap-3">
                        <span>{title}</span>
                        {hasDraft && (
                            <span className="hidden sm:inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-0.5 rounded-full bg-secondary-container text-on-secondary-container">
                                Draft saved
                            </span>
                        )}
                    </div>
                }
                startAction={
                    <Link to={backLink} viewTransition tabIndex={-1}>
                        <Button variant="icon" icon={<ArrowLeft className="w-6 h-6" />} />
                    </Link>
                }
                endAction={
                    <div className="flex items-center gap-2 pe-2">
                        <input
                            ref={fileInputRef}
                            type="file"
                            accept=".md,.markdown,.txt,text/markdown,text/plain"
                            className="hidden"
                            onChange={handleFileImport}
                        />
                        {hasDraft && (
                            <Button
                                type="button"
                                variant="text"
                                size="sm"
                                onClick={handleDiscardDraft}
                                title="Discard unsaved draft"
                                icon={<RotateCcw className="w-4 h-4" />}
                                className="text-on-surface-variant hover:text-error"
                            >
                                <span className="hidden sm:inline">Discard</span>
                            </Button>
                        )}
                        <Button
                            type="button"
                            variant="tonal"
                            size="md"
                            onClick={() => fileInputRef.current?.click()}
                            title="Import Markdown file"
                            icon={<FileUp className="w-4 h-4" />}
                        >
                            <span className="hidden sm:inline">Import</span>
                        </Button>
                        <Link to={backLink} className="hidden md:block" viewTransition tabIndex={-1}>
                            <Button variant="text">Cancel</Button>
                        </Link>
                        <Button
                            form={formId}
                            type="submit"
                            disabled={isSubmitting}
                            variant="filled"
                            icon={isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                        >
                            Save
                        </Button>
                        <WidthToggle defaultWidth="wide" />
                        <ThemeToggle />
                    </div>
                }
            />

            <main className={cn("flex-1 w-full pb-4 md:pb-6 mx-auto overflow-hidden flex flex-col transition-all duration-300", maxWidthClass)}>
                <Form method="post" id={formId} className="flex flex-col gap-6 h-full">
                    <NoteMetadataEditor
                        title={noteTitle}
                        isPublic={isPublic}
                        slug={slug}
                        categoryId={categoryId}
                        categories={categories}
                        sharePassword={sharePassword}
                        hasExistingSharePassword={initialHasSharePassword}
                        removeSharePassword={removeSharePassword}
                        errors={errors}
                        onTitleChange={setNoteTitle}
                        onSlugChange={setSlug}
                        onIsPublicChange={setIsPublic}
                        onCategoryChange={setCategoryId}
                        onSharePasswordChange={setSharePassword}
                        onRemoveSharePasswordChange={setRemoveSharePassword}
                    />

                    <div className="flex-1 min-h-0 overflow-hidden px-4 py-1.5 mb-2 flex flex-col">
                        <input type="hidden" name="content" value={content} />
                        <div className={cn(
                            "flex-1 min-h-0 transition-all rounded-2xl overflow-hidden ring-1",
                            errors?.content ? "ring-error" : "ring-outline"
                        )}>
                            {isMounted ? (
                                <Suspense
                                    fallback={
                                        <div className="h-full w-full flex items-center justify-center bg-background text-on-surface-variant text-sm gap-2">
                                            <Loader2 className="w-4 h-4 animate-spin" />
                                            <span>Loading editor...</span>
                                        </div>
                                    }
                                >
                                    <LazyMdEditor
                                        key={`editor-${resolvedTheme}-${isPreviewEnabled}`}
                                        value={content}
                                        onChange={setContent}
                                        theme={resolvedTheme}
                                        language="en-US"
                                        className="h-full! bg-background! prose"
                                        preview={isPreviewEnabled}
                                        noPrettier={false}
                                        noUploadImg={true}
                                        inputBoxWidth="60%"
                                        toolbarsExclude={['github']}
                                        codeTheme="github"
                                        previewTheme="github"
                                        onSave={handleSave}
                                    />
                                </Suspense>
                            ) : (
                                <div className="h-full w-full flex items-center justify-center bg-background text-on-surface-variant text-sm gap-2">
                                    <Loader2 className="w-4 h-4 animate-spin" />
                                    <span>Loading editor...</span>
                                </div>
                            )}
                        </div>
                        {errors?.content && (
                            <p className="mt-2 text-xs text-error ml-4 animate-in fade-in slide-in-from-top-1 duration-200">
                                {errors.content}
                            </p>
                        )}
                    </div>
                </Form>
            </main>
        </div>
    );
}
