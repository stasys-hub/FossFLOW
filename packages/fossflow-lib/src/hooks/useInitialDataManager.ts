import { useCallback, useRef, useState } from 'react';
import { INITIAL_DATA, INITIAL_SCENE_STATE } from 'src/config';
import { useView } from 'src/hooks/useView';
import { modelSchema } from 'src/schemas/model';
import { useModelStore } from 'src/stores/modelStore';
import * as reducers from 'src/stores/reducers';
import { useSceneStore } from 'src/stores/sceneStore';
import { useUiStateStore } from 'src/stores/uiStateStore';
import type { IconCollectionState, InitialData } from 'src/types';
import {
  CoordsUtils,
  categoriseIcons,
  generateId,
  getFitToViewParams,
  getItemByIdOrThrow
} from 'src/utils';

export const useInitialDataManager = () => {
  const [isReady, setIsReady] = useState(false);
  const prevInitialData = useRef<InitialData>();
  const modelActions = useModelStore((state) => {
    return state.actions;
  });
  const sceneActions = useSceneStore((state) => {
    return state.actions;
  });
  const uiStateActions = useUiStateStore((state) => {
    return state.actions;
  });
  const rendererEl = useUiStateStore((state) => {
    return state.rendererEl;
  });
  const { changeView } = useView();

  const load = useCallback(
    (_initialData: InitialData) => {
      if (!_initialData || prevInitialData.current === _initialData) return;

      setIsReady(false);

      const validationResult = modelSchema.safeParse(_initialData);

      if (!validationResult.success) {
        // TODO: let's get better at reporting error messages here (starting with how we present them to users)
        // - not in console but in a modal
        console.log(validationResult.error.issues);
        window.alert('There is an error in your model.');
        return;
      }

      const initialData = _initialData;

      if (initialData.views.length === 0) {
        const updates = reducers.view({
          action: 'CREATE_VIEW',
          payload: {},
          ctx: {
            state: { model: initialData, scene: INITIAL_SCENE_STATE },
            viewId: generateId()
          }
        });

        Object.assign(initialData, updates.model);
      }

      prevInitialData.current = initialData;
      modelActions.set(initialData, true);

      const view = getItemByIdOrThrow(
        initialData.views,
        initialData.view ?? initialData.views[0].id
      );

      changeView(view.value.id, initialData);
      modelActions.clearHistory();
      sceneActions.clearHistory();

      if (initialData.fitToView) {
        const rendererSize = rendererEl?.getBoundingClientRect();

        const { zoom, scroll } = getFitToViewParams(view.value, {
          width: rendererSize?.width ?? 0,
          height: rendererSize?.height ?? 0
        });

        uiStateActions.setScroll({
          position: scroll,
          offset: CoordsUtils.zero()
        });

        uiStateActions.setZoom(zoom);
      }

      const categoriesState: IconCollectionState[] = categoriseIcons(initialData.icons).map(
        (collection) => {
          return {
            id: collection.name,
            isExpanded: false
          };
        }
      );

      uiStateActions.setIconCategoriesState(categoriesState);

      setIsReady(true);
    },
    [changeView, modelActions, sceneActions, rendererEl, uiStateActions]
  );

  const clear = useCallback(() => {
    const { icons, colors } = modelActions.get();
    load({ ...INITIAL_DATA, icons, colors });
    uiStateActions.resetUiState();
  }, [load, modelActions, uiStateActions]);

  return {
    load,
    clear,
    isReady
  };
};
