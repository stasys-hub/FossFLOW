import { z } from 'zod';
import { coords, id } from './common';

export const rectangleSchema = z.object({
  id,
  color: id.optional(),
  from: coords,
  to: coords
});
