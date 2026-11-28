import mongoose from "mongoose";
import sessionScopedPlugin from "../utils/sessionPlugin.js";

const feeNewConcessionAllocationSchema = new mongoose.Schema(
  {
    dueId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "FeeNewDue",
      required: true,
    },
    amountPaise: { type: Number, required: true, min: 1 },
  },
  { _id: false },
);

const feeNewConcessionActorSchema = new mongoose.Schema(
  {
    id: { type: String, default: "" },
    role: { type: String, default: "" },
    email: { type: String, default: "" },
    name: { type: String, default: "" },
  },
  { _id: false },
);

/**
 * One-off, student-specific discount granted by an accountant/account staff.
 * `amountPaise` is the requested discount and `appliedPaise` is the amount
 * actually consumed against this student's dues at creation/update time.
 * Cancelling a concession reverses its allocations back onto the dues.
 */
const feeNewConcessionSchema = new mongoose.Schema(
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
    classId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Class",
      default: null,
    },
    headId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "FeeNewHead",
      default: null,
    },
    amountPaise: { type: Number, required: true, min: 1 },
    appliedPaise: { type: Number, default: 0, min: 0 },
    reason: { type: String, required: true, trim: true },
    status: {
      type: String,
      enum: ["active", "cancelled"],
      default: "active",
    },
    allocations: { type: [feeNewConcessionAllocationSchema], default: [] },
    createdBy: { type: feeNewConcessionActorSchema, default: null },
    cancellationReason: { type: String, trim: true, default: "" },
    cancelledBy: { type: feeNewConcessionActorSchema, default: null },
    cancelledAt: { type: Date, default: null },
  },
  { timestamps: true },
);

feeNewConcessionSchema.index({ schoolId: 1, academicYear: 1, createdAt: -1 });
feeNewConcessionSchema.index({
  schoolId: 1,
  studentId: 1,
  status: 1,
  createdAt: -1,
});
feeNewConcessionSchema.index({ schoolId: 1, status: 1, classId: 1 });

feeNewConcessionSchema.plugin(sessionScopedPlugin);

export default mongoose.model("FeeNewConcession", feeNewConcessionSchema);
