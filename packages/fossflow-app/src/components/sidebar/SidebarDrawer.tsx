import { X } from 'lucide-react';
import type React from 'react';
import { cn } from '@/lib/cn';
import { useEditorStore } from '@/store/editorStore';
import type { SidebarSection } from '@/types/editor';
import { AiLayoutPanel } from './panels/AiLayoutPanel';
import { DiagramsPanel } from './panels/DiagramsPanel';
import { IconsPanel } from './panels/IconsPanel';
import { ImportExportPanel } from './panels/ImportExportPanel';
import { LayersPanel } from './panels/LayersPanel';
import { SettingsPanel } from './panels/SettingsPanel';
import { ValidationPanel } from './panels/ValidationPanel';

interface DrawerEntry {
  title: string;
  render: () => React.ReactNode;
}

const DRAWER_PANELS: Record<SidebarSection, DrawerEntry> = {
  diagrams: { title: 'Diagrams', render: () => <DiagramsPanel /> },
  icons: { title: 'Icons & Assets', render: () => <IconsPanel /> },
  layers: { title: 'Layers', render: () => <LayersPanel /> },
  ai: { title: 'Auto-Layout & AI', render: () => <AiLayoutPanel /> },
  io: { title: 'Import / Export', render: () => <ImportExportPanel /> },
  validation: { title: 'Validation', render: () => <ValidationPanel /> },
  settings: { title: 'Settings', render: () => <SettingsPanel /> }
};

/**
 * Floating secondary drawer positioned alongside the collapsible sidebar rail.
 */
export const SidebarDrawer = () => {
  const activePanel = useEditorStore((s) => s.activePanel);
  const collapsed = useEditorStore((s) => s.settings.sidebarCollapsed);
  const setActivePanel = useEditorStore((s) => s.setActivePanel);

  if (!activePanel) {
    return null;
  }

  const entry = DRAWER_PANELS[activePanel];

  return (
    <section
      aria-label={`${entry.title} panel`}
      className={cn(
        'fixed top-3 bottom-3 z-20 flex w-[296px] flex-col rounded-2xl',
        'border border-[var(--border-subtle)] bg-[var(--surface-rail)] shadow-2xl',
        'transition-[left] duration-200 ease-out',
        collapsed ? 'left-[80px]' : 'left-[268px]'
      )}
    >
      <header className="flex items-center justify-between border-b border-[var(--border-subtle)] px-3.5 py-2.5">
        <h2 className="text-xs font-semibold tracking-wide text-[var(--text-primary)]">
          {entry.title}
        </h2>
        <button
          type="button"
          onClick={() => setActivePanel(null)}
          aria-label="Close panel"
          className={cn(
            'flex h-7 w-7 items-center justify-center rounded-lg text-[var(--text-secondary)]',
            'transition-colors hover:bg-[var(--surface-subtle)] hover:text-[var(--text-primary)]',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] cursor-pointer'
          )}
        >
          <X className="h-4 w-4" />
        </button>
      </header>

      <div className="flex-1 overflow-y-auto p-3">{entry.render()}</div>
    </section>
  );
};
