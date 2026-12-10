import React from 'react';
import chroma from 'chroma-js';
import { useTheme } from '@mui/material';
import { IsoTileArea } from 'src/components/IsoTileArea/IsoTileArea';
import { useUiStateStore } from 'src/stores/uiStateStore';
import { useScene } from 'src/hooks/useScene';

export const Cursor = () => {
  const theme = useTheme();
  const mouseTile = useUiStateStore((state) => {
    return state.mouse.position.tile;
  });
  const hoveredNodeId = useUiStateStore((state) => {
    return state.hoveredNodeId;
  });
  const modeType = useUiStateStore((state) => {
    return state.mode.type;
  });
  const zoom = useUiStateStore((state) => {
    return state.zoom;
  });
  const { items } = useScene();

  const hoveredNode = hoveredNodeId
    ? items.find((item) => {
        return item.id === hoveredNodeId;
      })
    : null;

  const tile = hoveredNode ? hoveredNode.tile : mouseTile;
  const fillAlpha = hoveredNode
    ? modeType === 'CONNECTOR'
      ? 0.65
      : 0.55
    : 0.4;

  return (
    <IsoTileArea
      from={tile}
      to={tile}
      fill={chroma(theme.palette.primary.main).alpha(fillAlpha).css()}
      cornerRadius={10 * zoom}
    />
  );
};
