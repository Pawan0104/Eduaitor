import mongoose from "mongoose";

/**
 * School-wide fee grouping (not messaging groups). A group can be used as the
 * target of a fee structure and resolves to one or more real Classes.
 *
 * This is a shared master like categories/heads, so it deliberately does NOT
 * use sessionScopedPlugin. Session scoping previously made freshly created
 * groups unreadable because the schema had no academicYear field.
 */
const feeNewGroupSchema = new mongoose.Schema(
  {
    schoolId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "School",
      required: true,
    },
    name: { type: String, required: true, trim: true },
    description: { type: String, trim: true, default: "" },
    classIds: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: "Class" }],
      default: [],
    },
    active: { type: Boolean, default: true },
  },
  { timestamps: true },
);

feeNewGroupSchema.index({ schoolId: 1, name: 1 }, { unique: true });
feeNewGroupSchema.index({ schoolId: 1, active: 1 });

export default mongoose.model("FeeNewGroup", feeNewGroupSchema);
