import { useEffect } from 'react';
import { IsometricCanvas } from '@/components/canvas/IsometricCanvas';
import { CommandPalette } from '@/components/hud/CommandPalette';
import { FloatingToolDock } from '@/components/hud/FloatingToolDock';
import { RightInspector } from '@/components/hud/RightInspector';
import { ShortcutsDialog } from '@/components/hud/ShortcutsDialog';
import { ZoomPill } from '@/components/hud/ZoomPill';
import { CollapsibleSidebar } from '@/components/sidebar/CollapsibleSidebar';
import { SidebarDrawer } from '@/components/sidebar/SidebarDrawer';
import { TooltipProvider } from '@/components/ui/primitives';
import { useEditorStore } from '@/store/editorStore';

/**
 * Root FossFLOW studio workspace combining the full-bleed isometric canvas
 * with the floating collapsible left sidebar, contextual inspector, and tool dock.
 */
export default function App() {
  const theme = useEditorStore((s) => s.settings.theme);
  const dirty = useEditorStore((s) => s.dirty);
  const lastError = useEditorStore((s) => s.lastError);
  const initializeStorage = useEditorStore((s) => s.initializeStorage);
  const setServerState = useEditorStore((s) => s.setServerState);

  useEffect(() => {
    void initializeStorage();
  }, [initializeStorage]);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [theme]);

  useEffect(() => {
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!dirty) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [dirty]);

  return (
    <TooltipProvider>
      <div className="relative h-screen w-screen overflow-hidden bg-[var(--surface-canvas)] text-[var(--text-primary)]">
        <IsometricCanvas />

        <CollapsibleSidebar />
        <SidebarDrawer />
        <FloatingToolDock />
        <RightInspector />
        <ZoomPill />

        <CommandPalette />
        <ShortcutsDialog />

        {lastError && (
          <div
            role="alert"
            className="fixed top-3 left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 rounded-xl border border-rose-500/30 bg-[var(--surface-rail)] px-3.5 py-2 text-xs text-rose-400 shadow-2xl"
          >
            <span>{lastError}</span>
            <button
              type="button"
              onClick={() => setServerState({ lastError: null })}
              className="rounded px-1.5 py-0.5 text-[11px] font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--text-primary)]"
            >
              Dismiss
            </button>
          </div>
        )}
      </div>
    </TooltipProvider>
  );
}
