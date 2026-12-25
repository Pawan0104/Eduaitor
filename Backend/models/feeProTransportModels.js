/**
 * Transport Master for the independent Fee Management ("Fee Pro") module.
 * These are fee-oriented route/stop/rate records and do not touch the
 * operational transport fleet (buses, drivers, GPS) models.
 */
import mongoose from "mongoose";

const { Schema } = mongoose;
const schoolId = {
  type: Schema.Types.ObjectId,
  ref: "School",
  required: true,
  index: true,
};

const feeProTransportRouteSchema = new Schema(
  {
    schoolId,
    name: { type: String, required: true, trim: true },
    code: { type: String, required: true, trim: true, uppercase: true },
    description: { type: String, trim: true, default: "" },
    active: { type: Boolean, default: true },
    /** Link to the operational Transport module route, when imported. */
    legacyRouteId: { type: Schema.Types.ObjectId, default: null },
    createdBy: { type: Object, default: null },
    updatedBy: { type: Object, default: null },
  },
  { timestamps: true },
);
feeProTransportRouteSchema.index(
  { schoolId: 1, code: 1 },
  { unique: true },
);
feeProTransportRouteSchema.index({ schoolId: 1, active: 1 });

const feeProTransportStopSchema = new Schema(
  {
    schoolId,
    routeId: {
      type: Schema.Types.ObjectId,
      ref: "FeeProTransportRoute",
      required: true,
      index: true,
    },
    name: { type: String, required: true, trim: true },
    monthlyFeePaise: { type: Number, required: true, min: 0 },
    pickupTime: { type: String, trim: true, default: "" },
    dropTime: { type: String, trim: true, default: "" },
    active: { type: Boolean, default: true },
    /** Link to the operational Transport module stop, when imported. */
    legacyStopId: { type: Schema.Types.ObjectId, default: null },
    createdBy: { type: Object, default: null },
    updatedBy: { type: Object, default: null },
  },
  { timestamps: true },
);
feeProTransportStopSchema.index(
  { schoolId: 1, routeId: 1, name: 1 },
  { unique: true },
);

/** Append-only rate history: existing assignments never read the new rate. */
const feeProTransportRateSchema = new Schema(
  {
    schoolId,
    stopId: {
      type: Schema.Types.ObjectId,
      ref: "FeeProTransportStop",
      required: true,
      index: true,
    },
    routeId: {
      type: Schema.Types.ObjectId,
      ref: "FeeProTransportRoute",
      required: true,
    },
    monthlyFeePaise: { type: Number, required: true, min: 0 },
    effectiveFrom: { type: Date, default: Date.now },
    changedBy: { type: Object, default: null },
    reason: { type: String, trim: true, default: "" },
  },
  { timestamps: true },
);
feeProTransportRateSchema.index({ schoolId: 1, stopId: 1, effectiveFrom: -1 });

const feeProStudentTransportSchema = new Schema(
  {
    schoolId,
    academicYear: { type: String, required: true, trim: true, index: true },
    studentId: {
      type: Schema.Types.ObjectId,
      ref: "Student",
      required: true,
      index: true,
    },
    routeId: {
      type: Schema.Types.ObjectId,
      ref: "FeeProTransportRoute",
      required: true,
    },
    stopId: {
      type: Schema.Types.ObjectId,
      ref: "FeeProTransportStop",
      required: true,
    },
    routeName: { type: String, trim: true, default: "" },
    stopName: { type: String, trim: true, default: "" },
    /** Frozen rate: later stop-price edits never alter this assignment. */
    monthlyFeePaise: { type: Number, required: true, min: 0 },
    transportType: {
      type: String,
      enum: ["both", "pickup", "drop"],
      default: "both",
    },
    effectiveFrom: { type: Date, required: true },
    effectiveTo: { type: Date, default: null },
    status: {
      type: String,
      enum: ["active", "ended"],
      default: "active",
    },
    feeAssignmentId: {
      type: Schema.Types.ObjectId,
      ref: "FeeProAssignment",
      default: null,
    },
    generatedPaise: { type: Number, default: 0, min: 0 },
    endReason: { type: String, trim: true, default: "" },
    createdBy: { type: Object, default: null },
    endedBy: { type: Object, default: null },
  },
  { timestamps: true },
);
feeProStudentTransportSchema.index(
  { schoolId: 1, academicYear: 1, studentId: 1 },
  { unique: true, partialFilterExpression: { status: "active" } },
);

const feeProTransportBusSchema = new Schema(
  {
    schoolId,
    routeId: {
      type: Schema.Types.ObjectId,
      ref: "FeeProTransportRoute",
      required: true,
      index: true,
    },
    busNumber: { type: String, required: true, trim: true, uppercase: true },
    capacity: { type: Number, default: 0, min: 0 },
    driverName: { type: String, trim: true, default: "" },
    driverMobile: { type: String, trim: true, default: "" },
    active: { type: Boolean, default: true },
    /** Link to the operational Transport module bus, when imported. */
    legacyBusId: { type: Schema.Types.ObjectId, default: null },
    createdBy: { type: Object, default: null },
    updatedBy: { type: Object, default: null },
  },
  { timestamps: true },
);
feeProTransportBusSchema.index({ schoolId: 1, busNumber: 1 }, { unique: true });

export const FeeProTransportRoute =
  mongoose.models.FeeProTransportRoute ||
  mongoose.model("FeeProTransportRoute", feeProTransportRouteSchema);
export const FeeProTransportBus =
  mongoose.models.FeeProTransportBus ||
  mongoose.model("FeeProTransportBus", feeProTransportBusSchema);
export const FeeProTransportStop =
  mongoose.models.FeeProTransportStop ||
  mongoose.model("FeeProTransportStop", feeProTransportStopSchema);
export const FeeProTransportRate =
  mongoose.models.FeeProTransportRate ||
  mongoose.model("FeeProTransportRate", feeProTransportRateSchema);
export const FeeProStudentTransport =
  mongoose.models.FeeProStudentTransport ||
  mongoose.model("FeeProStudentTransport", feeProStudentTransportSchema);
