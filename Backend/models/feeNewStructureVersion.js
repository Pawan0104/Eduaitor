import mongoose from "mongoose";
import sessionScopedPlugin from "../utils/sessionPlugin.js";
import { badRequest } from "../utils/feeNewUtils.js";

const FEE_FREQUENCIES = [
  "annually",
  "half-yearly",
  "quarterly",
  "monthly",
];
const LATE_FEE_FREQUENCIES = ["daily", "weekly", "monthly"];

const feeNewLateFeeSchema = new mongoose.Schema(
  {
    enabled: { type: Boolean, default: false },
    amountPaise: { type: Number, default: 0, min: 0 },
    frequency: {
      type: String,
      enum: LATE_FEE_FREQUENCIES,
      default: "monthly",
    },
  },
  { _id: false },
);

const feeNewStructureLineSchema = new mongoose.Schema(
  {
    headId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "FeeNewHead",
      required: true,
    },
    headName: { type: String, required: true, trim: true },
    serviceType: {
      type: String,
      enum: ["none", "transport", "hostel"],
      default: "none",
    },
    /** Frozen from the fee head so later head edits cannot change old dues. */
    collectionType: {
      type: String,
      enum: ["Recurring", "One Time"],
      default: "Recurring",
    },
    /** Total charge for the session; installmentAmountPaise is derived from it. */
    amountPaise: { type: Number, required: true, min: 0 },
    /** Null for One Time heads; one of FEE_FREQUENCIES for recurring heads. */
    frequency: {
      type: String,
      enum: [...FEE_FREQUENCIES, null],
      default: null,
    },
    /** Paise-safe first installment amount: total split by frequency count. */
    installmentAmountPaise: { type: Number, default: 0, min: 0 },
    /** Day-of-month chosen by the user; first due date is derived from it. */
    dueDay: { type: Number, min: 1, max: 31, default: null },
    /** First installment due date; later dues are derived from frequency. */
    dueDate: { type: Date, default: null },
    lateFee: {
      type: feeNewLateFeeSchema,
      default: () => ({ enabled: false, amountPaise: 0, frequency: "monthly" }),
    },
    appliesTo: {
      type: String,
      enum: ["All", "New", "Old"],
      default: "All",
    },
  },
  { _id: true },
);

/**
 * Immutable structure versions: POST creates a Draft; publish validates and
 * freezes the line snapshot. Never mutate a Published version.
 */
const feeNewStructureVersionSchema = new mongoose.Schema(
  {
    schoolId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "School",
      required: true,
    },
    academicYear: { type: String, default: "" },
    /** class targets keep classId; group targets keep groupId; studentGroup targets keep studentGroupId. */
    targetType: {
      type: String,
      enum: ["class", "group", "studentGroup"],
      default: "class",
    },
    classId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Class",
      default: null,
    },
    groupId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "FeeNewGroup",
      default: null,
    },
    studentGroupId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "StudentGroup",
      default: null,
    },
    name: { type: String, required: true, trim: true },
    description: { type: String, trim: true, default: "" },
    status: {
      type: String,
      enum: ["Draft", "Published", "Archived"],
      default: "Draft",
    },
    version: { type: Number, default: 0 },
    lines: { type: [feeNewStructureLineSchema], default: [] },
    publishedAt: { type: Date, default: null },
    publishedBy: { type: Object, default: null },
  },
  { timestamps: true },
);

feeNewStructureVersionSchema.index(
  {
    schoolId: 1,
    academicYear: 1,
    targetType: 1,
    classId: 1,
    groupId: 1,
    studentGroupId: 1,
    version: 1,
  },
  {
    unique: true,
    partialFilterExpression: { status: "Published" },
  },
);
feeNewStructureVersionSchema.index({
  schoolId: 1,
  targetType: 1,
  classId: 1,
  groupId: 1,
  studentGroupId: 1,
  status: 1,
});

// Mongoose 9 uses promise-style middleware. Callback-style `next` hooks here
// previously threw "next is not a function" on save, which surfaced as a
// generic "Fee Management (New) request failed" toast when creating versions.
feeNewStructureVersionSchema.pre("save", function () {
  const prior = this.$__?.priorDoc;
  if (prior?.status === "Published" && this.isModified()) {
    throw badRequest("Published fee structure versions are immutable");
  }
});

feeNewStructureVersionSchema.pre("findOneAndUpdate", function () {
  const filter = this.getFilter() || {};
  const update = this.getUpdate() || {};
  if (filter.status === "Published" || update?.$set?.status === "Published") {
    throw badRequest("Published fee structure versions are immutable");
  }
});

feeNewStructureVersionSchema.plugin(sessionScopedPlugin);

export default mongoose.model(
  "FeeNewStructureVersion",
  feeNewStructureVersionSchema,
);
