import mongoose, { Schema, InferSchemaType } from 'mongoose';

/**
 * Serving configuration.
 *
 * `servings` is the source of truth: an ordered list of the sizes an item is
 * offered in, each with its own label ("Full Plate", "500 ml", "1 Cup"), unit
 * ("plate", "bottle", "cup") and price. It expresses half/full plates, multiple
 * bottle sizes, a single cup — anything — without a schema change per product.
 *
 * The legacy fields (`servingMode` = FULL_ONLY/HALF_AND_FULL,
 * `sellingPricePaisa` = full-plate price, `halfPlatePricePaisa`,
 * `unit`) are kept as a mirror for backward compatibility and are derived on
 * every write. Items created before this feature have no `servings` and are
 * read through `effectiveServings` (see services/serving.util.ts).
 */
export const SERVING_MODES = ['FULL_ONLY', 'HALF_AND_FULL'] as const;
export const SERVING_SIZES = ['HALF', 'FULL'] as const;

const servingOptionSchema = new Schema(
  {
    label: { type: String, required: true, trim: true, maxlength: 60 },
    unit: { type: String, default: '', trim: true, maxlength: 30 },
    pricePaisa: { type: Number, required: true, min: 0 },
    // When true, the order records the amount supplied at order time (e.g.
    // Khaja/variable-price items). The stored pricePaisa is the default (0).
    isManualPrice: { type: Boolean, default: false },
  },
  { _id: true }
);

const itemSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    searchName: { type: String, required: true, lowercase: true, trim: true },
    category: { type: String, default: 'Food', trim: true, maxlength: 60 },
    servings: { type: [servingOptionSchema], default: [] },
    servingMode: { type: String, enum: SERVING_MODES, default: 'FULL_ONLY' },
    // Full-plate price (unchanged field name for backward compatibility).
    sellingPricePaisa: { type: Number, required: true, min: 0 },
    // Required by the API when servingMode is HALF_AND_FULL; null otherwise.
    halfPlatePricePaisa: { type: Number, default: null, min: 0 },
    costPricePaisa: { type: Number, default: null, min: 0 },
    unit: { type: String, default: 'plate', trim: true, maxlength: 30 },
    isActive: { type: Boolean, default: true },
    description: { type: String, default: '', maxlength: 300 },
    createdBy: { type: Schema.Types.ObjectId, ref: 'Admin', default: null },
  },
  { timestamps: true }
);

itemSchema.index({ searchName: 1 });
itemSchema.index({ category: 1, isActive: 1 });

export type ItemDoc = InferSchemaType<typeof itemSchema> & { _id: mongoose.Types.ObjectId };
export const Item = mongoose.model('Item', itemSchema);