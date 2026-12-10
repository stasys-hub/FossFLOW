// This file will be exported as it's own bundle (separate to the main bundle).  This is because the main
// bundle requires `window` to be present and so can't be imported into a Node environment.
export const version = PACKAGE_VERSION;
export { INITIAL_DATA, INITIAL_SCENE_STATE } from 'src/config';
export * from 'src/schemas';
export * as reducers from 'src/stores/reducers';
export type { InitialData, IsoflowProps } from 'src/types';
export * from 'src/types/model';
