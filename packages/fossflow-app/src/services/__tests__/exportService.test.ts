import { createEmptyDiagram } from '@fossflow/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  downloadBlob,
  exportDiagramJsonFile,
  exportDiagramSvgFile,
  sanitizeFilename
} from '@/services/exportService';

describe('exportService', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('sanitizes arbitrary titles into safe filename slugs', () => {
    expect(sanitizeFilename('Payment Flow (v2) / Prod!')).toBe('payment-flow-v2-prod');
    expect(sanitizeFilename('Café API — Architecture')).toBe('cafe-api-architecture');
    expect(sanitizeFilename('   ---   ')).toBe('diagram');
  });

  it('triggers download via object URL and revokes it afterwards', () => {
    const createObjectURL = vi.fn().mockReturnValue('blob:mock-url');
    const revokeObjectURL = vi.fn();
    vi.stubGlobal('URL', { createObjectURL, revokeObjectURL });

    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    downloadBlob(new Blob(['hello'], { type: 'text/plain' }), 'sample.txt');

    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:mock-url');
  });

  it('exports SVG and JSON diagram files with sanitized filenames', () => {
    const createObjectURL = vi.fn().mockReturnValue('blob:mock-url');
    const revokeObjectURL = vi.fn();
    vi.stubGlobal('URL', { createObjectURL, revokeObjectURL });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    const doc = createEmptyDiagram('My Cloud VPC!', 'vpc-1');
    exportDiagramSvgFile(doc);
    exportDiagramJsonFile(doc);

    expect(createObjectURL).toHaveBeenCalledTimes(2);
    const svgBlob = createObjectURL.mock.calls[0]?.[0] as Blob;
    const jsonBlob = createObjectURL.mock.calls[1]?.[0] as Blob;
    expect(svgBlob.type).toContain('image/svg+xml');
    expect(jsonBlob.type).toContain('application/json');
  });
});
