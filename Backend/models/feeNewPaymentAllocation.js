import mongoose from "mongoose";
import sessionScopedPlugin from "../utils/sessionPlugin.js";

/** One payment → one due allocation. Refunds reduce `netPaise`. */
const feeNewPaymentAllocationSchema = new mongoose.Schema(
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
    dueId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "FeeNewDue",
      required: true,
    },
    headId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "FeeNewHead",
      default: null,
    },
    amountPaise: { type: Number, required: true, min: 1 },
    /** Split of the net allocation between the base fee and assessed late fee. */
    basePaise: { type: Number, default: 0, min: 0 },
    lateFeePaise: { type: Number, default: 0, min: 0 },
    refundedPaise: { type: Number, default: 0, min: 0 },
    lateFeeRefundedPaise: { type: Number, default: 0, min: 0 },
    netPaise: { type: Number, required: true, min: 0 },
    status: {
      type: String,
      enum: ["active", "partially_refunded", "refunded", "reversed"],
      default: "active",
    },
  },
  { timestamps: true },
);

feeNewPaymentAllocationSchema.index(
  { schoolId: 1, paymentId: 1, dueId: 1 },
  { unique: true },
);
feeNewPaymentAllocationSchema.index({ schoolId: 1, dueId: 1 });
feeNewPaymentAllocationSchema.index({ schoolId: 1, studentId: 1 });

feeNewPaymentAllocationSchema.plugin(sessionScopedPlugin);

export default mongoose.model(
  "FeeNewPaymentAllocation",
  feeNewPaymentAllocationSchema,
);
