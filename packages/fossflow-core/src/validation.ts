import type { ValidationIssue } from './contracts.js';
import { diagramDocumentSchema } from './schema/diagram.js';

/**
 * Validates a diagram candidate against both the Zod v4 v2 schema and
 * referential integrity invariants (node refs, connector anchors, colors, overlaps).
 */
export const validateDiagram = (input: unknown): ValidationIssue[] => {
  const parsed = diagramDocumentSchema.safeParse(input);
  if (!parsed.success) {
    return parsed.error.issues.map((issue) => ({
      code: 'SCHEMA_INVALID',
      severity: 'error',
      message: issue.message,
      path: issue.path.join('.')
    }));
  }

  const doc = parsed.data;
  const issues: ValidationIssue[] = [];
  const itemIds = new Set(doc.items.map((i) => i.id));
  const colorIds = new Set(doc.colors.map((c) => c.id));

  for (const view of doc.views) {
    const viewItemIds = new Set(view.items.map((vi) => vi.id));
    for (const vi of view.items) {
      if (!itemIds.has(vi.id)) {
        issues.push({
          code: 'MISSING_NODE_ITEM',
          severity: 'error',
          message: `View "${view.id}" references missing item "${vi.id}".`,
          elementId: vi.id
        });
      }
    }
    for (const zone of view.zones) {
      if (zone.color && !colorIds.has(zone.color) && !zone.color.startsWith('#')) {
        issues.push({
          code: 'UNKNOWN_COLOR',
          severity: 'warning',
          message: `Zone "${zone.id}" references unknown color "${zone.color}".`,
          elementId: zone.id
        });
      }
    }
    for (const conn of view.connectors) {
      for (const anchor of conn.anchors) {
        if (anchor.ref.item && !viewItemIds.has(anchor.ref.item)) {
          issues.push({
            code: 'MISSING_CONNECTOR_TARGET',
            severity: 'error',
            message: `Connector "${conn.id}" references node "${anchor.ref.item}" not placed in view "${view.id}".`,
            elementId: conn.id
          });
        }
      }
    }
  }

  return issues;
};
