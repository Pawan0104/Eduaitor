import mongoose from "mongoose";
import sessionScopedPlugin from "../utils/sessionPlugin.js";

const LATE_FEE_FREQUENCIES = ["daily", "weekly", "monthly"];

const feeNewLateFeeSchema = new mongoose.Schema(
  {
    enabled: { type: Boolean, default: false },
    amountPaise: { type: Number, default: 0, min: 0 },
    frequency: {
      type: String,
      enum: LATE_FEE_FREQUENCIES,
      default: "monthly",
    },
  },
  { _id: false },
);

/**
 * Student-wise dues. `concessionPaise` / `paidPaise` / `refundedPaise` /
 * `outstandingPaise` are only changed by concession, collection or refund
 * flows. Due generation uses $setOnInsert and never overwrites them on rerun.
 */
const feeNewDueSchema = new mongoose.Schema(
  {
    schoolId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "School",
      required: true,
    },
    academicYear: { type: String, default: "" },
    assignmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "FeeNewAssignment",
      required: true,
    },
    planId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "FeeNewInstallmentPlan",
      default: null,
    },
    planLineId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
    },
    studentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Student",
      required: true,
    },
    classId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Class",
      required: true,
    },
    headId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "FeeNewHead",
      required: true,
    },
    headName: { type: String, required: true, trim: true },
    /** Snapshot of the head's one-time/recurring choice for receipts/reports. */
    collectionType: {
      type: String,
      enum: ["Recurring", "One Time"],
      default: "Recurring",
    },
    label: { type: String, required: true, trim: true },
    originalPaise: { type: Number, required: true, min: 0 },
    /** Snapshot discount from the assignment. */
    discountPaise: { type: Number, default: 0, min: 0 },
    netPaise: { type: Number, required: true, min: 0 },
    /** One-off student concessions applied after dues were generated. */
    concessionPaise: { type: Number, default: 0, min: 0 },
    /** Day-of-month rule used to derive this due date, when available. */
    dueDay: { type: Number, min: 1, max: 31, default: null },
    dueDate: { type: Date, required: true },
    /** Frozen late-fee configuration from the structure line. */
    lateFee: { type: feeNewLateFeeSchema, default: () => ({}) },
    /**
     * Late fee is assessed from the frozen structure configuration and the
     * overdue period. `paidPaise` / `refundedPaise` below always refer to the
     * base fee; late-fee movement is tracked separately so it can be audited.
     */
    lateFeeAssessedPaise: { type: Number, default: 0, min: 0 },
    lateFeeDays: { type: Number, default: 0, min: 0 },
    lateFeeLastAssessedOn: { type: Date, default: null },
    lateFeePaidPaise: { type: Number, default: 0, min: 0 },
    lateFeeWaivedPaise: { type: Number, default: 0, min: 0 },
    lateFeeRefundedPaise: { type: Number, default: 0, min: 0 },
    paidPaise: { type: Number, default: 0, min: 0 },
    refundedPaise: { type: Number, default: 0, min: 0 },
    /** Base balance without late fee; kept separate for reversals/reports. */
    baseOutstandingPaise: { type: Number, default: 0, min: 0 },
    /** Authoritative payable balance: base balance + unpaid late fee. */
    outstandingPaise: { type: Number, required: true, min: 0 },
    status: {
      type: String,
      enum: ["pending", "partial", "paid", "overdue", "cancelled"],
      default: "pending",
    },
  },
  { timestamps: true },
);

/** Deterministic idempotency key: {schoolId, academicYear, assignmentId, headId, planLineId}. */
feeNewDueSchema.index(
  {
    schoolId: 1,
    academicYear: 1,
    assignmentId: 1,
    headId: 1,
    planLineId: 1,
  },
  { unique: true },
);
feeNewDueSchema.index({ schoolId: 1, studentId: 1, status: 1, dueDate: 1 });
feeNewDueSchema.index({ schoolId: 1, assignmentId: 1 });
feeNewDueSchema.index({ schoolId: 1, classId: 1, dueDate: 1 });

feeNewDueSchema.plugin(sessionScopedPlugin);

export default mongoose.model("FeeNewDue", feeNewDueSchema);
