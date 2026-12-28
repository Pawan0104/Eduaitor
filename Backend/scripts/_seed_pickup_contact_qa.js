/** TEMP QA seed: enable gatepass + approved pickup contact for QA child. */
import dotenv from "dotenv";
import mongoose from "mongoose";
import School from "../models/school.js";
import Student from "../models/student.js";
import PickupContact from "../models/studentPickupContact.js";

dotenv.config({ path: "./.env" });
await mongoose.connect(process.env.MONGO_URI, { tlsAllowInvalidHostnames: true });

const school = await School.findOne({ slug: "qa-unified-parent-a" }).select("_id").lean();
await School.updateOne(
  { _id: school._id },
  { $addToSet: { subscribed_modules: "gatepass" } },
);
const child = await Student.findOne({
  schoolId: school._id,
  studentId: "QA-UL-A1",
}).select("_id").lean();
const contact = await PickupContact.findOneAndUpdate(
  { schoolId: school._id, studentId: child._id, slot: "Father" },
  {
    $set: {
      contactType: "Parent",
      name: "QA Unified Parent",
      relation: "Father",
      mobile: "9000004242",
      approvalStatus: "Approved",
      activeFlag: true,
    },
  },
  { upsert: true, new: true },
);
console.log({
  school: String(school._id),
  child: String(child._id),
  contact: String(contact._id),
  approvalStatus: contact.approvalStatus,
});
await mongoose.disconnect();
