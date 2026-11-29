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

const feeNewSnapshotLineSchema = new mongoose.Schema(
  {
    headId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "FeeNewHead",
      required: true,
    },
    headName: { type: String, required: true, trim: true },
    serviceType: {
      type: String,
      enum: ["none", "transport", "hostel"],
      default: "none",
    },
    /** Frozen one-time/recurring choice used by installment due generation. */
    collectionType: {
      type: String,
      enum: ["Recurring", "One Time"],
      default: "Recurring",
    },
    appliesTo: {
      type: String,
      enum: ["All", "New", "Old"],
      default: "All",
    },
    originalPaise: { type: Number, required: true, min: 0 },
    frequency: { type: String, default: null },
    installmentAmountPaise: { type: Number, default: 0, min: 0 },
    /** Day-of-month from the frozen structure line. */
    dueDay: { type: Number, min: 1, max: 31, default: null },
    dueDate: { type: Date, default: null },
    lateFee: { type: feeNewLateFeeSchema, default: () => ({}) },
    discountPaise: { type: Number, default: 0, min: 0 },
    /** Signed: negative concessions, positive one-off charges. */
    adjustmentPaise: { type: Number, default: 0 },
    netPaise: { type: Number, required: true, min: 0 },
  },
  { _id: true },
);

const feeNewDiscountEntrySchema = new mongoose.Schema(
  {
    headId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "FeeNewHead",
      default: null,
    },
    ruleId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "FeeNewDiscountRule",
      default: null,
    },
    amountPaise: { type: Number, required: true, min: 0 },
    reason: { type: String, trim: true, default: "" },
  },
  { _id: true },
);

const feeNewAdjustmentSchema = new mongoose.Schema(
  {
    headId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "FeeNewHead",
      default: null,
    },
    label: { type: String, required: true, trim: true },
    /** Signed paise; a reason is mandatory. */
    amountPaise: { type: Number, required: true },
    reason: { type: String, required: true, trim: true },
  },
  { _id: true },
);

const feeNewApprovalSchema = new mongoose.Schema(
  {
    status: {
      type: String,
      enum: ["draft", "pending", "approved", "rejected"],
      default: "draft",
    },
    approvedBy: { type: Object, default: null },
    approvedAt: { type: Date, default: null },
    rejectedReason: { type: String, trim: true, default: "" },
  },
  { _id: false },
);

const feeNewAssignmentSchema = new mongoose.Schema(
  {
    schoolId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "School",
      required: true,
    },
    academicYear: { type: String, default: "" },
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
    structureVersionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "FeeNewStructureVersion",
      required: true,
    },
    planId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "FeeNewInstallmentPlan",
      default: null,
    },
    /** null/empty means "all heads in the snapshot". */
    optionalHeadIds: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: "FeeNewHead" }],
      default: [],
    },
    startDate: { type: Date, default: null },
    discounts: { type: [feeNewDiscountEntrySchema], default: [] },
    customAdjustments: { type: [feeNewAdjustmentSchema], default: [] },
    snapshot: {
      structureVersionId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "FeeNewStructureVersion",
        required: true,
      },
      version: { type: Number, default: 0 },
      lines: { type: [feeNewSnapshotLineSchema], default: [] },
    },
    originalPaise: { type: Number, required: true, min: 0 },
    discountPaise: { type: Number, default: 0, min: 0 },
    adjustmentPaise: { type: Number, default: 0 },
    netPaise: { type: Number, required: true, min: 0 },
    approval: { type: feeNewApprovalSchema, default: () => ({}) },
    /** Set when POST /assignments clones an existing approved assignment. */
    basedOnAssignmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "FeeNewAssignment",
      default: null,
    },
  },
  { timestamps: true },
);

feeNewAssignmentSchema.index({
  schoolId: 1,
  academicYear: 1,
  studentId: 1,
  createdAt: -1,
});
feeNewAssignmentSchema.index({ schoolId: 1, classId: 1, "approval.status": 1 });
feeNewAssignmentSchema.index({ schoolId: 1, basedOnAssignmentId: 1 });

feeNewAssignmentSchema.plugin(sessionScopedPlugin);

export default mongoose.model("FeeNewAssignment", feeNewAssignmentSchema);
