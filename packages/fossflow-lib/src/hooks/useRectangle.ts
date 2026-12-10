import { useMemo } from 'react';
import { useScene } from 'src/hooks/useScene';
import { getItemById } from 'src/utils';

export const useRectangle = (id: string) => {
  const { rectangles } = useScene();

  const rectangle = useMemo(() => {
    const item = getItemById(rectangles, id);
    return item ? item.value : null;
  }, [rectangles, id]);

  return rectangle;
};
