import { ProjectionOrientationEnum } from 'src/types/common';
import { z } from 'zod';
import { constrainedStrings, coords, id } from './common';

export const textBoxSchema = z.object({
  id,
  tile: coords,
  content: constrainedStrings.name,
  fontSize: z.number().optional(),
  orientation: z
    .union([z.literal(ProjectionOrientationEnum.X), z.literal(ProjectionOrientationEnum.Y)])
    .optional()
});
