import { Box, type SxProps } from '@mui/material';
import type React from 'react';
import { useLayoutEffect, useRef } from 'react';
import { useUiStateStore } from 'src/stores/uiStateStore';

interface Props {
  children?: React.ReactNode;
  order?: number;
  sx?: SxProps;
  disableAnimation?: boolean;
}

export const SceneLayer = ({ children, order = 0, sx }: Props) => {
  const elementRef = useRef<HTMLDivElement>(null);

  const scroll = useUiStateStore((state) => {
    return state.scroll;
  });
  const zoom = useUiStateStore((state) => {
    return state.zoom;
  });

  useLayoutEffect(() => {
    if (!elementRef.current) return;

    // Apply transform synchronously on the GPU with zero GSAP tween lag so
    // panning, zooming, cursor, and hitboxes stay 1:1 locked in sync.
    elementRef.current.style.transform = `translate3d(${scroll.position.x}px, ${scroll.position.y}px, 0) scale(${zoom})`;
  }, [zoom, scroll]);

  return (
    <Box
      ref={elementRef}
      sx={{
        position: 'absolute',
        zIndex: order,
        top: '50%',
        left: '50%',
        width: 0,
        height: 0,
        userSelect: 'none',
        willChange: 'transform',
        ...sx
      }}
    >
      {children}
    </Box>
  );
};
