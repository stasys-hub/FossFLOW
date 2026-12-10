import { FileText, Grid3x3, Hand, Layers, Moon, MousePointer2, Sun } from 'lucide-react';
import { Separator } from '@/components/ui/primitives';
import { cn } from '@/lib/cn';
import { useEditorStore } from '@/store/editorStore';

/**
 * Workspace appearance and canvas interaction preferences panel.
 */
export const SettingsPanel = () => {
  const settings = useEditorStore((s) => s.settings);
  const updateSettings = useEditorStore((s) => s.updateSettings);

  return (
    <div className="flex flex-col gap-4">
      {/* Theme selector */}
      <div className="flex flex-col gap-1.5">
        <span className="text-[11px] font-medium text-[var(--text-muted)]">Theme</span>
        <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-[var(--surface-subtle)] p-1">
          <button
            type="button"
            onClick={() => updateSettings({ theme: 'dark' })}
            aria-pressed={settings.theme === 'dark'}
            className={cn(
              'flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-medium transition-colors cursor-pointer',
              settings.theme === 'dark'
                ? 'bg-[var(--surface-elevated)] text-[var(--text-primary)] shadow-sm'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            )}
          >
            <Moon className="h-3.5 w-3.5" />
            Dark
          </button>
          <button
            type="button"
            onClick={() => updateSettings({ theme: 'light' })}
            aria-pressed={settings.theme === 'light'}
            className={cn(
              'flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-medium transition-colors cursor-pointer',
              settings.theme === 'light'
                ? 'bg-[var(--surface-elevated)] text-[var(--text-primary)] shadow-sm'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            )}
          >
            <Sun className="h-3.5 w-3.5" />
            Light
          </button>
        </div>
      </div>

      <Separator />

      {/* Isometric grid toggle */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Grid3x3 className="h-4 w-4 text-[var(--text-secondary)]" />
          <div>
            <p className="text-xs font-medium text-[var(--text-primary)]">Show Isometric Grid</p>
            <p className="text-[11px] text-[var(--text-muted)]">Render tile snap guidelines</p>
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={settings.showGrid}
          aria-label="Show Isometric Grid"
          onClick={() => updateSettings({ showGrid: !settings.showGrid })}
          className={cn(
            'relative h-5 w-9 shrink-0 rounded-full transition-colors cursor-pointer',
            settings.showGrid ? 'bg-[var(--accent)]' : 'bg-[var(--surface-hover)]'
          )}
        >
          <span
            className={cn(
              'block h-4 w-4 translate-y-0.5 rounded-full bg-white shadow transition-transform',
              settings.showGrid ? 'translate-x-4.5' : 'translate-x-0.5'
            )}
          />
        </button>
      </div>

      {/* Optional 2.5D isometric projection for flat 2D icons */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Layers className="h-4 w-4 text-[var(--text-secondary)]" />
          <div>
            <p className="text-xs font-medium text-[var(--text-primary)]">
              2.5D Project Flat Icons
            </p>
            <p className="text-[11px] text-[var(--text-muted)]">
              Project 2D logos onto isometric tiles
            </p>
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={settings.projectFlatIcons}
          aria-label="2.5D Project Flat Icons"
          onClick={() => updateSettings({ projectFlatIcons: !settings.projectFlatIcons })}
          className={cn(
            'relative h-5 w-9 shrink-0 rounded-full transition-colors cursor-pointer',
            settings.projectFlatIcons ? 'bg-[var(--accent)]' : 'bg-[var(--surface-hover)]'
          )}
        >
          <span
            className={cn(
              'block h-4 w-4 translate-y-0.5 rounded-full bg-white shadow transition-transform',
              settings.projectFlatIcons ? 'translate-x-4.5' : 'translate-x-0.5'
            )}
          />
        </button>
      </div>

      {/* Optional node description display beneath title pills */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <FileText className="h-4 w-4 text-[var(--text-secondary)]" />
          <div>
            <p className="text-xs font-medium text-[var(--text-primary)]">Show Node Descriptions</p>
            <p className="text-[11px] text-[var(--text-muted)]">
              Display descriptions beneath node titles
            </p>
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={settings.showNodeDescriptions}
          aria-label="Show Node Descriptions"
          onClick={() => updateSettings({ showNodeDescriptions: !settings.showNodeDescriptions })}
          className={cn(
            'relative h-5 w-9 shrink-0 rounded-full transition-colors cursor-pointer',
            settings.showNodeDescriptions ? 'bg-[var(--accent)]' : 'bg-[var(--surface-hover)]'
          )}
        >
          <span
            className={cn(
              'block h-4 w-4 translate-y-0.5 rounded-full bg-white shadow transition-transform',
              settings.showNodeDescriptions ? 'translate-x-4.5' : 'translate-x-0.5'
            )}
          />
        </button>
      </div>

      <Separator />

      {/* Empty canvas drag behavior */}
      <div className="flex flex-col gap-1.5">
        <span className="text-[11px] font-medium text-[var(--text-muted)]">Empty Canvas Drag</span>
        <button
          type="button"
          onClick={() => updateSettings({ emptyDragBehavior: 'marquee' })}
          aria-pressed={settings.emptyDragBehavior === 'marquee'}
          className={cn(
            'flex items-start gap-2.5 rounded-xl border p-2.5 text-left transition-colors cursor-pointer',
            settings.emptyDragBehavior === 'marquee'
              ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
              : 'border-[var(--border-subtle)] bg-[var(--surface-subtle)] hover:bg-[var(--surface-hover)]'
          )}
        >
          <MousePointer2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent)]" />
          <div>
            <p className="text-xs font-medium text-[var(--text-primary)]">Marquee Multi-Select</p>
            <p className="text-[11px] text-[var(--text-muted)]">
              Drag on empty canvas to box-select items
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => updateSettings({ emptyDragBehavior: 'pan' })}
          aria-pressed={settings.emptyDragBehavior === 'pan'}
          className={cn(
            'flex items-start gap-2.5 rounded-xl border p-2.5 text-left transition-colors cursor-pointer',
            settings.emptyDragBehavior === 'pan'
              ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
              : 'border-[var(--border-subtle)] bg-[var(--surface-subtle)] hover:bg-[var(--surface-hover)]'
          )}
        >
          <Hand className="mt-0.5 h-4 w-4 shrink-0 text-[var(--text-secondary)]" />
          <div>
            <p className="text-xs font-medium text-[var(--text-primary)]">Pan Canvas</p>
            <p className="text-[11px] text-[var(--text-muted)]">
              Drag on empty canvas to move the viewport
            </p>
          </div>
        </button>
      </div>
    </div>
  );
};
