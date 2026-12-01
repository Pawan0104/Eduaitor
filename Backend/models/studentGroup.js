import mongoose from "mongoose";

import { STUDENT_GROUP_TYPE_CODES } from "../constants/studentGroups.js";

/**
 * A class-wise student group for one academic year.
 *
 * Unlike the messaging `Group` model this is strictly a fee/automation master.
 * It is deliberately not session-scoped: the academic year is an explicit key,
 * so one request can preview or reconcile another configured session.
 */
const studentGroupSchema = new mongoose.Schema(
  {
    schoolId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "School",
      required: true,
    },
    academicYear: { type: String, required: true, trim: true },
    classId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Class",
      required: true,
    },
    groupType: {
      type: String,
      enum: STUDENT_GROUP_TYPE_CODES,
      required: true,
    },
    name: { type: String, required: true, trim: true },
    status: {
      type: String,
      enum: ["Active", "Inactive", "Archived"],
      default: "Active",
    },
    createdBy: { type: Object, default: null },
    updatedBy: { type: Object, default: null },
  },
  { timestamps: true },
);

studentGroupSchema.index(
  { schoolId: 1, academicYear: 1, classId: 1, groupType: 1 },
  { unique: true },
);
studentGroupSchema.index({ schoolId: 1, academicYear: 1, classId: 1, status: 1 });

export default mongoose.model("StudentGroup", studentGroupSchema);
