import type { LayoutStrategy } from '@fossflow/core';
import { Check, Copy, GitFork, Grid2x2, Layers, type Sparkles } from 'lucide-react';
import { useState } from 'react';
import { Button, Separator } from '@/components/ui/primitives';
import { useEditorStore } from '@/store/editorStore';

const MCP_SNIPPET = `{
  "mcpServers": {
    "fossflow": {
      "command": "npx",
      "args": ["@fossflow/mcp"]
    },
    "fossflow-http": {
      "type": "streamable-http",
      "url": "http://localhost:3001/mcp"
    }
  }
}`;

interface StrategyOption {
  id: LayoutStrategy;
  label: string;
  description: string;
  icon: typeof Sparkles;
}

const LAYOUT_STRATEGIES: readonly StrategyOption[] = [
  {
    id: 'layered',
    label: 'Layered Flow',
    description: 'Arrange connected nodes left-to-right by dependency tier.',
    icon: GitFork
  },
  {
    id: 'zone-grouped',
    label: 'Zone-Grouped',
    description: 'Cluster nodes cleanly inside their enclosing zones.',
    icon: Layers
  },
  {
    id: 'grid',
    label: 'Compact Grid',
    description: 'Pack nodes into an evenly spaced isometric matrix.',
    icon: Grid2x2
  }
];

/**
 * One-click auto-layout strategies and copyable MCP server configuration for AI coding agents.
 */
export const AiLayoutPanel = () => {
  const runAutoLayout = useEditorStore((s) => s.runAutoLayout);
  const [copied, setCopied] = useState(false);

  const handleCopyMcp = async () => {
    try {
      await navigator.clipboard.writeText(MCP_SNIPPET);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1.5">
        <span className="text-[11px] font-medium text-[var(--text-muted)]">
          One-Click Auto-Layout
        </span>
        {LAYOUT_STRATEGIES.map((strategy) => {
          const Icon = strategy.icon;
          return (
            <button
              key={strategy.id}
              type="button"
              onClick={() => runAutoLayout(strategy.id)}
              className="flex items-start gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-2.5 text-left transition-colors hover:border-[var(--accent)] hover:bg-[var(--surface-hover)] cursor-pointer"
            >
              <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent)]">
                <Icon className="h-4 w-4" />
              </span>
              <span className="min-w-0">
                <span className="block text-xs font-medium text-[var(--text-primary)]">
                  {strategy.label}
                </span>
                <span className="mt-0.5 block text-[11px] leading-snug text-[var(--text-muted)]">
                  {strategy.description}
                </span>
              </span>
            </button>
          );
        })}
      </div>

      <Separator />

      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-medium text-[var(--text-muted)]">
            MCP Agent Config (stdio + HTTP)
          </span>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void handleCopyMcp()}
            aria-label="Copy MCP configuration"
          >
            {copied ? (
              <>
                <Check className="h-3 w-3 text-emerald-400" />
                Copied
              </>
            ) : (
              <>
                <Copy className="h-3 w-3" />
                Copy
              </>
            )}
          </Button>
        </div>

        <pre className="overflow-x-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-canvas)] p-2.5 font-mono text-[10px] leading-relaxed text-[var(--text-secondary)]">
          {MCP_SNIPPET}
        </pre>
        <p className="text-[11px] leading-snug text-[var(--text-muted)]">
          Connect Claude, Cursor, or Antigravity via <code className="font-mono">stdio</code> or
          Streamable HTTP <code className="font-mono">/mcp</code> for live diagram editing.
        </p>
      </div>
    </div>
  );
};
