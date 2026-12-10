import { produce } from 'immer';
import {
  CoordsUtils,
  generateId,
  getItemById,
  getItemByIdOrThrow,
  getNodeAtPosition,
  setWindowCursor
} from 'src/utils';
import { ModeActions, Connector as ConnectorI, State } from 'src/types';

let activePendingConnectorId: string | null = null;

const getTargetNode = (
  state: State,
  options?: { excludeNodeId?: string; snapRadius?: number }
) => {
  const { uiState, scene, rendererRef, rendererSize } = state;

  return getNodeAtPosition({
    tile: uiState.mouse.position.tile,
    screen: uiState.mouse.position.screen,
    scene,
    rendererRef,
    rendererSize,
    zoom: uiState.zoom,
    scroll: uiState.scroll,
    excludeNodeId: options?.excludeNodeId,
    snapRadius: options?.snapRadius ?? 0
  });
};

export const Connector: ModeActions = {
  entry: () => {
    setWindowCursor('crosshair');
  },
  exit: ({ uiState, scene }) => {
    // Clean up any unfinished pending connector when leaving CONNECTOR mode
    const pendingId =
      (uiState.mode.type === 'CONNECTOR' ? uiState.mode.id : null) ??
      activePendingConnectorId;
    activePendingConnectorId = null;

    if (pendingId) {
      const existing = getItemById(
        scene.currentView.connectors ?? [],
        pendingId
      );
      if (existing) {
        const firstAnchor = existing.value.anchors[0];
        const lastAnchor =
          existing.value.anchors[existing.value.anchors.length - 1];
        if (
          !firstAnchor?.ref.item ||
          !lastAnchor?.ref.item ||
          firstAnchor.ref.item === lastAnchor.ref.item
        ) {
          scene.deleteConnector(pendingId);
        }
      }
    }
    scene.endTransaction();
    uiState.actions.setHoveredNodeId(null);
    setWindowCursor('default');
  },
  mousemove: (state) => {
    const { uiState, scene } = state;

    if (uiState.mode.type !== 'CONNECTOR' || !uiState.mode.id) return;

    const connectorEntry = getItemById(
      scene.currentView.connectors ?? [],
      uiState.mode.id
    );
    if (!connectorEntry) return;

    const sourceItemId = connectorEntry.value.anchors[0]?.ref.item;
    const targetNode = getTargetNode(state, {
      excludeNodeId: sourceItemId,
      snapRadius: 0
    });

    const currentEndAnchor = connectorEntry.value.anchors[1];

    if (targetNode) {
      if (currentEndAnchor?.ref.item === targetNode.id) return;

      const newConnector = produce(connectorEntry.value, (draft) => {
        draft.anchors[1] = {
          id: draft.anchors[1]?.id ?? generateId(),
          ref: { item: targetNode.id }
        };
      });

      scene.updateConnector(uiState.mode.id, newConnector);
    } else {
      if (
        currentEndAnchor?.ref.tile &&
        CoordsUtils.isEqual(
          currentEndAnchor.ref.tile,
          uiState.mouse.position.tile
        )
      ) {
        return;
      }

      const newConnector = produce(connectorEntry.value, (draft) => {
        draft.anchors[1] = {
          id: draft.anchors[1]?.id ?? generateId(),
          ref: { tile: uiState.mouse.position.tile }
        };
      });

      scene.updateConnector(uiState.mode.id, newConnector);
    }
  },
  mousedown: (state) => {
    const { uiState, scene, isRendererInteraction } = state;

    if (uiState.mode.type !== 'CONNECTOR' || !isRendererInteraction) return;

    // Second click in click-source -> click-target flow
    if (uiState.mode.id && uiState.mode.isClickPending) {
      const connectorEntry = getItemById(
        scene.currentView.connectors ?? [],
        uiState.mode.id
      );

      if (!connectorEntry) {
        scene.endTransaction();
        activePendingConnectorId = null;
        uiState.actions.setMode({
          type: 'CONNECTOR',
          showCursor: true,
          id: null,
          isClickPending: false
        });
        return;
      }

      const sourceItemId = connectorEntry.value.anchors[0]?.ref.item;
      const targetNode = getTargetNode(state, {
        excludeNodeId: sourceItemId,
        snapRadius: 0
      });

      if (targetNode && targetNode.id !== sourceItemId) {
        const finalizedConnector = produce(connectorEntry.value, (draft) => {
          draft.anchors[1] = {
            id: draft.anchors[1]?.id ?? generateId(),
            ref: { item: targetNode.id }
          };
        });
        scene.updateConnector(uiState.mode.id, finalizedConnector);
      } else {
        scene.deleteConnector(uiState.mode.id);
      }

      scene.endTransaction();
      activePendingConnectorId = null;
      uiState.actions.setMode({
        type: 'CONNECTOR',
        showCursor: true,
        id: null,
        isClickPending: false
      });
      return;
    }

    // Starting a new connector: require a source node (via base tile or trimmed 3D icon hitbox)
    const sourceNode = getTargetNode(state, { snapRadius: 0 });
    if (!sourceNode) return;

    const newConnector: ConnectorI = {
      id: generateId(),
      color: scene.colors[0].id,
      anchors: [
        { id: generateId(), ref: { item: sourceNode.id } },
        { id: generateId(), ref: { item: sourceNode.id } }
      ]
    };

    scene.beginTransaction(true);
    scene.createConnector(newConnector);
    activePendingConnectorId = newConnector.id;

    uiState.actions.setMode({
      type: 'CONNECTOR',
      showCursor: true,
      id: newConnector.id,
      isClickPending: false
    });
  },
  mouseup: (state) => {
    const { uiState, scene } = state;

    if (
      uiState.mode.type !== 'CONNECTOR' ||
      !uiState.mode.id ||
      uiState.mode.isClickPending
    )
      return;

    const connectorEntry = getItemById(scene.connectors, uiState.mode.id);
    if (!connectorEntry) {
      scene.endTransaction();
      activePendingConnectorId = null;
      uiState.actions.setMode({
        type: 'CONNECTOR',
        showCursor: true,
        id: null,
        isClickPending: false
      });
      return;
    }

    const firstAnchor = connectorEntry.value.anchors[0];
    const sourceItemId = firstAnchor?.ref.item;

    // Check if mouseup landed directly on a distinct target node
    const targetNode = getTargetNode(state, {
      excludeNodeId: sourceItemId,
      snapRadius: 0
    });

    if (sourceItemId && targetNode && targetNode.id !== sourceItemId) {
      const viewConnector = getItemByIdOrThrow(
        scene.currentView.connectors ?? [],
        uiState.mode.id
      ).value;

      if (viewConnector.anchors[1]?.ref.item !== targetNode.id) {
        const finalized = produce(viewConnector, (draft) => {
          draft.anchors[1] = {
            id: draft.anchors[1]?.id ?? generateId(),
            ref: { item: targetNode.id }
          };
        });
        scene.updateConnector(uiState.mode.id, finalized);
      }

      scene.endTransaction();
      activePendingConnectorId = null;
      uiState.actions.setMode({
        type: 'CONNECTOR',
        showCursor: true,
        id: null,
        isClickPending: false
      });
      return;
    }

    // If user clicked and released on the source node (without dragging to another node),
    // keep the connector pending so they can click a target node next.
    const nodeAtCursor = getTargetNode(state, { snapRadius: 0 });
    const sourceViewItem = sourceItemId
      ? getItemById(scene.items, sourceItemId)?.value
      : null;
    const isStillOnSource =
      (sourceItemId && nodeAtCursor?.id === sourceItemId) ||
      Boolean(
        sourceViewItem &&
          CoordsUtils.isEqual(uiState.mouse.position.tile, sourceViewItem.tile)
      );

    if (sourceItemId && isStillOnSource) {
      uiState.actions.setMode({
        type: 'CONNECTOR',
        showCursor: true,
        id: uiState.mode.id,
        isClickPending: true
      });
      return;
    }

    // Dragged into empty space far from any target node -> cancel cleanly
    scene.deleteConnector(uiState.mode.id);
    scene.endTransaction();
    activePendingConnectorId = null;
    uiState.actions.setMode({
      type: 'CONNECTOR',
      showCursor: true,
      id: null,
      isClickPending: false
    });
  }
};
