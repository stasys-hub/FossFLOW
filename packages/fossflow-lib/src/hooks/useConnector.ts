import { useMemo } from 'react';
import { useScene } from 'src/hooks/useScene';
import { getItemById } from 'src/utils';

export const useConnector = (id: string) => {
  const { connectors } = useScene();

  const connector = useMemo(() => {
    const item = getItemById(connectors, id);
    return item ? item.value : null;
  }, [connectors, id]);

  return connector;
};
