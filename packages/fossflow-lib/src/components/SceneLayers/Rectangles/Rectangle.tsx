import React from 'react';
import { IsoTileArea } from 'src/components/IsoTileArea/IsoTileArea';
import { useColor } from 'src/hooks/useColor';
import type { useScene } from 'src/hooks/useScene';
import { getColorVariant } from 'src/utils';

type Props = ReturnType<typeof useScene>['rectangles'][0];

export const Rectangle = ({ from, to, color: colorId }: Props) => {
  const color = useColor(colorId);

  if (!color) {
    return null;
  }

  return (
    <IsoTileArea
      from={from}
      to={to}
      fill={color.value}
      cornerRadius={22}
      stroke={{
        color: getColorVariant(color.value, 'dark', { grade: 2 }),
        width: 1
      }}
    />
  );
};
