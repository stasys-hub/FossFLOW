import type {
  anchorSchema,
  colorsSchema,
  connectorSchema,
  connectorStyleOptions,
  iconSchema,
  iconsSchema,
  modelItemSchema,
  modelItemsSchema,
  modelSchema,
  rectangleSchema,
  textBoxSchema,
  viewItemSchema,
  viewSchema,
  viewsSchema
} from 'src/schemas';
import type z from 'zod';
import type { StoreApi } from 'zustand';

export { connectorStyleOptions } from 'src/schemas';
export type Model = z.infer<typeof modelSchema>;
export type ModelItems = z.infer<typeof modelItemsSchema>;
export type Icon = z.infer<typeof iconSchema>;
export type Icons = z.infer<typeof iconsSchema>;
export type Colors = z.infer<typeof colorsSchema>;
export type ModelItem = z.infer<typeof modelItemSchema>;
export type Views = z.infer<typeof viewsSchema>;
export type View = z.infer<typeof viewSchema>;
export type ViewItem = z.infer<typeof viewItemSchema>;
export type ConnectorStyle = keyof typeof connectorStyleOptions;
export type ConnectorAnchor = z.infer<typeof anchorSchema>;
export type Connector = z.infer<typeof connectorSchema>;
export type TextBox = z.infer<typeof textBoxSchema>;
export type Rectangle = z.infer<typeof rectangleSchema>;

export type ModelStore = Model & {
  actions: {
    get: StoreApi<ModelStore>['getState'];
    set: StoreApi<ModelStore>['setState'];
  };
};

export type {
  HistoryState as ModelHistoryState,
  ModelStoreWithHistory
} from 'src/stores/modelStore';

export type {
  SceneHistoryState,
  SceneStoreWithHistory
} from 'src/stores/sceneStore';
