import { Check, Pencil, Plus, Tag, Trash2, X } from "lucide-react";
import { useState } from "react";
import { createPortal } from "react-dom";
import { useRevalidator } from "react-router";
import type { CategoryItem } from "../services/categories.server";
import { cn } from "../lib/utils";
import { Button } from "./ui/Button";
import { useUI } from "./ui/UIProvider";

const PRESET_COLORS = [
    "#005f02",
    "#0284c7",
    "#7c3aed",
    "#db2777",
    "#ea580c",
    "#ca8a04",
    "#475569",
];

interface CategoryManagerModalProps {
    isOpen: boolean;
    onClose: () => void;
    categories: CategoryItem[];
}

export function CategoryManagerModal({
    isOpen,
    onClose,
    categories,
}: CategoryManagerModalProps) {
    const [newName, setNewName] = useState("");
    const [newColor, setNewColor] = useState(PRESET_COLORS[0]);
    const [editingId, setEditingId] = useState<number | null>(null);
    const [editName, setEditName] = useState("");
    const [editColor, setEditColor] = useState(PRESET_COLORS[0]);
    const [isBusy, setIsBusy] = useState(false);

    const revalidator = useRevalidator();
    const { showSnackbar } = useUI();

    if (!isOpen || typeof document === "undefined") return null;

    const handleCreate = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!newName.trim() || isBusy) return;
        setIsBusy(true);
        try {
            const formData = new FormData();
            formData.append("intent", "create");
            formData.append("name", newName.trim());
            formData.append("color", newColor);

            const res = await fetch("/api-categories", {
                method: "POST",
                body: formData,
            });
            const data = (await res.json()) as { ok?: boolean; error?: string };
            if (!res.ok || !data.ok) {
                showSnackbar(data.error || "Failed to create category");
                return;
            }
            setNewName("");
            showSnackbar("Category created");
            revalidator.revalidate();
        } catch {
            showSnackbar("Failed to create category");
        } finally {
            setIsBusy(false);
        }
    };

    const startEdit = (cat: CategoryItem) => {
        setEditingId(cat.id);
        setEditName(cat.name);
        setEditColor(cat.color || PRESET_COLORS[0]);
    };

    const handleUpdate = async (id: number) => {
        if (!editName.trim() || isBusy) return;
        setIsBusy(true);
        try {
            const formData = new FormData();
            formData.append("intent", "update");
            formData.append("id", id.toString());
            formData.append("name", editName.trim());
            formData.append("color", editColor);

            const res = await fetch("/api-categories", {
                method: "POST",
                body: formData,
            });
            const data = (await res.json()) as { ok?: boolean; error?: string };
            if (!res.ok || !data.ok) {
                showSnackbar(data.error || "Failed to update category");
                return;
            }
            setEditingId(null);
            showSnackbar("Category updated");
            revalidator.revalidate();
        } catch {
            showSnackbar("Failed to update category");
        } finally {
            setIsBusy(false);
        }
    };

    const handleDelete = async (id: number, name: string) => {
        if (isBusy) return;
        setIsBusy(true);
        try {
            const formData = new FormData();
            formData.append("intent", "delete");
            formData.append("id", id.toString());

            const res = await fetch("/api-categories", {
                method: "POST",
                body: formData,
            });
            const data = (await res.json()) as { ok?: boolean; error?: string };
            if (!res.ok || !data.ok) {
                showSnackbar(data.error || "Failed to delete category");
                return;
            }
            if (editingId === id) setEditingId(null);
            showSnackbar(`Deleted "${name}"`);
            revalidator.revalidate();
        } catch {
            showSnackbar("Failed to delete category");
        } finally {
            setIsBusy(false);
        }
    };

    return createPortal(
        <div className="fixed inset-0 z-100 flex items-center justify-center p-4 sm:p-6">
            <div
                className="absolute inset-0 bg-black/40 backdrop-blur-sm animate-in fade-in duration-300"
                onClick={onClose}
            />

            <div className="relative w-full max-w-md bg-surface-container-high rounded-4xl shadow-2xl overflow-hidden animate-in zoom-in-95 fade-in duration-200 flex flex-col max-h-[85vh]">
                <div className="flex items-center justify-between px-6 pt-6 pb-4 border-b border-outline-variant/20">
                    <div className="flex items-center gap-3">
                        <div className="p-2.5 rounded-2xl bg-primary-container text-on-primary-container">
                            <Tag className="w-5 h-5" />
                        </div>
                        <div>
                            <h3 className="text-xl font-semibold text-on-surface tracking-tight">
                                Manage Categories
                            </h3>
                            <p className="text-xs text-on-surface-variant">
                                Organize your notes by category
                            </p>
                        </div>
                    </div>
                    <Button
                        type="button"
                        variant="icon"
                        onClick={onClose}
                        icon={<X className="w-5 h-5" />}
                    />
                </div>

                <form
                    onSubmit={handleCreate}
                    className="p-6 pb-4 border-b border-outline-variant/20 space-y-3"
                >
                    <div className="flex items-center gap-2">
                        <input
                            type="text"
                            value={newName}
                            onChange={(e) => setNewName(e.target.value)}
                            placeholder="New category name..."
                            maxLength={40}
                            className="flex-1 h-11 rounded-xl bg-background px-3.5 text-sm text-on-surface ring-1 ring-outline-variant focus:ring-2 focus:ring-primary outline-none"
                        />
                        <Button
                            type="submit"
                            variant="filled"
                            disabled={isBusy || !newName.trim()}
                            className="h-11 px-4 rounded-xl"
                            icon={<Plus className="w-4 h-4" />}
                        >
                            Add
                        </Button>
                    </div>
                    <div className="flex items-center gap-2">
                        <span className="text-xs text-on-surface-variant mr-1">Color:</span>
                        {PRESET_COLORS.map((color) => (
                            <button
                                key={color}
                                type="button"
                                onClick={() => setNewColor(color)}
                                className={cn(
                                    "w-6 h-6 rounded-full transition-transform cursor-pointer flex items-center justify-center",
                                    newColor === color ? "scale-110 ring-2 ring-offset-2 ring-primary" : "opacity-80 hover:opacity-100"
                                )}
                                style={{ backgroundColor: color }}
                                aria-label={`Select color ${color}`}
                            >
                                {newColor === color && <Check className="w-3.5 h-3.5 text-white" />}
                            </button>
                        ))}
                    </div>
                </form>

                <div className="flex-1 overflow-y-auto p-4 space-y-2">
                    {categories.length === 0 ? (
                        <p className="text-sm text-on-surface-variant text-center py-6">
                            No categories yet. Create one above!
                        </p>
                    ) : (
                        categories.map((cat) => (
                            <div
                                key={cat.id}
                                className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-2xl bg-surface-container"
                            >
                                {editingId === cat.id ? (
                                    <div className="flex-1 flex flex-col gap-2">
                                        <div className="flex items-center gap-2">
                                            <input
                                                type="text"
                                                value={editName}
                                                onChange={(e) => setEditName(e.target.value)}
                                                maxLength={40}
                                                className="flex-1 h-9 rounded-lg bg-background px-2.5 text-sm text-on-surface ring-1 ring-primary outline-none"
                                                autoFocus
                                            />
                                            <Button
                                                type="button"
                                                variant="icon"
                                                size="sm"
                                                disabled={isBusy}
                                                onClick={() => handleUpdate(cat.id)}
                                                icon={<Check className="w-4 h-4 text-primary" />}
                                            />
                                            <Button
                                                type="button"
                                                variant="icon"
                                                size="sm"
                                                onClick={() => setEditingId(null)}
                                                icon={<X className="w-4 h-4" />}
                                            />
                                        </div>
                                        <div className="flex items-center gap-1.5">
                                            {PRESET_COLORS.map((color) => (
                                                <button
                                                    key={color}
                                                    type="button"
                                                    onClick={() => setEditColor(color)}
                                                    className={cn(
                                                        "w-5 h-5 rounded-full cursor-pointer",
                                                        editColor === color && "ring-2 ring-offset-1 ring-primary"
                                                    )}
                                                    style={{ backgroundColor: color }}
                                                />
                                            ))}
                                        </div>
                                    </div>
                                ) : (
                                    <>
                                        <div className="flex items-center gap-2.5 min-w-0">
                                            <span
                                                className="w-3 h-3 rounded-full shrink-0"
                                                style={{ backgroundColor: cat.color || "#005f02" }}
                                            />
                                            <span className="text-sm font-medium text-on-surface truncate">
                                                {cat.name}
                                            </span>
                                        </div>
                                        <div className="flex items-center gap-1 shrink-0">
                                            <Button
                                                type="button"
                                                variant="icon"
                                                size="sm"
                                                onClick={() => startEdit(cat)}
                                                title="Edit category"
                                                icon={<Pencil className="w-3.5 h-3.5" />}
                                            />
                                            <Button
                                                type="button"
                                                variant="icon"
                                                size="sm"
                                                disabled={isBusy}
                                                onClick={() => handleDelete(cat.id, cat.name)}
                                                title="Delete category"
                                                className="text-error hover:bg-error/10"
                                                icon={<Trash2 className="w-3.5 h-3.5" />}
                                            />
                                        </div>
                                    </>
                                )}
                            </div>
                        ))
                    )}
                </div>
            </div>
        </div>,
        document.body
    );
}
