import type { SvgExportOptions } from './contracts.js';
import type { DiagramDocument } from './schema/diagram.js';

const escapeXml = (value: string): string =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');

/**
 * Renders a `DiagramDocument` into a standalone deterministic SVG string.
 * Baseline contract implementation; replaced with full isometric vector renderer by core worker.
 */
export const exportDiagramToSvg = (
  document: DiagramDocument,
  options: SvgExportOptions = {}
): string => {
  const view = options.viewId
    ? document.views.find((v) => v.id === options.viewId)
    : document.views[0];
  if (!view) {
    throw new Error(`View "${options.viewId ?? 'default'}" not found.`);
  }
  const title = escapeXml(document.title);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600" role="img" aria-label="${title}"><title>${title}</title></svg>`;
};
