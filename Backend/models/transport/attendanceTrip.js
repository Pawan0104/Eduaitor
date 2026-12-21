import mongoose from "mongoose";
import sessionScopedPlugin from "../../utils/sessionPlugin.js";

const tripRiderSchema = new mongoose.Schema(
  {
    studentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Student",
      required: true,
    },
    name: { type: String, default: "" },
    className: { type: String, default: "" },
    admissionNumber: { type: String, default: "" },
    status: {
      type: String,
      enum: ["Pending", "Present", "Absent"],
      default: "Pending",
    },
  },
  { _id: false },
);

const tripActorSchema = new mongoose.Schema(
  {
    id: { type: mongoose.Schema.Types.ObjectId, default: null },
    name: { type: String, default: "" },
    role: { type: String, default: "" },
  },
  { _id: false },
);

/** Server-side transport attendance trip (morning pickup / evening drop). */
const transportAttendanceTripSchema = new mongoose.Schema(
  {
    schoolId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "School",
      required: true,
    },
    academicYear: { type: String, default: "" },
    /** YYYY-MM-DD in the school's local day. */
    date: { type: String, required: true, index: true },
    type: {
      type: String,
      enum: ["Morning Pickup", "Evening Drop"],
      required: true,
    },
    routeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "TransportRoute",
      default: null,
    },
    routeName: { type: String, default: "" },
    busId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Bus",
      default: null,
    },
    busName: { type: String, default: "" },
    riders: { type: [tripRiderSchema], default: [] },
    locked: { type: Boolean, default: false },
    startedAt: { type: Date, default: Date.now },
    startedBy: { type: tripActorSchema, default: () => ({}) },
    endedAt: { type: Date, default: null },
    endedBy: { type: tripActorSchema, default: () => ({}) },
  },
  { timestamps: true },
);

transportAttendanceTripSchema.index({ schoolId: 1, date: 1, type: 1 });
transportAttendanceTripSchema.plugin(sessionScopedPlugin);

export default mongoose.model(
  "TransportAttendanceTrip",
  transportAttendanceTripSchema,
);
