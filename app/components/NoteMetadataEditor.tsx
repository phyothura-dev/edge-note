import { Globe, Lock, Tag } from "lucide-react";
import type { CategoryItem } from "../services/categories.server";
import { Input } from "./ui/Input";
import { Select } from "./ui/Select";

interface NoteMetadataEditorProps {
    title: string;
    isPublic: boolean;
    slug: string;
    categoryId: string;
    categories: CategoryItem[];
    errors?: {
        title?: string;
        slug?: string;
    };
    onTitleChange: (val: string) => void;
    onSlugChange: (val: string) => void;
    onIsPublicChange: (val: boolean) => void;
    onCategoryChange: (val: string) => void;
}

export function NoteMetadataEditor({
    title,
    isPublic,
    slug,
    categoryId,
    categories,
    errors,
    onTitleChange,
    onSlugChange,
    onIsPublicChange,
    onCategoryChange,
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

    return (
        <div className="grid grid-cols-1 md:grid-cols-6 gap-4 md:gap-5 shrink-0 pt-4 px-4 md:pt-4 md:px-4">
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
                    label={isPublic ? "Slug (Required)" : "Slug"}
                    placeholder="custom-slug"
                    value={slug}
                    onChange={(e) => onSlugChange(e.target.value)}
                    error={errors?.slug}
                    required={isPublic}
                />
            </div>
        </div>
    );
}
