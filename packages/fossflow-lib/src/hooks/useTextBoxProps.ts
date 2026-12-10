import { useMemo } from 'react';
import {
  DEFAULT_FONT_FAMILY,
  TEXTBOX_DEFAULTS,
  TEXTBOX_FONT_WEIGHT,
  TEXTBOX_PADDING,
  UNPROJECTED_TILE_SIZE
} from 'src/config';
import type { TextBox } from 'src/types';

export const useTextBoxProps = (textBox: TextBox) => {
  const fontProps = useMemo(() => {
    return {
      fontSize: UNPROJECTED_TILE_SIZE * (textBox.fontSize ?? TEXTBOX_DEFAULTS.fontSize),
      fontFamily: DEFAULT_FONT_FAMILY,
      fontWeight: TEXTBOX_FONT_WEIGHT
    };
  }, [textBox.fontSize]);

  const paddingX = useMemo(() => {
    return UNPROJECTED_TILE_SIZE * TEXTBOX_PADDING;
  }, []);

  return { paddingX, fontProps };
};
