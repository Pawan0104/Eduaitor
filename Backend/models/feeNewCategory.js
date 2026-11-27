import mongoose from "mongoose";

/** School-level master (shared across academic sessions). */
const feeNewCategorySchema = new mongoose.Schema(
  {
    schoolId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "School",
      required: true,
    },
    name: { type: String, required: true, trim: true },
    code: { type: String, trim: true, default: undefined },
    description: { type: String, trim: true, default: "" },
    active: { type: Boolean, default: true },
  },
  { timestamps: true },
);

feeNewCategorySchema.index({ schoolId: 1, name: 1 }, { unique: true });
feeNewCategorySchema.index(
  { schoolId: 1, code: 1 },
  {
    unique: true,
    partialFilterExpression: { code: { $type: "string" } },
  },
);

export default mongoose.model("FeeNewCategory", feeNewCategorySchema);
