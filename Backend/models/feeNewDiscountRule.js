import mongoose from "mongoose";
import sessionScopedPlugin from "../utils/sessionPlugin.js";

/** Flat discounts use valuePaise; percentage discounts use basis points. */
const feeNewDiscountRuleSchema = new mongoose.Schema(
  {
    schoolId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "School",
      required: true,
    },
    academicYear: { type: String, default: "" },
    name: { type: String, required: true, trim: true },
    description: { type: String, trim: true, default: "" },
    type: {
      type: String,
      enum: ["flat", "percent"],
      required: true,
    },
    valuePaise: { type: Number, default: null, min: 0 },
    /** 10000 = 100%, stored as an integer to avoid floating point drift. */
    rateBasisPoints: { type: Number, default: null, min: 0, max: 10000 },
    appliesToHeadIds: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: "FeeNewHead" }],
      default: [],
    },
    categoryId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "FeeNewCategory",
      default: null,
    },
    requiresApproval: { type: Boolean, default: false },
    studentCategory: { type: String, trim: true, default: "" },
    fromDate: { type: Date, default: null },
    toDate: { type: Date, default: null },
    active: { type: Boolean, default: true },
  },
  { timestamps: true },
);

feeNewDiscountRuleSchema.index(
  { schoolId: 1, academicYear: 1, name: 1 },
  { unique: true },
);
feeNewDiscountRuleSchema.index({ schoolId: 1, active: 1, fromDate: 1, toDate: 1 });

feeNewDiscountRuleSchema.plugin(sessionScopedPlugin);

export default mongoose.model("FeeNewDiscountRule", feeNewDiscountRuleSchema);
