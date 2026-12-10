import { ChevronDown, ChevronRight, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Badge } from '@/components/ui/primitives';
import { cn } from '@/lib/cn';
import { useEditorStore } from '@/store/editorStore';

interface LayerRow {
  id: string;
  label: string;
  meta: string;
}

interface LayerGroupProps {
  title: string;
  rows: LayerRow[];
  selectedIds: readonly string[];
  onSelect: (id: string) => void;
  onRemove: (id: string) => void;
}

const LayerGroup = ({ title, rows, selectedIds, onSelect, onRemove }: LayerGroupProps) => {
  const [open, setOpen] = useState(true);
  const selectedSet = new Set(selectedIds);

  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className={cn(
          'flex items-center justify-between rounded-lg px-2 py-1.5 text-xs font-medium',
          'text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--text-primary)]',
          'transition-colors cursor-pointer'
        )}
      >
        <span className="flex items-center gap-1.5">
          {open ? (
            <ChevronDown className="h-3.5 w-3.5" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5" />
          )}
          <span>{title}</span>
        </span>
        <Badge variant="neutral" className="text-[10px]">
          {rows.length}
        </Badge>
      </button>

      {open &&
        (rows.length === 0 ? (
          <p className="px-6 py-1 text-[11px] text-[var(--text-muted)]">None</p>
        ) : (
          <ul className="flex flex-col gap-1 pl-2">
            {rows.map((row) => {
              const selected = selectedSet.has(row.id);
              return (
                <li
                  key={row.id}
                  className={cn(
                    'flex items-center gap-1 rounded-lg border px-2 py-1.5 transition-colors',
                    selected
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                      : 'border-transparent bg-[var(--surface-subtle)] hover:bg-[var(--surface-hover)]'
                  )}
                >
                  <button
                    type="button"
                    onClick={() => onSelect(row.id)}
                    className="min-w-0 flex-1 text-left focus:outline-none cursor-pointer"
                  >
                    <p className="truncate text-xs font-medium text-[var(--text-primary)]">
                      {row.label}
                    </p>
                    <p className="truncate text-[10px] text-[var(--text-muted)]">{row.meta}</p>
                  </button>
                  <button
                    type="button"
                    aria-label={`Remove ${row.label}`}
                    onClick={() => onRemove(row.id)}
                    className={cn(
                      'flex h-6 w-6 shrink-0 items-center justify-center rounded-md',
                      'text-[var(--text-muted)] transition-colors hover:bg-rose-500/15 hover:text-rose-400',
                      'cursor-pointer'
                    )}
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </li>
              );
            })}
          </ul>
        ))}
    </div>
  );
};

/**
 * Hierarchical element inspector for zones, nodes, connectors, and text boxes in the active view.
 */
export const LayersPanel = () => {
  const document = useEditorStore((s) => s.document);
  const activeViewId = useEditorStore((s) => s.activeViewId);
  const selection = useEditorStore((s) => s.selection);
  const setSelection = useEditorStore((s) => s.setSelection);
  const executeCommand = useEditorStore((s) => s.executeCommand);

  const activeView = document.views.find((v) => v.id === activeViewId) ?? document.views[0];
  if (!activeView) {
    return <p className="text-xs text-[var(--text-muted)]">No active view found.</p>;
  }

  const itemMap = new Map(document.items.map((item) => [item.id, item]));

  const zoneRows: LayerRow[] = activeView.zones.map((zone) => ({
    id: zone.id,
    label: zone.label?.trim() || zone.id,
    meta: `(${zone.from.x}, ${zone.from.y}) → (${zone.to.x}, ${zone.to.y})`
  }));

  const nodeRows: LayerRow[] = activeView.items.map((viewNode) => {
    const item = itemMap.get(viewNode.id);
    return {
      id: viewNode.id,
      label: item?.name ?? viewNode.id,
      meta: `Tile (${viewNode.tile.x}, ${viewNode.tile.y})`
    };
  });

  const connectorRows: LayerRow[] = activeView.connectors.map((connector) => {
    const firstAnchor = connector.anchors[0];
    const lastAnchor = connector.anchors[connector.anchors.length - 1];
    const srcName = firstAnchor?.ref.item
      ? (itemMap.get(firstAnchor.ref.item)?.name ?? firstAnchor.ref.item)
      : 'Point';
    const dstName = lastAnchor?.ref.item
      ? (itemMap.get(lastAnchor.ref.item)?.name ?? lastAnchor.ref.item)
      : 'Point';
    return {
      id: connector.id,
      label: connector.description?.trim() || `${srcName} → ${dstName}`,
      meta: `${connector.style} · ${connector.direction}`
    };
  });

  const textBoxRows: LayerRow[] = activeView.textBoxes.map((tb) => ({
    id: tb.id,
    label: tb.content,
    meta: `Tile (${tb.tile.x}, ${tb.tile.y}) · ${tb.fontSize}px`
  }));

  const viewId = activeView.id;

  return (
    <div className="flex flex-col gap-3">
      <LayerGroup
        title="Zones"
        rows={zoneRows}
        selectedIds={selection.zoneIds}
        onSelect={(id) =>
          setSelection({ nodeIds: [], zoneIds: [id], connectorIds: [], textBoxIds: [] })
        }
        onRemove={(id) => executeCommand({ type: 'removeElements', viewId, zoneIds: [id] })}
      />

      <LayerGroup
        title="Nodes"
        rows={nodeRows}
        selectedIds={selection.nodeIds}
        onSelect={(id) =>
          setSelection({ nodeIds: [id], zoneIds: [], connectorIds: [], textBoxIds: [] })
        }
        onRemove={(id) => executeCommand({ type: 'removeElements', viewId, nodeIds: [id] })}
      />

      <LayerGroup
        title="Connectors"
        rows={connectorRows}
        selectedIds={selection.connectorIds}
        onSelect={(id) =>
          setSelection({ nodeIds: [], zoneIds: [], connectorIds: [id], textBoxIds: [] })
        }
        onRemove={(id) => executeCommand({ type: 'removeElements', viewId, connectorIds: [id] })}
      />

      <LayerGroup
        title="Text Boxes"
        rows={textBoxRows}
        selectedIds={selection.textBoxIds}
        onSelect={(id) =>
          setSelection({ nodeIds: [], zoneIds: [], connectorIds: [], textBoxIds: [id] })
        }
        onRemove={(id) => executeCommand({ type: 'removeElements', viewId, textBoxIds: [id] })}
      />
    </div>
  );
};
