import { describe, expect, it } from 'vitest';
import { applyCommands } from '../commands.js';
import { createEmptyDiagram } from '../schema/diagram.js';
import { exportDiagramToSvg } from '../svg.js';

describe('exportDiagramToSvg', () => {
  it('renders an empty diagram into valid deterministic SVG', () => {
    const empty = createEmptyDiagram('Empty Diagram');
    const svg1 = exportDiagramToSvg(empty);
    const svg2 = exportDiagramToSvg(empty);

    expect(svg1).toBe(svg2);
    expect(svg1).toContain('<svg xmlns="http://www.w3.org/2000/svg"');
    expect(svg1).toContain('viewBox="0 0 800 600"');
    expect(svg1).toContain('<title>Empty Diagram</title>');
    expect(svg1.endsWith('</svg>')).toBe(true);
  });

  it('renders zones, routed connectors, depth-sorted nodes, custom safe icons, and text boxes', () => {
    const { document } = applyCommands(createEmptyDiagram('Cloud Architecture'), [
      {
        type: 'upsertCustomIcon',
        icon: {
          id: 'custom:safe',
          name: 'Safe Icon',
          url: 'data:image/png;base64,iVBORw0KGgo=',
          isIsometric: true,
          collection: 'custom'
        }
      },
      {
        type: 'upsertCustomIcon',
        icon: {
          id: 'custom:unsafe',
          name: 'Unsafe',
          url: 'javascript:alert(1)',
          isIsometric: true,
          collection: 'custom'
        }
      },
      {
        type: 'upsertZone',
        id: 'vpc',
        from: { x: -1, y: -1 },
        to: { x: 5, y: 3 },
        color: 'blue',
        label: 'Production VPC'
      },
      {
        type: 'upsertNode',
        id: 'gw',
        name: 'API Gateway',
        icon: 'core:gateway',
        tile: { x: 0, y: 0 }
      },
      {
        type: 'upsertNode',
        id: 'blocker',
        name: 'Cache',
        icon: 'custom:safe',
        tile: { x: 2, y: 0 }
      },
      {
        type: 'upsertNode',
        id: 'db',
        name: 'Database',
        icon: 'custom:unsafe',
        tile: { x: 4, y: 0 }
      },
      {
        type: 'connectNodes',
        id: 'c1',
        sourceItemId: 'gw',
        targetItemId: 'db',
        style: 'DASHED',
        direction: 'BIDIRECTIONAL',
        description: 'HTTPS'
      },
      {
        type: 'upsertTextBox',
        id: 'tb1',
        tile: { x: 2, y: 2 },
        content: 'Primary Cluster',
        fontSize: 16,
        orientation: 'X'
      }
    ]);

    const svg = exportDiagramToSvg(document, {
      theme: 'dark',
      showGrid: true,
      padding: 40,
      tileSize: 80
    });

    expect(svg).toContain('data-theme="dark"');
    expect(svg).toContain('fill="#141416"');
    expect(svg).toContain('<g class="grid"');
    expect(svg).toContain('data-zone-id="vpc"');
    expect(svg).toContain('matrix(0.86, 0.43, -0.86, 0.43');
    expect(svg).toContain('Production VPC');
    expect(svg).toContain('data-connector-id="c1"');
    expect(svg).toContain('stroke-dasharray="10 6"');
    expect(svg).toContain('HTTPS');
    expect(svg).toContain('API Gateway');
    expect(svg).toContain('GW');
    expect(svg).toContain('<image href="data:image/png;base64,iVBORw0KGgo="');
    expect(svg).not.toContain('javascript:alert(1)');
    expect(svg).toContain('Primary Cluster');

    // Verify painter's order: zones -> connectors -> nodes -> text-boxes
    const zonesPos = svg.indexOf('<g class="zones">');
    const connectorsPos = svg.indexOf('<g class="connectors">');
    const nodesPos = svg.indexOf('<g class="nodes">');
    const textBoxesPos = svg.indexOf('<g class="text-boxes">');
    expect(zonesPos).toBeLessThan(connectorsPos);
    expect(connectorsPos).toBeLessThan(nodesPos);
    expect(nodesPos).toBeLessThan(textBoxesPos);
  });

  it('escapes XML special characters across all user-controlled text to prevent XSS', () => {
    const xssPayload = `<script>alert("xss")</script> & 'quotes'`;
    const { document } = applyCommands(createEmptyDiagram(xssPayload), [
      { type: 'upsertZone', id: 'z1', from: { x: 0, y: 0 }, to: { x: 2, y: 2 }, label: xssPayload },
      { type: 'upsertNode', id: 'n1', name: xssPayload, tile: { x: 1, y: 1 } },
      { type: 'upsertNode', id: 'n2', name: 'Safe', tile: { x: 3, y: 1 } },
      {
        type: 'connectNodes',
        id: 'c1',
        sourceItemId: 'n1',
        targetItemId: 'n2',
        description: xssPayload
      },
      { type: 'upsertTextBox', id: 'tb1', tile: { x: 1, y: 3 }, content: xssPayload }
    ]);

    const svg = exportDiagramToSvg(document, { theme: 'light', background: '#ffffff' });
    expect(svg).not.toContain('<script>');
    expect(svg).toContain(
      '&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt; &amp; &apos;quotes&apos;'
    );
  });

  it('throws when given a non-existent viewId', () => {
    const doc = createEmptyDiagram('Test');
    expect(() => exportDiagramToSvg(doc, { viewId: 'nope' })).toThrow(/View "nope" not found/);
  });
});
