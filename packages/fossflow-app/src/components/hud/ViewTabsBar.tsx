import { Copy, Play, Plus, Trash2 } from 'lucide-react';
import type React from 'react';
import { useEffect, useRef, useState } from 'react';
import { Tooltip, TooltipProvider } from '@/components/ui/primitives';
import { cn } from '@/lib/cn';
import { useEditorStore } from '@/store/editorStore';

const resolveLeftOffsetClass = (sidebarCollapsed: boolean, hasOpenDrawer: boolean): string => {
  if (hasOpenDrawer) {
    return sidebarCollapsed ? 'left-[388px]' : 'left-[576px]';
  }
  return sidebarCollapsed ? 'left-[92px]' : 'left-[272px]';
};

/**
 * Floating top-left multi-view tab bar dynamically offset away from the sidebar,
 * optional open drawer, and right selection inspector.
 */
export const ViewTabsBar = () => {
  const views = useEditorStore((s) => s.document.views);
  const activeViewId = useEditorStore((s) => s.activeViewId);
  const sidebarCollapsed = useEditorStore((s) => s.settings.sidebarCollapsed);
  const activePanel = useEditorStore((s) => s.activePanel);
  const selection = useEditorStore((s) => s.selection);

  const setActiveView = useEditorStore((s) => s.setActiveView);
  const createView = useEditorStore((s) => s.createView);
  const renameView = useEditorStore((s) => s.renameView);
  const deleteView = useEditorStore((s) => s.deleteView);
  const enterPresentation = useEditorStore((s) => s.enterPresentation);

  const [editingViewId, setEditingViewId] = useState<string | null>(null);
  const [nameDraft, setNameDraft] = useState('');
  const renameInputRef = useRef<HTMLInputElement>(null);
  const cancellingRef = useRef(false);

  useEffect(() => {
    if (editingViewId) {
      renameInputRef.current?.focus();
      renameInputRef.current?.select();
    }
  }, [editingViewId]);

  const startRename = (viewId: string, currentName: string) => {
    cancellingRef.current = false;
    setEditingViewId(viewId);
    setNameDraft(currentName);
  };

  const commitRename = (viewId: string, currentName: string) => {
    if (cancellingRef.current) {
      cancellingRef.current = false;
      setEditingViewId(null);
      return;
    }
    const trimmed = nameDraft.trim();
    if (trimmed.length > 0 && trimmed !== currentName) {
      renameView(viewId, trimmed);
    }
    setEditingViewId(null);
  };

  const handleRenameKeyDown = (
    event: React.KeyboardEvent<HTMLInputElement>,
    viewId: string,
    currentName: string
  ) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      commitRename(viewId, currentName);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      cancellingRef.current = true;
      setNameDraft(currentName);
      setEditingViewId(null);
    }
  };

  const hasInspector =
    selection.nodeIds.length > 0 ||
    selection.zoneIds.length > 0 ||
    selection.connectorIds.length > 0 ||
    selection.textBoxIds.length > 0;

  const canDelete = views.length > 1;
  const leftOffsetClass = resolveLeftOffsetClass(sidebarCollapsed, activePanel !== null);

  return (
    <TooltipProvider>
      <div
        className={cn(
          'pointer-events-none fixed top-3 z-30 flex items-center transition-[left,right] duration-200 ease-out',
          leftOffsetClass,
          hasInspector ? 'right-[300px]' : 'right-3'
        )}
      >
        <div
          className={cn(
            'pointer-events-auto inline-flex max-w-full items-center gap-1 rounded-2xl',
            'border border-[var(--border-subtle)] bg-[var(--surface-rail)]/95 p-1 shadow-2xl backdrop-blur-md'
          )}
        >
          <div
            role="tablist"
            aria-label="Diagram views"
            className="flex min-w-0 items-center gap-1 overflow-x-auto"
          >
            {views.map((view) => {
              const isActive = view.id === activeViewId;
              const isEditing = editingViewId === view.id;

              return (
                <div
                  key={view.id}
                  className={cn(
                    'group flex shrink-0 items-center gap-0.5 rounded-xl border transition-colors',
                    isActive
                      ? 'border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--text-primary)]'
                      : 'border-transparent text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--text-primary)]'
                  )}
                >
                  {isEditing ? (
                    <input
                      ref={renameInputRef}
                      type="text"
                      aria-label={`Rename view ${view.name}`}
                      value={nameDraft}
                      onChange={(event) => setNameDraft(event.target.value)}
                      onBlur={() => commitRename(view.id, view.name)}
                      onKeyDown={(event) => handleRenameKeyDown(event, view.id, view.name)}
                      maxLength={80}
                      className={cn(
                        'h-7 w-28 rounded-lg border border-[var(--accent)] bg-[var(--surface-subtle)] px-2',
                        'text-xs font-medium text-[var(--text-primary)] focus:outline-none'
                      )}
                    />
                  ) : (
                    <button
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      onClick={() => setActiveView(view.id)}
                      onDoubleClick={() => {
                        if (isActive) {
                          startRename(view.id, view.name);
                        }
                      }}
                      title={isActive ? 'Double-click to rename view' : view.name}
                      className={cn(
                        'flex h-7 max-w-[148px] items-center truncate rounded-xl px-2.5 text-xs font-medium',
                        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] cursor-pointer'
                      )}
                    >
                      <span className="truncate">{view.name}</span>
                    </button>
                  )}

                  {!isEditing && (
                    <div
                      className={cn(
                        'items-center gap-0.5 pr-1',
                        isActive ? 'flex' : 'hidden group-hover:flex group-focus-within:flex'
                      )}
                    >
                      <Tooltip label="Duplicate view" side="bottom">
                        <button
                          type="button"
                          onClick={() => createView(undefined, view.id)}
                          aria-label={`Duplicate view ${view.name}`}
                          className={cn(
                            'flex h-5 w-5 items-center justify-center rounded-md text-[var(--text-muted)]',
                            'transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]',
                            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] cursor-pointer'
                          )}
                        >
                          <Copy className="h-3 w-3" />
                        </button>
                      </Tooltip>

                      <Tooltip
                        label={canDelete ? 'Delete view' : 'Cannot delete the only view'}
                        side="bottom"
                      >
                        <span className="inline-flex">
                          <button
                            type="button"
                            disabled={!canDelete}
                            onClick={() => deleteView(view.id)}
                            aria-label={`Delete view ${view.name}`}
                            className={cn(
                              'flex h-5 w-5 items-center justify-center rounded-md text-[var(--text-muted)]',
                              'transition-colors hover:bg-rose-500/15 hover:text-rose-400',
                              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]',
                              'disabled:pointer-events-none disabled:opacity-35 cursor-pointer'
                            )}
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </span>
                      </Tooltip>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div aria-hidden="true" className="mx-0.5 h-4 w-px shrink-0 bg-[var(--border-subtle)]" />

          <Tooltip label="Add view" side="bottom">
            <button
              type="button"
              onClick={() => createView()}
              aria-label="Add view"
              className={cn(
                'flex h-7 w-7 shrink-0 items-center justify-center rounded-xl text-[var(--text-secondary)]',
                'transition-colors hover:bg-[var(--surface-subtle)] hover:text-[var(--text-primary)]',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] cursor-pointer'
              )}
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </Tooltip>

          <div aria-hidden="true" className="mx-0.5 h-4 w-px shrink-0 bg-[var(--border-subtle)]" />

          <Tooltip label="Presentation mode (Shift+P)" side="bottom">
            <button
              type="button"
              onClick={() => enterPresentation()}
              aria-label="Start presentation mode"
              className={cn(
                'inline-flex h-7 shrink-0 items-center gap-1 rounded-xl px-2 text-xs font-medium text-[var(--text-secondary)]',
                'transition-colors hover:bg-[var(--accent-soft)] hover:text-[var(--accent)]',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] cursor-pointer'
              )}
            >
              <Play className="h-3 w-3" />
              <span>Present</span>
            </button>
          </Tooltip>
        </div>
      </div>
    </TooltipProvider>
  );
};
