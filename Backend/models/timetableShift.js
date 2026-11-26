import mongoose from "mongoose";
import sessionScopedPlugin from "../utils/sessionPlugin.js";

/**
 * School shift that groups school periods (for example "Summer" or "Evening").
 * Shifts are session-scoped so a school can keep a different bell schedule for
 * every academic session.
 */
const timetableShiftSchema = new mongoose.Schema(
  {
    schoolId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "School",
      required: true,
    },
    academicYear: { type: String, default: "", index: true },
    name: { type: String, required: true, trim: true },
    startTime: { type: String, default: "" },
    endTime: { type: String, default: "" },
    notes: { type: String, default: "" },
    showTimings: { type: Boolean, default: true },
  },
  { timestamps: true },
);

timetableShiftSchema.index(
  { schoolId: 1, name: 1, academicYear: 1 },
  { unique: true, name: "one_shift_name_per_school_session" },
);

timetableShiftSchema.plugin(sessionScopedPlugin);

export default mongoose.model("TimetableShift", timetableShiftSchema);
