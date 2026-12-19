import { eq } from "drizzle-orm";
import { Download, FileText, KeyRound, Lock } from "lucide-react";
import { useEffect } from "react";
import { data, Form, redirect, useActionData, useNavigation } from "react-router";
import { APP_CONFIG } from "~/config";
import { verifySharePassword } from "~/lib/crypto.server";
import { buildMarkdownFilename, downloadTextFile } from "~/lib/markdown";
import { NotePublicViewer } from "../components/NotePublicViewer";
import { ThemeToggle } from "../components/theme-toggle";
import { WidthToggle } from "../components/WidthToggle";
import { AppBar } from "../components/ui/AppBar";
import { Button } from "../components/ui/Button";
import { Input } from "../components/ui/Input";
import { useUI } from "../components/ui/UIProvider";
import { notes } from "../drizzle/schema";
import { getDB } from "../services/db.server";
import {
    getSession,
    getShareAccessSession,
    grantShareAccess,
    hasShareAccess,
} from "../services/session.server";
import type { Route } from "./+types/note-public-view";

export function meta({ data: loaderData }: Route.MetaArgs) {
    if (!loaderData) {
        return [{ title: `Note Not Found - ${APP_CONFIG.name}` }];
    }
    if (loaderData.locked) {
        return [
            { title: `Protected Note - ${APP_CONFIG.name}` },
            { name: "robots", content: "noindex, nofollow" },
        ];
    }
    if (!loaderData.note) {
        return [{ title: `Note Not Found - ${APP_CONFIG.name}` }];
    }
    const tags = [
        { title: `${loaderData.note.title} - ${APP_CONFIG.name}` },
        { name: "description", content: `Shared view of: ${loaderData.note.title}` },
    ];
    if (loaderData.isProtected) {
        tags.push({ name: "robots", content: "noindex, nofollow" });
    }
    return tags;
}

export async function loader({ request, params, context }: Route.LoaderArgs) {
    const db = getDB(context.cloudflare.env);
    const slug = params.slug;

    if (!slug) {
        throw new Response("Not Found", { status: 404 });
    }

    const result = await db
        .select({
            title: notes.title,
            content: notes.content,
            slug: notes.slug,
            isPublic: notes.isPublic,
            sharePasswordHash: notes.sharePasswordHash,
        })
        .from(notes)
        .where(eq(notes.slug, slug))
        .limit(1);

    const note = result[0];

    if (!note) {
        throw new Response("Not Found", { status: 404 });
    }

    if (note.isPublic) {
        return {
            locked: false as const,
            isProtected: false,
            slug,
            note: {
                title: note.title,
                content: note.content,
                slug: note.slug,
            },
        };
    }

    if (!note.sharePasswordHash) {
        throw new Response("Not Found", { status: 404 });
    }

    const [ownerSession, shareSession] = await Promise.all([
        getSession(request, context.cloudflare.env),
        getShareAccessSession(request, context.cloudflare.env),
    ]);

    const unlocked =
        !!ownerSession.isLoggedIn ||
        hasShareAccess(shareSession, slug, note.sharePasswordHash);

    if (!unlocked) {
        return data(
            {
                locked: true as const,
                isProtected: true,
                slug,
                note: null,
            },
            {
                headers: {
                    "Cache-Control": "private, no-store",
                },
            }
        );
    }

    return data(
        {
            locked: false as const,
            isProtected: true,
            slug,
            note: {
                title: note.title,
                content: note.content,
                slug: note.slug,
            },
        },
        {
            headers: {
                "Cache-Control": "private, no-store",
            },
        }
    );
}

export async function action({ request, params, context }: Route.ActionArgs) {
    const slug = params.slug;
    if (!slug) {
        throw new Response("Not Found", { status: 404 });
    }

    const formData = await request.formData();
    const password = ((formData.get("password") as string | null) || "").trim();

    if (!password) {
        return data({ error: "Please enter the password.", _t: Date.now() }, { status: 400 });
    }

    const db = getDB(context.cloudflare.env);
    const result = await db
        .select({
            slug: notes.slug,
            isPublic: notes.isPublic,
            sharePasswordHash: notes.sharePasswordHash,
        })
        .from(notes)
        .where(eq(notes.slug, slug))
        .limit(1);

    const note = result[0];
    if (!note || note.isPublic || !note.sharePasswordHash) {
        throw new Response("Not Found", { status: 404 });
    }

    const isValid = await verifySharePassword(password, note.sharePasswordHash);
    if (!isValid) {
        return data({ error: "Incorrect password. Please try again.", _t: Date.now() }, { status: 401 });
    }

    const shareSession = await getShareAccessSession(request, context.cloudflare.env);
    const cookie = await grantShareAccess(shareSession, slug, note.sharePasswordHash);

    return redirect(`/s/${slug}`, {
        headers: {
            "Set-Cookie": cookie || "",
            "Cache-Control": "private, no-store",
        },
    });
}

export default function NotePublicView({ loaderData }: Route.ComponentProps) {
    const actionData = useActionData<typeof action>();
    const navigation = useNavigation();
    const { showSnackbar } = useUI();
    const isSubmitting = navigation.state === "submitting";

    useEffect(() => {
        if (actionData?.error) {
            showSnackbar(actionData.error);
        }
    }, [actionData, showSnackbar]);

    if (loaderData.locked || !loaderData.note) {
        return (
            <div className="min-h-screen flex flex-col bg-background">
                <AppBar
                    className="bg-background/80 backdrop-blur-md px-4"
                    title={
                        <div className="flex gap-3 items-center">
                            <img src="/favicon.svg" alt={APP_CONFIG.name} className="h-10 w-10" />
                            <span className="font-bold text-xl leading-tight tracking-tight text-primary">
                                {APP_CONFIG.name}
                            </span>
                        </div>
                    }
                    endAction={<ThemeToggle />}
                />

                <div className="flex-1 flex items-center justify-center p-4">
                    <div className="w-full max-w-md p-8 rounded-4xl bg-surface-container border border-outline-variant/20 shadow-sm">
                        <div className="flex flex-col items-center text-center mb-8">
                            <div className="p-4 rounded-3xl bg-primary-container text-on-primary-container mb-4">
                                <KeyRound className="w-8 h-8" />
                            </div>
                            <h1 className="text-2xl font-bold text-on-surface tracking-tight">
                                Password Protected
                            </h1>
                            <p className="text-sm text-on-surface-variant mt-2">
                                Enter the password to view this shared note.
                            </p>
                        </div>

                        <Form method="post" className="space-y-5">
                            <Input
                                label="Password"
                                name="password"
                                type="password"
                                autoFocus
                                required
                                error={actionData?.error}
                            />
                            <Button
                                type="submit"
                                variant="filled"
                                size="lg"
                                disabled={isSubmitting}
                                className="w-full h-12 text-base font-bold"
                                icon={<Lock className="w-4 h-4" />}
                            >
                                {isSubmitting ? "Unlocking..." : "Unlock Note"}
                            </Button>
                        </Form>
                    </div>
                </div>
            </div>
        );
    }

    const { note } = loaderData;

    return (
        <div className="min-h-screen flex flex-col">
            <AppBar
                className="bg-background/80 backdrop-blur-md px-4"
                title={
                    <div className="flex gap-3 items-center">
                        <img src="/favicon.svg" alt={APP_CONFIG.name} className="h-10 w-10" />
                        <span className="font-bold text-xl leading-tight tracking-tight text-primary">{APP_CONFIG.name}</span>
                        {loaderData.isProtected && (
                            <span className="hidden sm:inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-surface-container-high text-on-surface-variant">
                                <KeyRound className="w-3 h-3 text-primary" />
                                Protected
                            </span>
                        )}
                    </div>
                }
                endAction={
                    <div className="flex items-center gap-2">
                        {note.slug && (
                            <Button
                                variant="tonal"
                                icon={<FileText className="w-4 h-4" />}
                                onClick={() => window.open(`/raw/s/${note.slug}`, '_blank')}
                            >
                                <span className="hidden md:inline">Raw</span>
                            </Button>
                        )}
                        <Button
                            variant="tonal"
                            icon={<Download className="w-4 h-4" />}
                            title="Export as Markdown (.md)"
                            onClick={() => downloadTextFile(buildMarkdownFilename(note.title, note.slug), note.content)}
                        >
                            <span className="hidden md:inline">Export</span>
                        </Button>
                        <WidthToggle defaultWidth="standard" />
                        <ThemeToggle />
                    </div>
                }
            />

            <NotePublicViewer title={note.title || "Untitled"} content={note.content} />
        </div>
    );
}
