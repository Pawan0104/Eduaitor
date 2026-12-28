/** TEMP QA seed: make one QA due overdue so a payment can be completed. */
import dotenv from "dotenv";
import mongoose from "mongoose";
import School from "../models/school.js";
import Student from "../models/student.js";
import FeeNewDue from "../models/feeNewDue.js";

dotenv.config({ path: "./.env" });
await mongoose.connect(process.env.MONGO_URI, { tlsAllowInvalidHostnames: true });

const school = await School.findOne({ slug: "qa-unified-parent-a" }).select("_id").lean();
const student = await Student.findOne({
  schoolId: school._id,
  studentId: "QA-UL-A1",
})
  .select("_id")
  .lean();
const due = await FeeNewDue.findOne({
  schoolId: school._id,
  studentId: student._id,
  status: { $ne: "paid" },
  outstandingPaise: { $gt: 0 },
}).sort({ _id: 1 });
if (!due) {
  console.log("no unpaid due found");
  process.exit(0);
}
due.dueDate = new Date("2026-12-25T00:00:00.000Z");
due.status = "pending";
await due.save();
console.log({
  due: String(due._id),
  head: due.headName,
  outstandingPaise: due.outstandingPaise,
  dueDate: due.dueDate,
});
await mongoose.disconnect();
