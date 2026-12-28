/** TEMP QA seed: second staff so discount approver != verifier. */
import dotenv from "dotenv";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import School from "../models/school.js";
import Staff from "../models/staff.js";

dotenv.config({ path: "./.env" });
await mongoose.connect(process.env.MONGO_URI, { tlsAllowInvalidHostnames: true });
const school = await School.findOne({ slug: "qa-unified-parent-a" }).select("_id").lean();
const password = await bcrypt.hash("QaLogin@2026", 10);
const staff = await Staff.findOneAndUpdate(
  { schoolId: school._id, email: "qa.unified.verifier@eduaitor.test" },
  {
    $set: {
      fullName: "QA Unified Verifier",
      phone: "9000004243",
      staffRole: "administrator",
      staffId: "QA-UL-S2",
      username: "qa.unified.verifier",
      password,
      status: "Active",
      employmentType: "Full-Time",
    },
  },
  { upsert: true, new: true },
);
console.log({ staff: String(staff._id), name: staff.fullName });
await mongoose.disconnect();
