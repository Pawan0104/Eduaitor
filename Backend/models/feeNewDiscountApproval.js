import mongoose from "mongoose";
import sessionScopedPlugin from "../utils/sessionPlugin.js";

const feeNewDiscountActorSchema = new mongoose.Schema(
  {
    id: { type: String, default: "" },
    staffId: { type: String, default: "" },
    role: { type: String, default: "" },
    name: { type: String, default: "" },
    email: { type: String, default: "" },
  },
  { _id: false },
);

/**
 * Approval trail for a custom/one-off discount applied during fee collection.
 * A request must be approved and then verified before it can be attached to a
 * receipt. The final snapshot is copied onto FeeNewPayment so receipts remain
 * auditable even if employee records change later.
 */
const feeNewDiscountApprovalSchema = new mongoose.Schema(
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
    amountPaise: { type: Number, required: true, min: 1 },
    source: {
      type: String,
      enum: ["custom", "rule"],
      default: "custom",
    },
    ruleId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "FeeNewDiscountRule",
      default: null,
    },
    label: { type: String, trim: true, default: "" },
    reason: { type: String, required: true, trim: true },
    idempotencyKey: { type: String, required: true, trim: true },
    approverId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Staff",
      required: true,
    },
    approverSnapshot: { type: feeNewDiscountActorSchema, default: null },
    verifierId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Staff",
      required: true,
    },
    verifierSnapshot: { type: feeNewDiscountActorSchema, default: null },
    requestedBy: { type: feeNewDiscountActorSchema, default: null },
    approvedBy: { type: feeNewDiscountActorSchema, default: null },
    approvedAt: { type: Date, default: null },
    verifiedBy: { type: feeNewDiscountActorSchema, default: null },
    verifiedAt: { type: Date, default: null },
    status: {
      type: String,
      enum: ["pending_approval", "pending_verification", "verified", "applied", "rejected"],
      default: "pending_approval",
    },
    paymentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "FeeNewPayment",
      default: null,
    },
    paymentReceiptNo: { type: String, trim: true, default: "" },
    rejectionReason: { type: String, trim: true, default: "" },
  },
  { timestamps: true },
);

feeNewDiscountApprovalSchema.index(
  { schoolId: 1, idempotencyKey: 1 },
  { unique: true },
);
feeNewDiscountApprovalSchema.index({ schoolId: 1, studentId: 1, createdAt: -1 });
feeNewDiscountApprovalSchema.index({ schoolId: 1, status: 1, createdAt: -1 });

feeNewDiscountApprovalSchema.plugin(sessionScopedPlugin);

export default mongoose.model(
  "FeeNewDiscountApproval",
  feeNewDiscountApprovalSchema,
);
