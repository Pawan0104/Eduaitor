import mongoose from "mongoose";
import sessionScopedPlugin from "../utils/sessionPlugin.js";

const feeNewRefundAllocationSchema = new mongoose.Schema(
  {
    allocationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "FeeNewPaymentAllocation",
      required: true,
    },
    amountPaise: { type: Number, required: true, min: 1 },
  },
  { _id: false },
);

const feeNewRefundSchema = new mongoose.Schema(
  {
    schoolId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "School",
      required: true,
    },
    academicYear: { type: String, default: "" },
    paymentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "FeeNewPayment",
      required: true,
    },
    studentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Student",
      required: true,
    },
    type: {
      type: String,
      enum: ["refund", "reversal"],
      required: true,
    },
    amountPaise: { type: Number, required: true, min: 1 },
    allocations: { type: [feeNewRefundAllocationSchema], default: [] },
    reason: { type: String, required: true, trim: true },
    idempotencyKey: { type: String, required: true, trim: true },
    approverId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Staff",
      required: true,
    },
    approverName: { type: String, trim: true, default: "" },
    requestedBy: { type: Object, default: null },
    approvedBy: { type: String, trim: true, default: "" },
    approvedByActor: { type: Object, default: null },
    approvedAt: { type: Date, default: null },
    rejectionReason: { type: String, trim: true, default: "" },
    status: {
      type: String,
      enum: ["pending", "processed", "rejected", "failed"],
      default: "pending",
    },
  },
  { timestamps: true },
);

feeNewRefundSchema.index({ schoolId: 1, idempotencyKey: 1 }, { unique: true });
feeNewRefundSchema.index(
  { schoolId: 1, paymentId: 1, type: 1 },
  {
    unique: true,
    partialFilterExpression: { type: "reversal" },
  },
);
feeNewRefundSchema.index({ schoolId: 1, createdAt: -1 });

feeNewRefundSchema.plugin(sessionScopedPlugin);

export default mongoose.model("FeeNewRefund", feeNewRefundSchema);
