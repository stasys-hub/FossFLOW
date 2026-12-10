import { Box, Stack, Typography } from '@mui/material';
import React, { useMemo } from 'react';
import { ExpandableLabel } from 'src/components/Label/ExpandableLabel';
import { MarkdownEditor } from 'src/components/MarkdownEditor/MarkdownEditor';
import { DEFAULT_LABEL_HEIGHT, MARKDOWN_EMPTY_VALUE, PROJECTED_TILE_SIZE } from 'src/config';
import { useIcon } from 'src/hooks/useIcon';
import { useModelItem } from 'src/hooks/useModelItem';
import { useUiStateStore } from 'src/stores/uiStateStore';
import type { ViewItem } from 'src/types';
import { getTilePosition } from 'src/utils';

interface Props {
  node: ViewItem;
  order: number;
}

export const Node = React.memo(({ node, order }: Props) => {
  const modelItem = useModelItem(node.id);
  const { iconComponent } = useIcon(modelItem?.icon);
  const isHovered = useUiStateStore((state) => {
    return state.hoveredNodeId === node.id;
  });

  const position = useMemo(() => {
    return getTilePosition({
      tile: node.tile,
      origin: 'BOTTOM'
    });
  }, [node.tile]);

  const description = useMemo(() => {
    if (
      !modelItem ||
      modelItem.description === undefined ||
      modelItem.description === MARKDOWN_EMPTY_VALUE
    )
      return null;

    return modelItem.description;
  }, [modelItem?.description]);

  // If modelItem doesn't exist, don't render the node
  if (!modelItem) {
    return null;
  }

  return (
    <Box
      sx={{
        position: 'absolute',
        zIndex: order
      }}
    >
      <Box
        sx={{ position: 'absolute' }}
        style={{
          left: position.x,
          top: position.y
        }}
      >
        {(modelItem?.name || description) && (
          <Box sx={{ position: 'absolute' }} style={{ bottom: PROJECTED_TILE_SIZE.height / 2 }}>
            <ExpandableLabel
              maxWidth={250}
              expandDirection="BOTTOM"
              labelHeight={node.labelHeight ?? DEFAULT_LABEL_HEIGHT}
            >
              <Stack spacing={1}>
                {modelItem.name && <Typography fontWeight={600}>{modelItem.name}</Typography>}
                {modelItem.description && modelItem.description !== MARKDOWN_EMPTY_VALUE && (
                  <MarkdownEditor value={modelItem.description} readOnly />
                )}
              </Stack>
            </ExpandableLabel>
          </Box>
        )}
        {iconComponent && (
          <Box
            data-fossflow-node-icon={node.id}
            sx={{
              position: 'absolute',
              pointerEvents: 'none',
              filter: isHovered
                ? 'drop-shadow(0 0 6px rgba(25, 118, 210, 0.9)) brightness(1.06)'
                : 'none',
              transition: 'filter 0.1s ease-out'
            }}
          >
            {iconComponent}
          </Box>
        )}
      </Box>
    </Box>
  );
});
