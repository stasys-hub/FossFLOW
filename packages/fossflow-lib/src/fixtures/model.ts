import type { Model } from 'src/types';
import { colors } from './colors';
import { icons } from './icons';
import { modelItems } from './modelItems';
import { views } from './views';

export const model: Model = {
  version: '1.0.0',
  title: 'TestModel',
  description: 'TestModelDescription',
  colors,
  icons,
  items: modelItems,
  views
} as const;
