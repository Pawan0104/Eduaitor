/** TEMP read-only: who shares one staff/teacher mobile across schools. */
import dotenv from "dotenv";
import mongoose from "mongoose";
import School from "../models/school.js";
import Teacher from "../models/teacher.js";
import Staff from "../models/staff.js";
import {
  mobileFlexibleRegex,
  mobileLookupVariants,
} from "../utils/identityNormalization.js";

dotenv.config({ path: "./.env" });
await mongoose.connect(process.env.MONGO_URI, { tlsAllowInvalidHostnames: true });

const mobile = process.argv[2] || "9876500001";
const variants = mobileLookupVariants(mobile);
const flex = mobileFlexibleRegex(mobile);
const phoneOr = [{ phone: { $in: variants } }, { phone: mobile }];
if (flex) phoneOr.push({ phone: flex });

const [teachers, staff, schools] = await Promise.all([
  Teacher.find({ $or: phoneOr }).select("fullName email phone schoolId status username").lean(),
  Staff.find({ $or: phoneOr }).select("fullName email phone schoolId status username staffRole").lean(),
  School.find({}).select("_id school_name status contact_phone").lean(),
]);
const schoolById = new Map(schools.map((s) => [String(s._id), s]));

const describe = (row, model) => ({
  model,
  name: row.fullName,
  role: row.staffRole || "teacher",
  school: schoolById.get(String(row.schoolId))?.school_name,
  schoolStatus: schoolById.get(String(row.schoolId))?.status,
  phone: row.phone,
  status: row.status,
  username: row.username || "",
  email: row.email || "",
});

console.log(JSON.stringify({
  query: mobile,
  matches: [
    ...teachers.map((t) => describe(t, "Teacher")),
    ...staff.map((s) => describe(s, "Staff")),
  ],
  schoolContactPhones: schools
    .filter((s) => phoneOr.some((cond) => String(s.contact_phone || "").includes(mobile)))
    .map((s) => ({ school: s.school_name, contact: s.contact_phone })),
}, null, 2));

await mongoose.disconnect();
