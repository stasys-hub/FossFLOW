import { useTheme } from '@mui/material';
import React from 'react';
import { IsoTileArea } from 'src/components/IsoTileArea/IsoTileArea';
import { useScene } from 'src/hooks/useScene';
import { useUiStateStore } from 'src/stores/uiStateStore';
import { withAlpha } from 'src/utils/color';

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
  const fillAlpha = hoveredNode ? (modeType === 'CONNECTOR' ? 0.65 : 0.55) : 0.4;

  return (
    <IsoTileArea
      from={tile}
      to={tile}
      fill={withAlpha(theme.palette.primary.main, fillAlpha)}
      cornerRadius={10 * zoom}
    />
  );
};
