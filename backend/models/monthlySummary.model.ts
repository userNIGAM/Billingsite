import mongoose, { Schema, InferSchemaType } from 'mongoose';

/**
 * Immutable end-of-period financial totals. When the retention job prunes
 * per-order detail (temporary visitor orders) it first folds the month's
 * numbers into here, so no historical total is ever lost even after the rows
 * that made it up are gone. `periodKey` is `YYYY-MM` and unique.
 */
const monthlySummarySchema = new Schema(
  {
    periodKey: { type: String, required: true, unique: true, trim: true }, // 2026-10
    periodStart: { type: String, required: true },
    periodEnd: { type: String, required: true },
    totalSalesPaisa: { type: Number, default: 0, min: 0 },
    creditSalesPaisa: { type: Number, default: 0, min: 0 },
    temporaryVisitorSalesPaisa: { type: Number, default: 0, min: 0 },
    temporaryVisitorPaidPaisa: { type: Number, default: 0, min: 0 },
    verifiedCollectionsPaisa: { type: Number, default: 0, min: 0 },
    orderCount: { type: Number, default: 0, min: 0 },
    temporaryVisitorCount: { type: Number, default: 0, min: 0 },
    isFinalized: { type: Boolean, default: false },
    generatedAt: { type: Date, default: () => new Date() },
    finalizedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

monthlySummarySchema.index({ periodStart: -1 });

export type MonthlySummaryDoc = InferSchemaType<typeof monthlySummarySchema> & {
  _id: mongoose.Types.ObjectId;
};
export const MonthlySummary = mongoose.model('MonthlySummary', monthlySummarySchema);
