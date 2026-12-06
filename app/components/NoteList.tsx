import { useCallback } from 'react';
import { useNavigate } from 'react-router';
import { useSelectionMode } from '../hooks/useSelection';
import { NoteCard, type Note } from './NoteCard';
import { NoteListEmptyState } from './NoteListEmptyState';
import { Pagination } from './Pagination';

type SelectionResult = ReturnType<typeof useSelectionMode>;

interface NoteListProps {
    notes: Note[];
    page: number;
    totalPages: number;
    totalNotes: number;
    pageSize: number;
    containerRef: React.RefObject<HTMLDivElement | null>;
    selection: SelectionResult;
    onPageChange: (page: number) => void;
    children?: React.ReactNode;
}

export function NoteList({
    notes,
    page,
    totalPages,
    totalNotes,
    pageSize,
    containerRef,
    selection,
    onPageChange,
    children
}: NoteListProps) {
    const navigate = useNavigate();

    const {
        isSelectionMode,
        selectedIds,
        selectionBox,
        handleMouseDown,
        toggleSelection,
        startSelectionMode,
    } = selection;

    const handleNoteClick = useCallback((note: Note) => {
        if (isSelectionMode) {
            toggleSelection(note.id.toString());
        } else {
            navigate(`/${note.id}`, { viewTransition: true });
        }
    }, [isSelectionMode, toggleSelection, navigate]);

    const handleNoteLongPress = useCallback((note: Note) => {
        if (!isSelectionMode) {
            startSelectionMode(note.id.toString());
        } else {
            toggleSelection(note.id.toString());
        }
    }, [isSelectionMode, startSelectionMode, toggleSelection]);

    return (
        <div className="flex flex-col h-full w-full bg-background text-on-background relative">
            <div
                className="flex-1 overflow-y-auto relative scroll-smooth"
                ref={containerRef}
                onMouseDown={handleMouseDown}
            >
                {children}

                <div className="max-w-7xl mx-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 md:gap-6 p-4 md:p-6">
                    {notes.map((note) => (
                        <NoteCard
                            key={note.id}
                            note={note}
                            onClick={handleNoteClick}
                            onLongPress={handleNoteLongPress}
                            selected={selectedIds.has(note.id.toString())}
                        />
                    ))}

                    {notes.length === 0 && (
                        <NoteListEmptyState />
                    )}
                </div>

                <Pagination
                    page={page}
                    totalPages={totalPages}
                    totalNotes={totalNotes}
                    pageSize={pageSize}
                    onPageChange={onPageChange}
                />

                {/* Selection Box */}
                {selectionBox && (
                    <div
                        className="absolute bg-primary/20 border border-primary/50 pointer-events-none z-40 transition-none rounded-sm"
                        style={{
                            left: selectionBox.x,
                            top: selectionBox.y,
                            width: selectionBox.width,
                            height: selectionBox.height,
                        }}
                    />
                )}
            </div>
        </div>
    );
}
