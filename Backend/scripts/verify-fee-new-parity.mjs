/**
 * Regression check for the fee-collection parity work:
 * late-fee accrual/settlement/refund, discount approval verification,
 * applies-to filtering, and transport/hostel service reports.
 */
import assert from "node:assert/strict";

import { MongoMemoryReplSet } from "mongodb-memory-server";
import mongoose from "mongoose";

import Class from "../models/class.js";
import FeeNewAssignment from "../models/feeNewAssignment.js";
import FeeNewAuditLog from "../models/feeNewAuditLog.js";
import FeeNewDiscountApproval from "../models/feeNewDiscountApproval.js";
import FeeNewDue from "../models/feeNewDue.js";
import FeeNewHead from "../models/feeNewHead.js";
import FeeNewPayment from "../models/feeNewPayment.js";
import FeeNewPaymentAllocation from "../models/feeNewPaymentAllocation.js";
import FeeNewServiceEnrollment from "../models/feeNewServiceEnrollment.js";
import FeeNewStructureVersion from "../models/feeNewStructureVersion.js";
import School from "../models/school.js";
import Staff from "../models/staff.js";
import Student from "../models/student.js";
import { approveFeeNewAssignment } from "../controllers/feeNewController.js";
import { buildFeeNewReport } from "../services/feeNewReportService.js";
import {
  approveDiscountApproval,
  approveRefund,
  bulkAssignStructure,
  collectFee,
  createDiscountApproval,
  createRefund,
  generateDues,
  serializeDue,
  verifyDiscountApproval,
} from "../services/feeNewService.js";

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

const todayUtc = () => {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
};
const addDays = (date, days) =>
  new Date(date.getTime() + days * 24 * 60 * 60 * 1000);
const dayKey = (date) => date.toISOString().slice(0, 10);

try {
  const schoolId = new mongoose.Types.ObjectId();
  const classId = new mongoose.Types.ObjectId();
  const structureVersionId = new mongoose.Types.ObjectId();
  const approverId = new mongoose.Types.ObjectId();
  const verifierId = new mongoose.Types.ObjectId();
  const requesterId = new mongoose.Types.ObjectId();

  await School.create({
    _id: schoolId,
    school_name: "Fee Parity QA",
    slug: `fee-parity-qa-${schoolId}`,
    subscription_plan: new mongoose.Types.ObjectId(),
    admin_name: `fee-parity-admin-${schoolId}`,
    admin_email: `fee-parity-${schoolId}@example.com`,
    admin_password: "QA-ONLY-PASSWORD",
  });

  await Staff.create([
    {
      _id: approverId,
      schoolId,
      fullName: "QA Approver",
      email: "qa.approver@example.com",
      staffId: "QA-APPROVER",
      staffRole: "administrator",
      status: "Active",
    },
    {
      _id: verifierId,
      schoolId,
      fullName: "QA Verifier",
      email: "qa.verifier@example.com",
      staffId: "QA-VERIFIER",
      staffRole: "accountant",
      status: "Active",
    },
    {
      _id: requesterId,
      schoolId,
      fullName: "QA Requester",
      email: "qa.requester@example.com",
      staffId: "QA-REQUESTER",
      staffRole: "receptionist",
      status: "Active",
    },
  ]);

  const [oldStudent, newStudent] = await Student.create([
    {
      schoolId,
      studentId: "QA-OLD-001",
      firstName: "Old",
      lastName: "Student",
      category: "General",
      feeBatch: "Old",
      classId,
    },
    {
      schoolId,
      studentId: "QA-NEW-001",
      firstName: "New",
      lastName: "Student",
      category: "General",
      feeBatch: "New",
      classId,
    },
  ]);

  const reqFor = (staffId, name, role = "staff_admin") => ({
    user: {
      school_id: String(schoolId),
      role,
      staff_id: String(staffId),
      _id: String(staffId),
      name,
      email: `${name.toLowerCase().replace(/\s+/g, ".")}@example.com`,
    },
    academicYear: "2026-27",
  });
  const schoolAdminReq = reqFor(new mongoose.Types.ObjectId(), "School Admin", "school_admin");
  const requesterReq = reqFor(requesterId, "QA Requester");
  const approverReq = reqFor(approverId, "QA Approver");
  const verifierReq = reqFor(verifierId, "QA Verifier");

  const paymentDate = todayUtc();
  const paymentDateKey = dayKey(paymentDate);

  await check("late fee accrues, is collected separately and restores on refund", async () => {
    const dueDate = addDays(paymentDate, -60);
    const due = await FeeNewDue.create({
      schoolId,
      academicYear: "2026-27",
      assignmentId: new mongoose.Types.ObjectId(),
      planLineId: new mongoose.Types.ObjectId(),
      studentId: oldStudent._id,
      classId,
      headId: new mongoose.Types.ObjectId(),
      headName: "Late Fee Head",
      label: "Late Fee Head · Installment 1",
      originalPaise: 500000,
      netPaise: 500000,
      dueDate,
      lateFee: { enabled: true, amountPaise: 10000, frequency: "daily" },
      baseOutstandingPaise: 500000,
      outstandingPaise: 500000,
      status: "pending",
    });

    const serialized = serializeDue(due, paymentDate);
    assert.equal(serialized.lateFeeDays, 60);
    assert.equal(serialized.lateFeePaise, 600000);
    assert.equal(serialized.outstandingPaise, 1100000);

    const payment = await collectFee(schoolAdminReq, {
      studentId: String(oldStudent._id),
      idempotencyKey: "qa-late-fee-collection",
      mode: "Cash",
      paymentDate: paymentDateKey,
      amountPaise: 1100000,
      allocation: [{ dueId: String(due._id), amountPaise: 1100000 }],
    });
    assert.equal(payment.basePaise, 500000);
    assert.equal(payment.lateFeePaise, 600000);
    assert.equal(payment.amountPaise, 1100000);

    const paidDue = await FeeNewDue.findById(due._id).lean();
    assert.equal(paidDue.paidPaise, 500000);
    assert.equal(paidDue.lateFeePaidPaise, 600000);
    assert.equal(paidDue.outstandingPaise, 0);
    assert.equal(paidDue.status, "paid");

    const allocation = await FeeNewPaymentAllocation.findOne({ paymentId: payment._id }).lean();
    assert.equal(allocation.basePaise, 500000);
    assert.equal(allocation.lateFeePaise, 600000);

    const refundRequest = await createRefund(schoolAdminReq, {
      paymentId: String(payment._id),
      type: "refund",
      allocations: [{ allocationId: String(allocation._id), amountPaise: 10000 }],
      reason: "QA late-fee refund",
      approverId: String(approverId),
      idempotencyKey: "qa-late-fee-refund",
    });
    await approveRefund(approverReq, refundRequest._id);

    const refundedDue = await FeeNewDue.findById(due._id).lean();
    assert.equal(refundedDue.lateFeeRefundedPaise, 10000);
    assert.equal(refundedDue.outstandingPaise, 10000);
    assert.notEqual(refundedDue.status, "paid");
  });

  await check("discount approval rejects the same approver and verifier", async () => {
    await assert.rejects(
      () =>
        createDiscountApproval(schoolAdminReq, {
          studentId: String(newStudent._id),
          amountPaise: 100000,
          reason: "QA same-actor discount",
          approverId: String(approverId),
          verifierId: String(approverId),
          idempotencyKey: "qa-discount-same-actor",
        }),
      (error) => /different employees/i.test(error?.message || ""),
    );
  });

  await check("custom discount is blocked until approved and verified", async () => {
    const due = await FeeNewDue.create({
      schoolId,
      academicYear: "2026-27",
      assignmentId: new mongoose.Types.ObjectId(),
      planLineId: new mongoose.Types.ObjectId(),
      studentId: newStudent._id,
      classId,
      headId: new mongoose.Types.ObjectId(),
      headName: "Discount Head",
      label: "Discount Head · Installment 1",
      originalPaise: 500000,
      netPaise: 500000,
      dueDate: addDays(paymentDate, 30),
      lateFee: { enabled: false, amountPaise: 0, frequency: "monthly" },
      baseOutstandingPaise: 500000,
      outstandingPaise: 500000,
      status: "pending",
    });

    const approval = await createDiscountApproval(requesterReq, {
      studentId: String(newStudent._id),
      amountPaise: 100000,
      label: "Custom discount",
      reason: "QA verified discount",
      approverId: String(approverId),
      verifierId: String(verifierId),
      idempotencyKey: "qa-discount-approval",
    });

    const body = {
      studentId: String(newStudent._id),
      idempotencyKey: "qa-discount-collection",
      mode: "Cash",
      paymentDate: paymentDateKey,
      amountPaise: 400000,
      allocation: [{ dueId: String(due._id), amountPaise: 500000 }],
      discount: {
        amountPaise: 100000,
        label: "Custom discount",
        approvalId: String(approval._id),
      },
    };

    await assert.rejects(
      () => collectFee(requesterReq, body),
      (error) => /approved and verified/i.test(error?.message || ""),
    );

    await approveDiscountApproval(approverReq, approval._id);
    await assert.rejects(
      () => collectFee(requesterReq, { ...body, idempotencyKey: "qa-discount-collection-2" }),
      (error) => /approved and verified/i.test(error?.message || ""),
    );

    await verifyDiscountApproval(verifierReq, approval._id);
    const payment = await collectFee(requesterReq, body);
    assert.equal(payment.amountPaise, 400000);
    assert.equal(payment.discountPaise, 100000);
    assert.equal(payment.discountApproval.approver.name, "QA Approver");
    assert.equal(payment.discountApproval.verifier.name, "QA Verifier");

    const appliedApproval = await FeeNewDiscountApproval.findById(approval._id).lean();
    assert.equal(appliedApproval.status, "applied");
    assert.equal(String(appliedApproval.paymentId), String(payment._id));

    const settledDue = await FeeNewDue.findById(due._id).lean();
    assert.equal(settledDue.concessionPaise, 100000);
    assert.equal(settledDue.paidPaise, 400000);
    assert.equal(settledDue.outstandingPaise, 0);
  });

  await check("fee head applies-to filters New and Old dues", async () => {
    const headIds = {
      All: new mongoose.Types.ObjectId(),
      New: new mongoose.Types.ObjectId(),
      Old: new mongoose.Types.ObjectId(),
    };
    const makeAssignment = async (student) => {
      const lines = Object.entries(headIds).map(([appliesTo, headId], index) => ({
        headId,
        headName: `${appliesTo} Head`,
        serviceType: "none",
        collectionType: "Recurring",
        appliesTo,
        originalPaise: 100000,
        frequency: "annually",
        installmentAmountPaise: 100000,
        dueDay: 10,
        dueDate: addDays(paymentDate, 10),
        lateFee: { enabled: false, amountPaise: 0, frequency: "monthly" },
        discountPaise: 0,
        adjustmentPaise: 0,
        netPaise: 100000,
        lineOrder: index,
      }));
      return FeeNewAssignment.create({
        schoolId,
        academicYear: "2026-27",
        studentId: student._id,
        classId,
        structureVersionId,
        startDate: paymentDate,
        snapshot: { structureVersionId, lines },
        originalPaise: 300000,
        netPaise: 300000,
        approval: { status: "approved", approvedAt: paymentDate },
      });
    };

    const newAssignment = await makeAssignment(newStudent);
    const oldAssignment = await makeAssignment(oldStudent);
    await generateDues(schoolAdminReq, { assignmentId: String(newAssignment._id) });
    await generateDues(schoolAdminReq, { assignmentId: String(oldAssignment._id) });

    const newHeads = await FeeNewDue.find({ studentId: newStudent._id, headId: { $in: Object.values(headIds) } }).distinct("headName");
    const oldHeads = await FeeNewDue.find({ studentId: oldStudent._id, headId: { $in: Object.values(headIds) } }).distinct("headName");
    assert.deepEqual(newHeads.sort(), ["All Head", "New Head"]);
    assert.deepEqual(oldHeads.sort(), ["All Head", "Old Head"]);
  });

  await check("approving an assignment immediately generates its dues", async () => {
    const headId = new mongoose.Types.ObjectId();
    const assignment = await FeeNewAssignment.create({
      schoolId,
      academicYear: "2026-27",
      studentId: newStudent._id,
      classId,
      structureVersionId,
      startDate: paymentDate,
      snapshot: {
        structureVersionId,
        lines: [
          {
            headId,
            headName: "Approval Generation Head",
            serviceType: "none",
            collectionType: "Recurring",
            appliesTo: "All",
            originalPaise: 120000,
            frequency: "monthly",
            installmentAmountPaise: 10000,
            dueDay: 10,
            dueDate: paymentDate,
            lateFee: { enabled: false, amountPaise: 0, frequency: "monthly" },
            discountPaise: 0,
            adjustmentPaise: 0,
            netPaise: 120000,
            lineOrder: 0,
          },
        ],
      },
      originalPaise: 120000,
      netPaise: 120000,
      approval: { status: "draft" },
    });

    const response = {
      statusCode: 200,
      body: null,
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(body) {
        this.body = body;
        return this;
      },
    };
    await approveFeeNewAssignment(
      { ...schoolAdminReq, params: { id: String(assignment._id) } },
      response,
      (error) => {
        throw error;
      },
    );

    assert.equal(response.statusCode, 200);
    assert.equal(response.body?.success, true);
    assert.match(response.body?.message || "", /dues generated/i);
    assert.equal(response.body?.data?.approval?.status, "approved");

    const dues = await FeeNewDue.find({ assignmentId: assignment._id }).lean();
    assert.equal(dues.length, 12);
    assert.ok(dues.every((due) => due.netPaise > 0));
  });

  await check("bulk class assignment creates, approves and generates dues idempotently", async () => {
    await Class.create({ _id: classId, schoolId, name: "QA Bulk Class" });
    const headId = new mongoose.Types.ObjectId();
    const structure = await FeeNewStructureVersion.create({
      schoolId,
      academicYear: "2026-27",
      targetType: "class",
      classId,
      name: "QA Bulk Class Structure",
      status: "Published",
      version: 1,
      publishedAt: paymentDate,
      lines: [
        {
          headId,
          headName: "Bulk Class Head",
          serviceType: "none",
          collectionType: "Recurring",
          amountPaise: 120000,
          frequency: "monthly",
          installmentAmountPaise: 10000,
          dueDay: 10,
          dueDate: paymentDate,
          lateFee: { enabled: false, amountPaise: 0, frequency: "monthly" },
          appliesTo: "All",
        },
      ],
    });

    const first = await bulkAssignStructure(schoolAdminReq, {
      structureVersionId: String(structure._id),
    });
    assert.equal(first.total, 2);
    assert.equal(first.created, 2);
    assert.equal(first.approved, 2);
    assert.equal(first.failed, 0);
    assert.equal(first.duesGenerated, 24);

    const assignments = await FeeNewAssignment.find({
      structureVersionId: structure._id,
    }).lean();
    assert.equal(assignments.length, 2);
    assert.ok(
      assignments.every((row) => row.approval?.status === "approved"),
      "every bulk assignment must be approved",
    );
    assert.equal(
      await FeeNewDue.countDocuments({
        assignmentId: { $in: assignments.map((row) => row._id) },
      }),
      24,
    );

    const second = await bulkAssignStructure(schoolAdminReq, {
      structureVersionId: String(structure._id),
    });
    assert.equal(second.total, 2);
    assert.equal(second.created, 0);
    assert.equal(second.approved, 0);
    assert.equal(second.alreadyApproved, 2);
    assert.equal(second.duesGenerated, 0);
    assert.equal(
      await FeeNewAssignment.countDocuments({
        structureVersionId: structure._id,
      }),
      2,
      "re-running bulk assignment must not duplicate assignments",
    );

    await assert.rejects(
      () =>
        bulkAssignStructure(schoolAdminReq, {
          structureVersionId: String(structure._id),
          classId: String(new mongoose.Types.ObjectId()),
        }),
      /does not match this fee structure/,
    );
  });

  await check("transport route/bus and hostel reports group enrollments", async () => {
    const transportHead = await FeeNewHead.create({
      schoolId,
      name: "QA Transport Fee",
      serviceType: "transport",
      collectionType: "Recurring",
    });
    const hostelHead = await FeeNewHead.create({
      schoolId,
      name: "QA Hostel Fee",
      serviceType: "hostel",
      collectionType: "Recurring",
    });

    await FeeNewServiceEnrollment.create([
      {
        schoolId,
        academicYear: "2026-27",
        studentId: newStudent._id,
        type: "transport",
        route: "Route QA",
        bus: "Bus QA-1",
        startDate: paymentDate,
        active: true,
      },
      {
        schoolId,
        academicYear: "2026-27",
        studentId: newStudent._id,
        type: "hostel",
        hostel: "Hostel QA",
        roomType: "Double",
        startDate: paymentDate,
        active: true,
      },
    ]);

    for (const head of [transportHead, hostelHead]) {
      await FeeNewDue.create({
        schoolId,
        academicYear: "2026-27",
        assignmentId: new mongoose.Types.ObjectId(),
        planLineId: new mongoose.Types.ObjectId(),
        studentId: newStudent._id,
        classId,
        headId: head._id,
        headName: head.name,
        label: `${head.name} · Installment 1`,
        originalPaise: 100000,
        netPaise: 100000,
        dueDate: paymentDate,
        baseOutstandingPaise: 100000,
        outstandingPaise: 100000,
        status: "pending",
      });
    }

    const routeReport = await buildFeeNewReport(schoolAdminReq, { type: "transport_route", page: 1, limit: 20 });
    const busReport = await buildFeeNewReport(schoolAdminReq, { type: "transport_bus", page: 1, limit: 20 });
    const hostelReport = await buildFeeNewReport(schoolAdminReq, { type: "hostel", page: 1, limit: 20 });

    assert.ok(routeReport.data.some((row) => row.route === "Route QA" && row.billedPaise >= 100000));
    assert.ok(busReport.data.some((row) => row.bus === "Bus QA-1" && row.billedPaise >= 100000));
    assert.ok(hostelReport.data.some((row) => row.hostel === "Hostel QA" && row.billedPaise >= 100000));
  });

  await check("approval and collection actions are audited", async () => {
    const actions = await FeeNewAuditLog.find({ schoolId }).distinct("action");
    for (const action of [
      "collection_created",
      "discount_approval_requested",
      "discount_approved",
      "discount_verified",
    ]) {
      assert.ok(actions.includes(action), `missing audit action ${action}`);
    }
  });
} finally {
  await mongoose.disconnect();
  await replSet.stop();
}

if (failed) process.exitCode = 1;
