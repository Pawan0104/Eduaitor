import mongoose from "mongoose";
import sessionScopedPlugin from "../utils/sessionPlugin.js";

const classPeriodEntrySchema = new mongoose.Schema(
  {
    schoolPeriodId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "SchoolPeriod",
      default: null,
    },
    startTime: { type: String, required: true },
    endTime: { type: String, required: true },
    half: {
      type: String,
      enum: ["First Half", "Second Half"],
      default: "First Half",
    },
    order: { type: Number, required: true },
  },
  { _id: false },
);

/**
 * The effective period list for one class/section and shift. It starts as a
 * copy of the shift's school periods and can be customised per class.
 */
const classPeriodSchema = new mongoose.Schema(
  {
    schoolId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "School",
      required: true,
    },
    academicYear: { type: String, default: "", index: true },
    classId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Class",
      required: true,
    },
    detailId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
    },
    shiftId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "TimetableShift",
      required: true,
    },
    periods: { type: [classPeriodEntrySchema], default: [] },
  },
  { timestamps: true },
);

classPeriodSchema.index(
  { schoolId: 1, classId: 1, detailId: 1, shiftId: 1, academicYear: 1 },
  { unique: true, name: "one_class_period_set_per_shift_session" },
);

classPeriodSchema.plugin(sessionScopedPlugin);

export default mongoose.model("ClassPeriod", classPeriodSchema);
