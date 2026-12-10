import { FolderPlus, Save, Trash2 } from 'lucide-react';
import type React from 'react';
import { useState } from 'react';
import { Badge, Button, Input, Separator } from '@/components/ui/primitives';
import { cn } from '@/lib/cn';
import { useEditorStore } from '@/store/editorStore';

const formatUpdatedAt = (iso: string): string => {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    return iso;
  }
  return parsed.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
};

/**
 * Diagrams management panel for creating, saving, switching, and deleting diagrams.
 */
export const DiagramsPanel = () => {
  const diagramId = useEditorStore((s) => s.diagramId);
  const savedDiagrams = useEditorStore((s) => s.savedDiagrams);
  const createNewDiagram = useEditorStore((s) => s.createNewDiagram);
  const openDiagram = useEditorStore((s) => s.openDiagram);
  const saveCurrentDiagram = useEditorStore((s) => s.saveCurrentDiagram);
  const deleteDiagramById = useEditorStore((s) => s.deleteDiagramById);

  const [newTitle, setNewTitle] = useState('');

  const handleCreate = (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = newTitle.trim();
    void createNewDiagram(trimmed.length > 0 ? trimmed : undefined);
    setNewTitle('');
  };

  return (
    <div className="flex flex-col gap-3">
      <form onSubmit={handleCreate} className="flex items-center gap-1.5">
        <Input
          value={newTitle}
          onChange={(event) => setNewTitle(event.target.value)}
          placeholder="New diagram title..."
          aria-label="New diagram title"
        />
        <Button type="submit" variant="default" size="sm" className="shrink-0">
          <FolderPlus className="h-3.5 w-3.5" />
          New
        </Button>
      </form>

      <Button
        variant="secondary"
        size="sm"
        className="w-full justify-center"
        onClick={() => void saveCurrentDiagram()}
      >
        <Save className="h-3.5 w-3.5" />
        Save Current Diagram
      </Button>

      <Separator />

      <div className="flex items-center justify-between text-[11px] font-medium text-[var(--text-muted)]">
        <span>Saved Diagrams</span>
        <span>{savedDiagrams.length}</span>
      </div>

      {savedDiagrams.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[var(--border-subtle)] p-4 text-center text-xs text-[var(--text-muted)]">
          No saved diagrams yet. Save the current workspace or create a new diagram above.
        </div>
      ) : (
        <ul className="flex flex-col gap-1.5">
          {savedDiagrams.map((item) => {
            const isActive = item.id === diagramId;
            return (
              <li
                key={item.id}
                className={cn(
                  'group flex items-center gap-1.5 rounded-xl border p-2 transition-colors',
                  isActive
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                    : 'border-[var(--border-subtle)] bg-[var(--surface-subtle)] hover:bg-[var(--surface-hover)]'
                )}
              >
                <button
                  type="button"
                  onClick={() => void openDiagram(item.id)}
                  className="min-w-0 flex-1 text-left focus:outline-none cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-medium text-[var(--text-primary)]">
                      {item.title}
                    </span>
                    <Badge
                      variant={item.source === 'server' ? 'success' : 'neutral'}
                      className="shrink-0 text-[10px]"
                    >
                      {item.source === 'server' ? 'Server' : 'Local'}
                    </Badge>
                  </div>
                  <div className="mt-0.5 flex items-center gap-2 text-[11px] text-[var(--text-muted)]">
                    <span>rev #{item.revision}</span>
                    <span>•</span>
                    <span className="truncate">{formatUpdatedAt(item.updatedAt)}</span>
                  </div>
                </button>
                <button
                  type="button"
                  aria-label={`Delete ${item.title}`}
                  onClick={() => void deleteDiagramById(item.id)}
                  className={cn(
                    'flex h-7 w-7 shrink-0 items-center justify-center rounded-lg',
                    'text-[var(--text-muted)] transition-colors hover:bg-rose-500/15 hover:text-rose-400',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] cursor-pointer'
                  )}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};
