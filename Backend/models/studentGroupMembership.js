import mongoose from "mongoose";

import {
  STUDENT_GROUP_SOURCES,
  STUDENT_GROUP_TYPE_CODES,
} from "../constants/studentGroups.js";

/**
 * Effective-dated history of a student's class-wise group membership.
 * Only one membership per student/year may be Active at a time.
 */
const studentGroupMembershipSchema = new mongoose.Schema(
  {
    schoolId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "School",
      required: true,
    },
    academicYear: { type: String, required: true, trim: true },
    studentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Student",
      required: true,
    },
    groupId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "StudentGroup",
      required: true,
    },
    groupType: {
      type: String,
      enum: STUDENT_GROUP_TYPE_CODES,
      required: true,
    },
    classId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Class",
      required: true,
    },
    effectiveFrom: { type: Date, default: Date.now },
    effectiveTo: { type: Date, default: null },
    status: {
      type: String,
      enum: ["Active", "Closed"],
      default: "Active",
    },
    source: {
      type: String,
      enum: STUDENT_GROUP_SOURCES,
      default: "System Reconciliation",
    },
    overrideFlag: { type: Boolean, default: false },
    reason: { type: String, trim: true, default: "" },
    eventId: { type: String, trim: true, default: "" },
    assignedBy: { type: Object, default: null },
    assignedAt: { type: Date, default: Date.now },
  },
  { timestamps: true },
);

studentGroupMembershipSchema.index(
  { schoolId: 1, studentId: 1, academicYear: 1, status: 1 },
  { unique: true, partialFilterExpression: { status: "Active" } },
);
studentGroupMembershipSchema.index({
  schoolId: 1,
  academicYear: 1,
  groupId: 1,
  status: 1,
});
studentGroupMembershipSchema.index({
  schoolId: 1,
  studentId: 1,
  assignedAt: -1,
});

export default mongoose.model(
  "StudentGroupMembership",
  studentGroupMembershipSchema,
);
