import { describe, expect, it } from 'vitest';
import { getCoreIcon } from '../catalog/defaultIcons.js';
import { isTileInsideZone } from '../geometry.js';
import { diagramDocumentSchema } from '../schema/diagram.js';
import { createDiagramFromTemplate, STARTER_TEMPLATES } from '../templates.js';
import { validateDiagram } from '../validation.js';

describe('starter templates', () => {
  it('exposes the four built-in starter architecture templates', () => {
    expect(STARTER_TEMPLATES.map((template) => template.id)).toEqual([
      'microservices',
      'kubernetes-cluster',
      'event-driven-pipeline',
      'ai-rag-stack'
    ]);

    for (const meta of STARTER_TEMPLATES) {
      expect(meta.name.length).toBeGreaterThan(0);
      expect(meta.category.length).toBeGreaterThan(0);
      expect(meta.description.length).toBeGreaterThan(0);
      expect(meta.nodeCount).toBeGreaterThan(0);
      expect(meta.zoneCount).toBeGreaterThan(0);
      expect(meta.connectorCount).toBeGreaterThan(0);
    }
  });

  it.each(STARTER_TEMPLATES)(
    'creates valid, collision-free diagram for template "$id" with zero validation issues',
    (meta) => {
      const doc = createDiagramFromTemplate(meta.id);

      expect(() => diagramDocumentSchema.parse(doc)).not.toThrow();
      expect(validateDiagram(doc)).toEqual([]);

      const mainView = doc.views[0];
      expect(mainView).toBeDefined();
      expect(doc.title).toBe(meta.name);
      expect(doc.items).toHaveLength(meta.nodeCount);
      expect(mainView?.items).toHaveLength(meta.nodeCount);
      expect(mainView?.zones).toHaveLength(meta.zoneCount);
      expect(mainView?.connectors).toHaveLength(meta.connectorCount);

      for (const item of doc.items) {
        expect(getCoreIcon(item.icon)).toBeDefined();
      }

      // Every placed node should reside inside at least one enclosing zone.
      for (const node of mainView?.items ?? []) {
        const insideAnyZone = (mainView?.zones ?? []).some((zone) =>
          isTileInsideZone(node.tile, zone)
        );
        expect(insideAnyZone).toBe(true);
      }
    }
  );

  it('applies customTitle and rejects blank titles or unknown template IDs', () => {
    const custom = createDiagramFromTemplate('microservices', '  Acme Production Mesh  ');
    expect(custom.title).toBe('Acme Production Mesh');
    expect(validateDiagram(custom)).toEqual([]);

    expect(() => createDiagramFromTemplate('microservices', '   ')).toThrow(
      /Diagram title must not be empty/
    );
    expect(() => createDiagramFromTemplate('unknown-template')).toThrow(
      /Unknown starter template "unknown-template"/
    );
  });
});
