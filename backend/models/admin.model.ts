import mongoose, { Schema, InferSchemaType } from 'mongoose';

export const ADMIN_ROLES = ['ADMIN', 'STAFF', 'KITCHEN'] as const;
export const EMPLOYMENT_STATUSES = ['ACTIVE', 'INACTIVE'] as const;

/**
 * One account table for both admins and canteen staff users. Staff share the
 * exact same JWT-cookie auth as admins (there is deliberately only one auth
 * mechanism); `role` decides which portal and which API prefixes they reach.
 *
 * Staff-only profile fields (`staffCode`, `username`, salary, ...) are sparse:
 * they are simply absent on admin accounts, so the unique indexes tolerate
 * many admins without ever colliding. Never default them to `null` — a sparse
 * unique index still indexes explicit nulls and the second null would fail.
 */
const adminSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 80 },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      match: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
    },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ADMIN_ROLES, default: 'ADMIN' },
    isActive: { type: Boolean, default: true },
    lastLoginAt: { type: Date, default: null },
    mustChangePassword: { type: Boolean, default: false },
    // Bumped on password reset/credential invalidation so existing JWTs fail.
    tokenVersion: { type: Number, default: 0 },

    // Staff/kitchen identity + profile. Absent on admin accounts.
    username: { type: String, lowercase: true, trim: true, maxlength: 40 },
    staffCode: { type: String, uppercase: true, trim: true, maxlength: 20 },
    phone: { type: String, default: '', trim: true, maxlength: 30 },
    address: { type: String, default: '', trim: true, maxlength: 200 },
    jobTitle: { type: String, default: '', trim: true, maxlength: 80 },
    salaryPaisa: { type: Number, default: 0, min: 0 },
    employmentStatus: { type: String, enum: EMPLOYMENT_STATUSES, default: 'ACTIVE' },
    joiningDate: { type: String, default: '', trim: true, maxlength: 10 },
    emergencyContact: { type: String, default: '', trim: true, maxlength: 120 },
    notes: { type: String, default: '', trim: true, maxlength: 500 },
  },
  { timestamps: true }
);

adminSchema.index({ username: 1 }, { unique: true, sparse: true });
adminSchema.index({ staffCode: 1 }, { unique: true, sparse: true });
adminSchema.index({ role: 1, employmentStatus: 1 });

export type AdminDoc = InferSchemaType<typeof adminSchema> & { _id: mongoose.Types.ObjectId };
export const Admin = mongoose.model('Admin', adminSchema);
