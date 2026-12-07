import { z } from 'zod';
import { objectId, pageQuery } from './common';
import { SERVING_MODES } from '../models/item.model';

const servingOptionSchema = z.object({
  label: z.string().trim().min(1, 'Serving label is required').max(60),
  unit: z.string().trim().max(30).optional().default(''),
  pricePaisa: z.coerce.number().int().min(0, 'Serving price must be >= 0'),
  isManualPrice: z.boolean().optional().default(false),
});

/**
 * Base object kept separate from the refined create schema so `updateItemSchema`
 * can be derived with `.partial()` (a ZodEffects from `.superRefine()` has no
 * `.partial()`). Cross-field checks that depend on the MERGED document are
 * enforced in item.service, because a PATCH may change only one side.
 *
 * Two supported shapes:
 *   - `servings`: the flexible list of size options (preferred).
 *   - legacy `servingMode` + `sellingPricePaisa` (+ `halfPlatePricePaisa`).
 * When neither is provided the request is invalid.
 */
const baseItemSchema = z.object({
  name: z.string().trim().min(1, 'Item name is required').max(120),
  category: z.string().trim().max(60).optional(),
  servings: z.array(servingOptionSchema).min(1, 'At least one serving size is required').max(20).optional(),
  servingMode: z.enum(SERVING_MODES).optional(),
  sellingPricePaisa: z.coerce.number().int().min(0, 'Selling price must be >= 0').optional(),
  halfPlatePricePaisa: z.coerce.number().int().min(0).nullable().optional(),
  costPricePaisa: z.coerce.number().int().min(0).nullable().optional(),
  unit: z.string().trim().max(30).optional(),
  isActive: z.boolean().optional(),
  description: z.string().trim().max(300).optional(),
});

export const createItemSchema = baseItemSchema.superRefine((value, ctx) => {
  const hasServings = Array.isArray(value.servings) && value.servings.length > 0;
  if (hasServings) {
    const labels = value.servings!.map((s) => s.label.toLowerCase());
    if (new Set(labels).size !== labels.length) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['servings'], message: 'Serving labels must be unique.' });
    }
    return;
  }
  if (value.sellingPricePaisa == null) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['sellingPricePaisa'],
      message: 'Provide either a serving size list or a selling price.',
    });
    return;
  }
  if (value.servingMode === 'HALF_AND_FULL' && value.halfPlatePricePaisa == null) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['halfPlatePricePaisa'],
      message: 'A half-plate price is required when half plates are offered.',
    });
  }
});

export const updateItemSchema = baseItemSchema.partial();

export const itemIdParamSchema = z.object({ id: objectId });
export const itemListQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  category: z.string().trim().max(60).optional(),
  isActive: z
    .string()
    .optional()
    .transform((v) => (v === undefined ? undefined : v === 'true')),
  page: pageQuery.page,
  limit: pageQuery.limit,
});