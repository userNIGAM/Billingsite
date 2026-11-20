import mongoose, { Schema, InferSchemaType } from 'mongoose';

const orderLineSchema = new Schema(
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
    /** The ConsumptionTransaction this line produced — traceability only. */
    transactionId: { type: Schema.Types.ObjectId, default: null },
  },
  { _id: false }
);

/**
 * A staff-entered order header grouping the one-or-more order lines the staff
 * submitted in a single request (master prompt: "Allow one order to contain
 * multiple items"). The financial truth still lives in the existing
 * ConsumptionTransaction / DailyConsumption engine — this header is the staff
 * portal's receipt and its idempotency anchor.
 *
 * `clientRequestId` is unique+sparse so a retried submit (flaky network, double
 * tap) returns the original order instead of double-charging the customer.
 */
const staffOrderSchema = new Schema(
  {
    orderCode: { type: String, required: true, unique: true, trim: true }, // ORD-2026-000001
    clientRequestId: { type: String, trim: true, maxlength: 80 },
    khataId: { type: Schema.Types.ObjectId, ref: 'Khata', required: true },
    bossId: { type: Schema.Types.ObjectId, ref: 'Boss', default: null },
    staffId: { type: Schema.Types.ObjectId, ref: 'Staff', default: null },
    consumerType: { type: String, required: true },
    consumerId: { type: Schema.Types.ObjectId, required: true },
    consumerNameSnapshot: { type: String, required: true },
    consumerContextSnapshot: { type: String, default: '' },
    lines: { type: [orderLineSchema], default: [] },
    totalPaisa: { type: Number, required: true, min: 0 },
    businessDate: { type: String, required: true },
    paidImmediately: { type: Boolean, default: false },
    paymentRequestId: { type: Schema.Types.ObjectId, ref: 'PaymentRequest', default: null },
    recordedBy: { type: Schema.Types.ObjectId, ref: 'Admin', default: null },
    recordedByNameSnapshot: { type: String, default: '' },
    notes: { type: String, default: '', trim: true, maxlength: 300 },
  },
  { timestamps: true }
);

staffOrderSchema.index({ clientRequestId: 1 }, { unique: true, sparse: true });
staffOrderSchema.index({ khataId: 1, createdAt: -1 });
staffOrderSchema.index({ recordedBy: 1, createdAt: -1 });
staffOrderSchema.index({ businessDate: -1 });

export type StaffOrderDoc = InferSchemaType<typeof staffOrderSchema> & {
  _id: mongoose.Types.ObjectId;
};
export const StaffOrder = mongoose.model('StaffOrder', staffOrderSchema);
