/**
 * End-to-end check for the unified login flow (identifier + password + role).
 *
 * Runs against an in-memory MongoDB so it never touches live school data.
 *   node scripts/verify-unified-login.mjs
 */
import assert from "node:assert/strict";

import bcrypt from "bcryptjs";
import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";

process.env.JWT_SECRET = "unified-login-verify-secret";
process.env.NODE_ENV = "test";
process.env.LOGIN_RATE_MAX_IDENTITY = "500";
process.env.LOGIN_RATE_MAX_IP = "500";
process.env.SUPER_ADMIN_EMAIL = "root@eduaitor.test";
process.env.SUPER_ADMIN_PASSWORD = "RootPass@123";

const mongod = await MongoMemoryServer.create();
await mongoose.connect(mongod.getUri());

const { default: School } = await import("../models/school.js");
const { default: Student } = await import("../models/student.js");
const { default: Teacher } = await import("../models/teacher.js");
const { default: Staff } = await import("../models/staff.js");
const { loginUser } = await import("../controllers/authController.js");
const {
  mobileLookupVariants,
  normalizeMobile,
  detectIdentifierType,
} = await import("../utils/identityNormalization.js");
const { createRateLimiter } = await import("../utils/loginRateLimit.js");

const callLogin = async (body) => {
  const req = {
    body,
    ip: "127.0.0.1",
    headers: {},
    socket: {},
  };
  const res = {
    statusCode: 200,
    body: null,
    headers: {},
    cookie() {},
    setHeader(key, value) {
      this.headers[key] = value;
    },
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

const check = async (label, fn) => {
  await fn();
  console.log(`ok - ${label}`);
};

let failed = false;

try {
  const parentHash = await bcrypt.hash("ParentPass@123", 10);
  const studentHash = await bcrypt.hash("StudentPass@123", 10);
  const teacherHash = await bcrypt.hash("TeacherPass@123", 10);
  const staffHash = await bcrypt.hash("StaffPass@123", 10);
  const adminAHash = await bcrypt.hash("AdminPass@123", 10);
  const adminBHash = await bcrypt.hash("AdminPass@456", 10);
  const inactiveStaffHash = await bcrypt.hash("InactivePass@123", 10);
  const inactiveTeacherHash = await bcrypt.hash("InactiveTeacher@123", 10);

  const planId = new mongoose.Types.ObjectId();

  const schoolA = await School.create({
    school_name: "Alpha Public School",
    slug: "alpha-public",
    subscription_plan: planId,
    admin_name: "Alpha Admin",
    admin_email: "admin@alpha.test",
    admin_password: adminAHash,
    status: "Active",
  });

  const schoolB = await School.create({
    school_name: "Beta Public School",
    slug: "beta-public",
    subscription_plan: planId,
    admin_name: "Beta Admin",
    admin_email: "admin@beta.test",
    admin_password: adminBHash,
    status: "Active",
  });

  const inactiveSchool = await School.create({
    school_name: "Closed School",
    slug: "closed-school",
    subscription_plan: planId,
    admin_name: "Closed Admin",
    admin_email: "admin@closed.test",
    admin_password: adminAHash,
    status: "Inactive",
  });

  const studentA1 = await Student.create({
    schoolId: schoolA._id,
    firstName: "Aarav",
    lastName: "Alpha",
    studentId: "A1",
    convertedFromLeadId: new mongoose.Types.ObjectId(),
    convertedFromRegistrationId: new mongoose.Types.ObjectId(),
    fatherName: "Rakesh Alpha",
    fatherMobile: "9876500001",
    fatherEmail: "parent@alpha.test",
    parentCredentials: { username: "9876500001", password: parentHash },
    studentCredentials: { username: "STU-A1", password: studentHash },
    isActive: true,
  });

  const studentA2 = await Student.create({
    schoolId: schoolA._id,
    firstName: "Anaya",
    lastName: "Alpha",
    studentId: "A2",
    convertedFromLeadId: new mongoose.Types.ObjectId(),
    convertedFromRegistrationId: new mongoose.Types.ObjectId(),
    fatherName: "Rakesh Alpha",
    fatherMobile: "9876500001",
    parentCredentials: { username: "9876500001", password: parentHash },
    studentCredentials: { username: "STU-A2", password: studentHash },
    isActive: true,
  });

  const studentB1 = await Student.create({
    schoolId: schoolB._id,
    firstName: "Bhavya",
    lastName: "Beta",
    studentId: "B1",
    convertedFromLeadId: new mongoose.Types.ObjectId(),
    convertedFromRegistrationId: new mongoose.Types.ObjectId(),
    fatherName: "Rakesh Alpha",
    fatherMobile: "9876500001",
    parentCredentials: { username: "9876500001", password: parentHash },
    studentCredentials: { username: "STU-B1", password: studentHash },
    isActive: true,
  });

  await Student.create({
    schoolId: schoolA._id,
    firstName: "Inactive",
    lastName: "Child",
    studentId: "OFF1",
    convertedFromLeadId: new mongoose.Types.ObjectId(),
    convertedFromRegistrationId: new mongoose.Types.ObjectId(),
    fatherMobile: "9876500001",
    parentCredentials: { username: "9876500001", password: parentHash },
    studentCredentials: { username: "STU-OFF", password: studentHash },
    isActive: false,
  });

  const teacherA = await Teacher.create({
    fullName: "Tara Teacher",
    teacherId: "T-A1",
    schoolId: schoolA._id,
    email: "teacher@alpha.test",
    phone: "9876543210",
    username: "teach.alpha",
    password: teacherHash,
    status: "Present",
  });

  const inactiveTeacher = await Teacher.create({
    fullName: "Ishan Inactive",
    teacherId: "T-OFF",
    schoolId: inactiveSchool._id,
    email: "teacher@inactive.test",
    phone: "9876543299",
    username: "teach.inactive",
    password: inactiveTeacherHash,
    status: "Present",
  });

  const staffA = await Staff.create({
    fullName: "Sameer Staff",
    staffId: "S-A1",
    schoolId: schoolA._id,
    email: "staff@alpha.test",
    phone: "9876543211",
    username: "staff.alpha",
    staffRole: "librarian",
    password: staffHash,
    status: "Active",
  });

  await Staff.create({
    fullName: "Ira Inactive",
    staffId: "S-OFF",
    schoolId: schoolA._id,
    email: "inactive.staff@alpha.test",
    phone: "9876543212",
    username: "staff.inactive",
    staffRole: "accountant",
    password: inactiveStaffHash,
    status: "Inactive",
  });

  const countsBefore = {
    schools: await School.countDocuments(),
    students: await Student.countDocuments(),
    teachers: await Teacher.countDocuments(),
    staff: await Staff.countDocuments(),
  };

  await check("India mobile normalization and variants", () => {
    assert.equal(normalizeMobile("98765 43210"), "+919876543210");
    assert.equal(normalizeMobile("+91 98765 43210"), "+919876543210");
    assert.equal(normalizeMobile("09876543210"), "+919876543210");
    const variants = mobileLookupVariants("+91 98765 43210");
    assert.ok(variants.includes("9876543210"));
    assert.ok(variants.includes("+919876543210"));
    assert.equal(detectIdentifierType("user@example.com"), "email");
    assert.equal(detectIdentifierType("+91 98765 43210"), "mobile");
    assert.equal(detectIdentifierType("STU-A1"), "username");
  });

  await check("parent mobile login returns both school workspaces", async () => {
    const res = await callLogin({
      identifier: "9876500001",
      password: "ParentPass@123",
      loginRole: "PARENT",
    });
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.requiresSchoolSelection, true);
    assert.equal(res.body.selectionType, "school");
    assert.equal(res.body.schools.length, 2);
    const alpha = res.body.schools.find(
      (s) => s.schoolId === String(schoolA._id),
    );
    assert.ok(alpha);
    assert.equal(alpha.children.length, 2);
  });

  await check("parent email login resolves the same family", async () => {
    const res = await callLogin({
      identifier: "PARENT@alpha.test",
      password: "ParentPass@123",
      loginRole: "PARENT",
    });
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.requiresSchoolSelection, true);
    assert.equal(res.body.schools.length, 2);
  });

  await check("choosing a school asks which child when siblings exist", async () => {
    const res = await callLogin({
      identifier: "9876500001",
      password: "ParentPass@123",
      loginRole: "PARENT",
      schoolId: String(schoolA._id),
    });
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.selectionType, "child");
    assert.equal(res.body.schoolId, String(schoolA._id));
    assert.equal(res.body.children.length, 2);
  });

  await check("parent child selection issues a parent session", async () => {
    const res = await callLogin({
      identifier: "9876500001",
      password: "ParentPass@123",
      loginRole: "PARENT",
      schoolId: String(schoolA._id),
      childId: String(studentA2._id),
    });
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.success, true);
    assert.ok(res.body.token);
    assert.equal(res.body.data.loginAs, "parent");
    assert.equal(res.body.data.role, "student_admin");
    assert.equal(String(res.body.data.student_id), String(studentA2._id));
    assert.ok(res.body.data.children.length >= 3);
  });

  await check("parent cannot select a child from another school", async () => {
    const res = await callLogin({
      identifier: "9876500001",
      password: "ParentPass@123",
      loginRole: "PARENT",
      schoolId: String(schoolB._id),
      childId: String(studentA1._id),
    });
    assert.equal(res.statusCode, 403);
    assert.equal(res.body.message, "No active school access.");
  });

  await check("wrong password is generic", async () => {
    const res = await callLogin({
      identifier: "9876500001",
      password: "wrong-password",
      loginRole: "PARENT",
    });
    assert.equal(res.statusCode, 401);
    assert.equal(res.body.message, "Invalid mobile/email or password.");
  });

  await check("unknown identifier returns the same generic error", async () => {
    const res = await callLogin({
      identifier: "nobody@nowhere.test",
      password: "whatever",
      loginRole: "PARENT",
    });
    assert.equal(res.statusCode, 401);
    assert.equal(res.body.message, "Invalid mobile/email or password.");
  });

  await check("correct password on wrong role returns the role error", async () => {
    const res = await callLogin({
      identifier: "9876500001",
      password: "ParentPass@123",
      loginRole: "STUDENT",
    });
    assert.equal(res.statusCode, 403);
    assert.equal(
      res.body.message,
      "Selected role is not assigned to this account.",
    );
  });

  await check("student login by legacy student id", async () => {
    const res = await callLogin({
      identifier: "STU-A1",
      password: "StudentPass@123",
      loginRole: "STUDENT",
    });
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.success, true);
    assert.equal(res.body.data.loginAs, "student");
    assert.equal(res.body.data.role, "student_admin");
    assert.equal(String(res.body.data.student_id), String(studentA1._id));
  });

  await check("teacher login by email", async () => {
    const res = await callLogin({
      identifier: "teacher@alpha.test",
      password: "TeacherPass@123",
      loginRole: "ADMIN_STAFF",
    });
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.data.role, "teacher_admin");
    assert.equal(String(res.body.data.teacher_id), String(teacherA._id));
  });

  await check("teacher login by mobile with spaces and +91", async () => {
    const res = await callLogin({
      identifier: "+91 98765 43210",
      password: "TeacherPass@123",
      loginRole: "ADMIN_STAFF",
    });
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.data.role, "teacher_admin");
  });

  await check("staff login by email", async () => {
    const res = await callLogin({
      identifier: "staff@alpha.test",
      password: "StaffPass@123",
      loginRole: "ADMIN_STAFF",
    });
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.data.role, "staff_admin");
    assert.equal(String(res.body.data.staff_id), String(staffA._id));
  });

  await check("school admin login by email", async () => {
    const res = await callLogin({
      identifier: "admin@alpha.test",
      password: "AdminPass@123",
      loginRole: "ADMIN_STAFF",
    });
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.data.role, "school_admin");
    assert.equal(String(res.body.data.school_id), String(schoolA._id));
  });

  await check("platform super admin stays separate from school roles", async () => {
    const res = await callLogin({
      identifier: "root@eduaitor.test",
      password: "RootPass@123",
      loginRole: "ADMIN_STAFF",
    });
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.data.role, "super_admin");
    assert.equal(res.body.data.school_id, undefined);
  });

  await check("inactive school blocks teacher login", async () => {
    const res = await callLogin({
      identifier: "teacher@inactive.test",
      password: "InactiveTeacher@123",
      loginRole: "ADMIN_STAFF",
    });
    assert.equal(res.statusCode, 403);
    assert.equal(res.body.message, "No active school access.");
  });

  await check("inactive staff account is rejected", async () => {
    const res = await callLogin({
      identifier: "inactive.staff@alpha.test",
      password: "InactivePass@123",
      loginRole: "ADMIN_STAFF",
    });
    assert.equal(res.statusCode, 403);
    assert.equal(res.body.message, "Account inactive or suspended.");
  });

  await check("login never creates accounts", async () => {
    const countsAfter = {
      schools: await School.countDocuments(),
      students: await Student.countDocuments(),
      teachers: await Teacher.countDocuments(),
      staff: await Staff.countDocuments(),
    };
    assert.deepEqual(countsAfter, countsBefore);
    void inactiveTeacher;
  });

  await check("in-memory limiter blocks after the configured max", () => {
    const limiter = createRateLimiter({ windowMs: 60_000, max: 2 });
    assert.equal(limiter.hit("k").limited, false);
    assert.equal(limiter.hit("k").limited, false);
    assert.equal(limiter.hit("k").limited, true);
    limiter.stop();
  });

  console.log("\nAll unified login checks passed.");
} catch (err) {
  failed = true;
  console.error("\nUnified login verification failed:");
  console.error(err?.message || err);
} finally {
  await mongoose.disconnect().catch(() => {});
  await mongod.stop().catch(() => {});
}

process.exitCode = failed ? 1 : 0;
