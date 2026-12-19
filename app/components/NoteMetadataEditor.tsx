import { Globe, KeyRound, Lock, Tag, X } from "lucide-react";
import type { CategoryItem } from "../services/categories.server";
import { Input } from "./ui/Input";
import { Select } from "./ui/Select";

interface NoteMetadataEditorProps {
    title: string;
    isPublic: boolean;
    slug: string;
    categoryId: string;
    categories: CategoryItem[];
    sharePassword: string;
    hasExistingSharePassword: boolean;
    removeSharePassword: boolean;
    errors?: {
        title?: string;
        slug?: string;
        sharePassword?: string;
    };
    onTitleChange: (val: string) => void;
    onSlugChange: (val: string) => void;
    onIsPublicChange: (val: boolean) => void;
    onCategoryChange: (val: string) => void;
    onSharePasswordChange: (val: string) => void;
    onRemoveSharePasswordChange: (val: boolean) => void;
}

export function NoteMetadataEditor({
    title,
    isPublic,
    slug,
    categoryId,
    categories,
    sharePassword,
    hasExistingSharePassword,
    removeSharePassword,
    errors,
    onTitleChange,
    onSlugChange,
    onIsPublicChange,
    onCategoryChange,
    onSharePasswordChange,
    onRemoveSharePasswordChange,
}: NoteMetadataEditorProps) {
    const categoryOptions = [
        { label: "Uncategorized", value: "", icon: <Tag className="w-4 h-4" /> },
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

    const selectedCat = categories.find((c) => c.id.toString() === categoryId);
    const isProtectedActive =
        !isPublic &&
        (sharePassword.trim().length > 0 || (hasExistingSharePassword && !removeSharePassword));
    const isSlugRequired = isPublic || isProtectedActive;

    return (
        <div className="shrink-0 pt-4 px-4 space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-6 gap-4 md:gap-5">
                <div className="md:col-span-2">
                    <Input
                        name="title"
                        label="Title"
                        placeholder="Note Title"
                        value={title}
                        onChange={(e) => onTitleChange(e.target.value)}
                        error={errors?.title}
                    />
                </div>
                <div className="md:col-span-2">
                    <Select
                        name="categoryId"
                        label="Category"
                        value={categoryId}
                        onChange={onCategoryChange}
                        icon={
                            selectedCat ? (
                                <span
                                    className="w-3.5 h-3.5 rounded-full inline-block"
                                    style={{ backgroundColor: selectedCat.color || "#005f02" }}
                                />
                            ) : (
                                <Tag className="w-5 h-5" />
                            )
                        }
                        options={categoryOptions}
                    />
                </div>
                <div className="md:col-span-1">
                    <Select
                        name="isPublic"
                        label="Privacy"
                        value={isPublic ? "true" : "false"}
                        onChange={(val) => onIsPublicChange(val === "true")}
                        icon={isPublic ? <Globe className="w-5 h-5" /> : <Lock className="w-5 h-5" />}
                        options={[
                            { label: "Private", value: "false", icon: <Lock className="w-4 h-4" /> },
                            { label: "Public", value: "true", icon: <Globe className="w-4 h-4" /> },
                        ]}
                    />
                </div>
                <div className="md:col-span-1">
                    <Input
                        name="slug"
                        label={isSlugRequired ? "Slug (Required)" : "Slug"}
                        placeholder="custom-slug"
                        value={slug}
                        onChange={(e) => onSlugChange(e.target.value)}
                        error={errors?.slug}
                        required={isSlugRequired}
                    />
                </div>
            </div>

            {!isPublic && (
                <div className="flex flex-col sm:flex-row sm:items-center gap-3 px-4 py-2.5 rounded-2xl bg-surface-container/60 border border-outline-variant/20">
                    <input
                        type="hidden"
                        name="removeSharePassword"
                        value={removeSharePassword ? "true" : "false"}
                    />
                    <div className="flex items-center gap-2 text-xs font-semibold text-on-surface-variant shrink-0">
                        <KeyRound className="w-4 h-4 text-primary" />
                        <span>Share Password</span>
                        {hasExistingSharePassword && !removeSharePassword && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-primary-container text-on-primary-container text-[10px] font-bold">
                                Active
                            </span>
                        )}
                    </div>
                    <div className="flex-1 max-w-sm">
                        <input
                            type="password"
                            name="sharePassword"
                            value={sharePassword}
                            onChange={(e) => {
                                onSharePasswordChange(e.target.value);
                                if (e.target.value && removeSharePassword) {
                                    onRemoveSharePasswordChange(false);
                                }
                            }}
                            autoComplete="new-password"
                            placeholder={
                                hasExistingSharePassword && !removeSharePassword
                                    ? "Enter new password to change..."
                                    : "Optional password to share this private note"
                            }
                            className="w-full h-9 rounded-xl bg-background px-3 text-sm text-on-surface ring-1 ring-outline-variant/60 focus:ring-2 focus:ring-primary outline-none placeholder:text-on-surface-variant/60"
                        />
                        {errors?.sharePassword && (
                            <p className="mt-1 text-xs text-error">{errors.sharePassword}</p>
                        )}
                    </div>
                    {hasExistingSharePassword && (
                        <button
                            type="button"
                            onClick={() => {
                                const next = !removeSharePassword;
                                onRemoveSharePasswordChange(next);
                                if (next) onSharePasswordChange("");
                            }}
                            className="inline-flex items-center gap-1 text-xs font-semibold px-3 py-1.5 rounded-full bg-surface-container-high hover:bg-error-container hover:text-on-error-container text-on-surface-variant transition-colors cursor-pointer shrink-0"
                        >
                            {removeSharePassword ? (
                                <span>Keep Password</span>
                            ) : (
                                <>
                                    <X className="w-3.5 h-3.5" />
                                    <span>Remove</span>
                                </>
                            )}
                        </button>
                    )}
                </div>
            )}
        </div>
    );
}
