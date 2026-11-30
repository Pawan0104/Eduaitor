import mongoose from "mongoose";
import sessionScopedPlugin from "../utils/sessionPlugin.js";

const feeNewCancellationSchema = new mongoose.Schema(
  {
    reason: { type: String, trim: true, default: "" },
    cancelledBy: { type: Object, default: null },
    cancelledAt: { type: Date, default: null },
  },
  { _id: false },
);

const feeNewDiscountApprovalSnapshotSchema = new mongoose.Schema(
  {
    approvalId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "FeeNewDiscountApproval",
      default: null,
    },
    source: { type: String, default: "" },
    reason: { type: String, trim: true, default: "" },
    requester: { type: Object, default: null },
    approver: { type: Object, default: null },
    verifier: { type: Object, default: null },
    approvedAt: { type: Date, default: null },
    verifiedAt: { type: Date, default: null },
    status: { type: String, default: "not_required" },
  },
  { _id: false },
);

/** Settled fee collections only. Refunds live in FeeNewRefund. */
const feeNewPaymentSchema = new mongoose.Schema(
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
    receiptNo: { type: String, required: true, trim: true },
    /** Gross selected dues before any discount granted at collection time. */
    grossPaise: { type: Number, default: 0, min: 0 },
    discountPaise: { type: Number, default: 0, min: 0 },
    discountRuleId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "FeeNewDiscountRule",
      default: null,
    },
    discountLabel: { type: String, trim: true, default: "" },
    discountApprovalId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "FeeNewDiscountApproval",
      default: null,
    },
    discountApproval: {
      type: feeNewDiscountApprovalSnapshotSchema,
      default: () => ({}),
    },
    /** Gross split between base dues and assessed late fee. */
    basePaise: { type: Number, default: 0, min: 0 },
    lateFeePaise: { type: Number, default: 0, min: 0 },
    /** Net cash actually collected; allocations always sum to this value. */
    amountPaise: { type: Number, required: true, min: 1 },
    allocatedPaise: { type: Number, required: true, min: 0 },
    refundedPaise: { type: Number, default: 0, min: 0 },
    paymentMode: {
      type: String,
      enum: [
        "Cash",
        "UPI",
        "Cash+UPI",
        "Cheque",
        "Bank Transfer",
        "Online",
        "NetBanking",
        "DD",
        "Other",
      ],
      required: true,
    },
    paymentDate: { type: Date, required: true },
    referenceNo: { type: String, trim: true, default: "" },
    utr: { type: String, trim: true, default: "" },
    /** Multiple UPI transactions can be recorded against one collection. */
    utrs: { type: [String], default: [] },
    gatewayReference: { type: String, trim: true, default: undefined },
    idempotencyKey: { type: String, required: true, trim: true },
    remarks: { type: String, trim: true, default: "" },
    status: {
      type: String,
      enum: ["settled", "cancelled"],
      default: "settled",
    },
    cancellation: { type: feeNewCancellationSchema, default: null },
  },
  { timestamps: true },
);

feeNewPaymentSchema.index({ schoolId: 1, receiptNo: 1 }, { unique: true });
feeNewPaymentSchema.index({ schoolId: 1, idempotencyKey: 1 }, { unique: true });
feeNewPaymentSchema.index(
  { schoolId: 1, gatewayReference: 1 },
  {
    unique: true,
    partialFilterExpression: { gatewayReference: { $type: "string" } },
  },
);
feeNewPaymentSchema.index({ schoolId: 1, studentId: 1, paymentDate: -1 });
feeNewPaymentSchema.index({ schoolId: 1, status: 1, paymentDate: -1 });

feeNewPaymentSchema.plugin(sessionScopedPlugin);

export default mongoose.model("FeeNewPayment", feeNewPaymentSchema);
