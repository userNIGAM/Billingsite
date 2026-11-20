import mongoose, { Schema, InferSchemaType } from 'mongoose';

export const RETENTION_JOB_STATUSES = ['RUNNING', 'SUCCESS', 'FAILED'] as const;

/**
 * One row per retention-job execution so runs are observable, idempotent-safe,
 * and auditable. Never deletes financial data itself — the service it records
 * is what does the pruning, guarded by explicit, documented conditions.
 */
const retentionJobRunSchema = new Schema(
  {
    jobName: { type: String, required: true, trim: true },
    status: { type: String, enum: RETENTION_JOB_STATUSES, default: 'RUNNING' },
    dryRun: { type: Boolean, default: false },
    startedAt: { type: Date, default: () => new Date() },
    finishedAt: { type: Date, default: null },
    scanned: { type: Number, default: 0, min: 0 },
    deleted: { type: Number, default: 0, min: 0 },
    details: { type: Schema.Types.Mixed, default: undefined },
    error: { type: String, default: '' },
  },
  { timestamps: true }
);

retentionJobRunSchema.index({ jobName: 1, startedAt: -1 });

export type RetentionJobRunDoc = InferSchemaType<typeof retentionJobRunSchema> & {
  _id: mongoose.Types.ObjectId;
};
export const RetentionJobRun = mongoose.model('RetentionJobRun', retentionJobRunSchema);
