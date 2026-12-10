import { useMemo } from 'react';
import { useScene } from 'src/hooks/useScene';
import { getItemById } from 'src/utils';

export const useTextBox = (id: string) => {
  const { textBoxes } = useScene();

  const textBox = useMemo(() => {
    const item = getItemById(textBoxes, id);
    return item ? item.value : null;
  }, [textBoxes, id]);

  return textBox;
};
