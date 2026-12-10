import { z } from 'zod';
import { INITIAL_DATA } from '../config';
import { colorsSchema } from './colors';
import { constrainedStrings } from './common';
import { iconsSchema } from './icons';
import { modelItemsSchema } from './modelItems';
import { validateModel } from './validation';
import { viewsSchema } from './views';

export const modelSchema = z
  .object({
    version: z.string().max(10).optional(),
    title: constrainedStrings.name,
    description: constrainedStrings.description.optional(),
    items: modelItemsSchema,
    views: viewsSchema,
    icons: iconsSchema,
    colors: colorsSchema
  })
  .superRefine((model, ctx) => {
    const issues = validateModel({ ...INITIAL_DATA, ...model });

    issues.forEach((issue) => {
      ctx.addIssue({
        code: 'custom',
        params: issue.params,
        message: issue.message
      });
    });
  });
