import { getCoreIcon } from './catalog/defaultIcons.js';
import type { ValidationIssue } from './contracts.js';
import { tileKey } from './pathfinder.js';
import { diagramDocumentSchema } from './schema/diagram.js';

const collectDuplicateIds = (
  entries: ReadonlyArray<{ id: string }>,
  scopeLabel: string,
  pathPrefix: string,
  issues: ValidationIssue[]
): void => {
  const seen = new Set<string>();
  entries.forEach((entry, index) => {
    if (seen.has(entry.id)) {
      issues.push({
        code: 'DUPLICATE_ID',
        severity: 'error',
        message: `Duplicate ${scopeLabel} ID "${entry.id}".`,
        path: `${pathPrefix}.${index}.id`,
        elementId: entry.id
      });
      return;
    }
    seen.add(entry.id);
  });
};

const isKnownOrHexColor = (color: string, colorIds: ReadonlySet<string>): boolean => {
  return colorIds.has(color) || color.startsWith('#');
};

/**
 * Validates a diagram candidate against both the Zod v4 v2 schema and
 * referential integrity invariants (duplicate IDs, node refs, connector anchors,
 * self-loops, tile collisions, unknown colors, and unknown icon IDs).
 *
 * @param input - Unknown candidate object to validate.
 * @returns List of structured validation errors and warnings (empty when clean).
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

  collectDuplicateIds(doc.items, 'item', 'items', issues);
  collectDuplicateIds(doc.views, 'view', 'views', issues);
  collectDuplicateIds(doc.colors, 'color', 'colors', issues);
  collectDuplicateIds(doc.customIcons, 'custom icon', 'customIcons', issues);

  const itemIds = new Set(doc.items.map((i) => i.id));
  const colorIds = new Set(doc.colors.map((c) => c.id));
  const customIconIds = new Set(doc.customIcons.map((i) => i.id));

  doc.items.forEach((item, index) => {
    if (!getCoreIcon(item.icon) && !customIconIds.has(item.icon)) {
      issues.push({
        code: 'UNKNOWN_ICON',
        severity: 'warning',
        message: `Item "${item.id}" references unknown icon "${item.icon}".`,
        path: `items.${index}.icon`,
        elementId: item.id
      });
    }
  });

  doc.views.forEach((view, viewIndex) => {
    const viewPath = `views.${viewIndex}`;
    collectDuplicateIds(view.items, `view "${view.id}" node`, `${viewPath}.items`, issues);
    collectDuplicateIds(view.zones, `view "${view.id}" zone`, `${viewPath}.zones`, issues);
    collectDuplicateIds(
      view.connectors,
      `view "${view.id}" connector`,
      `${viewPath}.connectors`,
      issues
    );
    collectDuplicateIds(
      view.textBoxes,
      `view "${view.id}" text box`,
      `${viewPath}.textBoxes`,
      issues
    );

    const viewItemIds = new Set(view.items.map((vi) => vi.id));
    const tileOccupancy = new Map<string, string[]>();

    view.items.forEach((vi, itemIndex) => {
      if (!itemIds.has(vi.id)) {
        issues.push({
          code: 'MISSING_NODE_ITEM',
          severity: 'error',
          message: `View "${view.id}" references missing item "${vi.id}".`,
          path: `${viewPath}.items.${itemIndex}.id`,
          elementId: vi.id
        });
      }

      const key = tileKey(vi.tile);
      const occupants = tileOccupancy.get(key);
      if (occupants) {
        occupants.push(vi.id);
      } else {
        tileOccupancy.set(key, [vi.id]);
      }
    });

    for (const [key, occupants] of tileOccupancy.entries()) {
      if (occupants.length > 1) {
        issues.push({
          code: 'NODE_TILE_COLLISION',
          severity: 'warning',
          message: `View "${view.id}" has overlapping nodes (${occupants.join(', ')}) at tile (${key}).`,
          path: `${viewPath}.items`,
          elementId: occupants[1] ?? occupants[0]
        });
      }
    }

    view.zones.forEach((zone, zoneIndex) => {
      if (zone.color && !isKnownOrHexColor(zone.color, colorIds)) {
        issues.push({
          code: 'UNKNOWN_COLOR',
          severity: 'warning',
          message: `Zone "${zone.id}" references unknown color "${zone.color}".`,
          path: `${viewPath}.zones.${zoneIndex}.color`,
          elementId: zone.id
        });
      }
    });

    const allAnchorIds = new Set(
      view.connectors.flatMap((connector) => connector.anchors.map((anchor) => anchor.id))
    );

    view.connectors.forEach((conn, connIndex) => {
      if (conn.color && !isKnownOrHexColor(conn.color, colorIds)) {
        issues.push({
          code: 'UNKNOWN_COLOR',
          severity: 'warning',
          message: `Connector "${conn.id}" references unknown color "${conn.color}".`,
          path: `${viewPath}.connectors.${connIndex}.color`,
          elementId: conn.id
        });
      }

      const referencedItems: string[] = [];
      conn.anchors.forEach((anchor, anchorIndex) => {
        if (anchor.ref.item) {
          referencedItems.push(anchor.ref.item);
          if (!viewItemIds.has(anchor.ref.item)) {
            issues.push({
              code: 'MISSING_CONNECTOR_TARGET',
              severity: 'error',
              message: `Connector "${conn.id}" references node "${anchor.ref.item}" not placed in view "${view.id}".`,
              path: `${viewPath}.connectors.${connIndex}.anchors.${anchorIndex}.ref.item`,
              elementId: conn.id
            });
          }
        }
        if (anchor.ref.anchor && !allAnchorIds.has(anchor.ref.anchor)) {
          issues.push({
            code: 'MISSING_CONNECTOR_ANCHOR',
            severity: 'error',
            message: `Connector "${conn.id}" references missing anchor "${anchor.ref.anchor}" in view "${view.id}".`,
            path: `${viewPath}.connectors.${connIndex}.anchors.${anchorIndex}.ref.anchor`,
            elementId: conn.id
          });
        }
      });

      if (referencedItems.length >= 2) {
        const uniqueRefs = new Set(referencedItems);
        if (uniqueRefs.size < referencedItems.length) {
          issues.push({
            code: 'CONNECTOR_SELF_LOOP',
            severity: 'warning',
            message: `Connector "${conn.id}" forms a self-loop on node "${referencedItems[0] ?? ''}".`,
            path: `${viewPath}.connectors.${connIndex}`,
            elementId: conn.id
          });
        }
      }
    });
  });

  return issues;
};
