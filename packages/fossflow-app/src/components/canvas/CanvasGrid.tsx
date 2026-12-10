import { DEFAULT_TILE_SIZE } from '@fossflow/core';
import type { ViewportState } from '@/types/editor';

export interface CanvasGridProps {
  /** Current canvas width in CSS pixels. */
  canvasWidth: number;
  /** Current canvas height in CSS pixels. */
  canvasHeight: number;
  /** Active pan and zoom transform synchronized directly with the SVG pattern. */
  viewport: ViewportState;
  /** Whether the isometric grid should be rendered. */
  showGrid: boolean;
  /** Full horizontal width of one isometric tile in world pixels. */
  tileSize?: number;
}

const GRID_PATTERN_ID = 'fossflow-iso-grid-pattern';

/**
 * Renders an infinite, hardware-crisp isometric SVG `<pattern>` grid synchronized synchronously
 * with the viewport transform (`panX`, `panY`, `zoom`) and light/dark CSS variables.
 */
export function CanvasGrid({
  canvasWidth,
  canvasHeight,
  viewport,
  showGrid,
  tileSize = DEFAULT_TILE_SIZE
}: CanvasGridProps) {
  if (!showGrid || canvasWidth <= 0 || canvasHeight <= 0) {
    return null;
  }

  const halfW = tileSize / 2;
  const halfH = tileSize / 4;
  const patternHeight = tileSize / 2;
  const zoom = viewport.zoom || 1;
  // Keep hairlines and vertex dots crisp at a constant visual weight across zoom levels.
  const strokeWidth = 1 / zoom;
  const dotRadius = 1.25 / zoom;
  const translateX = canvasWidth / 2 + viewport.panX;
  const translateY = canvasHeight / 2 + viewport.panY;

  return (
    <>
      <defs>
        <pattern
          id={GRID_PATTERN_ID}
          width={tileSize}
          height={patternHeight}
          patternUnits="userSpaceOnUse"
          patternTransform={`translate(${translateX} ${translateY}) scale(${zoom})`}
        >
          <path
            d={`M 0 ${halfH} L ${halfW} 0 L ${tileSize} ${halfH} L ${halfW} ${patternHeight} Z`}
            fill="none"
            stroke="var(--border-subtle)"
            strokeWidth={strokeWidth}
          />
          <circle cx={halfW} cy={0} r={dotRadius} fill="var(--border-strong)" />
          <circle cx={0} cy={halfH} r={dotRadius} fill="var(--border-strong)" />
          <circle cx={tileSize} cy={halfH} r={dotRadius} fill="var(--border-strong)" />
          <circle cx={halfW} cy={patternHeight} r={dotRadius} fill="var(--border-strong)" />
        </pattern>
      </defs>
      <rect
        x={0}
        y={0}
        width={canvasWidth}
        height={canvasHeight}
        fill={`url(#${GRID_PATTERN_ID})`}
        pointerEvents="none"
      />
    </>
  );
}
