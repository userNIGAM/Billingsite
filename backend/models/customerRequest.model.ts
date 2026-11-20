import mongoose, { Schema, InferSchemaType } from 'mongoose';

export const CUSTOMER_REQUEST_TYPES = ['INDIVIDUAL', 'OFFICE', 'EMPLOYEE'] as const;
export const CUSTOMER_REQUEST_STATUSES = ['PENDING', 'APPROVED', 'REJECTED'] as const;

/**
 * A staff (or admin) request to register a new customer, office, or office
 * employee. Per master-prompt rules staff cannot create customers directly;
 * approving the request creates the real Khata/Staff via the existing services
 * so every downstream rule (billing modes, opening balances, codes) is reused.
 */
const customerRequestSchema = new Schema(
  {
    requestCode: { type: String, required: true, unique: true, trim: true }, // CRQ-2026-000001
    requestType: { type: String, enum: CUSTOMER_REQUEST_TYPES, required: true },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    phone: { type: String, default: '', trim: true, maxlength: 30 },
    address: { type: String, default: '', trim: true, maxlength: 200 },
    notes: { type: String, default: '', trim: true, maxlength: 500 },
    /** EMPLOYEE only: which office (and optional boss group) they belong to. */
    officeKhataId: { type: Schema.Types.ObjectId, ref: 'Khata', default: null },
    bossId: { type: Schema.Types.ObjectId, ref: 'Boss', default: null },
    /** OFFICE only: DIRECT / GROUPS / MIXED and the cycle start day. */
    billingMode: { type: String, enum: ['DIRECT', 'GROUPS', 'MIXED'], default: null },
    billingStartDay: { type: Number, default: null, min: 1, max: 28 },
    startDate: { type: String, default: '', trim: true, maxlength: 10 },
    status: { type: String, enum: CUSTOMER_REQUEST_STATUSES, default: 'PENDING' },
    /** Filled by the approver when the name/phone already exists. */
    duplicateReference: { type: String, default: '', trim: true, maxlength: 200 },
    submittedBy: { type: Schema.Types.ObjectId, ref: 'Admin', default: null },
    submittedByNameSnapshot: { type: String, default: '' },
    reviewedBy: { type: Schema.Types.ObjectId, ref: 'Admin', default: null },
    reviewedByNameSnapshot: { type: String, default: '' },
    reviewedAt: { type: Date, default: null },
    decisionReason: { type: String, default: '', trim: true, maxlength: 300 },
    createdKhataId: { type: Schema.Types.ObjectId, ref: 'Khata', default: null },
    createdStaffId: { type: Schema.Types.ObjectId, ref: 'Staff', default: null },
  },
  { timestamps: true }
);

customerRequestSchema.index({ status: 1, createdAt: -1 });
customerRequestSchema.index({ requestType: 1, status: 1 });
customerRequestSchema.index({ submittedBy: 1, createdAt: -1 });

export type CustomerRequestDoc = InferSchemaType<typeof customerRequestSchema> & {
  _id: mongoose.Types.ObjectId;
};
export const CustomerRequest = mongoose.model('CustomerRequest', customerRequestSchema);
