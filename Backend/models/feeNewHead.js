import mongoose from "mongoose";

/**
 * Fee head master. `serviceType` is the ONLY signal used for service-linked
 * dues (transport / hostel); no fee-head name heuristics are used anywhere.
 */
const feeNewHeadSchema = new mongoose.Schema(
  {
    schoolId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "School",
      required: true,
    },
    name: { type: String, required: true, trim: true },
    code: { type: String, trim: true, default: undefined },
    description: { type: String, trim: true, default: "" },
    categoryId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "FeeNewCategory",
      default: null,
    },
    serviceType: {
      type: String,
      enum: ["none", "transport", "hostel"],
      default: "none",
    },
    /**
     * "One Time" heads (for example a registration fee) are collected once,
     * in the first installment only. `serviceType` stays the only signal for
     * service-linked dues; this field only controls installment placement.
     */
    collectionType: {
      type: String,
      enum: ["Recurring", "One Time"],
      default: "Recurring",
    },
    /** New / Old student batch this head is applicable to. */
    appliesTo: {
      type: String,
      enum: ["All", "New", "Old"],
      default: "All",
    },
    isRefundable: { type: Boolean, default: false },
    active: { type: Boolean, default: true },
  },
  { timestamps: true },
);

feeNewHeadSchema.index({ schoolId: 1, name: 1 }, { unique: true });
feeNewHeadSchema.index(
  { schoolId: 1, code: 1 },
  {
    unique: true,
    partialFilterExpression: { code: { $type: "string" } },
  },
);
feeNewHeadSchema.index({ schoolId: 1, serviceType: 1, active: 1 });

export default mongoose.model("FeeNewHead", feeNewHeadSchema);
