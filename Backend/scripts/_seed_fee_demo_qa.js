/** TEMP QA seed: give QA students a class/section so fee demo data can load. */
import dotenv from "dotenv";
import mongoose from "mongoose";
import School from "../models/school.js";
import Class from "../models/class.js";
import Section from "../models/section.js";
import Student from "../models/student.js";

dotenv.config({ path: "./.env" });
await mongoose.connect(process.env.MONGO_URI, { tlsAllowInvalidHostnames: true });

const school = await School.findOne({ slug: "qa-unified-parent-a" }).select("_id").lean();
let section = await Section.findOne({ schoolId: school._id, name: "A" }).select("_id").lean();
if (!section) section = await Section.create({ schoolId: school._id, name: "A" });

let cls = await Class.findOne({ schoolId: school._id, name: "Grade 2" });
if (!cls) {
  cls = await Class.create({
    schoolId: school._id,
    name: "Grade 2",
    details: [{ sectionId: section._id, capacity: 40 }],
  });
} else if (!(cls.details || []).some((d) => String(d.sectionId) === String(section._id))) {
  cls.details.push({ sectionId: section._id, capacity: 40 });
  await cls.save();
}

const result = await Student.updateMany(
  { schoolId: school._id },
  { $set: { classId: cls._id, sectionId: section._id, academicYear: "2026-27" } },
);
console.log({
  class: String(cls._id),
  section: String(section._id),
  studentsUpdated: result.modifiedCount,
});
await mongoose.disconnect();
