import { Search, Upload } from 'lucide-react';
import type React from 'react';
import { useMemo, useRef, useState } from 'react';
import { Badge, Input, Separator } from '@/components/ui/primitives';
import { cn } from '@/lib/cn';
import { getAllIconPacks, importCustomIconFile, searchCatalogIcons } from '@/services/iconPacks';
import { useEditorStore } from '@/store/editorStore';

/**
 * Icon library, category filter, custom PNG/SVG uploader, and pack license browser.
 */
export const IconsPanel = () => {
  const customIcons = useEditorStore((s) => s.document.customIcons);
  const activeIconId = useEditorStore((s) => s.activeIconId);
  const tool = useEditorStore((s) => s.tool);
  const setActiveIconId = useEditorStore((s) => s.setActiveIconId);
  const setTool = useEditorStore((s) => s.setTool);
  const addCustomIcon = useEditorStore((s) => s.addCustomIcon);

  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [isDragging, setIsDragging] = useState(false);
  const [uploadStatus, setUploadStatus] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const packs = useMemo(() => getAllIconPacks(), []);
  const searchedIcons = useMemo(() => searchCatalogIcons(query, customIcons), [query, customIcons]);

  const categories = useMemo(() => {
    const allForCategories = searchCatalogIcons('', customIcons);
    const set = new Set<string>(['all']);
    for (const icon of allForCategories) {
      set.add(icon.category);
    }
    return Array.from(set);
  }, [customIcons]);

  const filteredIcons = useMemo(() => {
    if (selectedCategory === 'all') {
      return searchedIcons;
    }
    return searchedIcons.filter((icon) => icon.category === selectedCategory);
  }, [searchedIcons, selectedCategory]);

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const file = files[0];
    if (!file) return;

    try {
      const imported = await importCustomIconFile(file);
      addCustomIcon(imported);
      setActiveIconId(imported.id);
      setTool('node');
      setUploadStatus({ type: 'success', message: `Imported "${imported.name}"` });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to import icon file.';
      setUploadStatus({ type: 'error', message });
    }
  };

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    void handleFiles(event.dataTransfer.files);
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="relative">
        <Search className="pointer-events-none absolute left-2.5 top-2 h-4 w-4 text-[var(--text-muted)]" />
        <Input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search icons..."
          aria-label="Search icons"
          className="pl-8"
        />
      </div>

      {/* Category filter pills */}
      <div className="flex flex-wrap gap-1">
        {categories.map((category) => {
          const active = selectedCategory === category;
          return (
            <button
              key={category}
              type="button"
              onClick={() => setSelectedCategory(category)}
              className={cn(
                'rounded-lg px-2 py-1 text-[11px] font-medium capitalize transition-colors cursor-pointer',
                active
                  ? 'bg-[var(--accent)] text-[var(--accent-foreground)]'
                  : 'bg-[var(--surface-subtle)] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]'
              )}
            >
              {category}
            </button>
          );
        })}
      </div>

      {/* Custom PNG/SVG dropzone */}
      <section
        aria-label="Custom icon upload"
        onDragOver={(event) => {
          event.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={cn(
          'flex flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed p-3 text-center transition-colors',
          isDragging
            ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
            : 'border-[var(--border-strong)] bg-[var(--surface-subtle)]'
        )}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".png,.svg,image/png,image/svg+xml"
          className="hidden"
          onChange={(event) => {
            void handleFiles(event.target.files);
            event.target.value = '';
          }}
        />
        <Upload className="h-4 w-4 text-[var(--text-secondary)]" />
        <p className="text-[11px] text-[var(--text-secondary)]">
          Drop PNG or SVG icon, or{' '}
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="font-medium text-[var(--accent)] underline-offset-2 hover:underline cursor-pointer"
          >
            browse
          </button>
        </p>
        {uploadStatus && (
          <p
            className={cn(
              'text-[11px]',
              uploadStatus.type === 'error' ? 'text-rose-400' : 'text-emerald-400'
            )}
          >
            {uploadStatus.message}
          </p>
        )}
      </section>

      {/* Icon grid */}
      <div className="grid grid-cols-3 gap-2">
        {filteredIcons.map((icon) => {
          const isSelected = activeIconId === icon.id;
          return (
            <button
              key={icon.id}
              type="button"
              onClick={() => {
                setActiveIconId(icon.id);
                setTool('node');
              }}
              aria-pressed={isSelected && tool === 'node'}
              className={cn(
                'flex flex-col items-center gap-1.5 rounded-xl border p-2 text-center transition-colors cursor-pointer',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]',
                isSelected
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                  : 'border-[var(--border-subtle)] bg-[var(--surface-subtle)] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]'
              )}
            >
              {icon.url ? (
                <img src={icon.url} alt={icon.name} className="h-7 w-7 rounded object-contain" />
              ) : (
                <span
                  style={{
                    backgroundColor: `${icon.accentColor}22`,
                    borderColor: `${icon.accentColor}66`,
                    color: icon.accentColor
                  }}
                  className="flex h-7 w-10 items-center justify-center rounded-md border font-mono text-[10px] font-bold"
                >
                  {icon.glyph ?? icon.name.slice(0, 3).toUpperCase()}
                </span>
              )}
              <span className="w-full truncate text-[10px] font-medium">{icon.name}</span>
            </button>
          );
        })}
      </div>

      {filteredIcons.length === 0 && (
        <p className="py-3 text-center text-xs text-[var(--text-muted)]">
          No icons match &ldquo;{query}&rdquo;.
        </p>
      )}

      <Separator />

      {/* Registered icon packs & licenses */}
      <div className="flex flex-col gap-1.5">
        <span className="text-[11px] font-medium text-[var(--text-muted)]">
          Registered Icon Packs
        </span>
        {packs.map((pack) => (
          <div
            key={pack.id}
            className="flex items-center justify-between rounded-lg bg-[var(--surface-subtle)] px-2.5 py-1.5 text-[11px]"
          >
            <span className="truncate font-medium text-[var(--text-primary)]">{pack.name}</span>
            <Badge variant="neutral" className="text-[10px]">
              {pack.license}
            </Badge>
          </div>
        ))}
      </div>
    </div>
  );
};
