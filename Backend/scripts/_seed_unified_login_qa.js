/**
 * TEMP QA seed: one parent who is also a teacher, with two children in two
 * other schools. Run with --cleanup to remove it again.
 */
import dotenv from "dotenv";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";

import School from "../models/school.js";
import Teacher from "../models/teacher.js";
import Student from "../models/student.js";
import Staff from "../models/staff.js";
import Subscription from "../models/subscription.js";
import "../models/class.js";
import "../models/section.js";

dotenv.config({ path: "./.env" });

process.env.LOGIN_RATE_MAX_IDENTITY = "1000";
process.env.LOGIN_RATE_MAX_IP = "1000";

const MOBILE = "9000004242";
const EMAIL = "qa.unified.login@eduaitor.test";
const PASSWORD = "QaLogin@2026";
const STUDENT_PASSWORD = "QaStudent@2026";

const SCHOOLS = {
  parentA: {
    school_name: "QA Unified Parent School A",
    slug: "qa-unified-parent-a",
    admin_name: "QA Unified Admin A",
    admin_email: "qa.unified.school.a@eduaitor.test",
  },
  parentB: {
    school_name: "QA Unified Parent School B",
    slug: "qa-unified-parent-b",
    admin_name: "QA Unified Admin B",
    admin_email: "qa.unified.school.b@eduaitor.test",
  },
  teacher: {
    school_name: "QA Unified Teacher School",
    slug: "qa-unified-teacher",
    admin_name: "QA Unified Admin T",
    admin_email: "qa.unified.school.t@eduaitor.test",
  },
};

await mongoose.connect(process.env.MONGO_URI, { tlsAllowInvalidHostnames: true });

const cleanup = async () => {
  const slugs = Object.values(SCHOOLS).map((s) => s.slug);
  const schools = await School.find({ slug: { $in: slugs } }).select("_id").lean();
  const schoolIds = schools.map((s) => s._id);
  const students = await Student.deleteMany({ schoolId: { $in: schoolIds } });
  const teachers = await Teacher.deleteMany({ schoolId: { $in: schoolIds } });
  const removed = await School.deleteMany({ _id: { $in: schoolIds } });
  console.log({
    removedSchools: removed.deletedCount,
    removedStudents: students.deletedCount,
    removedTeachers: teachers.deletedCount,
  });
  await mongoose.disconnect();
};

if (process.argv.includes("--cleanup")) {
  await cleanup();
  process.exit(0);
}

const plan = await Subscription.findOne().select("_id").lean();
const subscriptionPlanId = plan?._id || new mongoose.Types.ObjectId();

const existing = await Promise.all([
  School.findOne({ $or: [{ admin_email: EMAIL }, { contact_email: EMAIL }] }).lean(),
  Teacher.findOne({ $or: [{ email: EMAIL }, { phone: MOBILE }] }).lean(),
  Staff.findOne({ $or: [{ email: EMAIL }, { phone: MOBILE }] }).lean(),
  Student.findOne({
    $or: [
      { fatherEmail: EMAIL },
      { motherEmail: EMAIL },
      { guardianEmail: EMAIL },
      { fatherMobile: MOBILE },
      { "parentCredentials.username": MOBILE },
      { "studentCredentials.username": { $in: ["QAULSTU1", "QAULSTU2"] } },
    ],
  }).lean(),
]);
if (existing.some(Boolean)) {
  console.error("QA identifiers already exist. Clean up first or choose new ones.");
  await mongoose.disconnect();
  process.exit(1);
}

const adminHash = await bcrypt.hash("QaAdmin@2026", 10);
const createdSchools = {};
for (const [key, cfg] of Object.entries(SCHOOLS)) {
  createdSchools[key] = await School.create({
    ...cfg,
    subscription_plan: subscriptionPlanId,
    admin_password: adminHash,
    status: "Active",
  });
}

const parentHash = await bcrypt.hash(PASSWORD, 10);
const teacherHash = await bcrypt.hash(PASSWORD, 10);
const studentHash = await bcrypt.hash(STUDENT_PASSWORD, 10);

const childA = await Student.create({
  schoolId: createdSchools.parentA._id,
  firstName: "QA Child",
  lastName: "One",
  studentId: "QA-UL-A1",
  convertedFromLeadId: new mongoose.Types.ObjectId(),
  convertedFromRegistrationId: new mongoose.Types.ObjectId(),
  fatherName: "QA Unified Parent",
  fatherMobile: MOBILE,
  fatherEmail: EMAIL,
  academicYear: "2026-27",
  confirmationStatus: "Confirmed",
  isActive: true,
  parentCredentials: {
    username: MOBILE,
    password: parentHash,
    firstTimeLogin: false,
  },
  studentCredentials: {
    username: "QAULSTU1",
    password: studentHash,
    firstTimeLogin: false,
  },
});

const childB = await Student.create({
  schoolId: createdSchools.parentB._id,
  firstName: "QA Child",
  lastName: "Two",
  studentId: "QA-UL-B1",
  convertedFromLeadId: new mongoose.Types.ObjectId(),
  convertedFromRegistrationId: new mongoose.Types.ObjectId(),
  fatherName: "QA Unified Parent",
  fatherMobile: MOBILE,
  fatherEmail: EMAIL,
  academicYear: "2026-27",
  confirmationStatus: "Confirmed",
  isActive: true,
  parentCredentials: {
    username: MOBILE,
    password: parentHash,
    firstTimeLogin: false,
  },
  studentCredentials: {
    username: "QAULSTU2",
    password: studentHash,
    firstTimeLogin: false,
  },
});

const teacher = await Teacher.create({
  fullName: "QA Unified Parent Teacher",
  teacherId: "QA-UL-T1",
  schoolId: createdSchools.teacher._id,
  email: EMAIL,
  phone: MOBILE,
  username: "qa.unified.teacher",
  password: teacherHash,
  status: "Present",
  firstTimeLogin: false,
});

const { loginUser } = await import("../controllers/authController.js");

const callLogin = async (body) => {
  const req = { body, ip: "127.0.0.1", headers: {}, socket: {} };
  const res = {
    statusCode: 200,
    body: null,
    cookie() {},
    setHeader() {},
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
  await loginUser(req, res);
  return res;
};

const summarize = (res) => {
  const d = res.body?.data || {};
  return {
    status: res.statusCode,
    success: res.body?.success,
    message: res.body?.message,
    requiresSelection: res.body?.requiresSchoolSelection || false,
    selectionType: res.body?.selectionType,
    schools: (res.body?.schools || []).map((s) => s.schoolName),
    role: d.role,
    loginAs: d.loginAs,
    school: d.school_name,
    children: Array.isArray(d.children) ? d.children.length : undefined,
  };
};

const results = {};
results.parentMobile = summarize(
  await callLogin({ identifier: MOBILE, password: PASSWORD, loginRole: "PARENT" }),
);
results.parentSchoolA = summarize(
  await callLogin({
    identifier: MOBILE,
    password: PASSWORD,
    loginRole: "PARENT",
    schoolId: String(createdSchools.parentA._id),
  }),
);
results.parentEmail = summarize(
  await callLogin({ identifier: EMAIL, password: PASSWORD, loginRole: "PARENT" }),
);
results.adminMobile = summarize(
  await callLogin({
    identifier: MOBILE,
    password: PASSWORD,
    loginRole: "ADMIN_STAFF",
  }),
);
results.adminEmail = summarize(
  await callLogin({
    identifier: EMAIL,
    password: PASSWORD,
    loginRole: "ADMIN_STAFF",
  }),
);
results.wrongRole = summarize(
  await callLogin({
    identifier: "QAULSTU1",
    password: STUDENT_PASSWORD,
    loginRole: "PARENT",
  }),
);

console.log("=== QA unified login seed ===");
console.log({
  mobile: MOBILE,
  email: EMAIL,
  password: PASSWORD,
  studentPassword: STUDENT_PASSWORD,
  studentUsernames: ["QAULSTU1", "QAULSTU2"],
  parentSchools: [
    createdSchools.parentA.school_name,
    createdSchools.parentB.school_name,
  ],
  teacherSchool: createdSchools.teacher.school_name,
  childA: String(childA._id),
  childB: String(childB._id),
  teacher: String(teacher._id),
});
console.log("=== live controller results ===");
console.log(results);

await mongoose.disconnect();
