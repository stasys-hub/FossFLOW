import {
  getItemByIdOrThrow,
  getBoundingBox,
  convertBoundsToNamedAnchors,
  hasMovedTile,
  setWindowCursor
} from 'src/utils';
import { ModeActions } from 'src/types';

export const TransformRectangle: ModeActions = {
  entry: () => {
    setWindowCursor('grabbing');
  },
  exit: ({ scene }) => {
    scene.endTransaction();
    setWindowCursor('default');
  },
  mousemove: ({ uiState, scene }) => {
    if (
      uiState.mode.type !== 'RECTANGLE.TRANSFORM' ||
      !hasMovedTile(uiState.mouse)
    )
      return;

    if (!uiState.mode.selectedAnchor) return;

    // Prefer the fixed opposite corner captured when the resize started so dragging
    // past the opposite edge resizes smoothly without corner flipping or jumping.
    let fixedCorner = uiState.mode.fixedCorner;

    if (!fixedCorner) {
      const rectangle = getItemByIdOrThrow(
        scene.rectangles,
        uiState.mode.id
      ).value;
      const rectangleBounds = getBoundingBox([rectangle.to, rectangle.from]);
      const namedBounds = convertBoundsToNamedAnchors(rectangleBounds);

      switch (uiState.mode.selectedAnchor) {
        case 'BOTTOM_LEFT':
          fixedCorner = namedBounds.TOP_RIGHT;
          break;
        case 'TOP_RIGHT':
          fixedCorner = namedBounds.BOTTOM_LEFT;
          break;
        case 'BOTTOM_RIGHT':
          fixedCorner = namedBounds.TOP_LEFT;
          break;
        case 'TOP_LEFT':
          fixedCorner = namedBounds.BOTTOM_RIGHT;
          break;
        default:
          return;
      }
    }

    const nextBounds = getBoundingBox([
      fixedCorner,
      uiState.mouse.position.tile
    ]);
    const nextNamedBounds = convertBoundsToNamedAnchors(nextBounds);

    scene.beginTransaction(true);
    scene.updateRectangle(uiState.mode.id, {
      from: nextNamedBounds.TOP_RIGHT,
      to: nextNamedBounds.BOTTOM_LEFT
    });
  },
  mousedown: () => {
    // MOUSE_DOWN is triggered by the anchor itself (see `TransformAnchor.tsx`)
  },
  mouseup: ({ uiState, scene }) => {
    if (uiState.mode.type !== 'RECTANGLE.TRANSFORM') return;

    scene.endTransaction();
    setWindowCursor('default');

    uiState.actions.setMode({
      type: 'CURSOR',
      mousedownItem: null,
      showCursor: true
    });
  }
};
