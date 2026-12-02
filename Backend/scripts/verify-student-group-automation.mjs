/**
 * Regression check for automatic student-group + fee mapping driven by the
 * residence / transport choices captured on the admission form and the fee
 * desk:
 *
 *  - Day Scholar / Hosteller / Day Boarder map to the canonical group types.
 *  - Transport / hostel service enrollments are created before fee mapping and
 *    closed when the student opts back out (auto enrollments only).
 *  - Published fee structures are picked student-group first, class second.
 *  - Re-running assignment reuses the assignment and only adds missing heads.
 *  - The pure form-to-preference mapping preserves fee-desk-only choices.
 */
import assert from "node:assert/strict";

import { MongoMemoryReplSet } from "mongodb-memory-server";
import mongoose from "mongoose";

import Class from "../models/class.js";
import FeeNewAssignment from "../models/feeNewAssignment.js";
import FeeNewDue from "../models/feeNewDue.js";
import FeeNewServiceEnrollment from "../models/feeNewServiceEnrollment.js";
import FeeNewStructureVersion from "../models/feeNewStructureVersion.js";
import School from "../models/school.js";
import Student from "../models/student.js";
import { TransportRoute } from "../models/transport.js";
import { deriveResidencePreferences } from "../controllers/studentController.js";
import {
  assignStudentToGroup,
  autoAssignStudentAfterChange,
  ensureStudentGroup,
  updateStudentPreferences,
} from "../services/studentGroupService.js";

const ACADEMIC_YEAR = "2026-27";

const replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
await replSet.waitUntilRunning();
await mongoose.connect(replSet.getUri());

let failed = false;

const check = async (name, fn) => {
  try {
    await fn();
    console.log(`PASS ${name}`);
  } catch (error) {
    failed = true;
    console.error(`FAIL ${name}:`, error?.stack || error);
  }
};

const activeEnrollments = (schoolId, studentId, type) =>
  FeeNewServiceEnrollment.find({
    schoolId,
    studentId,
    type,
    active: true,
  }).lean();

const dueHeadNames = async (schoolId, studentId) => {
  const dues = await FeeNewDue.find({ schoolId, studentId }).lean();
  return new Set(dues.map((due) => due.headName));
};

const today = new Date();

try {
  const schoolId = new mongoose.Types.ObjectId();
  const classAId = new mongoose.Types.ObjectId();
  const classBId = new mongoose.Types.ObjectId();

  await School.create({
    _id: schoolId,
    school_name: "Student Group Automation QA",
    slug: `student-group-qa-${schoolId}`,
    subscription_plan: new mongoose.Types.ObjectId(),
    admin_name: `student-group-admin-${schoolId}`,
    admin_email: `student-group-${schoolId}@example.com`,
    admin_password: "QA-ONLY-PASSWORD",
  });

  await Class.create([
    { _id: classAId, schoolId, name: "QA Class A", status: "Active" },
    { _id: classBId, schoolId, name: "QA Class B", status: "Active" },
  ]);

  const req = {
    user: {
      school_id: String(schoolId),
      role: "school_admin",
      _id: String(new mongoose.Types.ObjectId()),
      staff_id: String(new mongoose.Types.ObjectId()),
      name: "QA School Admin",
      email: "qa.school.admin@example.com",
    },
    academicYear: ACADEMIC_YEAR,
  };

  const route = await TransportRoute.create({
    schoolId,
    name: "QA Route",
    routeCode: "QA-1",
  });

  const line = ({ headId, headName, serviceType, amountPaise }) => ({
    headId,
    headName,
    serviceType,
    collectionType: "Recurring",
    amountPaise,
    frequency: "annually",
    installmentAmountPaise: amountPaise,
    dueDay: 10,
    dueDate: today,
    appliesTo: "All",
    lateFee: { enabled: false, amountPaise: 0, frequency: "monthly" },
  });

  const tuitionA = new mongoose.Types.ObjectId();
  const transportA = new mongoose.Types.ObjectId();
  const tuitionB = new mongoose.Types.ObjectId();
  const transportB = new mongoose.Types.ObjectId();

  const classAStructure = await FeeNewStructureVersion.create({
    schoolId,
    academicYear: ACADEMIC_YEAR,
    targetType: "class",
    classId: classAId,
    name: "QA Class A Structure",
    status: "Published",
    version: 1,
    publishedAt: today,
    lines: [
      line({
        headId: tuitionA,
        headName: "QA Tuition",
        serviceType: "none",
        amountPaise: 120000,
      }),
      line({
        headId: transportA,
        headName: "QA Transport",
        serviceType: "transport",
        amountPaise: 30000,
      }),
    ],
  });

  // Class B has a class structure too, so the student-group structure below has
  // to win the lookup for the test to pass.
  await FeeNewStructureVersion.create({
    schoolId,
    academicYear: ACADEMIC_YEAR,
    targetType: "class",
    classId: classBId,
    name: "QA Class B Structure",
    status: "Published",
    version: 1,
    publishedAt: today,
    lines: [
      line({
        headId: tuitionB,
        headName: "QA Class B Tuition",
        serviceType: "none",
        amountPaise: 999000,
      }),
    ],
  });

  const groupB = await ensureStudentGroup(req, {
    schoolId,
    academicYear: ACADEMIC_YEAR,
    classId: classBId,
    groupType: "DAY_SCHOLAR_TRANSPORT",
  });

  const groupBStructure = await FeeNewStructureVersion.create({
    schoolId,
    academicYear: ACADEMIC_YEAR,
    targetType: "studentGroup",
    studentGroupId: groupB._id,
    name: "QA Group Transport Structure",
    status: "Published",
    version: 1,
    publishedAt: today,
    lines: [
      line({
        headId: tuitionB,
        headName: "QA Group Tuition",
        serviceType: "none",
        amountPaise: 120000,
      }),
      line({
        headId: transportB,
        headName: "QA Group Transport",
        serviceType: "transport",
        amountPaise: 30000,
      }),
    ],
  });

  const [studentA, studentB] = await Student.create([
    {
      schoolId,
      academicYear: ACADEMIC_YEAR,
      studentId: "QA-A-001",
      firstName: "A",
      lastName: "Day",
      classId: classAId,
      studentType: "Day Scholar",
      admissionDate: today,
      hostelOpted: false,
      dayBoardingOpted: false,
      transportOpted: false,
      feeBatch: "New",
      isActive: true,
    },
    {
      schoolId,
      academicYear: ACADEMIC_YEAR,
      studentId: "QA-B-001",
      firstName: "B",
      lastName: "Transport",
      classId: classBId,
      studentType: "Day Scholar",
      admissionDate: today,
      hostelOpted: false,
      dayBoardingOpted: false,
      transportOpted: true,
      transport: route._id,
      feeBatch: "New",
      isActive: true,
    },
  ]);

  await check("form mapping preserves fee-desk-only choices", async () => {
    const feeDeskTransportOnly = { studentType: "Day Scholar" };
    deriveResidencePreferences(feeDeskTransportOnly, {
      transportOpted: true,
      transport: null,
      dayBoardingOpted: false,
    });
    assert.equal(feeDeskTransportOnly.transportOpted, true);
    assert.equal(feeDeskTransportOnly.transport, null);

    const dayBoarding = { studentType: "Day Scholar" };
    deriveResidencePreferences(dayBoarding, {
      dayBoardingOpted: true,
      transportOpted: false,
    });
    assert.equal(dayBoarding.dayBoardingOpted, true);

    const hosteller = {
      studentType: "Hosteller",
      transport: String(route._id),
    };
    deriveResidencePreferences(hosteller, {
      transportOpted: true,
      transport: route._id,
    });
    assert.equal(hosteller.hostelOpted, true);
    assert.equal(hosteller.dayBoardingOpted, false);
    assert.equal(hosteller.transportOpted, false);
    assert.equal(hosteller.transport, null);

    const withRoute = {
      studentType: "Day Scholar",
      transport: String(route._id),
    };
    deriveResidencePreferences(withRoute, {});
    assert.equal(withRoute.transportOpted, true);
    assert.equal(withRoute.transport, String(route._id));

    const boarder = { studentType: "Day Boarder" };
    deriveResidencePreferences(boarder, {});
    assert.equal(boarder.dayBoardingOpted, true);
    assert.equal(boarder.hostelOpted, false);

    // Partial updates (e.g. toggling active) must not touch the preferences.
    const partial = { isActive: false };
    deriveResidencePreferences(partial, {
      studentType: "Hosteller",
      hostelOpted: true,
    });
    assert.equal(partial.hostelOpted, undefined);
    assert.equal(partial.transportOpted, undefined);
  });

  await check("day scholar gets its group without a transport fee", async () => {
    const result = await autoAssignStudentAfterChange(req, studentA, {
      source: "Admission",
    });
    assert.equal(result?.status, "assigned");

    const updated = await Student.findOne({ _id: studentA._id, schoolId })
      .setOptions({ skipSession: true })
      .lean();
    assert.equal(updated.studentGroupType, "DAY_SCHOLAR");
    assert.equal(updated.groupAssignmentStatus, "assigned");
    assert.equal(updated.groupFeeStatus, "generated");
    assert.equal(
      String(updated.groupFeeStructureId),
      String(classAStructure._id),
    );

    assert.equal(
      (await activeEnrollments(schoolId, studentA._id, "transport")).length,
      0,
    );

    const heads = await dueHeadNames(schoolId, studentA._id);
    assert.ok(heads.has("QA Tuition"));
    assert.ok(!heads.has("QA Transport"), "transport fee must stay off");
  });

  await check("transport opt creates enrollment and adds the transport head", async () => {
    const before = await FeeNewAssignment.countDocuments({
      schoolId,
      studentId: studentA._id,
    });

    const result = await updateStudentPreferences(req, studentA._id, {
      hostelOpted: false,
      dayBoardingOpted: false,
      transportOpted: true,
    });
    assert.equal(result.assignment?.status, "assigned");

    const updated = await Student.findOne({ _id: studentA._id, schoolId })
      .setOptions({ skipSession: true })
      .lean();
    assert.equal(updated.studentGroupType, "DAY_SCHOLAR_TRANSPORT");
    // The form value did not change, so the profile must keep showing it.
    assert.equal(updated.studentType, "Day Scholar");

    const enrollments = await activeEnrollments(
      schoolId,
      studentA._id,
      "transport",
    );
    assert.equal(enrollments.length, 1);
    assert.equal(enrollments[0].route || "", "");
    assert.equal(enrollments[0].referenceNo, "AUTO:STUDENT_PROFILE");

    assert.equal(
      await FeeNewAssignment.countDocuments({
        schoolId,
        studentId: studentA._id,
      }),
      before,
      "the same class structure must be reused, not duplicated",
    );

    const heads = await dueHeadNames(schoolId, studentA._id);
    assert.ok(heads.has("QA Tuition"));
    assert.ok(heads.has("QA Transport"));
  });

  await check("route change updates the existing auto enrollment", async () => {
    await Student.updateOne(
      { _id: studentA._id, schoolId },
      { $set: { transport: route._id } },
    ).setOptions({ skipSession: true });

    const before = await activeEnrollments(
      schoolId,
      studentA._id,
      "transport",
    );
    assert.equal(before.length, 1);

    await assignStudentToGroup(req, studentA._id, { source: "Transport" });

    const after = await activeEnrollments(
      schoolId,
      studentA._id,
      "transport",
    );
    assert.equal(after.length, 1);
    assert.equal(String(after[0]._id), String(before[0]._id));
    assert.equal(after[0].route, route.name);
  });

  await check("hostel switch updates type, group and enrollments", async () => {
    const manual = await FeeNewServiceEnrollment.create({
      schoolId,
      academicYear: ACADEMIC_YEAR,
      studentId: studentA._id,
      type: "transport",
      startDate: today,
      endDate: null,
      active: true,
      route: "Manual Route",
      referenceNo: "MANUAL-QA",
    });

    const result = await updateStudentPreferences(req, studentA._id, {
      hostelOpted: true,
      dayBoardingOpted: false,
      transportOpted: false,
    });
    assert.equal(result.assignment?.status, "assigned");

    const updated = await Student.findOne({ _id: studentA._id, schoolId })
      .setOptions({ skipSession: true })
      .lean();
    assert.equal(updated.studentType, "Hosteller");
    assert.equal(updated.studentGroupType, "RESIDENTIAL");

    assert.equal(
      (await activeEnrollments(schoolId, studentA._id, "hostel")).length,
      1,
    );
    assert.equal(
      await FeeNewServiceEnrollment.countDocuments({
        schoolId,
        studentId: studentA._id,
        type: "transport",
        referenceNo: "AUTO:STUDENT_PROFILE",
        active: true,
      }),
      0,
      "the auto transport enrollment must be closed",
    );
    assert.equal(
      (await activeEnrollments(schoolId, studentA._id, "transport")).length,
      1,
      "the manual transport enrollment must stay active",
    );

    const manualAfter = await FeeNewServiceEnrollment.findById(manual._id)
      .setOptions({ skipSession: true })
      .lean();
    assert.equal(manualAfter.active, true);
    assert.equal(manualAfter.route, "Manual Route");
  });

  await check("day boarding maps to its own group", async () => {
    await updateStudentPreferences(req, studentA._id, {
      hostelOpted: false,
      dayBoardingOpted: true,
      transportOpted: false,
    });

    const updated = await Student.findOne({ _id: studentA._id, schoolId })
      .setOptions({ skipSession: true })
      .lean();
    assert.equal(updated.studentType, "Day Boarder");
    assert.equal(updated.studentGroupType, "DAY_BOARDING");
    assert.equal(
      (await activeEnrollments(schoolId, studentA._id, "hostel")).length,
      0,
    );
  });

  await check("student-group structure wins over the class structure", async () => {
    const result = await autoAssignStudentAfterChange(req, studentB, {
      source: "Admission",
    });
    assert.equal(result?.status, "assigned");

    const updated = await Student.findOne({ _id: studentB._id, schoolId })
      .setOptions({ skipSession: true })
      .lean();
    assert.equal(updated.studentGroupType, "DAY_SCHOLAR_TRANSPORT");
    assert.equal(
      String(updated.groupFeeStructureId),
      String(groupBStructure._id),
    );

    const assignments = await FeeNewAssignment.find({
      schoolId,
      studentId: studentB._id,
    }).lean();
    assert.equal(assignments.length, 1);
    assert.equal(
      String(assignments[0].structureVersionId),
      String(groupBStructure._id),
    );

    const heads = await dueHeadNames(schoolId, studentB._id);
    assert.ok(heads.has("QA Group Tuition"));
    assert.ok(heads.has("QA Group Transport"));
    assert.ok(!heads.has("QA Class B Tuition"));
  });
} finally {
  await mongoose.disconnect();
  await replSet.stop();
}

if (failed) {
  process.exitCode = 1;
} else {
  console.log("All student-group automation checks passed.");
}
