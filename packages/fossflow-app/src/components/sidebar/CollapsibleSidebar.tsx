import {
  ArrowDownUp,
  Bell,
  Boxes,
  Cloud,
  CloudOff,
  FolderKanban,
  HardDrive,
  HelpCircle,
  Layers,
  type LucideIcon,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  Save,
  Search,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles
} from 'lucide-react';
import type React from 'react';
import { useEffect, useRef, useState } from 'react';
import { Badge, Tooltip, TooltipProvider } from '@/components/ui/primitives';
import { cn } from '@/lib/cn';
import { useEditorStore } from '@/store/editorStore';
import type { SidebarSection, SyncMode } from '@/types/editor';

interface NavItemConfig {
  id: SidebarSection;
  label: string;
  icon: LucideIcon;
}

const PRIMARY_NAV_ITEMS: readonly NavItemConfig[] = [
  { id: 'diagrams', label: 'Diagrams', icon: FolderKanban },
  { id: 'icons', label: 'Icons & Assets', icon: Boxes },
  { id: 'layers', label: 'Layers', icon: Layers },
  { id: 'ai', label: 'Auto-Layout & AI', icon: Sparkles },
  { id: 'io', label: 'Import / Export', icon: ArrowDownUp }
];

interface SyncVisualState {
  label: string;
  dotClass: string;
  icon: LucideIcon;
}

const SYNC_VISUAL_MAP: Record<SyncMode, SyncVisualState> = {
  'server-connected': {
    label: 'Server Live',
    dotClass: 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.75)]',
    icon: Cloud
  },
  'server-syncing': {
    label: 'Syncing...',
    dotClass: 'bg-sky-400 animate-pulse shadow-[0_0_8px_rgba(56,189,248,0.75)]',
    icon: RefreshCw
  },
  'server-offline': {
    label: 'Server Offline',
    dotClass: 'bg-rose-400 shadow-[0_0_8px_rgba(251,113,133,0.75)]',
    icon: CloudOff
  },
  local: {
    label: 'Local Workspace',
    dotClass: 'bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.7)]',
    icon: HardDrive
  }
};

interface NavButtonProps {
  label: string;
  icon: LucideIcon;
  collapsed: boolean;
  active: boolean;
  badge?: number;
  onClick: () => void;
}

const SidebarNavButton = ({
  label,
  icon: Icon,
  collapsed,
  active,
  badge,
  onClick
}: NavButtonProps) => {
  const button = (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      aria-pressed={active}
      className={cn(
        'relative flex items-center rounded-xl text-xs font-medium transition-colors cursor-pointer select-none',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]',
        collapsed ? 'mx-auto h-9 w-9 justify-center' : 'w-full gap-2.5 px-2.5 py-2',
        active
          ? 'bg-[var(--surface-subtle)] text-[var(--text-primary)]'
          : 'text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]'
      )}
    >
      <Icon className="h-4 w-4 shrink-0" />
      {!collapsed && <span className="flex-1 truncate text-left">{label}</span>}
      {badge !== undefined && badge > 0 && (
        <Badge
          variant="accent"
          className={cn(collapsed && 'absolute -right-1 -top-1 h-4 min-w-4 px-1 text-[10px]')}
        >
          {badge}
        </Badge>
      )}
    </button>
  );

  if (!collapsed) {
    return button;
  }

  return (
    <Tooltip label={label} side="right">
      {button}
    </Tooltip>
  );
};

/**
 * Floating collapsible left workspace rail with inline title editing,
 * command palette search trigger, workspace navigation, and sync status card.
 */
export const CollapsibleSidebar = () => {
  const title = useEditorStore((s) => s.document.title);
  const revision = useEditorStore((s) => s.revision);
  const dirty = useEditorStore((s) => s.dirty);
  const syncMode = useEditorStore((s) => s.syncMode);
  const activePanel = useEditorStore((s) => s.activePanel);
  const validationIssues = useEditorStore((s) => s.validationIssues);
  const collapsed = useEditorStore((s) => s.settings.sidebarCollapsed);

  const executeCommand = useEditorStore((s) => s.executeCommand);
  const toggleSidebar = useEditorStore((s) => s.toggleSidebar);
  const togglePanel = useEditorStore((s) => s.togglePanel);
  const setCommandPaletteOpen = useEditorStore((s) => s.setCommandPaletteOpen);
  const setShortcutsOpen = useEditorStore((s) => s.setShortcutsOpen);
  const saveCurrentDiagram = useEditorStore((s) => s.saveCurrentDiagram);

  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(title);
  const titleInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!editingTitle) {
      setTitleDraft(title);
    }
  }, [title, editingTitle]);

  useEffect(() => {
    if (editingTitle) {
      titleInputRef.current?.focus();
      titleInputRef.current?.select();
    }
  }, [editingTitle]);

  const commitTitle = () => {
    const trimmed = titleDraft.trim();
    if (trimmed.length > 0 && trimmed !== title) {
      executeCommand({ type: 'setTitle', title: trimmed });
    } else {
      setTitleDraft(title);
    }
    setEditingTitle(false);
  };

  const handleTitleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      commitTitle();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      setTitleDraft(title);
      setEditingTitle(false);
    }
  };

  const syncVisual = SYNC_VISUAL_MAP[syncMode];
  const SyncIcon = syncVisual.icon;
  const hasErrors = validationIssues.some((issue) => issue.severity === 'error');
  const ValidationIcon = hasErrors ? ShieldAlert : Bell;

  const searchButton = (
    <button
      type="button"
      onClick={() => setCommandPaletteOpen(true)}
      aria-label="Search & Commands"
      className={cn(
        'flex items-center rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-subtle)]',
        'text-xs text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] cursor-pointer',
        collapsed ? 'mx-auto h-9 w-9 justify-center' : 'h-9 w-full justify-between px-2.5'
      )}
    >
      <span className="flex items-center gap-2">
        <Search className="h-3.5 w-3.5 shrink-0" />
        {!collapsed && <span>Search</span>}
      </span>
      {!collapsed && (
        <kbd className="rounded bg-[var(--surface-rail)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-secondary)]">
          ⌘K
        </kbd>
      )}
    </button>
  );

  return (
    <TooltipProvider>
      <aside
        aria-label="Workspace sidebar"
        data-collapsed={collapsed ? 'true' : 'false'}
        className={cn(
          'fixed left-3 top-3 bottom-3 z-30 flex flex-col rounded-2xl border border-[var(--border-subtle)]',
          'bg-[var(--surface-rail)] shadow-2xl transition-[width] duration-200 ease-out',
          collapsed ? 'w-[60px]' : 'w-[248px]'
        )}
      >
        {collapsed && (
          <Tooltip label="Expand sidebar" side="right">
            <button
              type="button"
              onClick={toggleSidebar}
              aria-label="Toggle sidebar"
              className={cn(
                'absolute -right-3.5 top-4 z-10 flex h-7 w-7 items-center justify-center rounded-full',
                'border border-[var(--border-subtle)] bg-[var(--surface-rail)] text-[var(--text-secondary)]',
                'shadow-md transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] cursor-pointer'
              )}
            >
              <PanelLeftOpen className="h-3.5 w-3.5" />
            </button>
          </Tooltip>
        )}

        <div className="flex h-full flex-col overflow-hidden rounded-2xl p-2.5">
          {/* Header: Brand mark + inline-editable title + collapse toggle */}
          <div
            className={cn(
              'flex h-9 items-center',
              collapsed ? 'justify-center' : 'justify-between gap-2 px-1'
            )}
          >
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <svg viewBox="0 0 24 24" className="h-6 w-6 shrink-0" fill="none" aria-hidden="true">
                <title>FossFLOW</title>
                <path
                  d="M12 2.5L20.5 7.25V16.75L12 21.5L3.5 16.75V7.25L12 2.5Z"
                  fill="var(--accent-soft)"
                  stroke="var(--accent)"
                  strokeWidth="1.75"
                  strokeLinejoin="round"
                />
                <path
                  d="M12 12L20.5 7.25M12 12V21.5M12 12L3.5 7.25"
                  stroke="var(--accent)"
                  strokeWidth="1.5"
                  strokeLinejoin="round"
                />
              </svg>

              {!collapsed &&
                (editingTitle ? (
                  <input
                    ref={titleInputRef}
                    type="text"
                    aria-label="Diagram title"
                    value={titleDraft}
                    onChange={(event) => setTitleDraft(event.target.value)}
                    onBlur={commitTitle}
                    onKeyDown={handleTitleKeyDown}
                    maxLength={200}
                    className={cn(
                      'h-7 min-w-0 flex-1 rounded-md border border-[var(--accent)] bg-[var(--surface-subtle)]',
                      'px-1.5 text-xs font-semibold text-[var(--text-primary)] focus:outline-none'
                    )}
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => setEditingTitle(true)}
                    title="Click to rename diagram"
                    className={cn(
                      'min-w-0 flex-1 truncate rounded-md px-1 py-0.5 text-left text-xs font-semibold',
                      'text-[var(--text-primary)] transition-colors hover:bg-[var(--surface-subtle)] cursor-text'
                    )}
                  >
                    {title}
                  </button>
                ))}
            </div>

            {!collapsed && (
              <Tooltip label="Collapse sidebar" side="right">
                <button
                  type="button"
                  onClick={toggleSidebar}
                  aria-label="Toggle sidebar"
                  className={cn(
                    'flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[var(--text-secondary)]',
                    'transition-colors hover:bg-[var(--surface-subtle)] hover:text-[var(--text-primary)]',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] cursor-pointer'
                  )}
                >
                  <PanelLeftClose className="h-4 w-4" />
                </button>
              </Tooltip>
            )}
          </div>

          {/* Search trigger */}
          <div className="mt-2.5">
            {collapsed ? (
              <Tooltip label="Search & Commands" shortcut="⌘K" side="right">
                {searchButton}
              </Tooltip>
            ) : (
              searchButton
            )}
          </div>

          {/* Primary workspace navigation */}
          <nav aria-label="Workspace sections" className="mt-3 flex flex-col gap-1">
            {PRIMARY_NAV_ITEMS.map((item) => (
              <SidebarNavButton
                key={item.id}
                label={item.label}
                icon={item.icon}
                collapsed={collapsed}
                active={activePanel === item.id}
                onClick={() => togglePanel(item.id)}
              />
            ))}
          </nav>

          <div className="flex-1" />

          {/* Bottom utility stack */}
          <div className="flex flex-col gap-1 pb-2.5">
            <SidebarNavButton
              label="Validation"
              icon={ValidationIcon}
              collapsed={collapsed}
              active={activePanel === 'validation'}
              badge={validationIssues.length}
              onClick={() => togglePanel('validation')}
            />
            <SidebarNavButton
              label="Shortcuts"
              icon={HelpCircle}
              collapsed={collapsed}
              active={false}
              onClick={() => setShortcutsOpen(true)}
            />
            <SidebarNavButton
              label="Settings"
              icon={SlidersHorizontal}
              collapsed={collapsed}
              active={activePanel === 'settings'}
              onClick={() => togglePanel('settings')}
            />
          </div>

          {/* Footer Workspace / Sync Status Card */}
          {collapsed ? (
            <Tooltip
              label={`${syncVisual.label} · rev #${revision}${dirty ? ' (Modified)' : ''} · Save`}
              side="right"
            >
              <button
                type="button"
                onClick={() => void saveCurrentDiagram()}
                aria-label="Save diagram"
                className={cn(
                  'relative mx-auto flex h-10 w-10 items-center justify-center rounded-xl',
                  'border border-[var(--border-subtle)] bg-[var(--surface-subtle)] text-[var(--text-primary)]',
                  'transition-colors hover:bg-[var(--surface-hover)] cursor-pointer'
                )}
              >
                <SyncIcon className="h-4 w-4" />
                <span
                  aria-hidden="true"
                  className={cn(
                    'absolute right-1.5 top-1.5 h-2 w-2 rounded-full ring-2 ring-[var(--surface-subtle)]',
                    syncVisual.dotClass
                  )}
                />
              </button>
            </Tooltip>
          ) : (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-2">
              <div className="flex min-w-0 items-center gap-2.5">
                <div className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--surface-elevated)] text-[var(--text-primary)]">
                  <SyncIcon className="h-4 w-4" />
                  <span
                    aria-hidden="true"
                    className={cn(
                      'absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-[var(--surface-subtle)]',
                      syncVisual.dotClass
                    )}
                  />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-xs font-medium text-[var(--text-primary)]">
                    {syncVisual.label}
                  </p>
                  <p className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
                    <span>rev #{revision}</span>
                    {dirty && (
                      <span className="inline-flex items-center gap-1 text-amber-400">
                        <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
                        Modified
                      </span>
                    )}
                  </p>
                </div>
              </div>
              <Tooltip label="Save diagram" side="top">
                <button
                  type="button"
                  onClick={() => void saveCurrentDiagram()}
                  aria-label="Save diagram"
                  className={cn(
                    'flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[var(--text-secondary)]',
                    'transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] cursor-pointer'
                  )}
                >
                  <Save className="h-3.5 w-3.5" />
                </button>
              </Tooltip>
            </div>
          )}
        </div>
      </aside>
    </TooltipProvider>
  );
};
