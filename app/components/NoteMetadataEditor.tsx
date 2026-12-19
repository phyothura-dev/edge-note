import { Globe, KeyRound, Lock, RotateCcw, Tag, X } from "lucide-react";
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

    const sharePasswordLabel =
        hasExistingSharePassword && removeSharePassword
            ? "Password Removed"
            : hasExistingSharePassword
                ? "New Password (Set)"
                : "Share Password";

    return (
        <div className="shrink-0 pt-4 px-4">
            <input
                type="hidden"
                name="removeSharePassword"
                value={removeSharePassword ? "true" : "false"}
            />
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 md:gap-4">
                <div className={isPublic ? "md:col-span-4" : "md:col-span-3"}>
                    <Input
                        name="title"
                        label="Title"
                        placeholder="Note Title"
                        value={title}
                        onChange={(e) => onTitleChange(e.target.value)}
                        error={errors?.title}
                    />
                </div>
                <div className={isPublic ? "md:col-span-4" : "md:col-span-2"}>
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
                <div className="md:col-span-2">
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
                <div className="md:col-span-2">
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
                {!isPublic && (
                    <div className="md:col-span-3">
                        <Input
                            type="password"
                            name="sharePassword"
                            label={sharePasswordLabel}
                            autoComplete="new-password"
                            value={sharePassword}
                            onChange={(e) => {
                                onSharePasswordChange(e.target.value);
                                if (e.target.value && removeSharePassword) {
                                    onRemoveSharePasswordChange(false);
                                }
                            }}
                            error={errors?.sharePassword}
                            icon={
                                <KeyRound
                                    className={
                                        hasExistingSharePassword && !removeSharePassword
                                            ? "w-4 h-4 text-primary"
                                            : "w-4 h-4"
                                    }
                                />
                            }
                            endAction={
                                hasExistingSharePassword ? (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            const next = !removeSharePassword;
                                            onRemoveSharePasswordChange(next);
                                            if (next) onSharePasswordChange("");
                                        }}
                                        title={removeSharePassword ? "Keep existing password" : "Remove share password"}
                                        aria-label={removeSharePassword ? "Keep existing password" : "Remove share password"}
                                        className="p-2 rounded-full text-on-surface-variant hover:bg-surface-container-high hover:text-error transition-colors cursor-pointer"
                                    >
                                        {removeSharePassword ? (
                                            <RotateCcw className="w-4 h-4 text-primary" />
                                        ) : (
                                            <X className="w-4 h-4" />
                                        )}
                                    </button>
                                ) : undefined
                            }
                        />
                    </div>
                )}
            </div>
        </div>
    );
}
