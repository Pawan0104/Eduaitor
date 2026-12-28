/**
 * TEMP QA seed: ONE identity that can open every dashboard:
 * parent (2 schools) + student + teacher + staff + school admin.
 * Credentials are printed because this is a QA-only account.
 */
import dotenv from "dotenv";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";

import School from "../models/school.js";
import Teacher from "../models/teacher.js";
import Staff from "../models/staff.js";
import Student from "../models/student.js";
import "../models/class.js";
import "../models/section.js";

dotenv.config({ path: "./.env" });
process.env.LOGIN_RATE_MAX_IDENTITY = "1000";
process.env.LOGIN_RATE_MAX_IP = "1000";

const EMAIL = "qa.unified.login@eduaitor.test";
const MOBILE = "9000004242";
const PASSWORD = "QaLogin@2026";

await mongoose.connect(process.env.MONGO_URI, { tlsAllowInvalidHostnames: true });

const parentA = await School.findOne({ slug: "qa-unified-parent-a" });
const parentB = await School.findOne({ slug: "qa-unified-parent-b" });
const teacherSchool = await School.findOne({ slug: "qa-unified-teacher" });
if (!parentA || !parentB || !teacherSchool) {
  console.error("QA schools not found");
  process.exit(1);
}

const passwordHash = await bcrypt.hash(PASSWORD, 10);
const existingChild = await Student.findOne({
  $or: [{ fatherEmail: EMAIL }, { "parentCredentials.username": MOBILE }],
})
  .select("parentCredentials.password")
  .lean();
const parentHash = existingChild?.parentCredentials?.password;
if (!parentHash) {
  console.error("Existing QA parent hash not found");
  process.exit(1);
}

// 1. School admin workspace
await School.updateOne(
  { _id: parentA._id },
  { $set: { admin_email: EMAIL, admin_password: passwordHash } },
);

// 2. Staff workspace (different school from the teacher record)
let staff = await Staff.findOne({ schoolId: parentA._id, email: EMAIL });
if (!staff) {
  staff = await Staff.create({
    fullName: "QA Unified Parent Staff",
    email: EMAIL,
    phone: MOBILE,
    staffRole: "administrator",
    staffId: "QA-UL-S1",
    schoolId: parentA._id,
    username: "qa.unified.staff",
    password: passwordHash,
    firstTimeLogin: false,
    status: "Active",
    employmentType: "Full-Time",
    permissions: [],
    submodulePermissions: [],
  });
} else {
  await Staff.updateOne(
    { _id: staff._id },
    { $set: { phone: MOBILE, password: passwordHash, status: "Active" } },
  );
}

// 3. Student workspace (same person, QA-only)
let studentUser = await Student.findOne({
  schoolId: parentA._id,
  "studentCredentials.username": EMAIL,
});
if (!studentUser) {
  studentUser = await Student.create({
    schoolId: parentA._id,
    firstName: "QA Unified",
    lastName: "Student Login",
    studentId: "QA-UL-STU-USER",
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
      username: EMAIL,
      password: passwordHash,
      firstTimeLogin: false,
    },
  });
} else {
  await Student.updateOne(
    { _id: studentUser._id },
    {
      $set: {
        "studentCredentials.password": passwordHash,
        "studentCredentials.firstTimeLogin": false,
      },
    },
  );
}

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
  const data = res.body?.data || {};
  return {
    status: res.statusCode,
    message: res.body?.message,
    selection: res.body?.requiresSchoolSelection || false,
    schools: (res.body?.schools || []).map(
      (s) => `${s.schoolName}${s.roleLabel ? ` (${s.roleLabel})` : ""}`,
    ),
    role: data.role,
    loginAs: data.loginAs,
    school: data.school_name,
  };
};

const results = {
  parentByEmail: await callLogin({
    identifier: EMAIL,
    password: PASSWORD,
    loginRole: "PARENT",
  }),
  studentByEmail: await callLogin({
    identifier: EMAIL,
    password: PASSWORD,
    loginRole: "STUDENT",
  }),
  adminStaffByEmail: await callLogin({
    identifier: EMAIL,
    password: PASSWORD,
    loginRole: "ADMIN_STAFF",
  }),
  parentByMobile: await callLogin({
    identifier: MOBILE,
    password: PASSWORD,
    loginRole: "PARENT",
  }),
  adminStaffByMobile: await callLogin({
    identifier: MOBILE,
    password: PASSWORD,
    loginRole: "ADMIN_STAFF",
  }),
};

console.log("=== ONE-LOGIN QA USER ===");
console.log({ email: EMAIL, mobile: MOBILE, password: PASSWORD });
console.log(JSON.stringify(results, null, 2));

await mongoose.disconnect();
