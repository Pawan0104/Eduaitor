import mongoose from "mongoose";
import sessionScopedPlugin from "../utils/sessionPlugin.js";
import { badRequest } from "../utils/feeNewUtils.js";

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
    amountPaise: { type: Number, required: true, min: 0 },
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
    classId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Class",
      required: true,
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
  { schoolId: 1, academicYear: 1, classId: 1, version: 1 },
  {
    unique: true,
    partialFilterExpression: { status: "Published" },
  },
);
feeNewStructureVersionSchema.index({ schoolId: 1, classId: 1, status: 1 });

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
