import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createEmptyDiagram } from '@fossflow/core';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LocalDirectoryBackend } from '../backend.js';
import { createFossflowMcpServer } from '../server.js';

const parseToolJson = <T>(result: Awaited<ReturnType<Client['callTool']>>): T => {
  expect(result.isError).not.toBe(true);
  const content = result.content as Array<{ type: string; text?: string }>;
  const first = content[0];
  expect(first?.type).toBe('text');
  expect(typeof first?.text).toBe('string');
  return JSON.parse(first?.text ?? '{}') as T;
};

describe('FossFLOW MCP Server end-to-end', () => {
  let tempDir: string;
  let backend: LocalDirectoryBackend;
  let client: Client;
  let closePair: () => Promise<void>;

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'fossflow-mcp-e2e-'));
    backend = new LocalDirectoryBackend(tempDir);

    const server = createFossflowMcpServer({ backend });
    client = new Client({ name: 'fossflow-test-client', version: '1.0.0' });

    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);

    closePair = async () => {
      await Promise.all([client.close(), server.close()]);
    };
  });

  afterEach(async () => {
    await closePair();
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  it('registers all expected tools and resources', async () => {
    const { tools } = await client.listTools();
    const toolNames = tools.map((tool) => tool.name).sort();
    expect(toolNames).toEqual([
      'auto_layout',
      'connect_nodes',
      'create_diagram',
      'delete_diagram',
      'export_svg',
      'get_diagram',
      'list_diagrams',
      'remove_elements',
      'search_icons',
      'upsert_node',
      'upsert_zone',
      'validate_diagram'
    ]);

    const { resources } = await client.listResources();
    expect(resources.some((resource) => resource.uri === 'icons://catalog')).toBe(true);

    const { resourceTemplates } = await client.listResourceTemplates();
    const templates = resourceTemplates.map((template) => template.uriTemplate).sort();
    expect(templates).toEqual(['diagram://{id}', 'diagram://{id}/svg']);
  });

  it('executes the full diagram authoring workflow and reads MCP resources', async () => {
    // 1. create_diagram -> list_diagrams
    const created = parseToolJson<{ id: string; revision: number; title: string }>(
      await client.callTool({
        name: 'create_diagram',
        arguments: {
          id: 'prod-arch',
          title: 'Production Architecture',
          description: 'End-to-end test architecture'
        }
      })
    );
    expect(created).toMatchObject({
      id: 'prod-arch',
      revision: 1,
      title: 'Production Architecture'
    });

    const listed = parseToolJson<{ diagrams: Array<{ id: string; title: string }>; count: number }>(
      await client.callTool({ name: 'list_diagrams', arguments: {} })
    );
    expect(listed.count).toBe(1);
    expect(listed.diagrams[0]?.id).toBe('prod-arch');

    // 2. search_icons
    const iconResults = parseToolJson<{ icons: Array<{ id: string }>; count: number }>(
      await client.callTool({
        name: 'search_icons',
        arguments: { query: 'database', category: 'data' }
      })
    );
    expect(iconResults.count).toBeGreaterThan(0);
    expect(iconResults.icons.some((icon) => icon.id === 'core:database')).toBe(true);

    // 3. upsert_zone
    const zoneResult = parseToolJson<{ revision: number; zoneId: string }>(
      await client.callTool({
        name: 'upsert_zone',
        arguments: {
          diagramId: 'prod-arch',
          id: 'vpc-prod',
          from: { x: 0, y: 0 },
          to: { x: 6, y: 6 },
          color: 'blue',
          label: 'Production VPC'
        }
      })
    );
    expect(zoneResult).toMatchObject({ revision: 2, zoneId: 'vpc-prod' });

    // 4. upsert_node with zoneId, relativeTo, and explicit tile
    const apiNode = parseToolJson<{ nodeId: string; tile: { x: number; y: number } }>(
      await client.callTool({
        name: 'upsert_node',
        arguments: {
          diagramId: 'prod-arch',
          id: 'api-server',
          name: 'API Server',
          icon: 'core:server',
          zoneId: 'vpc-prod'
        }
      })
    );
    expect(apiNode.nodeId).toBe('api-server');
    expect(apiNode.tile.x).toBeGreaterThanOrEqual(0);
    expect(apiNode.tile.y).toBeGreaterThanOrEqual(0);

    const dbNode = parseToolJson<{ nodeId: string; tile: { x: number; y: number } }>(
      await client.callTool({
        name: 'upsert_node',
        arguments: {
          diagramId: 'prod-arch',
          id: 'primary-db',
          name: 'Primary DB',
          icon: 'core:database',
          relativeTo: { nodeId: 'api-server', direction: 'east', gap: 2 }
        }
      })
    );
    expect(dbNode.tile).toEqual({ x: apiNode.tile.x + 2, y: apiNode.tile.y });

    const gatewayNode = parseToolJson<{ nodeId: string; tile: { x: number; y: number } }>(
      await client.callTool({
        name: 'upsert_node',
        arguments: {
          diagramId: 'prod-arch',
          id: 'edge-gw',
          name: 'API Gateway',
          icon: 'core:gateway',
          tile: { x: -3, y: 0 }
        }
      })
    );
    expect(gatewayNode.tile).toEqual({ x: -3, y: 0 });

    // 5. connect_nodes
    const conn1 = parseToolJson<{ connectorId: string; revision: number }>(
      await client.callTool({
        name: 'connect_nodes',
        arguments: {
          diagramId: 'prod-arch',
          id: 'conn-gw-api',
          sourceItemId: 'edge-gw',
          targetItemId: 'api-server',
          style: 'SOLID',
          direction: 'FORWARD',
          description: 'HTTPS'
        }
      })
    );
    expect(conn1.connectorId).toBe('conn-gw-api');

    await client.callTool({
      name: 'connect_nodes',
      arguments: {
        diagramId: 'prod-arch',
        id: 'conn-api-db',
        sourceItemId: 'api-server',
        targetItemId: 'primary-db',
        style: 'DASHED'
      }
    });

    // 6. auto_layout
    const layoutResult = parseToolJson<{ id: string; strategy: string; revision: number }>(
      await client.callTool({
        name: 'auto_layout',
        arguments: { diagramId: 'prod-arch', strategy: 'zone-grouped' }
      })
    );
    expect(layoutResult.strategy).toBe('zone-grouped');

    // 7. validate_diagram
    const validation = parseToolJson<{
      valid: boolean;
      errorCount: number;
      issues: Array<{ severity: string }>;
    }>(
      await client.callTool({
        name: 'validate_diagram',
        arguments: { diagramId: 'prod-arch' }
      })
    );
    expect(validation.valid).toBe(true);
    expect(validation.errorCount).toBe(0);

    // 8. export_svg
    const svgResult = parseToolJson<{ id: string; svg: string }>(
      await client.callTool({
        name: 'export_svg',
        arguments: { diagramId: 'prod-arch', theme: 'dark' }
      })
    );
    expect(svgResult.svg).toContain('<svg');
    expect(svgResult.svg).toContain('</svg>');
    expect(svgResult.svg).toContain('Production Architecture');

    // 10a. Reading icons://catalog resource
    const catalogRes = await client.readResource({ uri: 'icons://catalog' });
    const catalogText = (catalogRes.contents[0] as { text?: string } | undefined)?.text ?? '[]';
    const catalog = JSON.parse(catalogText) as Array<{ id: string }>;
    expect(catalog.some((icon) => icon.id === 'core:server')).toBe(true);

    // 10b. Reading diagram://{id}/svg resource
    const svgResource = await client.readResource({ uri: 'diagram://prod-arch/svg' });
    const svgResourceContent = svgResource.contents[0] as { mimeType?: string; text?: string };
    expect(svgResourceContent.mimeType).toBe('image/svg+xml');
    expect(svgResourceContent.text).toContain('<svg');

    // 9. remove_elements -> delete_diagram
    await client.callTool({
      name: 'remove_elements',
      arguments: {
        diagramId: 'prod-arch',
        connectorIds: ['conn-api-db'],
        nodeIds: ['primary-db']
      }
    });

    const afterRemove = parseToolJson<{
      document: {
        items: Array<{ id: string }>;
        views: Array<{ connectors: Array<{ id: string }> }>;
      };
    }>(
      await client.callTool({
        name: 'get_diagram',
        arguments: { id: 'prod-arch' }
      })
    );
    expect(afterRemove.document.items.some((item) => item.id === 'primary-db')).toBe(false);
    expect(
      afterRemove.document.views[0]?.connectors.some((conn) => conn.id === 'conn-api-db')
    ).toBe(false);

    const deleted = parseToolJson<{ id: string; deleted: boolean }>(
      await client.callTool({
        name: 'delete_diagram',
        arguments: { id: 'prod-arch' }
      })
    );
    expect(deleted).toEqual({ id: 'prod-arch', deleted: true });

    const finalList = parseToolJson<{ count: number }>(
      await client.callTool({ name: 'list_diagrams', arguments: {} })
    );
    expect(finalList.count).toBe(0);
  });

  it('strips base64 custom icon payloads in diagram://{id} resource and default get_diagram', async () => {
    const doc = createEmptyDiagram('Custom Icon Diagram', 'custom-icons-doc');
    const largeBase64Url = `data:image/svg+xml;base64,${'A'.repeat(400)}`;
    doc.customIcons.push({
      id: 'custom:logo',
      name: 'Company Logo',
      url: largeBase64Url,
      isIsometric: true,
      collection: 'custom'
    });
    await backend.createDiagram({
      id: 'custom-icons-doc',
      title: 'Custom Icon Diagram',
      document: doc
    });

    const resource = await client.readResource({ uri: 'diagram://custom-icons-doc' });
    const resourceText = (resource.contents[0] as { text?: string } | undefined)?.text ?? '{}';
    const parsedResource = JSON.parse(resourceText) as {
      summary: { customIconCount: number };
      document: { customIcons: Array<{ id: string; url: string }> };
    };
    expect(parsedResource.summary.customIconCount).toBe(1);
    expect(parsedResource.document.customIcons[0]?.url).toBe('<custom-asset>');

    const strippedTool = parseToolJson<{
      document: { customIcons: Array<{ url: string }> };
    }>(
      await client.callTool({
        name: 'get_diagram',
        arguments: { id: 'custom-icons-doc' }
      })
    );
    expect(strippedTool.document.customIcons[0]?.url).toBe('<custom-asset>');

    const fullTool = parseToolJson<{
      document: { customIcons: Array<{ url: string }> };
    }>(
      await client.callTool({
        name: 'get_diagram',
        arguments: { id: 'custom-icons-doc', includeCustomIconData: true }
      })
    );
    expect(fullTool.document.customIcons[0]?.url).toBe(largeBase64Url);
  });

  it('rejects ambiguous or missing node placement modes', async () => {
    await client.callTool({
      name: 'create_diagram',
      arguments: { id: 'placement-check', title: 'Placement Check' }
    });

    const missingPlacement = await client.callTool({
      name: 'upsert_node',
      arguments: {
        diagramId: 'placement-check',
        id: 'node-1',
        name: 'Orphan Node'
      }
    });
    expect(missingPlacement.isError).toBe(true);

    const conflictingPlacement = await client.callTool({
      name: 'upsert_node',
      arguments: {
        diagramId: 'placement-check',
        id: 'node-1',
        name: 'Conflicted Node',
        tile: { x: 1, y: 1 },
        zoneId: 'some-zone'
      }
    });
    expect(conflictingPlacement.isError).toBe(true);
  });
});
