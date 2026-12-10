import { useCallback } from 'react';
import { INITIAL_SCENE_STATE } from 'src/config';
import * as reducers from 'src/stores/reducers';
import { useSceneStore } from 'src/stores/sceneStore';
import { useUiStateStore } from 'src/stores/uiStateStore';
import type { Model } from 'src/types';

export const useView = () => {
  const uiStateActions = useUiStateStore((state) => {
    return state.actions;
  });

  const sceneActions = useSceneStore((state) => {
    return state.actions;
  });

  const changeView = useCallback(
    (viewId: string, model: Model) => {
      const newState = reducers.view({
        action: 'SYNC_SCENE',
        payload: undefined,
        ctx: { viewId, state: { model, scene: INITIAL_SCENE_STATE } }
      });

      sceneActions.set(newState.scene, true);
      uiStateActions.setView(viewId);
    },
    [uiStateActions, sceneActions]
  );

  return {
    changeView
  };
};
