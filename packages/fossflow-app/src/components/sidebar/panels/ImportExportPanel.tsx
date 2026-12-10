import { FileCode2, FileImage, FileJson, Upload } from 'lucide-react';
import type React from 'react';
import { useRef, useState } from 'react';
import { Button, Separator } from '@/components/ui/primitives';
import { cn } from '@/lib/cn';
import {
  exportDiagramJsonFile,
  exportDiagramPngFile,
  exportDiagramSvgFile
} from '@/services/exportService';
import { useEditorStore } from '@/store/editorStore';

/**
 * Vector SVG, 2x PNG, and JSON v2 export controls plus JSON v1/v2 file and text importer.
 */
export const ImportExportPanel = () => {
  const document = useEditorStore((s) => s.document);
  const activeViewId = useEditorStore((s) => s.activeViewId);
  const theme = useEditorStore((s) => s.settings.theme);
  const showGrid = useEditorStore((s) => s.settings.showGrid);
  const projectFlatIcons = useEditorStore((s) => s.settings.projectFlatIcons);
  const showNodeDescriptions = useEditorStore((s) => s.settings.showNodeDescriptions);
  const importJsonText = useEditorStore((s) => s.importJsonText);

  const [jsonInput, setJsonInput] = useState('');
  const [exportingPng, setExportingPng] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null
  );
  const fileInputRef = useRef<HTMLInputElement>(null);

  const runImport = (rawText: string, sourceLabel: string) => {
    const trimmed = rawText.trim();
    if (!trimmed) {
      setFeedback({ type: 'error', message: 'Please provide JSON content to import.' });
      return;
    }

    try {
      importJsonText(trimmed);
      const storeError = useEditorStore.getState().lastError;
      if (storeError) {
        setFeedback({ type: 'error', message: storeError });
        return;
      }
      setFeedback({ type: 'success', message: `Imported diagram from ${sourceLabel}.` });
      setJsonInput('');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to import diagram JSON.';
      setFeedback({ type: 'error', message });
    }
  };

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    try {
      const content = await file.text();
      runImport(content, file.name);
    } catch {
      setFeedback({ type: 'error', message: 'Could not read selected file.' });
    }
  };

  const handlePngExport = async () => {
    setExportingPng(true);
    try {
      await exportDiagramPngFile(document, {
        viewId: activeViewId,
        theme,
        showGrid,
        projectFlatIcons,
        showNodeDescriptions,
        scale: 2
      });
      setFeedback({ type: 'success', message: 'Exported 2x PNG image.' });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'PNG export failed.';
      setFeedback({ type: 'error', message });
    } finally {
      setExportingPng(false);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1.5">
        <span className="text-[11px] font-medium text-[var(--text-muted)]">Export Diagram</span>
        <Button
          variant="secondary"
          size="md"
          className="justify-start"
          onClick={() =>
            exportDiagramSvgFile(document, {
              viewId: activeViewId,
              theme,
              showGrid,
              projectFlatIcons,
              showNodeDescriptions
            })
          }
        >
          <FileCode2 className="h-4 w-4 text-[var(--accent)]" />
          Export SVG
        </Button>

        <Button
          variant="secondary"
          size="md"
          className="justify-start"
          disabled={exportingPng}
          onClick={() => void handlePngExport()}
        >
          <FileImage className="h-4 w-4 text-emerald-400" />
          {exportingPng ? 'Rendering PNG...' : 'Export PNG (2x)'}
        </Button>

        <Button
          variant="secondary"
          size="md"
          className="justify-start"
          onClick={() => exportDiagramJsonFile(document)}
        >
          <FileJson className="h-4 w-4 text-amber-400" />
          Export JSON v2
        </Button>
      </div>

      <Separator />

      <div className="flex flex-col gap-2">
        <span className="text-[11px] font-medium text-[var(--text-muted)]">
          Import JSON (v1 or v2)
        </span>

        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          className="hidden"
          onChange={(event) => void handleFileChange(event)}
        />
        <Button
          variant="outline"
          size="md"
          className="justify-center"
          onClick={() => fileInputRef.current?.click()}
        >
          <Upload className="h-3.5 w-3.5" />
          Upload JSON File
        </Button>

        <textarea
          value={jsonInput}
          onChange={(event) => setJsonInput(event.target.value)}
          placeholder="Or paste FossFLOW v1 / v2 JSON here..."
          aria-label="Paste JSON diagram"
          rows={5}
          className={cn(
            'w-full resize-y rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-2.5',
            'font-mono text-[11px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)]',
            'focus:border-[var(--accent)] focus:outline-none'
          )}
        />

        <Button
          variant="default"
          size="sm"
          disabled={jsonInput.trim().length === 0}
          onClick={() => runImport(jsonInput, 'pasted JSON')}
        >
          Import Pasted JSON
        </Button>

        {feedback && (
          <p
            role="status"
            className={cn(
              'rounded-lg px-2.5 py-1.5 text-[11px]',
              feedback.type === 'error'
                ? 'bg-rose-500/15 text-rose-400'
                : 'bg-emerald-500/15 text-emerald-400'
            )}
          >
            {feedback.message}
          </p>
        )}
      </div>
    </div>
  );
};
