import mongoose from "mongoose";
import sessionScopedPlugin from "../utils/sessionPlugin.js";

/**
 * Gateway-intent record. No secrets (order tokens/signatures) are stored here;
 * only opaque references for reconciliation.
 */
const feeNewPaymentIntentSchema = new mongoose.Schema(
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
    purpose: { type: String, trim: true, default: "fee-collection" },
    provider: { type: String, trim: true, default: "manual" },
    referenceNo: { type: String, trim: true, default: "" },
    idempotencyKey: { type: String, trim: true, default: undefined },
    status: {
      type: String,
      enum: ["created", "settled", "failed", "expired"],
      default: "created",
    },
    expiresAt: { type: Date, default: null },
    paymentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "FeeNewPayment",
      default: null,
    },
    notes: { type: String, trim: true, default: "" },
  },
  { timestamps: true },
);

feeNewPaymentIntentSchema.index(
  { schoolId: 1, idempotencyKey: 1 },
  {
    unique: true,
    partialFilterExpression: { idempotencyKey: { $type: "string" } },
  },
);
feeNewPaymentIntentSchema.index({ schoolId: 1, status: 1, expiresAt: 1 });

feeNewPaymentIntentSchema.plugin(sessionScopedPlugin);

export default mongoose.model("FeeNewPaymentIntent", feeNewPaymentIntentSchema);
