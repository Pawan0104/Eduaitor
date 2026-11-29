import mongoose from "mongoose";
import sessionScopedPlugin from "../utils/sessionPlugin.js";

const feeNewPlanLineSchema = new mongoose.Schema(
  {
    headId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "FeeNewHead",
      default: null,
    },
    label: { type: String, required: true, trim: true },
    installmentNo: { type: Number, default: null, min: 1 },
    dueDate: { type: Date, required: true },
    /** null means "derive from the assignment net total". */
    amountPaise: { type: Number, default: null, min: 0 },
    serviceStart: { type: Date, default: null },
    serviceEnd: { type: Date, default: null },
    prorate: { type: Boolean, default: false },
  },
  { _id: true },
);

/**
 * `overall`: every line's amount is split across all applicable heads.
 * `head-wise`: each line targets one head (headId is required).
 */
const feeNewInstallmentPlanSchema = new mongoose.Schema(
  {
    schoolId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "School",
      required: true,
    },
    academicYear: { type: String, default: "" },
    name: { type: String, required: true, trim: true },
    description: { type: String, trim: true, default: "" },
    mode: {
      type: String,
      enum: ["overall", "head-wise"],
      required: true,
    },
    lines: { type: [feeNewPlanLineSchema], default: [] },
    active: { type: Boolean, default: true },
  },
  { timestamps: true },
);

feeNewInstallmentPlanSchema.index(
  { schoolId: 1, academicYear: 1, name: 1 },
  { unique: true },
);
feeNewInstallmentPlanSchema.index({ schoolId: 1, academicYear: 1, active: 1 });

feeNewInstallmentPlanSchema.plugin(sessionScopedPlugin);

export default mongoose.model("FeeNewInstallmentPlan", feeNewInstallmentPlanSchema);
