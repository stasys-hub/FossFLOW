import type { LayoutStrategy } from '@fossflow/core';
import { Check, Copy, GitFork, Grid2x2, Layers, type Sparkles } from 'lucide-react';
import { useState } from 'react';
import { Button, Separator } from '@/components/ui/primitives';
import { useEditorStore } from '@/store/editorStore';

type McpTransport = 'http' | 'stdio';

interface McpTransportOption {
  id: McpTransport;
  label: string;
  description: string;
  snippet: string;
}

const MCP_HTTP_SNIPPET = `{
  "mcpServers": {
    "fossflow": {
      "type": "streamable-http",
      "url": "http://localhost:3000/mcp"
    }
  }
}`;

const MCP_STDIO_SNIPPET = `{
  "mcpServers": {
    "fossflow": {
      "command": "node",
      "args": ["packages/fossflow-mcp/dist/cli.js"],
      "env": {
        "FOSSFLOW_SERVER_URL": "http://localhost:3000"
      }
    }
  }
}`;

const MCP_TRANSPORTS: Record<McpTransport, McpTransportOption> = {
  http: {
    id: 'http',
    label: 'Streamable HTTP',
    description: 'Recommended for live canvas sync.',
    snippet: MCP_HTTP_SNIPPET
  },
  stdio: {
    id: 'stdio',
    label: 'Local stdio',
    description: 'For local monorepo CLI usage.',
    snippet: MCP_STDIO_SNIPPET
  }
};

const MCP_TRANSPORT_ORDER: readonly McpTransport[] = ['http', 'stdio'];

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
  const [transport, setTransport] = useState<McpTransport>('http');
  const [copied, setCopied] = useState(false);

  const activeTransport = MCP_TRANSPORTS[transport];

  const handleSelectTransport = (nextTransport: McpTransport) => {
    setTransport(nextTransport);
    setCopied(false);
  };

  const handleCopyMcp = async () => {
    try {
      await navigator.clipboard.writeText(activeTransport.snippet);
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
          <span className="text-[11px] font-medium text-[var(--text-muted)]">MCP Agent Config</span>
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

        <div
          role="tablist"
          aria-label="MCP transport"
          className="grid grid-cols-2 gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-canvas)] p-0.5"
        >
          {MCP_TRANSPORT_ORDER.map((id) => {
            const option = MCP_TRANSPORTS[id];
            const isSelected = option.id === activeTransport.id;
            return (
              <button
                key={option.id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => handleSelectTransport(option.id)}
                className={
                  isSelected
                    ? 'rounded-md bg-[var(--surface-subtle)] px-2 py-1 text-[11px] font-medium text-[var(--text-primary)] transition-colors cursor-pointer'
                    : 'rounded-md px-2 py-1 text-[11px] font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors cursor-pointer'
                }
              >
                {option.label}
              </button>
            );
          })}
        </div>

        <pre className="overflow-x-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-canvas)] p-2.5 font-mono text-[10px] leading-relaxed text-[var(--text-secondary)]">
          {activeTransport.snippet}
        </pre>
        <p className="text-[11px] leading-snug text-[var(--text-muted)]">
          {activeTransport.description} Exposes{' '}
          <span className="font-medium text-[var(--text-secondary)]">18 semantic tools</span>,{' '}
          <span className="font-medium text-[var(--text-secondary)]">4 resources</span>, and{' '}
          <span className="font-medium text-[var(--text-secondary)]">live WebSocket sync</span>,
          with the bundled <code className="font-mono">skills/fossflow-architect/SKILL.md</code>{' '}
          agent skill.
        </p>
      </div>
    </div>
  );
};
