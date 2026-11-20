import mongoose, { Schema, InferSchemaType } from 'mongoose';

export const PAYMENT_REQUEST_STATUSES = ['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED'] as const;
export type PaymentRequestStatus = (typeof PAYMENT_REQUEST_STATUSES)[number];

/**
 * A staff-submitted payment awaiting admin verification. Staff can never post
 * money to the ledger directly; approval is what calls the real
 * `recordPayment` (FIFO allocation, credit, audit) exactly once. The request
 * row keeps the staff's evidence (reference/note/channel) so the admin can
 * compare it against the bank/QR statement before approving.
 */
const paymentRequestSchema = new Schema(
  {
    requestCode: { type: String, required: true, unique: true, trim: true }, // PRQ-2026-000001
    khataId: { type: Schema.Types.ObjectId, ref: 'Khata', required: true },
    bossId: { type: Schema.Types.ObjectId, ref: 'Boss', default: null },
    staffId: { type: Schema.Types.ObjectId, ref: 'Staff', default: null },
    payerNameSnapshot: { type: String, default: '' },
    consumerType: { type: String, default: '', trim: true }, // display helper
    amountPaisa: { type: Number, required: true, min: 1 },
    method: { type: String, enum: ['CASH', 'DIGITAL', 'OTHER'], required: true },
    digitalChannel: { type: String, enum: ['ESEWA', 'KHALTI', 'BANK', 'QR'], default: null },
    paymentDate: { type: String, required: true }, // YYYY-MM-DD
    reference: { type: String, default: '', trim: true, maxlength: 120 },
    note: { type: String, default: '', trim: true, maxlength: 300 },
    /** Set when the request was created alongside a staff order. */
    sourceOrderId: { type: Schema.Types.ObjectId, ref: 'StaffOrder', default: null },
    status: { type: String, enum: PAYMENT_REQUEST_STATUSES, default: 'PENDING' },
    submittedBy: { type: Schema.Types.ObjectId, ref: 'Admin', default: null },
    submittedByNameSnapshot: { type: String, default: '' },
    reviewedBy: { type: Schema.Types.ObjectId, ref: 'Admin', default: null },
    reviewedByNameSnapshot: { type: String, default: '' },
    reviewedAt: { type: Date, default: null },
    decisionReason: { type: String, default: '', trim: true, maxlength: 300 },
    /** The real Payment once approved; null while pending/rejected. */
    paymentId: { type: Schema.Types.ObjectId, ref: 'Payment', default: null },
  },
  { timestamps: true }
);

paymentRequestSchema.index({ status: 1, createdAt: -1 });
paymentRequestSchema.index({ submittedBy: 1, createdAt: -1 });
paymentRequestSchema.index({ khataId: 1, createdAt: -1 });
paymentRequestSchema.index({ paymentDate: -1 });

export type PaymentRequestDoc = InferSchemaType<typeof paymentRequestSchema> & {
  _id: mongoose.Types.ObjectId;
};
export const PaymentRequest = mongoose.model('PaymentRequest', paymentRequestSchema);
