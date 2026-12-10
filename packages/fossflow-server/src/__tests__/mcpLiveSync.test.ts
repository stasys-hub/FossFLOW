import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { ServerWsEvent } from '@fossflow/core';
import { RemoteServerBackend } from '@fossflow/mcp';
import { afterEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { type ServerInstance, startServer } from '../server.js';

const waitForWsMessage = (ws: WebSocket, timeoutMs: number = 5000): Promise<ServerWsEvent> => {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error('Timed out waiting for WebSocket event'));
    }, timeoutMs);

    ws.once('message', (data) => {
      clearTimeout(timer);
      resolve(JSON.parse(data.toString('utf8')) as ServerWsEvent);
    });
  });
};

const callMcpTool = async (
  serverUrl: string,
  authToken: string,
  name: string,
  args: Record<string, unknown>
): Promise<{ result: Record<string, unknown>; status: number }> => {
  const response = await fetch(`${serverUrl}/mcp`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      Authorization: `Bearer ${authToken}`
    },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: {
        name,
        arguments: args
      }
    })
  });

  const payload = (await response.json()) as {
    result?: { content?: Array<{ type: string; text?: string }>; isError?: boolean };
    error?: { message?: string };
  };

  if (!response.ok || payload.error || payload.result?.isError) {
    throw new Error(`MCP tool "${name}" failed (${response.status}): ${JSON.stringify(payload)}`);
  }

  const text = payload.result?.content?.[0]?.text ?? '{}';
  return { status: response.status, result: JSON.parse(text) as Record<string, unknown> };
};

describe('End-to-end MCP <-> Server <-> WebSocket live sync', () => {
  let tmpDir: string | undefined;
  let server: ServerInstance | undefined;

  afterEach(async () => {
    if (server) {
      await server.close();
      server = undefined;
    }
    if (tmpDir) {
      await fs.rm(tmpDir, { recursive: true, force: true });
      tmpDir = undefined;
    }
  });

  it('enforces Bearer auth on /mcp and broadcasts live WebSocket updates with matching revisions', async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'fossflow-mcp-live-'));
    const authToken = 'live-sync-secret';

    server = await startServer({
      port: 0,
      host: '127.0.0.1',
      dataDir: tmpDir,
      authToken,
      silent: true
    });

    // Unauthenticated /mcp call must be rejected with 401
    const unauthRes = await fetch(`${server.url}/mcp`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream'
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} })
    });
    expect(unauthRes.status).toBe(401);

    // Subscribe a browser-like WebSocket client to diagram "prod-arch"
    const wsUrl = `${server.url.replace(/^http/, 'ws')}/ws/diagrams/prod-arch?token=${authToken}`;
    const ws = new WebSocket(wsUrl);
    await new Promise<void>((resolve, reject) => {
      ws.once('open', () => resolve());
      ws.once('error', reject);
    });

    try {
      // 1. Create diagram via Streamable HTTP MCP and confirm live WS sync arrives with revision 1
      const createSyncPromise = waitForWsMessage(ws);
      const created = await callMcpTool(server.url, authToken, 'create_diagram', {
        id: 'prod-arch',
        title: 'Production Architecture'
      });
      expect(created.result.revision).toBe(1);

      const createEvent = await createSyncPromise;
      expect(createEvent.type).toBe('diagram:sync');
      if (createEvent.type === 'diagram:sync') {
        expect(createEvent.diagramId).toBe('prod-arch');
        expect(createEvent.revision).toBe(1);
        expect(createEvent.document.title).toBe('Production Architecture');
      }

      // 2. Add zone + semantic nodes + connector via MCP and verify revision increments live
      const zoneSyncPromise = waitForWsMessage(ws);
      await callMcpTool(server.url, authToken, 'upsert_zone', {
        diagramId: 'prod-arch',
        id: 'vpc',
        label: 'Production VPC',
        from: { x: 0, y: 0 },
        to: { x: 6, y: 6 },
        color: 'blue'
      });
      const zoneEvent = await zoneSyncPromise;
      expect(zoneEvent.type).toBe('diagram:sync');
      if (zoneEvent.type === 'diagram:sync') {
        expect(zoneEvent.revision).toBe(2);
        expect(zoneEvent.document.views[0]?.zones).toHaveLength(1);
      }

      const apiSyncPromise = waitForWsMessage(ws);
      await callMcpTool(server.url, authToken, 'upsert_node', {
        diagramId: 'prod-arch',
        id: 'api',
        name: 'API Server',
        icon: 'core:server',
        zoneId: 'vpc'
      });
      const apiEvent = await apiSyncPromise;
      expect(apiEvent.type).toBe('diagram:sync');
      if (apiEvent.type === 'diagram:sync') {
        expect(apiEvent.revision).toBe(3);
        expect(apiEvent.document.items).toHaveLength(1);
      }

      const dbSyncPromise = waitForWsMessage(ws);
      await callMcpTool(server.url, authToken, 'upsert_node', {
        diagramId: 'prod-arch',
        id: 'db',
        name: 'Postgres DB',
        icon: 'core:database',
        relativeTo: { nodeId: 'api', direction: 'east', gap: 2 }
      });
      await dbSyncPromise;

      const connSyncPromise = waitForWsMessage(ws);
      await callMcpTool(server.url, authToken, 'connect_nodes', {
        diagramId: 'prod-arch',
        id: 'api-to-db',
        sourceItemId: 'api',
        targetItemId: 'db',
        description: 'SQL'
      });
      const connEvent = await connSyncPromise;
      expect(connEvent.type).toBe('diagram:sync');
      if (connEvent.type === 'diagram:sync') {
        expect(connEvent.revision).toBe(5);
        expect(connEvent.document.views[0]?.connectors).toHaveLength(1);
      }

      // 3. Validate and export real isometric SVG via MCP
      const validation = await callMcpTool(server.url, authToken, 'validate_diagram', {
        diagramId: 'prod-arch'
      });
      expect(validation.result.valid).toBe(true);

      const svgRes = await callMcpTool(server.url, authToken, 'export_svg', {
        diagramId: 'prod-arch'
      });
      expect(typeof svgRes.result.svg).toBe('string');
      expect(svgRes.result.svg).toContain('<svg');
      expect(svgRes.result.svg).toContain('Production VPC');
      expect(svgRes.result.svg).toContain('API Server');
      expect(svgRes.result.svg).toContain('Postgres DB');

      // 4. Verify RemoteServerBackend (used by stdio CLI) talks cleanly to the live server too
      const remoteBackend = new RemoteServerBackend({
        baseUrl: server.url,
        authToken
      });
      const fetched = await remoteBackend.getDiagram('prod-arch');
      expect(fetched?.revision).toBe(5);
      expect(fetched?.document.items).toHaveLength(2);

      const remoteSaveSync = waitForWsMessage(ws);
      if (fetched) {
        const updated = await remoteBackend.saveDiagram('prod-arch', {
          ...fetched.document,
          title: 'Updated via Remote CLI'
        });
        expect(updated.revision).toBe(6);
      }
      const remoteEvent = await remoteSaveSync;
      expect(remoteEvent.type).toBe('diagram:sync');
      if (remoteEvent.type === 'diagram:sync') {
        expect(remoteEvent.revision).toBe(6);
        expect(remoteEvent.document.title).toBe('Updated via Remote CLI');
      }
    } finally {
      ws.close();
    }
  });
});
