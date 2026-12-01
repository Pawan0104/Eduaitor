/**
 * Backfill dues for an already-approved fee-new assignment.
 *
 * Usage:
 *   node scripts/backfillFeeNewDues.mjs \
 *     --school-id=<id> --assignment-id=<id> --academic-year=2026-27
 *
 * generateDues is idempotent, so rerunning this script is safe. Pass only one
 * assignment id when duplicate approved assignments exist; otherwise the same
 * student/structure can be charged twice.
 */
import dotenv from "dotenv";
import mongoose from "mongoose";

import FeeNewAssignment from "../models/feeNewAssignment.js";
import FeeNewDue from "../models/feeNewDue.js";
import { generateDues } from "../services/feeNewService.js";

dotenv.config({ path: new URL("../.env", import.meta.url) });

const args = {};
for (const entry of process.argv.slice(2)) {
  const match = /^--([\w-]+)(?:=(.*))?$/.exec(entry);
  if (match) args[match[1]] = match[2] ?? "true";
}

const schoolId = args["school-id"];
const assignmentId = args["assignment-id"];
const academicYear = args["academic-year"];

if (!schoolId || !assignmentId || !academicYear) {
  console.error(
    "Usage: node scripts/backfillFeeNewDues.mjs --school-id=<id> --assignment-id=<id> --academic-year=<YYYY-YY>",
  );
  process.exit(1);
}

if (!process.env.MONGO_URI) {
  console.error("MONGO_URI is not set");
  process.exit(1);
}

await mongoose.connect(process.env.MONGO_URI, {
  serverSelectionTimeoutMS: 20000,
});

try {
  const assignment = await FeeNewAssignment.findOne({
    _id: assignmentId,
    schoolId,
    "approval.status": "approved",
  }).lean();
  if (!assignment) {
    throw new Error("Approved assignment not found for this school");
  }

  const req = {
    user: {
      school_id: schoolId,
      role: "school_admin",
      email: "fee-admin@eduaitor.local",
      name: "Fee Admin",
    },
    academicYear,
  };

  const result = await generateDues(req, { assignmentId });
  const dues = await FeeNewDue.find({
    schoolId,
    assignmentId: assignment._id,
    academicYear,
  })
    .sort({ dueDate: 1 })
    .select("headName dueDate netPaise outstandingPaise status")
    .lean();

  console.log(
    JSON.stringify(
      {
        assignment: {
          id: String(assignment._id),
          studentId: String(assignment.studentId),
          structureVersionId: String(assignment.structureVersionId),
          academicYear: assignment.academicYear,
        },
        result,
        dueCount: dues.length,
        dues: dues.map((due) => ({
          id: String(due._id),
          headName: due.headName,
          dueDate: due.dueDate,
          netPaise: due.netPaise,
          outstandingPaise: due.outstandingPaise,
          status: due.status,
        })),
      },
      null,
      2,
    ),
  );
} finally {
  await mongoose.disconnect();
}
