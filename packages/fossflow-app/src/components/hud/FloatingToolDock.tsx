import {
  Box,
  Hand,
  type LucideIcon,
  MousePointer2,
  Redo2,
  Spline,
  SquareDashed,
  Type,
  Undo2
} from 'lucide-react';
import { Tooltip, TooltipProvider } from '@/components/ui/primitives';
import { cn } from '@/lib/cn';
import { useEditorStore } from '@/store/editorStore';
import type { EditorTool } from '@/types/editor';

interface ToolItem {
  id: EditorTool;
  label: string;
  shortcut: string;
  icon: LucideIcon;
}

const TOOL_ITEMS: readonly ToolItem[] = [
  { id: 'select', label: 'Select', shortcut: 'V', icon: MousePointer2 },
  { id: 'pan', label: 'Pan', shortcut: 'H', icon: Hand },
  { id: 'node', label: 'Node', shortcut: 'N', icon: Box },
  { id: 'zone', label: 'Zone', shortcut: 'R', icon: SquareDashed },
  { id: 'connector', label: 'Connector', shortcut: 'C', icon: Spline },
  { id: 'text', label: 'Text', shortcut: 'T', icon: Type }
];

/**
 * Floating bottom-center tool dock with canvas mode tools and undo/redo history actions.
 */
export const FloatingToolDock = () => {
  const tool = useEditorStore((s) => s.tool);
  const pastCount = useEditorStore((s) => s.past.length);
  const futureCount = useEditorStore((s) => s.future.length);
  const setTool = useEditorStore((s) => s.setTool);
  const undo = useEditorStore((s) => s.undo);
  const redo = useEditorStore((s) => s.redo);

  return (
    <TooltipProvider>
      <div
        role="toolbar"
        aria-label="Canvas tools"
        className={cn(
          'fixed bottom-4 left-1/2 z-30 flex -translate-x-1/2 items-center gap-1 rounded-2xl',
          'border border-[var(--border-subtle)] bg-[var(--surface-rail)]/95 px-2 py-1.5 shadow-2xl backdrop-blur-md'
        )}
      >
        {TOOL_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = tool === item.id;
          return (
            <Tooltip key={item.id} label={item.label} shortcut={item.shortcut} side="top">
              <button
                type="button"
                onClick={() => setTool(item.id)}
                aria-label={`${item.label} tool`}
                aria-pressed={active}
                className={cn(
                  'flex h-8 w-8 items-center justify-center rounded-xl transition-colors cursor-pointer',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]',
                  active
                    ? 'bg-[var(--accent)] text-[var(--accent-foreground)] shadow-sm'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--text-primary)]'
                )}
              >
                <Icon className="h-4 w-4" />
              </button>
            </Tooltip>
          );
        })}

        <div aria-hidden="true" className="mx-1 h-5 w-px bg-[var(--border-subtle)]" />

        <Tooltip label="Undo" shortcut="⌘Z" side="top">
          <button
            type="button"
            onClick={undo}
            disabled={pastCount === 0}
            aria-label="Undo"
            className={cn(
              'flex h-8 w-8 items-center justify-center rounded-xl text-[var(--text-secondary)] transition-colors',
              'hover:bg-[var(--surface-subtle)] hover:text-[var(--text-primary)]',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]',
              'disabled:pointer-events-none disabled:opacity-35 cursor-pointer'
            )}
          >
            <Undo2 className="h-4 w-4" />
          </button>
        </Tooltip>

        <Tooltip label="Redo" shortcut="⇧⌘Z" side="top">
          <button
            type="button"
            onClick={redo}
            disabled={futureCount === 0}
            aria-label="Redo"
            className={cn(
              'flex h-8 w-8 items-center justify-center rounded-xl text-[var(--text-secondary)] transition-colors',
              'hover:bg-[var(--surface-subtle)] hover:text-[var(--text-primary)]',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]',
              'disabled:pointer-events-none disabled:opacity-35 cursor-pointer'
            )}
          >
            <Redo2 className="h-4 w-4" />
          </button>
        </Tooltip>
      </div>
    </TooltipProvider>
  );
};
