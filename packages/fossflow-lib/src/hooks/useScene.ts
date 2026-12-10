import { useCallback, useMemo, useRef } from 'react';
import {
  ModelItem,
  ViewItem,
  Connector,
  TextBox,
  Rectangle,
  ItemReference,
  LayerOrderingAction
} from 'src/types';
import { useUiStateStore } from 'src/stores/uiStateStore';
import { useModelStore, ModelStoreWithHistory } from 'src/stores/modelStore';
import { useSceneStore, SceneStoreWithHistory } from 'src/stores/sceneStore';
import * as reducers from 'src/stores/reducers';
import type { State } from 'src/stores/reducers/types';
import { getItemByIdOrThrow } from 'src/utils';
import {
  CONNECTOR_DEFAULTS,
  RECTANGLE_DEFAULTS,
  TEXTBOX_DEFAULTS
} from 'src/config';

const getViewFromModel = (
  views: ModelStoreWithHistory['views'] | undefined,
  currentViewId: string
) => {
  if (!views || !currentViewId) {
    return {
      id: '',
      name: 'Default View',
      items: [],
      connectors: [],
      rectangles: [],
      textBoxes: []
    };
  }

  try {
    return getItemByIdOrThrow(views, currentViewId).value;
  } catch (error) {
    return (
      views[0] || {
        id: currentViewId,
        name: 'Default View',
        items: [],
        connectors: [],
        rectangles: [],
        textBoxes: []
      }
    );
  }
};

const buildSceneData = (
  model: ModelStoreWithHistory,
  scene: SceneStoreWithHistory,
  currentViewId: string
) => {
  const currentView = getViewFromModel(model?.views, currentViewId);
  const items = currentView.items ?? [];
  const colors = model?.colors ?? [];
  const connectors = (currentView.connectors ?? []).map((connector) => {
    const sceneConnector = scene.connectors[connector.id];

    return {
      ...CONNECTOR_DEFAULTS,
      ...connector,
      ...sceneConnector
    };
  });
  const rectangles = (currentView.rectangles ?? []).map((rectangle) => {
    return {
      ...RECTANGLE_DEFAULTS,
      ...rectangle
    };
  });
  const textBoxes = (currentView.textBoxes ?? []).map((textBox) => {
    const sceneTextBox = scene.textBoxes[textBox.id];

    return {
      ...TEXTBOX_DEFAULTS,
      ...textBox,
      ...sceneTextBox
    };
  });

  return {
    items,
    connectors,
    colors,
    rectangles,
    textBoxes,
    currentView
  };
};

// Non-subscribing hook for event handlers (e.g. useInteractionManager).
// Reads live Zustand state on every call so rapid events never see stale closures
// and never trigger React re-renders of the host component.
export const useSceneActions = () => {
  const modelActions = useModelStore((state) => {
    return state.actions;
  });
  const sceneActions = useSceneStore((state) => {
    return state.actions;
  });
  const uiStateActions = useUiStateStore((state) => {
    return state.actions;
  });
  const transactionInProgress = useRef(false);

  const getViewId = useCallback(() => {
    return uiStateActions.get().view;
  }, [uiStateActions]);

  const getState = useCallback((): State => {
    const liveModel = modelActions.get();
    const liveScene = sceneActions.get();
    return {
      model: {
        version: liveModel?.version ?? '',
        title: liveModel?.title ?? '',
        description: liveModel?.description,
        colors: liveModel?.colors ?? [],
        icons: liveModel?.icons ?? [],
        items: liveModel?.items ?? [],
        views: liveModel?.views ?? []
      },
      scene: {
        connectors: liveScene?.connectors ?? {},
        textBoxes: liveScene?.textBoxes ?? {}
      }
    };
  }, [modelActions, sceneActions]);

  const setState = useCallback(
    (newState: State) => {
      if (modelActions?.set && sceneActions?.set) {
        modelActions.set(newState.model, true); // Skip history since we're managing it here
        sceneActions.set(newState.scene, true); // Skip history since we're managing it here
      }
    },
    [modelActions, sceneActions]
  );

  const saveToHistoryBeforeChange = useCallback(() => {
    if (transactionInProgress.current) {
      return;
    }

    modelActions?.saveToHistory?.();
    sceneActions?.saveToHistory?.();
  }, [modelActions, sceneActions]);

  const createModelItem = useCallback(
    (newModelItem: ModelItem) => {
      if (!modelActions || !sceneActions) return getState();

      if (!transactionInProgress.current) {
        saveToHistoryBeforeChange();
      }

      const newState = reducers.createModelItem(newModelItem, getState());
      setState(newState);
      return newState;
    },
    [getState, setState, saveToHistoryBeforeChange, modelActions, sceneActions]
  );

  const updateModelItem = useCallback(
    (id: string, updates: Partial<ModelItem>) => {
      if (!modelActions || !sceneActions) return;

      saveToHistoryBeforeChange();
      const newState = reducers.updateModelItem(id, updates, getState());
      setState(newState);
    },
    [getState, setState, saveToHistoryBeforeChange, modelActions, sceneActions]
  );

  const deleteModelItem = useCallback(
    (id: string) => {
      if (!modelActions || !sceneActions) return;

      saveToHistoryBeforeChange();
      const newState = reducers.deleteModelItem(id, getState());
      setState(newState);
    },
    [getState, setState, saveToHistoryBeforeChange, modelActions, sceneActions]
  );

  const createViewItem = useCallback(
    (newViewItem: ViewItem, currentState?: State) => {
      const currentViewId = getViewId();
      if (!modelActions || !sceneActions || !currentViewId) return;

      if (!transactionInProgress.current) {
        saveToHistoryBeforeChange();
      }

      const stateToUse = currentState || getState();

      const newState = reducers.view({
        action: 'CREATE_VIEWITEM',
        payload: newViewItem,
        ctx: { viewId: currentViewId, state: stateToUse }
      });
      setState(newState);
      return newState;
    },
    [
      getState,
      setState,
      getViewId,
      saveToHistoryBeforeChange,
      modelActions,
      sceneActions
    ]
  );

  const updateViewItem = useCallback(
    (id: string, updates: Partial<ViewItem>) => {
      const currentViewId = getViewId();
      if (!modelActions || !sceneActions || !currentViewId) return;

      saveToHistoryBeforeChange();
      const newState = reducers.view({
        action: 'UPDATE_VIEWITEM',
        payload: { id, ...updates },
        ctx: { viewId: currentViewId, state: getState() }
      });
      setState(newState);
    },
    [
      getState,
      setState,
      getViewId,
      saveToHistoryBeforeChange,
      modelActions,
      sceneActions
    ]
  );

  const deleteViewItem = useCallback(
    (id: string) => {
      const currentViewId = getViewId();
      if (!modelActions || !sceneActions || !currentViewId) return;

      saveToHistoryBeforeChange();
      const newState = reducers.view({
        action: 'DELETE_VIEWITEM',
        payload: id,
        ctx: { viewId: currentViewId, state: getState() }
      });
      setState(newState);
    },
    [
      getState,
      setState,
      getViewId,
      saveToHistoryBeforeChange,
      modelActions,
      sceneActions
    ]
  );

  const createConnector = useCallback(
    (newConnector: Connector) => {
      const currentViewId = getViewId();
      if (!modelActions || !sceneActions || !currentViewId) return;

      saveToHistoryBeforeChange();
      const newState = reducers.view({
        action: 'CREATE_CONNECTOR',
        payload: newConnector,
        ctx: { viewId: currentViewId, state: getState() }
      });
      setState(newState);
    },
    [
      getState,
      setState,
      getViewId,
      saveToHistoryBeforeChange,
      modelActions,
      sceneActions
    ]
  );

  const updateConnector = useCallback(
    (id: string, updates: Partial<Connector>) => {
      const currentViewId = getViewId();
      if (!modelActions || !sceneActions || !currentViewId) return;

      saveToHistoryBeforeChange();
      const newState = reducers.view({
        action: 'UPDATE_CONNECTOR',
        payload: { id, ...updates },
        ctx: { viewId: currentViewId, state: getState() }
      });
      setState(newState);
    },
    [
      getState,
      setState,
      getViewId,
      saveToHistoryBeforeChange,
      modelActions,
      sceneActions
    ]
  );

  const deleteConnector = useCallback(
    (id: string) => {
      const currentViewId = getViewId();
      if (!modelActions || !sceneActions || !currentViewId) return;

      saveToHistoryBeforeChange();
      const newState = reducers.view({
        action: 'DELETE_CONNECTOR',
        payload: id,
        ctx: { viewId: currentViewId, state: getState() }
      });
      setState(newState);
    },
    [
      getState,
      setState,
      getViewId,
      saveToHistoryBeforeChange,
      modelActions,
      sceneActions
    ]
  );

  const createTextBox = useCallback(
    (newTextBox: TextBox) => {
      const currentViewId = getViewId();
      if (!modelActions || !sceneActions || !currentViewId) return;

      saveToHistoryBeforeChange();
      const newState = reducers.view({
        action: 'CREATE_TEXTBOX',
        payload: newTextBox,
        ctx: { viewId: currentViewId, state: getState() }
      });
      setState(newState);
    },
    [
      getState,
      setState,
      getViewId,
      saveToHistoryBeforeChange,
      modelActions,
      sceneActions
    ]
  );

  const updateTextBox = useCallback(
    (id: string, updates: Partial<TextBox>) => {
      const currentViewId = getViewId();
      if (!modelActions || !sceneActions || !currentViewId) return;

      saveToHistoryBeforeChange();
      const newState = reducers.view({
        action: 'UPDATE_TEXTBOX',
        payload: { id, ...updates },
        ctx: { viewId: currentViewId, state: getState() }
      });
      setState(newState);
    },
    [
      getState,
      setState,
      getViewId,
      saveToHistoryBeforeChange,
      modelActions,
      sceneActions
    ]
  );

  const deleteTextBox = useCallback(
    (id: string) => {
      const currentViewId = getViewId();
      if (!modelActions || !sceneActions || !currentViewId) return;

      saveToHistoryBeforeChange();
      const newState = reducers.view({
        action: 'DELETE_TEXTBOX',
        payload: id,
        ctx: { viewId: currentViewId, state: getState() }
      });
      setState(newState);
    },
    [
      getState,
      setState,
      getViewId,
      saveToHistoryBeforeChange,
      modelActions,
      sceneActions
    ]
  );

  const createRectangle = useCallback(
    (newRectangle: Rectangle) => {
      const currentViewId = getViewId();
      if (!modelActions || !sceneActions || !currentViewId) return;

      saveToHistoryBeforeChange();
      const newState = reducers.view({
        action: 'CREATE_RECTANGLE',
        payload: newRectangle,
        ctx: { viewId: currentViewId, state: getState() }
      });
      setState(newState);
    },
    [
      getState,
      setState,
      getViewId,
      saveToHistoryBeforeChange,
      modelActions,
      sceneActions
    ]
  );

  const updateRectangle = useCallback(
    (id: string, updates: Partial<Rectangle>) => {
      const currentViewId = getViewId();
      if (!modelActions || !sceneActions || !currentViewId) return;

      saveToHistoryBeforeChange();
      const newState = reducers.view({
        action: 'UPDATE_RECTANGLE',
        payload: { id, ...updates },
        ctx: { viewId: currentViewId, state: getState() }
      });
      setState(newState);
    },
    [
      getState,
      setState,
      getViewId,
      saveToHistoryBeforeChange,
      modelActions,
      sceneActions
    ]
  );

  const deleteRectangle = useCallback(
    (id: string) => {
      const currentViewId = getViewId();
      if (!modelActions || !sceneActions || !currentViewId) return;

      saveToHistoryBeforeChange();
      const newState = reducers.view({
        action: 'DELETE_RECTANGLE',
        payload: id,
        ctx: { viewId: currentViewId, state: getState() }
      });
      setState(newState);
    },
    [
      getState,
      setState,
      getViewId,
      saveToHistoryBeforeChange,
      modelActions,
      sceneActions
    ]
  );

  const changeLayerOrder = useCallback(
    (action: LayerOrderingAction, item: ItemReference) => {
      const currentViewId = getViewId();
      if (!modelActions || !sceneActions || !currentViewId) return;

      saveToHistoryBeforeChange();
      const newState = reducers.view({
        action: 'CHANGE_LAYER_ORDER',
        payload: { action, item },
        ctx: { viewId: currentViewId, state: getState() }
      });
      setState(newState);
    },
    [
      getState,
      setState,
      getViewId,
      saveToHistoryBeforeChange,
      modelActions,
      sceneActions
    ]
  );

  const beginTransaction = useCallback(
    (saveHistory = true) => {
      if (!modelActions || !sceneActions) return;
      if (transactionInProgress.current) return;

      if (saveHistory) {
        saveToHistoryBeforeChange();
      }
      transactionInProgress.current = true;
    },
    [saveToHistoryBeforeChange, modelActions, sceneActions]
  );

  const endTransaction = useCallback(() => {
    transactionInProgress.current = false;
  }, []);

  const transaction = useCallback(
    (operations: () => void) => {
      if (!modelActions || !sceneActions) return;

      if (transactionInProgress.current) {
        operations();
        return;
      }

      saveToHistoryBeforeChange();
      transactionInProgress.current = true;

      try {
        operations();
      } finally {
        transactionInProgress.current = false;
      }
    },
    [saveToHistoryBeforeChange, modelActions, sceneActions]
  );

  const placeIcon = useCallback(
    (params: { modelItem: ModelItem; viewItem: ViewItem }) => {
      if (!modelActions || !sceneActions) return;

      saveToHistoryBeforeChange();
      transactionInProgress.current = true;

      try {
        const stateAfterModelItem = createModelItem(params.modelItem);

        if (stateAfterModelItem) {
          createViewItem(params.viewItem, stateAfterModelItem);
        }
      } finally {
        transactionInProgress.current = false;
      }
    },
    [
      createModelItem,
      createViewItem,
      saveToHistoryBeforeChange,
      modelActions,
      sceneActions
    ]
  );

  const actions = useMemo(() => {
    return {
      createModelItem,
      updateModelItem,
      deleteModelItem,
      createViewItem,
      updateViewItem,
      deleteViewItem,
      createConnector,
      updateConnector,
      deleteConnector,
      createTextBox,
      updateTextBox,
      deleteTextBox,
      createRectangle,
      updateRectangle,
      deleteRectangle,
      changeLayerOrder,
      transaction,
      beginTransaction,
      endTransaction,
      placeIcon
    };
  }, [
    createModelItem,
    updateModelItem,
    deleteModelItem,
    createViewItem,
    updateViewItem,
    deleteViewItem,
    createConnector,
    updateConnector,
    deleteConnector,
    createTextBox,
    updateTextBox,
    deleteTextBox,
    createRectangle,
    updateRectangle,
    deleteRectangle,
    changeLayerOrder,
    transaction,
    beginTransaction,
    endTransaction,
    placeIcon
  ]);

  const getLiveScene = useCallback(() => {
    const liveData = buildSceneData(
      modelActions.get(),
      sceneActions.get(),
      uiStateActions.get().view
    );
    return {
      ...liveData,
      ...actions
    };
  }, [modelActions, sceneActions, uiStateActions, actions]);

  return {
    ...actions,
    getLiveScene
  };
};

export const useScene = () => {
  const model = useModelStore((state) => {
    return state;
  });
  const scene = useSceneStore((state) => {
    return state;
  });
  const currentViewId = useUiStateStore((state) => {
    return state.view;
  });
  const { getLiveScene: _getLiveScene, ...actions } = useSceneActions();

  const currentView = useMemo(() => {
    return getViewFromModel(model?.views, currentViewId);
  }, [currentViewId, model?.views]);

  const items = useMemo(() => {
    return currentView.items ?? [];
  }, [currentView.items]);

  const colors = useMemo(() => {
    return model?.colors ?? [];
  }, [model?.colors]);

  const connectors = useMemo(() => {
    return (currentView.connectors ?? []).map((connector) => {
      const sceneConnector = scene?.connectors?.[connector.id];

      return {
        ...CONNECTOR_DEFAULTS,
        ...connector,
        ...sceneConnector
      };
    });
  }, [currentView.connectors, scene?.connectors]);

  const rectangles = useMemo(() => {
    return (currentView.rectangles ?? []).map((rectangle) => {
      return {
        ...RECTANGLE_DEFAULTS,
        ...rectangle
      };
    });
  }, [currentView.rectangles]);

  const textBoxes = useMemo(() => {
    return (currentView.textBoxes ?? []).map((textBox) => {
      const sceneTextBox = scene?.textBoxes?.[textBox.id];

      return {
        ...TEXTBOX_DEFAULTS,
        ...textBox,
        ...sceneTextBox
      };
    });
  }, [currentView.textBoxes, scene?.textBoxes]);

  return {
    items,
    connectors,
    colors,
    rectangles,
    textBoxes,
    currentView,
    ...actions
  };
};
