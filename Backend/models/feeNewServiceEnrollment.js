import mongoose from "mongoose";
import sessionScopedPlugin from "../utils/sessionPlugin.js";

/**
 * Transport / hostel enrollment. Due generation checks this record by
 * `type` + overlapping dates only — never by fee-head name.
 */
const feeNewServiceEnrollmentSchema = new mongoose.Schema(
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
    type: {
      type: String,
      enum: ["transport", "hostel"],
      required: true,
    },
    route: { type: String, trim: true, default: "" },
    bus: { type: String, trim: true, default: "" },
    pickupPoint: { type: String, trim: true, default: "" },
    hostel: { type: String, trim: true, default: "" },
    roomType: { type: String, trim: true, default: "" },
    messPlan: { type: String, trim: true, default: "" },
    startDate: { type: Date, required: true },
    endDate: { type: Date, default: null },
    active: { type: Boolean, default: true },
    referenceNo: { type: String, trim: true, default: "" },
  },
  { timestamps: true },
);

feeNewServiceEnrollmentSchema.index({
  schoolId: 1,
  studentId: 1,
  type: 1,
  active: 1,
});
feeNewServiceEnrollmentSchema.index({
  schoolId: 1,
  type: 1,
  active: 1,
  startDate: 1,
  endDate: 1,
});

feeNewServiceEnrollmentSchema.plugin(sessionScopedPlugin);

export default mongoose.model(
  "FeeNewServiceEnrollment",
  feeNewServiceEnrollmentSchema,
);
