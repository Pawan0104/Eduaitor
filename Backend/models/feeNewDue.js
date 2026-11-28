import mongoose from "mongoose";
import sessionScopedPlugin from "../utils/sessionPlugin.js";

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
    label: { type: String, required: true, trim: true },
    originalPaise: { type: Number, required: true, min: 0 },
    /** Snapshot discount from the assignment. */
    discountPaise: { type: Number, default: 0, min: 0 },
    netPaise: { type: Number, required: true, min: 0 },
    /** One-off student concessions applied after dues were generated. */
    concessionPaise: { type: Number, default: 0, min: 0 },
    dueDate: { type: Date, required: true },
    paidPaise: { type: Number, default: 0, min: 0 },
    refundedPaise: { type: Number, default: 0, min: 0 },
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
