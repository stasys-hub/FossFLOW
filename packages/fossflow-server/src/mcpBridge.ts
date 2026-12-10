import { randomUUID } from 'node:crypto';
import {
  createEmptyDiagram,
  type DiagramDocument,
  type DiagramMeta,
  type DiagramRecord,
  diagramDocumentSchema
} from '@fossflow/core';
import type { CreateDiagramInput, DiagramBackend } from '@fossflow/mcp';
import type { StorageDriver } from './storage/fsStorage.js';
import type { LiveSyncHub } from './ws/hub.js';

/**
 * Bridges `@fossflow/server`'s `StorageDriver` and `LiveSyncHub` to `@fossflow/mcp`'s
 * `DiagramBackend` so mutations issued over Streamable HTTP `/mcp` persist atomically
 * and broadcast real-time updates to connected browser WebSocket sessions.
 */
export class ServerMcpBackend implements DiagramBackend {
  private readonly storage: StorageDriver;
  private readonly hub: LiveSyncHub;

  constructor(storage: StorageDriver, hub: LiveSyncHub) {
    this.storage = storage;
    this.hub = hub;
  }

  async listDiagrams(): Promise<DiagramMeta[]> {
    return this.storage.listDiagrams();
  }

  async getDiagram(id: string): Promise<DiagramRecord | null> {
    return this.storage.getDiagram(id);
  }

  async createDiagram(input: CreateDiagramInput): Promise<DiagramRecord> {
    const id = input.id ?? `diagram-${randomUUID().slice(0, 8)}`;
    const existing = await this.storage.getDiagram(id);
    if (existing) {
      throw new Error(`Diagram "${id}" already exists.`);
    }

    const base = input.document
      ? diagramDocumentSchema.parse({
          ...input.document,
          id,
          title: input.title,
          ...(input.description !== undefined ? { description: input.description } : {})
        })
      : diagramDocumentSchema.parse({
          ...createEmptyDiagram(input.title, id),
          ...(input.description !== undefined ? { description: input.description } : {})
        });

    const record = await this.storage.saveDiagram(id, base, 0);
    this.hub.broadcastSync(record);
    return record;
  }

  async saveDiagram(id: string, document: DiagramDocument): Promise<DiagramRecord> {
    const record = await this.storage.saveDiagram(id, document);
    this.hub.broadcastSync(record);
    return record;
  }

  async deleteDiagram(id: string): Promise<boolean> {
    const deleted = await this.storage.deleteDiagram(id);
    if (deleted) {
      this.hub.broadcastDeleted(id);
    }
    return deleted;
  }
}
