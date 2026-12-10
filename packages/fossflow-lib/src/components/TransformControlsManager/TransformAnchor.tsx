import React, { useState } from 'react';
import { Coords } from 'src/types';
import { useTheme, Box } from '@mui/material';
import { getIsoProjectionCss } from 'src/utils';
import { Svg } from 'src/components/Svg/Svg';
import { TRANSFORM_ANCHOR_SIZE, TRANSFORM_CONTROLS_COLOR } from 'src/config';

interface Props {
  position: Coords;
  onMouseDown: () => void;
}

const strokeWidth = 2;
const HIT_AREA_SIZE = Math.max(28, TRANSFORM_ANCHOR_SIZE + 12);

export const TransformAnchor = ({ position, onMouseDown }: Props) => {
  const [isHovered, setIsHovered] = useState(false);
  const theme = useTheme();

  return (
    <Box
      onMouseOver={() => {
        setIsHovered(true);
      }}
      onMouseOut={() => {
        setIsHovered(false);
      }}
      onMouseDown={(e) => {
        e.stopPropagation();
        e.preventDefault();
        onMouseDown();
      }}
      sx={{
        position: 'absolute',
        width: HIT_AREA_SIZE,
        height: HIT_AREA_SIZE,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        cursor: 'grab',
        '&:active': {
          cursor: 'grabbing'
        }
      }}
      style={{
        left: position.x - HIT_AREA_SIZE / 2,
        top: position.y - HIT_AREA_SIZE / 2
      }}
    >
      <Box
        sx={{
          transform: getIsoProjectionCss(),
          width: TRANSFORM_ANCHOR_SIZE,
          height: TRANSFORM_ANCHOR_SIZE,
          pointerEvents: 'none'
        }}
      >
        <Svg
          style={{
            width: TRANSFORM_ANCHOR_SIZE,
            height: TRANSFORM_ANCHOR_SIZE
          }}
        >
          <g transform={`translate(${strokeWidth}, ${strokeWidth})`}>
            <rect
              fill={
                isHovered
                  ? theme.palette.primary.dark
                  : theme.palette.common.white
              }
              width={TRANSFORM_ANCHOR_SIZE - strokeWidth * 2}
              height={TRANSFORM_ANCHOR_SIZE - strokeWidth * 2}
              stroke={TRANSFORM_CONTROLS_COLOR}
              strokeWidth={strokeWidth}
              rx={3}
            />
          </g>
        </Svg>
      </Box>
    </Box>
  );
};
