import { z } from 'zod';
import { pageQuery } from './common';

export const runRetentionSchema = z.object({
  dryRun: z.boolean().optional().default(false),
});

export const retentionRunsQuerySchema = z.object({
  page: pageQuery.page,
  limit: pageQuery.limit,
});
