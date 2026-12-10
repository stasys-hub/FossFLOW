import {
  applyCommand,
  autoLayout,
  CORE_ICONS,
  type Coords,
  type DiagramDocument,
  type DiagramRecord,
  exportDiagramToSvg,
  placeInZone,
  placeRelativeTo,
  safeIdSchema,
  searchCoreIcons,
  validateDiagram
} from '@fossflow/core';
import { McpServer, ResourceTemplate } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { Variables } from '@modelcontextprotocol/sdk/shared/uriTemplate.js';
import { z } from 'zod';
import type { DiagramBackend } from './backend.js';

/** Configuration options for {@link createFossflowMcpServer}. */
export interface CreateFossflowMcpServerOptions {
  backend: DiagramBackend;
  name?: string;
  version?: string;
}

const coordsInputSchema = z.object({
  x: z.number().int(),
  y: z.number().int()
});

const relativePlacementSchema = z.object({
  nodeId: z.string().min(1),
  direction: z.enum(['north', 'south', 'east', 'west']),
  gap: z.number().int().positive().optional()
});

const iconCategorySchema = z.enum([
  'compute',
  'data',
  'network',
  'client',
  'security',
  'observability'
]);

const CUSTOM_ASSET_PLACEHOLDER = '<custom-asset>';
const MAX_INLINE_ICON_URL_LENGTH = 256;

/**
 * Strips large or base64-encoded custom icon payloads from a `DiagramDocument`
 * so MCP responses and resources remain token-efficient for LLM callers.
 */
const stripCustomIconPayloads = (document: DiagramDocument): DiagramDocument => ({
  ...document,
  customIcons: document.customIcons.map((icon) => ({
    ...icon,
    url:
      icon.url.startsWith('data:') || icon.url.length > MAX_INLINE_ICON_URL_LENGTH
        ? CUSTOM_ASSET_PLACEHOLDER
        : icon.url
  }))
});

const summarizeDocument = (document: DiagramDocument) => ({
  title: document.title,
  ...(document.description !== undefined ? { description: document.description } : {}),
  viewCount: document.views.length,
  nodeCount: document.items.length,
  zoneCount: document.views.reduce((sum, view) => sum + view.zones.length, 0),
  connectorCount: document.views.reduce((sum, view) => sum + view.connectors.length, 0),
  textBoxCount: document.views.reduce((sum, view) => sum + view.textBoxes.length, 0),
  customIconCount: document.customIcons.length
});

const jsonToolResult = (payload: unknown) => ({
  content: [
    {
      type: 'text' as const,
      text: JSON.stringify(payload, null, 2)
    }
  ]
});

const extractTemplateId = (variables: Variables): string => {
  const raw = variables.id;
  const value = Array.isArray(raw) ? raw[0] : raw;
  return safeIdSchema.parse(value);
};

const getDiagramOrThrow = async (backend: DiagramBackend, id: string): Promise<DiagramRecord> => {
  const record = await backend.getDiagram(id);
  if (!record) {
    throw new Error(`Diagram "${id}" not found.`);
  }
  return record;
};

const resolveNodeTile = (
  document: DiagramDocument,
  args: {
    id: string;
    viewId?: string;
    tile?: Coords;
    zoneId?: string;
    relativeTo?: {
      nodeId: string;
      direction: 'north' | 'south' | 'east' | 'west';
      gap?: number;
    };
  }
): Coords => {
  const providedModes = [args.tile, args.zoneId, args.relativeTo].filter(
    (value) => value !== undefined
  ).length;
  if (providedModes > 1) {
    throw new Error('Specify only one placement mode among tile, zoneId, and relativeTo.');
  }

  if (args.tile) {
    return args.tile;
  }
  if (args.zoneId) {
    return placeInZone(document, args.zoneId, args.viewId);
  }
  if (args.relativeTo) {
    return placeRelativeTo(
      document,
      args.relativeTo.nodeId,
      args.relativeTo.direction,
      args.relativeTo.gap ?? 2,
      args.viewId
    );
  }

  const targetView = args.viewId
    ? document.views.find((view) => view.id === args.viewId)
    : document.views[0];
  const existingViewNode = targetView?.items.find((item) => item.id === args.id);
  if (existingViewNode) {
    return existingViewNode.tile;
  }

  throw new Error('Placement is required for new nodes: provide tile, zoneId, or relativeTo.');
};

/**
 * Creates and configures an `McpServer` exposing FossFLOW diagram resources
 * and semantic authoring tools backed by the provided {@link DiagramBackend}.
 *
 * @param options - Server configuration and persistence backend.
 * @returns Configured `McpServer` instance ready to connect to a transport.
 */
export const createFossflowMcpServer = (options: CreateFossflowMcpServerOptions): McpServer => {
  const { backend } = options;
  const server = new McpServer({
    name: options.name ?? 'fossflow-mcp',
    version: options.version ?? '0.1.0'
  });

  // --- MCP Resources ---

  server.registerResource(
    'icons-catalog',
    'icons://catalog',
    {
      title: 'FossFLOW Core Icon Catalog',
      description: 'Built-in core icon metadata for semantic diagram authoring.',
      mimeType: 'application/json'
    },
    async (uri) => ({
      contents: [
        {
          uri: uri.href,
          mimeType: 'application/json',
          text: JSON.stringify(CORE_ICONS, null, 2)
        }
      ]
    })
  );

  server.registerResource(
    'diagram-json',
    new ResourceTemplate('diagram://{id}', {
      list: async () => {
        const diagrams = await backend.listDiagrams();
        return {
          resources: diagrams.map((diagram) => ({
            uri: `diagram://${diagram.id}`,
            name: diagram.title,
            mimeType: 'application/json'
          }))
        };
      }
    }),
    {
      title: 'FossFLOW Diagram Document',
      description:
        'Clean diagram summary and v2 document with large custom icon payloads stripped.',
      mimeType: 'application/json'
    },
    async (uri, variables) => {
      const id = extractTemplateId(variables);
      const record = await getDiagramOrThrow(backend, id);
      const payload = {
        id: record.id,
        revision: record.revision,
        updatedAt: record.updatedAt,
        summary: summarizeDocument(record.document),
        document: stripCustomIconPayloads(record.document)
      };
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: 'application/json',
            text: JSON.stringify(payload, null, 2)
          }
        ]
      };
    }
  );

  server.registerResource(
    'diagram-svg',
    new ResourceTemplate('diagram://{id}/svg', {
      list: async () => {
        const diagrams = await backend.listDiagrams();
        return {
          resources: diagrams.map((diagram) => ({
            uri: `diagram://${diagram.id}/svg`,
            name: `${diagram.title} (SVG)`,
            mimeType: 'image/svg+xml'
          }))
        };
      }
    }),
    {
      title: 'FossFLOW Diagram SVG Preview',
      description: 'Rendered isometric vector SVG preview of a diagram.',
      mimeType: 'image/svg+xml'
    },
    async (uri, variables) => {
      const id = extractTemplateId(variables);
      const record = await getDiagramOrThrow(backend, id);
      const svg = exportDiagramToSvg(record.document);
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: 'image/svg+xml',
            text: svg
          }
        ]
      };
    }
  );

  // --- MCP Tools ---

  server.registerTool(
    'list_diagrams',
    {
      description: 'List all available FossFLOW diagrams with metadata and revision numbers.',
      inputSchema: {}
    },
    async () => {
      const diagrams = await backend.listDiagrams();
      return jsonToolResult({ diagrams, count: diagrams.length });
    }
  );

  server.registerTool(
    'get_diagram',
    {
      description:
        'Fetch a FossFLOW diagram by ID. Custom icon base64 payloads are stripped unless includeCustomIconData is true.',
      inputSchema: {
        id: safeIdSchema,
        includeCustomIconData: z.boolean().optional()
      }
    },
    async (args) => {
      const record = await getDiagramOrThrow(backend, args.id);
      const includeCustomIconData = args.includeCustomIconData ?? false;
      return jsonToolResult({
        id: record.id,
        revision: record.revision,
        updatedAt: record.updatedAt,
        summary: summarizeDocument(record.document),
        document: includeCustomIconData ? record.document : stripCustomIconPayloads(record.document)
      });
    }
  );

  server.registerTool(
    'create_diagram',
    {
      description: 'Create a new empty FossFLOW v2 diagram.',
      inputSchema: {
        id: safeIdSchema.optional(),
        title: z.string().min(1).max(200),
        description: z.string().optional()
      }
    },
    async (args) => {
      const record = await backend.createDiagram({
        ...(args.id !== undefined ? { id: args.id } : {}),
        title: args.title,
        ...(args.description !== undefined ? { description: args.description } : {})
      });
      return jsonToolResult({
        id: record.id,
        revision: record.revision,
        updatedAt: record.updatedAt,
        title: record.document.title
      });
    }
  );

  server.registerTool(
    'delete_diagram',
    {
      description: 'Delete a FossFLOW diagram by ID.',
      inputSchema: {
        id: safeIdSchema
      }
    },
    async (args) => {
      const deleted = await backend.deleteDiagram(args.id);
      return jsonToolResult({ id: args.id, deleted });
    }
  );

  server.registerTool(
    'search_icons',
    {
      description: 'Search the built-in FossFLOW core icon catalog by query and optional category.',
      inputSchema: {
        query: z.string().optional(),
        category: iconCategorySchema.optional()
      }
    },
    async (args) => {
      const icons = searchCoreIcons(args.query, args.category);
      return jsonToolResult({ icons, count: icons.length });
    }
  );

  server.registerTool(
    'upsert_zone',
    {
      description: 'Create or update a named bounding zone in a diagram view.',
      inputSchema: {
        diagramId: safeIdSchema,
        viewId: z.string().min(1).optional(),
        id: safeIdSchema,
        from: coordsInputSchema,
        to: coordsInputSchema,
        color: z.string().min(1).optional(),
        label: z.string().optional()
      }
    },
    async (args) => {
      const record = await getDiagramOrThrow(backend, args.diagramId);
      const { document } = applyCommand(record.document, {
        type: 'upsertZone',
        ...(args.viewId !== undefined ? { viewId: args.viewId } : {}),
        id: args.id,
        from: args.from,
        to: args.to,
        ...(args.color !== undefined ? { color: args.color } : {}),
        ...(args.label !== undefined ? { label: args.label } : {})
      });
      const saved = await backend.saveDiagram(record.id, document);
      return jsonToolResult({
        id: saved.id,
        revision: saved.revision,
        updatedAt: saved.updatedAt,
        zoneId: args.id
      });
    }
  );

  server.registerTool(
    'upsert_node',
    {
      description:
        'Create or update a diagram node using explicit tile coordinates, a semantic zoneId, or a relativeTo anchor.',
      inputSchema: {
        diagramId: safeIdSchema,
        viewId: z.string().min(1).optional(),
        id: safeIdSchema,
        name: z.string().min(1),
        icon: z.string().min(1).optional(),
        description: z.string().optional(),
        tags: z.array(z.string()).optional(),
        labelHeight: z.number().min(0).max(400).optional(),
        tile: coordsInputSchema.optional(),
        zoneId: z.string().min(1).optional(),
        relativeTo: relativePlacementSchema.optional()
      }
    },
    async (args) => {
      const record = await getDiagramOrThrow(backend, args.diagramId);
      const tile = resolveNodeTile(record.document, args);
      const { document } = applyCommand(record.document, {
        type: 'upsertNode',
        ...(args.viewId !== undefined ? { viewId: args.viewId } : {}),
        id: args.id,
        name: args.name,
        ...(args.icon !== undefined ? { icon: args.icon } : {}),
        ...(args.description !== undefined ? { description: args.description } : {}),
        ...(args.tags !== undefined ? { tags: args.tags } : {}),
        ...(args.labelHeight !== undefined ? { labelHeight: args.labelHeight } : {}),
        tile
      });
      const saved = await backend.saveDiagram(record.id, document);
      return jsonToolResult({
        id: saved.id,
        revision: saved.revision,
        updatedAt: saved.updatedAt,
        nodeId: args.id,
        tile
      });
    }
  );

  server.registerTool(
    'connect_nodes',
    {
      description: 'Connect two nodes in a diagram view with optional waypoints and styling.',
      inputSchema: {
        diagramId: safeIdSchema,
        viewId: z.string().min(1).optional(),
        id: safeIdSchema,
        sourceItemId: z.string().min(1),
        targetItemId: z.string().min(1),
        waypoints: z.array(coordsInputSchema).optional(),
        color: z.string().min(1).optional(),
        width: z.number().positive().max(40).optional(),
        style: z.enum(['SOLID', 'DASHED', 'DOTTED']).optional(),
        direction: z.enum(['FORWARD', 'BACKWARD', 'BIDIRECTIONAL', 'NONE']).optional(),
        description: z.string().optional()
      }
    },
    async (args) => {
      const record = await getDiagramOrThrow(backend, args.diagramId);
      const { document } = applyCommand(record.document, {
        type: 'connectNodes',
        ...(args.viewId !== undefined ? { viewId: args.viewId } : {}),
        id: args.id,
        sourceItemId: args.sourceItemId,
        targetItemId: args.targetItemId,
        ...(args.waypoints !== undefined ? { waypoints: args.waypoints } : {}),
        ...(args.color !== undefined ? { color: args.color } : {}),
        ...(args.width !== undefined ? { width: args.width } : {}),
        ...(args.style !== undefined ? { style: args.style } : {}),
        ...(args.direction !== undefined ? { direction: args.direction } : {}),
        ...(args.description !== undefined ? { description: args.description } : {})
      });
      const saved = await backend.saveDiagram(record.id, document);
      return jsonToolResult({
        id: saved.id,
        revision: saved.revision,
        updatedAt: saved.updatedAt,
        connectorId: args.id
      });
    }
  );

  server.registerTool(
    'remove_elements',
    {
      description: 'Remove nodes, zones, connectors, or text boxes from a diagram view.',
      inputSchema: {
        diagramId: safeIdSchema,
        viewId: z.string().min(1).optional(),
        nodeIds: z.array(z.string().min(1)).optional(),
        zoneIds: z.array(z.string().min(1)).optional(),
        connectorIds: z.array(z.string().min(1)).optional(),
        textBoxIds: z.array(z.string().min(1)).optional()
      }
    },
    async (args) => {
      const record = await getDiagramOrThrow(backend, args.diagramId);
      const { document } = applyCommand(record.document, {
        type: 'removeElements',
        ...(args.viewId !== undefined ? { viewId: args.viewId } : {}),
        ...(args.nodeIds !== undefined ? { nodeIds: args.nodeIds } : {}),
        ...(args.zoneIds !== undefined ? { zoneIds: args.zoneIds } : {}),
        ...(args.connectorIds !== undefined ? { connectorIds: args.connectorIds } : {}),
        ...(args.textBoxIds !== undefined ? { textBoxIds: args.textBoxIds } : {})
      });
      const saved = await backend.saveDiagram(record.id, document);
      return jsonToolResult({
        id: saved.id,
        revision: saved.revision,
        updatedAt: saved.updatedAt,
        removed: {
          nodeIds: args.nodeIds ?? [],
          zoneIds: args.zoneIds ?? [],
          connectorIds: args.connectorIds ?? [],
          textBoxIds: args.textBoxIds ?? []
        }
      });
    }
  );

  server.registerTool(
    'auto_layout',
    {
      description:
        'Automatically arrange nodes and enclosing zones cleanly without tile collisions.',
      inputSchema: {
        diagramId: safeIdSchema,
        viewId: z.string().min(1).optional(),
        strategy: z.enum(['layered', 'grid', 'zone-grouped']).optional()
      }
    },
    async (args) => {
      const record = await getDiagramOrThrow(backend, args.diagramId);
      const strategy = args.strategy ?? 'layered';
      const updatedDoc = autoLayout(record.document, args.viewId, strategy);
      const saved = await backend.saveDiagram(record.id, updatedDoc);
      return jsonToolResult({
        id: saved.id,
        revision: saved.revision,
        updatedAt: saved.updatedAt,
        strategy
      });
    }
  );

  server.registerTool(
    'validate_diagram',
    {
      description: 'Validate a diagram against the v2 schema and referential integrity rules.',
      inputSchema: {
        diagramId: safeIdSchema
      }
    },
    async (args) => {
      const record = await getDiagramOrThrow(backend, args.diagramId);
      const issues = validateDiagram(record.document);
      const errorCount = issues.filter((issue) => issue.severity === 'error').length;
      const warningCount = issues.filter((issue) => issue.severity === 'warning').length;
      return jsonToolResult({
        id: record.id,
        valid: errorCount === 0,
        errorCount,
        warningCount,
        issues
      });
    }
  );

  server.registerTool(
    'export_svg',
    {
      description: 'Render a FossFLOW diagram view as a standalone SVG string.',
      inputSchema: {
        diagramId: safeIdSchema,
        viewId: z.string().min(1).optional(),
        padding: z.number().nonnegative().optional(),
        background: z.string().min(1).optional(),
        showGrid: z.boolean().optional(),
        tileSize: z.number().positive().optional(),
        theme: z.enum(['light', 'dark']).optional()
      }
    },
    async (args) => {
      const record = await getDiagramOrThrow(backend, args.diagramId);
      const svg = exportDiagramToSvg(record.document, {
        ...(args.viewId !== undefined ? { viewId: args.viewId } : {}),
        ...(args.padding !== undefined ? { padding: args.padding } : {}),
        ...(args.background !== undefined ? { background: args.background } : {}),
        ...(args.showGrid !== undefined ? { showGrid: args.showGrid } : {}),
        ...(args.tileSize !== undefined ? { tileSize: args.tileSize } : {}),
        ...(args.theme !== undefined ? { theme: args.theme } : {})
      });
      return jsonToolResult({
        id: record.id,
        svg
      });
    }
  );

  return server;
};
