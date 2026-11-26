import mongoose from "mongoose";

/**
 * Non-destructive academic-session enrollment.
 *
 * Promotion creates a fresh row in the target session while the original
 * student record remains in the source session, so historical class lists,
 * marksheets and fee receipts are never overwritten.
 */
const sessionEnrollmentSchema = new mongoose.Schema(
  {
    schoolId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "School",
      required: true,
    },
    studentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Student",
      required: true,
    },
    /** Session the student was promoted from. */
    sourceSessionId: {
      type: String,
      required: true,
      trim: true,
    },
    /** Session this enrollment belongs to. */
    academicYear: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    studentName: { type: String, default: "" },
    admissionNo: { type: String, default: "" },
    className: { type: String, default: "" },
    sectionName: { type: String, default: "" },
    stream: { type: String, default: "" },
    action: {
      type: String,
      enum: ["Promote", "Detain", "Graduate", "TC Issued"],
      required: true,
    },
    targetClassName: { type: String, default: "" },
    targetSection: { type: String, default: "" },
    targetStream: { type: String, default: "" },
    isEnrolled: {
      type: Boolean,
      default: true,
    },
    openingDue: {
      type: Number,
      default: 0,
      min: 0,
    },
    carryForwardDues: {
      type: Boolean,
      default: true,
    },
    carryForwardFacilities: {
      type: Boolean,
      default: true,
    },
    carriedTransportId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "TransportRoute",
      default: null,
    },
    carriedHouseId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "House",
      default: null,
    },
    promotedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
  },
  { timestamps: true },
);

sessionEnrollmentSchema.index(
  { schoolId: 1, academicYear: 1, studentId: 1 },
  { unique: true },
);

export default mongoose.models.SessionEnrollment ||
  mongoose.model("SessionEnrollment", sessionEnrollmentSchema);
