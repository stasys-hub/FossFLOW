import React, { useCallback } from 'react';
import { useRectangle } from 'src/hooks/useRectangle';
import { AnchorPosition, Coords } from 'src/types';
import { useUiStateStore } from 'src/stores/uiStateStore';
import { getBoundingBox, convertBoundsToNamedAnchors } from 'src/utils';
import { TransformControls } from './TransformControls';

interface Props {
  id: string;
}

const getOppositeCorner = (
  from: Coords,
  to: Coords,
  anchor: AnchorPosition
): Coords => {
  const corners = getBoundingBox([from, to]);
  const named = convertBoundsToNamedAnchors(corners);

  switch (anchor) {
    case 'BOTTOM_LEFT':
      return named.TOP_RIGHT;
    case 'TOP_RIGHT':
      return named.BOTTOM_LEFT;
    case 'BOTTOM_RIGHT':
      return named.TOP_LEFT;
    case 'TOP_LEFT':
      return named.BOTTOM_RIGHT;
    default:
      return named.TOP_RIGHT;
  }
};

export const RectangleTransformControls = ({ id }: Props) => {
  const rectangle = useRectangle(id);
  const uiStateActions = useUiStateStore((state) => {
    return state.actions;
  });

  const onAnchorMouseDown = useCallback(
    (key: AnchorPosition) => {
      if (!rectangle) return;

      const fixedCorner = getOppositeCorner(rectangle.from, rectangle.to, key);

      uiStateActions.setMode({
        type: 'RECTANGLE.TRANSFORM',
        id: rectangle.id,
        selectedAnchor: key,
        fixedCorner,
        showCursor: true
      });
    },
    [rectangle, uiStateActions]
  );

  if (!rectangle) {
    return null;
  }

  return (
    <TransformControls
      from={rectangle.from}
      to={rectangle.to}
      onAnchorMouseDown={onAnchorMouseDown}
    />
  );
};
