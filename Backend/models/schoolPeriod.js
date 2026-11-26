import mongoose from "mongoose";
import sessionScopedPlugin from "../utils/sessionPlugin.js";

/** Master bell slot. Belongs to one shift and is inherited by class periods. */
const schoolPeriodSchema = new mongoose.Schema(
  {
    schoolId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "School",
      required: true,
    },
    academicYear: { type: String, default: "", index: true },
    shiftId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "TimetableShift",
      required: true,
    },
    startTime: { type: String, required: true },
    endTime: { type: String, required: true },
    half: {
      type: String,
      enum: ["First Half", "Second Half"],
      default: "First Half",
    },
    order: { type: Number, default: 0 },
  },
  { timestamps: true },
);

schoolPeriodSchema.index(
  { schoolId: 1, shiftId: 1, academicYear: 1, order: 1 },
  { name: "school_period_order" },
);

schoolPeriodSchema.plugin(sessionScopedPlugin);

export default mongoose.model("SchoolPeriod", schoolPeriodSchema);
