import { Box, Button, Stack } from '@mui/material';
import type React from 'react';
import { useMemo, useRef, useState } from 'react';
import { renderSafeDescriptionHtml } from 'src/utils/sanitize';

interface Props {
  value?: string;
  onChange?: (value: string) => void;
  readOnly?: boolean;
  height?: number;
  styles?: React.CSSProperties;
}

/**
 * Lightweight Markdown editor and sanitized read-only viewer for node descriptions.
 * Replaces Quill to eliminate rich-text bundle overhead and XSS surface.
 */
export const MarkdownEditor = ({ value, onChange, readOnly, height = 120, styles }: Props) => {
  const [preview, setPreview] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const text = value ?? '';

  const sanitizedHtml = useMemo(() => {
    return renderSafeDescriptionHtml(text);
  }, [text]);

  const wrapSelection = (before: string, after: string) => {
    if (!onChange) return;
    const el = textareaRef.current;
    if (!el) {
      onChange(`${text}${before}${after}`);
      return;
    }

    const start = el.selectionStart ?? text.length;
    const end = el.selectionEnd ?? text.length;
    const selected = text.slice(start, end) || 'text';
    const next = `${text.slice(0, start)}${before}${selected}${after}${text.slice(end)}`;
    onChange(next);
  };

  if (readOnly) {
    return (
      <Box
        sx={{
          color: 'text.secondary',
          fontSize: '0.85em',
          lineHeight: 1.45,
          wordBreak: 'break-word',
          '& p': { margin: 0 },
          '& a': { color: 'primary.main' },
          '& code': {
            fontFamily: 'monospace',
            backgroundColor: 'action.hover',
            px: 0.5,
            borderRadius: 0.5
          },
          ...styles
        }}
        // biome-ignore lint/security/noDangerouslySetInnerHtml: Output is strictly sanitized by DOMPurify in renderSafeDescriptionHtml
        dangerouslySetInnerHTML={{ __html: sanitizedHtml }}
      />
    );
  }

  return (
    <Box>
      <Stack direction="row" spacing={0.5} sx={{ mb: 0.5, flexWrap: 'wrap' }}>
        <Button
          size="small"
          variant="text"
          sx={{ minWidth: 28, px: 0.75, fontWeight: 700 }}
          onClick={() => wrapSelection('**', '**')}
          title="Bold"
        >
          B
        </Button>
        <Button
          size="small"
          variant="text"
          sx={{ minWidth: 28, px: 0.75, fontStyle: 'italic' }}
          onClick={() => wrapSelection('*', '*')}
          title="Italic"
        >
          I
        </Button>
        <Button
          size="small"
          variant="text"
          sx={{ minWidth: 28, px: 0.75, textDecoration: 'line-through' }}
          onClick={() => wrapSelection('~~', '~~')}
          title="Strikethrough"
        >
          S
        </Button>
        <Button
          size="small"
          variant="text"
          sx={{ minWidth: 28, px: 0.75 }}
          onClick={() => wrapSelection('[', '](https://example.com)')}
          title="Insert link"
        >
          Link
        </Button>
        <Button
          size="small"
          variant={preview ? 'contained' : 'text'}
          sx={{ ml: 'auto !important', px: 1, fontSize: '0.75rem' }}
          onClick={() => setPreview((prev) => !prev)}
        >
          {preview ? 'Edit' : 'Preview'}
        </Button>
      </Stack>

      {preview ? (
        <Box
          sx={{
            border: '1px solid',
            borderColor: 'grey.300',
            borderRadius: 1.5,
            p: 1,
            minHeight: height,
            maxHeight: height * 1.5,
            overflowY: 'auto',
            color: 'text.secondary',
            fontSize: '0.875rem',
            lineHeight: 1.5,
            '& p': { margin: 0 },
            ...styles
          }}
          // biome-ignore lint/security/noDangerouslySetInnerHtml: Output is strictly sanitized by DOMPurify in renderSafeDescriptionHtml
          dangerouslySetInnerHTML={{ __html: sanitizedHtml }}
        />
      ) : (
        <Box
          component="textarea"
          ref={textareaRef}
          value={text}
          onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => onChange?.(e.target.value)}
          placeholder="Add notes (Markdown supported)..."
          sx={{
            width: '100%',
            height,
            p: 1,
            border: '1px solid',
            borderColor: 'grey.300',
            borderRadius: 1.5,
            fontFamily: 'inherit',
            fontSize: '0.875rem',
            color: 'text.primary',
            resize: 'vertical',
            boxSizing: 'border-box',
            outline: 'none',
            '&:focus': {
              borderColor: 'primary.main'
            },
            ...styles
          }}
        />
      )}
    </Box>
  );
};
