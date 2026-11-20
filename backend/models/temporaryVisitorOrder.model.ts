import mongoose, { Schema, InferSchemaType } from 'mongoose';

export const VISITOR_DESIGNATION = 'TEMPORARY_VISITOR' as const;

const visitorLineSchema = new Schema(
  {
    itemId: { type: Schema.Types.ObjectId, ref: 'Item', required: true },
    itemNameSnapshot: { type: String, required: true },
    servingKey: { type: String, default: 'FULL', trim: true, maxlength: 64 },
    servingLabel: { type: String, default: '', trim: true, maxlength: 60 },
    servingUnit: { type: String, default: '', trim: true, maxlength: 30 },
    servingSize: { type: String, enum: ['HALF', 'FULL'], default: 'FULL' },
    quantity: { type: Number, required: true, min: 1 },
    unitPricePaisa: { type: Number, required: true, min: 0 },
    totalPaisa: { type: Number, required: true, min: 0 },
  },
  { _id: false }
);

/**
 * A sale to a walk-in / temporary visitor who has no khata. These are
 * intentionally kept OUT of the credit ledger (DailyConsumption / Bill) — the
 * prompt requires their sales be accounted separately — while still
 * contributing to the unified sales figures through `sales.service`.
 *
 * `retentionDeleteAfter` is the first day of the following month. The monthly
 * retention job deletes only fully-settled (duePaisa === 0) visitor orders once
 * that date passes; anything still owing is never deleted so a receivable can
 * never silently disappear.
 */
const temporaryVisitorOrderSchema = new Schema(
  {
    visitCode: { type: String, required: true, unique: true, trim: true }, // TV-2026-000001
    designation: { type: String, default: VISITOR_DESIGNATION },
    visitorName: { type: String, default: '', trim: true, maxlength: 120 },
    visitorPhone: { type: String, default: '', trim: true, maxlength: 30 },
    notes: { type: String, default: '', trim: true, maxlength: 300 },
    businessDate: { type: String, required: true }, // YYYY-MM-DD
    lines: { type: [visitorLineSchema], default: [] },
    totalPaisa: { type: Number, required: true, min: 0 },
    amountPaidPaisa: { type: Number, default: 0, min: 0 },
    duePaisa: { type: Number, default: 0, min: 0 },
    recordedBy: { type: Schema.Types.ObjectId, ref: 'Admin', default: null },
    recordedByNameSnapshot: { type: String, default: '' },
    retentionDeleteAfter: { type: String, default: '' }, // YYYY-MM-DD
  },
  { timestamps: true }
);

temporaryVisitorOrderSchema.index({ businessDate: -1 });
temporaryVisitorOrderSchema.index({ recordedBy: 1, createdAt: -1 });
temporaryVisitorOrderSchema.index({ retentionDeleteAfter: 1, duePaisa: 1 });

export type TemporaryVisitorOrderDoc = InferSchemaType<typeof temporaryVisitorOrderSchema> & {
  _id: mongoose.Types.ObjectId;
};
export const TemporaryVisitorOrder = mongoose.model('TemporaryVisitorOrder', temporaryVisitorOrderSchema);
