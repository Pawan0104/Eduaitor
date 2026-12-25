import mongoose from "mongoose";
import sessionScopedPlugin from "../utils/sessionPlugin.js";

/**
 * School-wise late fee policy for Fee Management (New).
 * One policy per school + academic session; the academic year is explicit.
 */
const feeNewLateFeePolicySchema = new mongoose.Schema(
  {
    schoolId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "School",
      required: true,
    },
    academicYear: { type: String, required: true, trim: true },
    enabled: { type: Boolean, default: false },
    effectiveFrom: { type: Date, default: Date.now },
    headIds: [
      { type: mongoose.Schema.Types.ObjectId, ref: "FeeNewHead" },
    ],
    graceDays: { type: Number, min: 0, max: 365, default: 0 },
    method: {
      type: String,
      enum: ["FIXED_ONCE", "PER_DAY", "PERCENTAGE"],
      default: "FIXED_ONCE",
    },
    fixedPaise: { type: Number, min: 0, default: 0 },
    perDayPaise: { type: Number, min: 0, default: 0 },
    /** Percentage in basis points (100 = 1%, 10000 = 100%). */
    percentageBasisPoints: { type: Number, min: 0, max: 10000, default: 0 },
    maxPaise: { type: Number, min: 0, default: 0 },
    minPaise: { type: Number, min: 0, default: 0 },
    repeatFrequency: {
      type: String,
      enum: ["none", "daily", "weekly", "monthly"],
      default: "none",
    },
    partialEligible: { type: Boolean, default: true },
    transportEligible: { type: Boolean, default: false },
    hostelEligible: { type: Boolean, default: false },
    otherEligible: { type: Boolean, default: true },
    updatedBy: { type: Object, default: null },
  },
  { timestamps: true },
);

feeNewLateFeePolicySchema.index(
  { schoolId: 1, academicYear: 1 },
  { unique: true },
);
feeNewLateFeePolicySchema.plugin(sessionScopedPlugin);

export default mongoose.model(
  "FeeNewLateFeePolicy",
  feeNewLateFeePolicySchema,
);
