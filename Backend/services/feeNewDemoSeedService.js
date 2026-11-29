/**
 * Idempotent sample-data loader for the isolated merged fee workspace.
 *
 * Only fee-new collections are written. Student and Class are read-only and
 * are used solely to pick real demo targets for the active school/session.
 * Every step is keyed deterministically, so a retry before the completion
 * marker is written cannot duplicate the sample data.
 */
import mongoose from "mongoose";

import Class from "../models/class.js";
import FeeNewAssignment from "../models/feeNewAssignment.js";
import FeeNewAuditLog from "../models/feeNewAuditLog.js";
import FeeNewCategory from "../models/feeNewCategory.js";
import FeeNewConcession from "../models/feeNewConcession.js";
import FeeNewDiscountRule from "../models/feeNewDiscountRule.js";
import FeeNewDue from "../models/feeNewDue.js";
import FeeNewHead from "../models/feeNewHead.js";
import FeeNewInstallmentPlan from "../models/feeNewInstallmentPlan.js";
import FeeNewPayment from "../models/feeNewPayment.js";
import FeeNewPaymentAllocation from "../models/feeNewPaymentAllocation.js";
import FeeNewRefund from "../models/feeNewRefund.js";
import FeeNewServiceEnrollment from "../models/feeNewServiceEnrollment.js";
import FeeNewStructureVersion from "../models/feeNewStructureVersion.js";
import Staff from "../models/staff.js";
import Student from "../models/student.js";

import {
  approveAssignment,
  approveRefund,
  collectFee,
  createAssignment,
  createConcession,
  createRefund,
  generateDues,
  publishStructure,
  writeFeeNewAudit,
} from "./feeNewService.js";
import { fromPaise, splitPaise } from "../utils/feeNewMoney.js";
import { feeFrequencyMeta } from "../utils/feeInstallments.js";
import {
  academicYearFromReq,
  badRequest,
  schoolIdFromReq,
} from "../utils/feeNewUtils.js";

const SEED_VERSION = "merged-workspace-v3";
const MARKER_ACTION = "demo_seed_completed";
const MARKER_ENTITY_TYPE = "FeeNewSeed";

const CATEGORY_NAMES = ["Demo Tuition", "Demo Services"];
const CATEGORY_CODES = ["DEMO-TUITION", "DEMO-SERVICES"];
const HEAD_NAMES = [
  "Demo Registration Fee",
  "Demo Tuition Fee",
  "Demo Lab Fee",
  "Demo Transport Fee",
];
const HEAD_CODES = [
  "DEMO-REGISTRATION-FEE",
  "DEMO-TUITION-FEE",
  "DEMO-LAB-FEE",
  "DEMO-TRANSPORT-FEE",
];
const STRUCTURE_NAME = "Demo Merged Fee Structure v3";
const PLAN_NAME = "Demo Merged Installment Plan v3";
const RULE_NAME = "Demo Merged Discount Rule";
const CONCESSION_REASON = "Demo merged fee concession";

/** Small, easy-to-explain amounts; all values are integer paise. */
const HEAD_AMOUNTS_PAISE = [5000, 100000, 20000, 10000]; // ₹50 / ₹1,000 / ₹200 / ₹100
const DISCOUNT_PAISE = 5000; // ₹50 discount on the lab head
const PAYMENT_PAISE = 5000; // ₹50 sample receipt
const CONCESSION_PAISE = 2500; // ₹25 sample concession

const DAY_MS = 24 * 60 * 60 * 1000;

const markerEntityId = (year) => `${SEED_VERSION}:${year}`;
const enrollmentRef = (year, studentId) =>
  `${SEED_VERSION}:${year}:transport:${studentId}`;
const paymentKey = (year, studentId) =>
  `${SEED_VERSION}:${year}:payment:${studentId}`;
const reversalKey = (year, studentId) =>
  `${SEED_VERSION}:${year}:reversal:${studentId}`;

/** Atomic insert-only upsert: an existing row is never overwritten. */
const upsert = (Model, filter, values) =>
  Model.findOneAndUpdate(
    filter,
    { $setOnInsert: values },
    { new: true, upsert: true },
  );

/**
 * Pick up to three real students that share one valid class. Sharing a class
 * keeps the demo to a single published structure, as promised by the contract.
 */
async function findDemoStudents(schoolId, { strict = false } = {}) {
  const candidates = await Student.find({
    schoolId,
    classId: { $exists: true, $ne: null },
  })
    .sort({ _id: 1 })
    .select("_id classId")
    .lean();

  if (!candidates.length) {
    if (strict) {
      throw badRequest("Add at least one student before loading sample data.");
    }
    return [];
  }

  const classIds = [...new Set(candidates.map((s) => String(s.classId)))];
  const classes = await Class.find({ schoolId, _id: { $in: classIds } })
    .select("_id")
    .lean();
  const validClassIds = new Set(classes.map((klass) => String(klass._id)));

  const grouped = new Map();
  for (const student of candidates) {
    const key = String(student.classId);
    if (!validClassIds.has(key)) continue;
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key).push(student);
  }
  if (!grouped.size) {
    if (strict) {
      throw badRequest(
        "Add at least one student with a valid class before loading sample data.",
      );
    }
    return [];
  }

  const classId = [...grouped.keys()].sort(
    (a, b) => grouped.get(b).length - grouped.get(a).length || a.localeCompare(b),
  )[0];
  return grouped
    .get(classId)
    .slice(0, 3)
    .map((student) => ({ _id: student._id, classId: student.classId }));
}

/** DB-backed counts, reused for both first and repeat responses. */
async function readCounts(schoolId, academicYear, students) {
  const studentIds = students.map((student) => student._id);
  const structure = await FeeNewStructureVersion.findOne({
    schoolId,
    academicYear,
    name: STRUCTURE_NAME,
  })
    .select("_id")
    .lean();
  const assignmentIds = structure
    ? (
        await FeeNewAssignment.find({
          schoolId,
          academicYear,
          structureVersionId: structure._id,
        })
          .select("_id")
          .lean()
      ).map((assignment) => assignment._id)
    : [];

  const [
    categories,
    heads,
    structures,
    plans,
    discountRules,
    enrollments,
    assignments,
    dues,
    payments,
    refunds,
    concessions,
  ] = await Promise.all([
    FeeNewCategory.countDocuments({ schoolId, name: { $in: CATEGORY_NAMES } }),
    FeeNewHead.countDocuments({ schoolId, name: { $in: HEAD_NAMES } }),
    FeeNewStructureVersion.countDocuments({
      schoolId,
      academicYear,
      name: STRUCTURE_NAME,
    }),
    FeeNewInstallmentPlan.countDocuments({
      schoolId,
      academicYear,
      name: PLAN_NAME,
    }),
    FeeNewDiscountRule.countDocuments({
      schoolId,
      academicYear,
      name: RULE_NAME,
    }),
    FeeNewServiceEnrollment.countDocuments({
      schoolId,
      academicYear,
      referenceNo: { $in: studentIds.map((id) => enrollmentRef(academicYear, id)) },
    }),
    FeeNewAssignment.countDocuments({
      schoolId,
      academicYear,
      _id: { $in: assignmentIds },
    }),
    FeeNewDue.countDocuments({
      schoolId,
      academicYear,
      assignmentId: { $in: assignmentIds },
    }),
    FeeNewPayment.countDocuments({
      schoolId,
      academicYear,
      idempotencyKey: { $in: studentIds.map((id) => paymentKey(academicYear, id)) },
    }),
    FeeNewRefund.countDocuments({
      schoolId,
      academicYear,
      idempotencyKey: { $in: studentIds.map((id) => reversalKey(academicYear, id)) },
    }),
    FeeNewConcession.countDocuments({
      schoolId,
      academicYear,
      studentId: { $in: studentIds },
      reason: CONCESSION_REASON,
    }),
  ]);

  return {
    students: studentIds.length,
    categories,
    heads,
    structures,
    plans,
    discountRules,
    enrollments,
    assignments,
    dues,
    payments,
    refunds,
    concessions,
  };
}

async function seedOnce(req, schoolId, academicYear, students) {
  const now = Date.now();
  const classId = students[0].classId;

  // Masters: unique on (schoolId, name) / (schoolId, academicYear, name).
  const categories = await Promise.all(
    CATEGORY_NAMES.map((name, index) =>
      upsert(
        FeeNewCategory,
        { schoolId, name },
        {
          schoolId,
          name,
          code: CATEGORY_CODES[index],
          description: "Sample category for the merged fee workspace",
          active: true,
        },
      ),
    ),
  );

  const heads = await Promise.all(
    HEAD_NAMES.map((name, index) =>
      upsert(
        FeeNewHead,
        { schoolId, name },
        {
          schoolId,
          name,
          code: HEAD_CODES[index],
          description: "Sample fee head for the merged fee workspace",
          categoryId: (index === 3 ? categories[1] : categories[0])._id,
          serviceType: index === 3 ? "transport" : "none",
          collectionType: index === 0 ? "One Time" : "Recurring",
          active: true,
        },
      ),
    ),
  );
  const [registrationHead, tuitionHead, labHead, transportHead] = heads;

  const rule = await upsert(
    FeeNewDiscountRule,
    { schoolId, academicYear, name: RULE_NAME },
    {
      schoolId,
      academicYear,
      name: RULE_NAME,
      description: "Flat sample discount applied to the lab fee head",
      type: "flat",
      valuePaise: DISCOUNT_PAISE,
      rateBasisPoints: null,
      appliesToHeadIds: [labHead._id],
      studentCategory: "",
      fromDate: null,
      toDate: null,
      active: true,
    },
  );

  // One published structure for the selected students' shared class.
  const structureFilter = {
    schoolId,
    academicYear,
    classId,
    name: STRUCTURE_NAME,
  };
  let structure = await FeeNewStructureVersion.findOne(structureFilter);
  if (!structure) {
    structure = new FeeNewStructureVersion({
      ...structureFilter,
      description: "Sample fee structure for the merged workspace",
      status: "Draft",
      version: 0,
      targetType: "class",
      lines: [registrationHead, tuitionHead, labHead, transportHead].map(
        (head, index) => {
          const oneTime = head.collectionType === "One Time";
          const frequency = oneTime ? null : "half-yearly";
          const count = oneTime ? 1 : feeFrequencyMeta(frequency).count;
          return {
            headId: head._id,
            headName: head.name,
            serviceType: head.serviceType,
            collectionType: head.collectionType || "Recurring",
            amountPaise: HEAD_AMOUNTS_PAISE[index],
            frequency,
            installmentAmountPaise: splitPaise(
              HEAD_AMOUNTS_PAISE[index],
              count,
            )[0],
            dueDate: new Date(now + 14 * DAY_MS),
            lateFee: {
              enabled: index === 2,
              amountPaise: index === 2 ? 1000 : 0,
              frequency: "monthly",
            },
            appliesTo: "All",
          };
        },
      ),
    });
    await structure.save();
  }
  if (structure.status === "Draft") {
    structure = await publishStructure(req, structure._id);
  } else if (structure.status !== "Published") {
    throw badRequest("The sample fee structure is not available for publishing");
  }

  // One two-line installment plan; null amounts derive from each assignment.
  const plan = await upsert(
    FeeNewInstallmentPlan,
    { schoolId, academicYear, name: PLAN_NAME },
    {
      schoolId,
      academicYear,
      name: PLAN_NAME,
      description: "Two sample installments; the registration head is one-time in installment 1",
      mode: "overall",
      lines: [
        { label: "Installment 1", installmentNo: 1, dueDate: new Date(now + 14 * DAY_MS) },
        { label: "Installment 2", installmentNo: 2, dueDate: new Date(now + 30 * DAY_MS) },
      ].map((line) => ({
        _id: new mongoose.Types.ObjectId(),
        headId: null,
        label: line.label,
        installmentNo: line.installmentNo,
        dueDate: line.dueDate,
        amountPaise: null,
        serviceStart: null,
        serviceEnd: null,
        prorate: false,
      })),
      active: true,
    },
  );

  // Transport enrollment makes the transport head eligible for due generation.
  for (const student of students) {
    const referenceNo = enrollmentRef(academicYear, student._id);
    await upsert(
      FeeNewServiceEnrollment,
      {
        schoolId,
        academicYear,
        studentId: student._id,
        type: "transport",
        referenceNo,
      },
      {
        schoolId,
        academicYear,
        studentId: student._id,
        type: "transport",
        route: "Demo Route",
        pickupPoint: "Demo Stop",
        roomType: "",
        messPlan: "",
        startDate: new Date(now - 45 * DAY_MS),
        endDate: null,
        active: true,
        referenceNo,
      },
    );
  }

  // Assignments + approvals. Reuse any earlier draft instead of cloning it.
  const assignments = [];
  for (const student of students) {
    let assignment = await FeeNewAssignment.findOne({
      schoolId,
      academicYear,
      studentId: student._id,
      structureVersionId: structure._id,
      planId: plan._id,
    });
    if (!assignment) {
      assignment = await createAssignment(req, {
        studentId: student._id,
        classId,
        structureVersionId: structure._id,
        planId: plan._id,
        startDate: new Date(now - 30 * DAY_MS),
        discounts: [
          {
            ruleId: rule._id,
            headId: labHead._id,
            reason: "Sample merit discount",
          },
        ],
      });
    }
    if (assignment.approval.status !== "approved") {
      assignment = await approveAssignment(req, assignment._id);
    }
    assignments.push(assignment);
  }
  const assignmentIds = assignments.map((assignment) => assignment._id);

  // One-time heads appear in the first installment only; recurring heads
  // appear in every installment. Used only to skip redundant regeneration.
  const oneTimeHeadCount = structure.lines.filter(
    (line) => line.collectionType === "One Time",
  ).length;
  const expectedDues =
    plan.lines.length * (structure.lines.length - oneTimeHeadCount) +
    oneTimeHeadCount;
  for (const assignment of assignments) {
    const existing = await FeeNewDue.countDocuments({
      schoolId,
      academicYear,
      assignmentId: assignment._id,
    });
    if (existing !== expectedDues) {
      await generateDues(req, { assignmentId: assignment._id });
    }
  }

  // One settled receipt for the first demo student.
  const primaryStudentId = students[0]._id;
  const receiptKey = paymentKey(academicYear, primaryStudentId);
  let payment = await FeeNewPayment.findOne({
    schoolId,
    academicYear,
    idempotencyKey: receiptKey,
  });
  if (!payment) {
    const payableDue = await FeeNewDue.findOne({
      schoolId,
      academicYear,
      studentId: primaryStudentId,
      assignmentId: { $in: assignmentIds },
      status: { $ne: "cancelled" },
      outstandingPaise: { $gte: PAYMENT_PAISE },
    }).sort({ dueDate: 1 });
    if (!payableDue) {
      throw badRequest("Sample dues are not available for the demo receipt");
    }
    payment = await collectFee(req, {
      studentId: primaryStudentId,
      amount: String(fromPaise(PAYMENT_PAISE)),
      paymentMode: "Cash",
      idempotencyKey: receiptKey,
      allocation: [{ dueId: payableDue._id, amountPaise: PAYMENT_PAISE }],
      remarks: "Sample receipt for the merged fee workspace",
    });
  }

  // One one-off concession, preferring a second student when available.
  const concessionStudentId = (students[1] || students[0])._id;
  const existingConcession = await FeeNewConcession.findOne({
    schoolId,
    academicYear,
    studentId: concessionStudentId,
    reason: CONCESSION_REASON,
  });
  if (!existingConcession) {
    const eligibleDue = await FeeNewDue.findOne({
      schoolId,
      academicYear,
      studentId: concessionStudentId,
      status: { $ne: "cancelled" },
      outstandingPaise: { $gte: CONCESSION_PAISE },
    }).sort({ dueDate: 1 });
    if (!eligibleDue) {
      throw badRequest(
        "No outstanding sample dues are available for the demo concession",
      );
    }
    await createConcession(req, {
      studentId: concessionStudentId,
      amountPaise: CONCESSION_PAISE,
      reason: CONCESSION_REASON,
    });
  }

  // One full reversal of the sample receipt (a refund/reversal demo).
  // Refund requests now require an active employee approver; seed the reversal
  // only when the school has one, and carry it through approval so the posted
  // money movement matches the request workflow used by the UI.
  const approver = await Staff.findOne(
    { schoolId, status: "Active" },
    "_id fullName",
  ).lean();
  if (approver) {
    const refundIdempotencyKey = reversalKey(academicYear, primaryStudentId);
    let existingRefund = await FeeNewRefund.findOne({
      schoolId,
      academicYear,
      idempotencyKey: refundIdempotencyKey,
    });
    if (!existingRefund) {
      const allocations = await FeeNewPaymentAllocation.find({
        schoolId,
        academicYear,
        paymentId: payment._id,
      });
      if (!allocations.length) {
        throw badRequest("The sample receipt has no allocations to reverse");
      }
      existingRefund = await createRefund(req, {
        paymentId: payment._id,
        type: "reversal",
        reason: "Sample payment reversal for the merged fee workspace",
        idempotencyKey: refundIdempotencyKey,
        approverId: approver._id,
        allocations: allocations.map((allocation) => ({
          allocationId: allocation._id,
          amountPaise: Number(allocation.netPaise),
        })),
      });
    }
    if (existingRefund.status === "pending") {
      await approveRefund(req, existingRefund._id, {});
    }
  }
}

/**
 * Load sample data once per school + academic session.
 * Request body is deliberately never read.
 */
export async function seedMergedDemoData(req) {
  const schoolId = schoolIdFromReq(req);
  const academicYear = academicYearFromReq(req);

  const marker = await FeeNewAuditLog.findOne({
    schoolId,
    academicYear,
    action: MARKER_ACTION,
    entityType: MARKER_ENTITY_TYPE,
    entityId: markerEntityId(academicYear),
  }).lean();

  if (marker) {
    const students = await findDemoStudents(schoolId);
    return {
      seeded: false,
      alreadySeeded: true,
      academicYear,
      counts: await readCounts(schoolId, academicYear, students),
      message: "Sample fee data is already loaded for this academic session.",
    };
  }

  const students = await findDemoStudents(schoolId, { strict: true });
  await seedOnce(req, schoolId, academicYear, students);

  // Written last: a failed step leaves no marker, so the next call repairs it.
  await writeFeeNewAudit(req, {
    action: MARKER_ACTION,
    entityType: MARKER_ENTITY_TYPE,
    entityId: markerEntityId(academicYear),
    summary: `Loaded sample fee data for ${students.length} student(s)`,
  });

  return {
    seeded: true,
    alreadySeeded: false,
    academicYear,
    counts: await readCounts(schoolId, academicYear, students),
    message: `Sample fee data loaded for ${students.length} student(s).`,
  };
}
