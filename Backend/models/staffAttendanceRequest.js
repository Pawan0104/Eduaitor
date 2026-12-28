import mongoose from "mongoose";

const staffAttendanceRequestSchema = new mongoose.Schema(
  {
    schoolId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      index: true,
    },
    staffId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      index: true,
    },
    personType: {
      type: String,
      enum: ["teacher", "staff"],
      default: "teacher",
    },
    date: {
      type: Date,
      required: true,
    },
    status: {
      type: String,
      enum: ["Present", "Absent", "Leave", "Half Day"],
      default: "Present",
    },
    note: { type: String, default: "" },
    requestStatus: {
      type: String,
      enum: ["pending", "approved", "rejected"],
      default: "pending",
      index: true,
    },
    locationMode: { type: String, default: null },
    latitude: { type: Number, default: null },
    longitude: { type: Number, default: null },
    accuracyM: { type: Number, default: null },
    distanceFromSchoolM: { type: Number, default: null },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, default: null },
    reviewedAt: { type: Date, default: null },
    reviewNote: { type: String, default: "" },
  },
  { timestamps: true },
);

staffAttendanceRequestSchema.index(
  { schoolId: 1, staffId: 1, date: 1 },
  { unique: true },
);

export default mongoose.model(
  "StaffAttendanceRequest",
  staffAttendanceRequestSchema,
);
