/**
 * Regression check for the fee-new refund approval workflow.
 *
 * Creating a refund/reversal must only create a pending request. Money is
 * posted only when the selected approver (or the school admin) approves it.
 */
import assert from "node:assert/strict";

import { MongoMemoryReplSet } from "mongodb-memory-server";
import mongoose from "mongoose";

import Staff from "../models/staff.js";
import Student from "../models/student.js";
import FeeNewDue from "../models/feeNewDue.js";
import FeeNewPayment from "../models/feeNewPayment.js";
import FeeNewPaymentAllocation from "../models/feeNewPaymentAllocation.js";
import FeeNewRefund from "../models/feeNewRefund.js";
import {
  approveRefund,
  createRefund,
  rejectRefund,
} from "../services/feeNewService.js";

const replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
await replSet.waitUntilRunning();
await mongoose.connect(replSet.getUri());

let failed = false;

try {
  const schoolId = new mongoose.Types.ObjectId();
  const studentId = new mongoose.Types.ObjectId();
  const classId = new mongoose.Types.ObjectId();
  const approverId = new mongoose.Types.ObjectId();
  const requesterId = new mongoose.Types.ObjectId();
  const otherStaffId = new mongoose.Types.ObjectId();

  await Student.create({
    _id: studentId,
    schoolId,
    firstName: "Verify",
    lastName: "Refund",
    category: "General",
  });

  await Staff.create([
    {
      _id: approverId,
      schoolId,
      fullName: "Approver One",
      email: "approver1@example.com",
      staffId: "STF-APPROVER-1",
      staffRole: "administrator",
      status: "Active",
    },
    {
      _id: requesterId,
      schoolId,
      fullName: "Requester One",
      email: "requester1@example.com",
      staffId: "STF-REQUESTER-1",
      staffRole: "accountant",
      status: "Active",
    },
  ]);

  const reqFor = (userId, name, role = "staff_admin") => ({
    user: {
      school_id: String(schoolId),
      role,
      staff_id: String(userId),
      _id: String(userId),
      name,
      email: `${name.toLowerCase().replace(/\s+/g, ".")}@example.com`,
    },
    academicYear: "2026-27",
  });

  const requesterReq = reqFor(requesterId, "Requester One");
  const approverReq = reqFor(approverId, "Approver One");
  const otherReq = reqFor(otherStaffId, "Other Staff");
  const schoolAdminReq = {
    user: {
      school_id: String(schoolId),
      role: "school_admin",
      name: "School Admin",
      email: "school@admin.com",
    },
    academicYear: "2026-27",
  };

  let scenario = 0;
  const createPaidScenario = async () => {
    scenario += 1;
    const headId = new mongoose.Types.ObjectId();
    const due = await FeeNewDue.create({
      schoolId,
      academicYear: "2026-27",
      assignmentId: new mongoose.Types.ObjectId(),
      planLineId: new mongoose.Types.ObjectId(),
      studentId,
      classId,
      headId,
      headName: "Verify Refund Head",
      label: `Verify Refund Head · ${scenario}`,
      originalPaise: 5000,
      netPaise: 5000,
      paidPaise: 5000,
      outstandingPaise: 0,
      status: "paid",
      dueDate: new Date("2026-04-10T00:00:00.000Z"),
    });
    const payment = await FeeNewPayment.create({
      schoolId,
      academicYear: "2026-27",
      studentId,
      receiptNo: `FNRCP-VERIFY-${scenario}`,
      grossPaise: 5000,
      discountPaise: 0,
      amountPaise: 5000,
      allocatedPaise: 5000,
      refundedPaise: 0,
      paymentMode: "Cash",
      paymentDate: new Date("2026-11-29T00:00:00.000Z"),
      idempotencyKey: `verify-payment-${scenario}`,
      status: "settled",
    });
    const allocation = await FeeNewPaymentAllocation.create({
      schoolId,
      academicYear: "2026-27",
      paymentId: payment._id,
      studentId,
      dueId: due._id,
      headId,
      amountPaise: 5000,
      refundedPaise: 0,
      netPaise: 5000,
      status: "active",
    });
    return { due, payment, allocation };
  };

  const requestRefund = (paid, suffix) =>
    createRefund(requesterReq, {
      paymentId: String(paid.payment._id),
      type: "refund",
      allocations: [
        { allocationId: String(paid.allocation._id), amountPaise: 1000 },
      ],
      reason: "Verification refund",
      approverId: String(approverId),
      idempotencyKey: `verify-refund-request-${suffix}`,
    });

  const assertNoMoneyMoved = async (paid) => {
    const payment = await FeeNewPayment.findById(paid.payment._id).lean();
    const allocation = await FeeNewPaymentAllocation.findById(paid.allocation._id).lean();
    const due = await FeeNewDue.findById(paid.due._id).lean();
    assert.equal(payment.refundedPaise, 0);
    assert.equal(allocation.refundedPaise, 0);
    assert.equal(due.refundedPaise, 0);
  };

  try {
    const paid = await createPaidScenario();
    const request = await requestRefund(paid, "approve");
    assert.equal(request.status, "pending");
    assert.equal(String(request.approverId), String(approverId));
    await assertNoMoneyMoved(paid);

    const processed = await approveRefund(approverReq, request._id);
    assert.equal(processed.status, "processed");
    assert.equal(processed.approvedBy, "Approver One");
    const paymentAfter = await FeeNewPayment.findById(paid.payment._id).lean();
    const allocationAfter = await FeeNewPaymentAllocation.findById(paid.allocation._id).lean();
    const dueAfter = await FeeNewDue.findById(paid.due._id).lean();
    assert.equal(paymentAfter.refundedPaise, 1000);
    assert.equal(allocationAfter.refundedPaise, 1000);
    assert.equal(dueAfter.refundedPaise, 1000);
    console.log("PASS selected approver approval posts the refund");
  } catch (error) {
    failed = true;
    console.error("FAIL selected approver approval:", error?.stack || error);
  }

  try {
    const paid = await createPaidScenario();
    const request = await requestRefund(paid, "unauthorized");
    await assert.rejects(
      () => approveRefund(otherReq, request._id),
      (error) => error?.status === 403,
    );
    await assertNoMoneyMoved(paid);

    const rejected = await rejectRefund(approverReq, request._id, {
      reason: "Verification rejection",
    });
    assert.equal(rejected.status, "rejected");
    assert.equal(await FeeNewRefund.findById(request._id), null);
    await assertNoMoneyMoved(paid);
    console.log("PASS non-approver denied and rejection keeps money untouched");
  } catch (error) {
    failed = true;
    console.error("FAIL reviewer guard/rejection:", error?.stack || error);
  }

  try {
    const paid = await createPaidScenario();
    const request = await requestRefund(paid, "school-admin");
    const processed = await approveRefund(schoolAdminReq, request._id);
    assert.equal(processed.status, "processed");
    assert.equal(processed.approvedBy, "School Admin");
    const paymentAfter = await FeeNewPayment.findById(paid.payment._id).lean();
    assert.equal(paymentAfter.refundedPaise, 1000);
    console.log("PASS school admin approval posts the refund");
  } catch (error) {
    failed = true;
    console.error("FAIL school admin approval:", error?.stack || error);
  }
} finally {
  await mongoose.disconnect();
  await replSet.stop();
}

if (failed) process.exitCode = 1;
