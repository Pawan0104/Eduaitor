/**
 * Business logic for the isolated fee-new module.
 * The legacy fee controller/models/routes are never imported here.
 */
import { createHash } from "node:crypto";

import mongoose from "mongoose";

import FeeNewAssignment from "../models/feeNewAssignment.js";
import FeeNewAuditLog from "../models/feeNewAuditLog.js";
import FeeNewConcession from "../models/feeNewConcession.js";
import FeeNewCounter from "../models/feeNewCounter.js";
import FeeNewDiscountApproval from "../models/feeNewDiscountApproval.js";
import FeeNewDiscountRule from "../models/feeNewDiscountRule.js";
import FeeNewDue from "../models/feeNewDue.js";
import FeeNewGroup from "../models/feeNewGroup.js";
import FeeNewHead from "../models/feeNewHead.js";
import FeeNewInstallmentPlan from "../models/feeNewInstallmentPlan.js";
import FeeNewPayment from "../models/feeNewPayment.js";
import FeeNewPaymentAllocation from "../models/feeNewPaymentAllocation.js";
import FeeNewRefund from "../models/feeNewRefund.js";
import FeeNewServiceEnrollment from "../models/feeNewServiceEnrollment.js";
import FeeNewStructureVersion from "../models/feeNewStructureVersion.js";
import Class from "../models/class.js";
import School from "../models/school.js";
import Staff from "../models/staff.js";
import Student from "../models/student.js";
import StudentGroup from "../models/studentGroup.js";

import {
  requirePaise,
  sumPaise,
  toPaise,
  splitPaise,
} from "../utils/feeNewMoney.js";
import {
  academicYearFromReq,
  actorFromReq,
  badRequest,
  conflict,
  forbidden,
  notFound,
  optionalDate,
  optionalObjectId,
  requireObjectId,
  requireString,
  schoolIdFromReq,
  uniqueIds,
  windowsOverlap,
  prorateRatio,
} from "../utils/feeNewUtils.js";
import {
  addFeeFrequency,
  feeDueDateForPeriod,
  feeFrequencyMeta,
} from "../utils/feeInstallments.js";
import { withFeeNewTransaction } from "./feeNewTransaction.js";
import {
  paymentModeRequiresUtr,
  readFeePaymentModes,
} from "../utils/feePaymentModes.js";

// Local convenience: Mongo options always carry the active transaction.
const opts = (session) => (session ? { session } : {});

/** Stable ObjectId for generated dues that do not have a plan line. */
const deterministicObjectId = (key) =>
  new mongoose.Types.ObjectId(
    createHash("md5").update(String(key)).digest("hex").slice(0, 24),
  );

/** Append an audit row. Only the sanitized actor summary is persisted. */
export async function writeFeeNewAudit(req, details, session = null) {
  const schoolId = schoolIdFromReq(req);
  const doc = new FeeNewAuditLog({
    schoolId,
    academicYear: academicYearFromReq(req),
    action: details.action,
    entityType: details.entityType,
    entityId: String(details.entityId || ""),
    actor: actorFromReq(req),
    summary: details.summary || "",
    at: new Date(),
  });
  await doc.save(opts(session));
  return doc;
}

async function findOwned(Model, id, schoolId, label, session = null) {
  const doc = await Model.findOne(
    { _id: requireObjectId(id, label), schoolId },
    null,
    opts(session),
  );
  if (!doc) throw notFound(`${label} not found`);
  return doc;
}

const DAY_IN_MS = 24 * 60 * 60 * 1000;
const LATE_FEE_PERIOD_DAYS = { daily: 1, weekly: 7, monthly: 30 };

const asOfDate = (value) => {
  const date = value ? new Date(value) : new Date();
  return Number.isNaN(date.getTime()) ? new Date() : date;
};

const utcDay = (value) => {
  const date = new Date(value);
  return Date.UTC(
    date.getUTCFullYear(),
    date.getUTCMonth(),
    date.getUTCDate(),
  );
};

/** Whole overdue days, counted from the calendar day after the due date. */
export function lateFeeOverdueDays(due, asOf = new Date()) {
  if (!due?.dueDate || String(due?.status || "").toLowerCase() === "cancelled") {
    return 0;
  }
  const dueTime = utcDay(due.dueDate);
  const nowTime = utcDay(asOfDate(asOf));
  if (!Number.isFinite(dueTime)) return 0;
  return Math.max(0, Math.floor((nowTime - dueTime) / DAY_IN_MS));
}

/**
 * Accrued late fee from the frozen structure line. `amountPaise` is charged
 * once per configured period (daily / weekly / 30-day month).
 */
export function lateFeeAssessmentPaise(due, asOf = new Date()) {
  if (!due?.lateFee?.enabled) return 0;
  const amountPaise = Number(due.lateFee.amountPaise || 0);
  if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0) return 0;
  const frequency = String(due.lateFee.frequency || "monthly").toLowerCase();
  const periodDays = LATE_FEE_PERIOD_DAYS[frequency] || 30;
  const days = lateFeeOverdueDays(due, asOf);
  if (days <= 0) return 0;
  return amountPaise * Math.ceil(days / periodDays);
}

/** Late fee still payable after waivers, collections and refunds. */
export function lateFeePayablePaise(due, asOf = new Date()) {
  const assessed = lateFeeAssessmentPaise(due, asOf);
  const waived = Number(due?.lateFeeWaivedPaise || 0);
  const paid = Number(due?.lateFeePaidPaise || 0);
  const refunded = Number(due?.lateFeeRefundedPaise || 0);
  return Math.max(0, assessed - waived - paid + refunded);
}

/** Base balance only. Assignment discounts are frozen into `netPaise`. */
export function baseOutstandingPaise(due) {
  // A cancelled due (e.g. its structure was unpublished) must never add to a
  // student's payable fee, even if its original netPaise is still stored.
  if (String(due?.status || "").toLowerCase() === "cancelled") return 0;
  return Math.max(
    0,
    Number(due?.netPaise || 0) -
      Number(due?.concessionPaise || 0) -
      Number(due?.paidPaise || 0) +
      Number(due?.refundedPaise || 0),
  );
}

/** Status is derived from the payable balance + dueDate (never client input). */
export function deriveDueStatus(due) {
  // Preserve an explicit cancellation instead of re-deriving overdue/pending.
  if (String(due?.status || "").toLowerCase() === "cancelled") return "cancelled";
  const outstanding = Number(due.outstandingPaise || 0);
  const paid =
    Number(due.paidPaise || 0) + Number(due.lateFeePaidPaise || 0);
  const refunded =
    Number(due.refundedPaise || 0) + Number(due.lateFeeRefundedPaise || 0);
  if (outstanding <= 0) return "paid";
  const dueDate = due.dueDate ? new Date(due.dueDate).getTime() : NaN;
  if (Number.isFinite(dueDate) && dueDate < Date.now()) return "overdue";
  if (paid - refunded > 0) return "partial";
  return "pending";
}

/** Authoritative payable balance: base dues + unpaid assessed late fee. */
export function dueOutstandingPaise(due, asOf = new Date()) {
  if (String(due?.status || "").toLowerCase() === "cancelled") return 0;
  return baseOutstandingPaise(due) + lateFeePayablePaise(due, asOf);
}

/** Response shape used by listDues; keeps stored balances in sync with time. */
export function serializeDue(due, asOf = new Date()) {
  const plain = typeof due.toObject === "function" ? due.toObject() : { ...due };
  const lateFeeDays = lateFeeOverdueDays(plain, asOf);
  const lateFeeAssessedPaise = lateFeeAssessmentPaise(plain, asOf);
  const isCancelled = String(plain.status || "").toLowerCase() === "cancelled";
  const lateFeePaise = isCancelled ? 0 : lateFeePayablePaise(plain, asOf);
  const dueBaseOutstandingPaise = baseOutstandingPaise(plain);
  const outstandingPaise = dueBaseOutstandingPaise + lateFeePaise;
  return {
    ...plain,
    lateFeeDays,
    lateFeeAssessedPaise,
    lateFeePaise,
    baseOutstandingPaise: dueBaseOutstandingPaise,
    outstandingPaise,
    payablePaise: outstandingPaise,
    status: deriveDueStatus({ ...plain, outstandingPaise }),
  };
}

/** Persist the derived balance, late-fee snapshot and status for one due. */
async function syncDueAmounts(due, session = null, asOf = new Date()) {
  const plain =
    typeof due.toObject === "function" ? due.toObject() : { ...due };
  const assessed = lateFeeAssessmentPaise(plain, asOf);
  const days = lateFeeOverdueDays(plain, asOf);
  const isCancelled = String(plain.status || "").toLowerCase() === "cancelled";
  const dueBaseOutstandingPaise = baseOutstandingPaise(plain);
  const outstandingPaise = isCancelled
    ? 0
    : dueBaseOutstandingPaise + lateFeePayablePaise(plain, asOf);
  const status = deriveDueStatus({ ...plain, outstandingPaise });
  await FeeNewDue.updateOne(
    { _id: due._id, schoolId: due.schoolId },
    {
      $set: {
        baseOutstandingPaise: dueBaseOutstandingPaise,
        lateFeeAssessedPaise: assessed,
        lateFeeDays: days,
        lateFeeLastAssessedOn: asOfDate(asOf),
        outstandingPaise,
        status,
      },
    },
    opts(session),
  );
  return outstandingPaise;
}

const hasMoneyValue = (value) =>
  value !== undefined && value !== null && value !== "";

/** Accept both one UTR and the multi-UTR array sent by the collection form. */
function parseUtrList(body = {}) {
  const raw = Array.isArray(body.utrs)
    ? body.utrs
    : body.utr
      ? [body.utr]
      : [];
  const list = [
    ...new Set(
      raw
        .map((item) => String(item ?? "").trim())
        .filter((item) => Boolean(item)),
    ),
  ];
  if (list.some((item) => item.length > 120)) {
    throw badRequest("UTR cannot be longer than 120 characters");
  }
  return list;
}

/**
 * Money parsers used at API boundaries. The money helpers throw plain Errors
 * by design, so every client-supplied amount is normalised to a FeeNewError
 * (HTTP 400) here instead of leaking through as an opaque HTTP 500.
 */
function parsePaiseValue(value, field, { allowNegative = false } = {}) {
  try {
    return requirePaise(value, { allowNegative, field });
  } catch (error) {
    throw badRequest(error?.message || `Invalid ${field}`);
  }
}

function parseRupeeValue(value, field, { allowNegative = false } = {}) {
  // Older clients send numeric rupee amounts. Floating-point arithmetic can
  // produce values such as 0.30000000000000004; round them to whole paise.
  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      throw badRequest(`${field} must be a valid amount`);
    }
    const paise = Math.round(value * 100);
    if (!Number.isSafeInteger(paise)) {
      throw badRequest(`${field} is too large`);
    }
    if (paise < 0 && !allowNegative) {
      throw badRequest(`${field} cannot be negative`);
    }
    return paise;
  }

  try {
    return toPaise(value, { allowNegative, field });
  } catch (error) {
    throw badRequest(error?.message || `Invalid ${field}`);
  }
}

/** Accept either an explicit paise integer or a rupee amount. */
function parseMoneyAmount(body, field = "amount", options = {}) {
  if (hasMoneyValue(body?.amountPaise)) {
    return parsePaiseValue(body.amountPaise, "amountPaise", options);
  }
  return parseRupeeValue(body?.[field], field, options);
}

/** Largest-remainder split weighted by integer paise values. */
function splitPaiseByWeight(totalPaise, weights) {
  if (!weights.length) return splitPaise(totalPaise, 1);
  const safeWeights = weights.map((w) => Math.max(0, Number(w) || 0));
  const sumWeights = sumPaise(safeWeights, { allowNegative: false });
  if (sumWeights <= 0) return splitPaise(totalPaise, safeWeights.length);

  const exact = safeWeights.map(
    (weight) => (totalPaise * weight) / sumWeights,
  );
  const floors = exact.map((value) => Math.floor(value));
  let remainder = totalPaise - floors.reduce((a, b) => a + b, 0);
  const order = exact
    .map((value, index) => ({ index, frac: value - Math.floor(value) }))
    .sort((a, b) => b.frac - a.frac);

  for (let i = 0; remainder > 0 && i < order.length; i += 1, remainder -= 1) {
    floors[order[i].index] += 1;
  }
  return floors;
}

/**
 * A structure that is no longer Published must stop contributing to student
 * fees: close its assignments and cancel their fully unpaid dues. Dues that
 * already have payments stay untouched so receipts and allocations survive.
 * Returns the affected student ids so the caller can re-apply the current
 * published mapping.
 */
export async function closeAssignmentsForUnpublishedStructure(
  req,
  structureVersionId,
  reason = "Fee structure unpublished",
) {
  const schoolId = schoolIdFromReq(req);
  const structureId = requireObjectId(structureVersionId, "structureVersionId");
  const assignments = await FeeNewAssignment.find(
    { schoolId, structureVersionId: structureId },
    "_id studentId",
  ).lean();
  if (!assignments.length) {
    return { assignments: 0, cancelledDues: 0, studentIds: [] };
  }
  const assignmentIds = assignments.map((row) => row._id);
  await FeeNewAssignment.updateMany(
    {
      schoolId,
      _id: { $in: assignmentIds },
      "approval.status": { $ne: "rejected" },
    },
    {
      $set: {
        "approval.status": "rejected",
        "approval.rejectedReason": reason,
        "approval.approvedBy": null,
        "approval.approvedAt": null,
      },
    },
  );
  // Only fully unpaid dues are cancelled; paid/partial dues keep their
  // payments and allocations for audit and receipts.
  const dueResult = await FeeNewDue.updateMany(
    {
      schoolId,
      assignmentId: { $in: assignmentIds },
      status: { $in: ["pending", "overdue"] },
      paidPaise: { $in: [0, null] },
      lateFeePaidPaise: { $in: [0, null] },
    },
    { $set: { status: "cancelled", outstandingPaise: 0 } },
  );
  return {
    assignments: assignmentIds.length,
    cancelledDues: dueResult.modifiedCount || 0,
    studentIds: [...new Set(assignments.map((row) => String(row.studentId)))],
  };
}

/** Publish a draft structure: validate, merge duplicate heads, freeze. */
export async function publishStructure(req, id) {
  const schoolId = schoolIdFromReq(req);
  const year = academicYearFromReq(req);
  const structure = await findOwned(
    FeeNewStructureVersion,
    id,
    schoolId,
    "Fee structure version",
  );

  if (structure.status === "Published") {
    throw conflict("Fee structure version is already published");
  }
  if (structure.status !== "Draft") {
    throw conflict("Only draft fee structure versions can be published");
  }
  if (!structure.lines.length) {
    throw badRequest("Add at least one fee head before publishing");
  }

  const headIds = uniqueIds(
    structure.lines.map((line) => line.headId),
    "fee head",
  );
  const heads = await FeeNewHead.find(
    { schoolId, _id: { $in: headIds }, active: true },
    null,
    opts(null),
  );
  const headMap = new Map(heads.map((head) => [String(head._id), head]));

  const merged = new Map();
  for (const line of structure.lines) {
    const head = headMap.get(String(line.headId));
    if (!head) throw badRequest("A fee head on this structure is invalid or inactive");

    const amountPaise = Number(line.amountPaise);
    if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0) {
      throw badRequest("Every fee head amount must be a positive integer paise value");
    }
    const oneTime = (head.collectionType || "Recurring") === "One Time";
    const frequency = oneTime ? null : line.frequency || "annually";

    const rawDueDay = Number(line.dueDay);
    const dueDay =
      Number.isInteger(rawDueDay) && rawDueDay >= 1 && rawDueDay <= 31
        ? rawDueDay
        : null;
    const derivedDueDate =
      dueDay &&
      feeDueDateForPeriod({
        academicYear: structure.academicYear || year,
        dueDay,
        frequency: oneTime ? "annually" : frequency,
        index: 0,
      });
    const dueDate = derivedDueDate || optionalDate(line.dueDate, "line dueDate");
    if (!dueDate) {
      throw badRequest("Every structure line needs a due day between 1 and 31");
    }
    const count = oneTime ? 1 : feeFrequencyMeta(frequency).count;
    const lateFee = {
      enabled: Boolean(line.lateFee?.enabled),
      amountPaise: Number(line.lateFee?.amountPaise || 0),
      frequency: line.lateFee?.frequency || "monthly",
    };
    if (lateFee.enabled && (!Number.isSafeInteger(lateFee.amountPaise) || lateFee.amountPaise <= 0)) {
      throw badRequest("Late fee amount must be greater than zero when enabled");
    }

    const key = String(head._id);
    const existing = merged.get(key);
    if (existing) {
      existing.amountPaise += amountPaise;
      existing.installmentAmountPaise = splitPaise(
        existing.amountPaise,
        oneTime ? 1 : feeFrequencyMeta(existing.frequency).count,
      )[0];
    } else {
      merged.set(key, {
        headId: head._id,
        headName: head.name,
        serviceType: head.serviceType,
        collectionType: head.collectionType || "Recurring",
        amountPaise,
        frequency,
        installmentAmountPaise: splitPaise(amountPaise, count)[0],
        dueDay,
        dueDate,
        lateFee,
        appliesTo: line.appliesTo || "All",
      });
    }
  }

  const targetFilter =
    structure.targetType === "group"
      ? { targetType: "group", groupId: structure.groupId }
      : structure.targetType === "studentGroup"
        ? { targetType: "studentGroup", studentGroupId: structure.studentGroupId }
        : { targetType: "class", classId: structure.classId };
  const latestPublished = await FeeNewStructureVersion.findOne(
    {
      schoolId,
      academicYear: structure.academicYear || year,
      ...targetFilter,
      status: "Published",
    },
    null,
    opts(null),
  )
    .sort({ version: -1 })
    .lean();

  // Only one version may stay published for a target. A second publish must
  // be explicit, then the previous version is archived.
  if (latestPublished && req.body?.replacePublished !== true) {
    throw conflict(
      `Version ${latestPublished.version} is already published for this fee structure. ` +
        "Only one version can stay published. Confirm to publish this version and archive the old one.",
    );
  }

  structure.lines = [...merged.values()];
  structure.version = (Number(latestPublished?.version) || 0) + 1;
  structure.status = "Published";
  structure.publishedAt = new Date();
  structure.publishedBy = actorFromReq(req);

  let targetClassIds = [];
  if (structure.targetType === "group") {
    const group = await FeeNewGroup.findOne(
      { _id: structure.groupId, schoolId, active: true },
      "classIds",
      opts(null),
    ).lean();
    if (!group) throw badRequest("Fee group on this structure is invalid");
    targetClassIds = (group.classIds || []).map(String);
  } else if (structure.targetType === "class") {
    targetClassIds = [String(structure.classId)];
  }

  if (structure.targetType === "studentGroup") {
    const studentGroup = await StudentGroup.findOne(
      { _id: structure.studentGroupId, schoolId },
      "classId groupType status",
      opts(null),
    ).lean();
    if (!studentGroup) throw badRequest("Student group on this structure is invalid");
  }

  const publishYear = structure.academicYear || year;
  const assignedIds = [];
  const assignmentTargets = [];

  await structure.save();

  if (latestPublished) {
    await FeeNewStructureVersion.updateOne(
      { _id: latestPublished._id, schoolId, status: "Published" },
      { $set: { status: "Archived" } },
    );
  }

  await withFeeNewTransaction(async (session) => {

    const studentQuery = structure.targetType === "studentGroup"
      ? { schoolId, studentGroupId: structure.studentGroupId }
      : { schoolId, classId: { $in: targetClassIds } };
    const students = await Student.find(
      studentQuery,
      "_id classId",
      opts(session),
    ).lean();

    for (const student of students) {
      let assignment = await FeeNewAssignment.findOne(
        {
          schoolId,
          studentId: student._id,
          structureVersionId: structure._id,
        },
        null,
        opts(session),
      );

      if (!assignment) {
        const snapshot = await buildAssignmentSnapshot({
          schoolId,
          studentId: student._id,
          classId: student.classId,
          structureVersionId: structure._id,
          optionalHeadIds: [],
          discounts: [],
          customAdjustments: [],
          session,
        });

        assignment = new FeeNewAssignment({
          schoolId,
          academicYear: publishYear,
          studentId: student._id,
          classId: student.classId,
          structureVersionId: snapshot.structure._id,
          planId: null,
          optionalHeadIds: [],
          startDate: null,
          discounts: snapshot.discountEntries,
          customAdjustments: snapshot.adjustmentEntries,
          snapshot: {
            structureVersionId: snapshot.structure._id,
            version: snapshot.structure.version,
            lines: snapshot.lines,
          },
          originalPaise: snapshot.originalPaise,
          discountPaise: snapshot.discountPaise,
          adjustmentPaise: snapshot.adjustmentPaise,
          netPaise: snapshot.netPaise,
          approval: {
            status: "approved",
            approvedBy: actorFromReq(req),
            approvedAt: new Date(),
            rejectedReason: "",
          },
          basedOnAssignmentId: null,
          remarks: "Auto-assigned when the fee structure was published",
        });
        await assignment.save(opts(session));
        assignedIds.push(assignment._id);
      } else if (assignment.approval?.status !== "approved") {
        // If this version was unpublished before, its unpaid dues were
        // cancelled. Remove those empty rows so due generation recreates them
        // for the re-published version instead of skipping them.
        if (assignment.approval?.status === "rejected") {
          await FeeNewDue.deleteMany(
            {
              schoolId,
              assignmentId: assignment._id,
              status: "cancelled",
              paidPaise: { $in: [0, null] },
              lateFeePaidPaise: { $in: [0, null] },
            },
            opts(session),
          );
        }
        assignment.approval = {
          status: "approved",
          approvedBy: actorFromReq(req),
          approvedAt: new Date(),
          rejectedReason: "",
        };
        await assignment.save(opts(session));
      }

      assignmentTargets.push({
        assignmentId: assignment._id,
        studentId: student._id,
      });
    }

    await writeFeeNewAudit(
      req,
      {
        action: "structure_published",
        entityType: "FeeNewStructureVersion",
        entityId: structure._id,
        summary: `Published version ${structure.version} with ${structure.lines.length} heads${latestPublished ? `; archived version ${latestPublished.version}` : ""}; auto-assigned ${assignedIds.length} student(s)`,
      },
      session,
    );
  });

  // The replaced version must stop adding to student fees. Do this after the
  // new assignments are committed so a failed publish never leaves students
  // without an active structure.
  if (latestPublished) {
    await closeAssignmentsForUnpublishedStructure(
      req,
      latestPublished._id,
      `Replaced by ${structure.name} v${structure.version}`,
    );
  }

  const autoAssignmentErrors = [];
  for (const target of assignmentTargets) {
    try {
      await generateDues(req, { assignmentId: String(target.assignmentId) });
      await Student.updateOne(
        { _id: target.studentId, schoolId },
        {
          $set: {
            groupFeeStatus: "generated",
            groupFeeStructureId: structure._id,
            groupFeeError: "",
          },
        },
      ).setOptions({ skipSession: true });
    } catch (error) {
      autoAssignmentErrors.push(
        `${target.assignmentId}: ${error?.message || "due generation failed"}`,
      );
      await Student.updateOne(
        { _id: target.studentId, schoolId },
        {
          $set: {
            groupFeeStatus: "failed",
            groupFeeStructureId: structure._id,
            groupFeeError: error?.message || "Due generation failed",
          },
        },
      ).setOptions({ skipSession: true });
    }
  }

  const result = structure.toObject();
  result.autoAssignedCount = assignedIds.length;
  result.autoGeneratedCount = assignmentTargets.length - autoAssignmentErrors.length;
  result.autoAssignmentErrors = autoAssignmentErrors;
  return result;
}

/** Ensure a published structure can be assigned to this student. */
async function assertStructureTargetMatches(structure, schoolId, classId, studentId) {
  if (structure.targetType === "studentGroup") {
    const student = await Student.findOne(
      { _id: studentId, schoolId },
      "studentGroupId",
      opts(null),
    ).lean();
    if (!student) throw badRequest("Student not found");
    if (
      !structure.studentGroupId ||
      String(student.studentGroupId) !== String(structure.studentGroupId)
    ) {
      throw badRequest("Fee structure version does not belong to this student's group");
    }
    return;
  }
  if (structure.targetType === "group") {
    const group = await FeeNewGroup.findOne(
      { _id: structure.groupId, schoolId, active: true },
      "classIds",
    ).lean();
    if (!group) throw badRequest("Fee group on this structure is invalid");
    const included = (group.classIds || []).some(
      (groupIdClass) => String(groupIdClass) === String(classId),
    );
    if (!included) {
      throw badRequest("Student's class is not included in this fee group");
    }
    return;
  }
  if (String(structure.classId) !== String(classId)) {
    throw badRequest("Fee structure version does not belong to this class");
  }
}

/** Build an assignment snapshot from a published structure + user choices. */
async function buildAssignmentSnapshot({
  schoolId,
  studentId,
  classId,
  structureVersionId,
  optionalHeadIds = [],
  discounts = [],
  customAdjustments = [],
  session = null,
}) {
  const structure = await FeeNewStructureVersion.findOne(
    {
      _id: requireObjectId(structureVersionId, "structureVersionId"),
      schoolId,
      status: "Published",
    },
    null,
    opts(session),
  );
  if (!structure) throw badRequest("Published fee structure version not found");
  await assertStructureTargetMatches(structure, schoolId, classId, studentId);

  const selectedIds = optionalHeadIds.length
    ? optionalHeadIds.map(String)
    : structure.lines.map((line) => String(line.headId));
  const selectedSet = new Set(selectedIds);
  const unknown = selectedIds.filter(
    (id) => !structure.lines.some((line) => String(line.headId) === id),
  );
  if (unknown.length) throw badRequest("An optional fee head is not in this structure");

  const lines = structure.lines
    .filter((line) => selectedSet.has(String(line.headId)))
    .map((line) => ({
      headId: line.headId,
      headName: line.headName,
      serviceType: line.serviceType,
      collectionType: line.collectionType || "Recurring",
      appliesTo: line.appliesTo,
      originalPaise: Number(line.amountPaise),
      frequency: line.frequency || null,
      installmentAmountPaise: Number(line.installmentAmountPaise || 0),
      dueDay: line.dueDay || null,
      dueDate: line.dueDate || null,
      lateFee: line.lateFee || {
        enabled: false,
        amountPaise: 0,
        frequency: "monthly",
      },
      discountPaise: 0,
      adjustmentPaise: 0,
      netPaise: Number(line.amountPaise),
    }));
  if (!lines.length) throw badRequest("No fee heads selected for assignment");

  const lineByHead = new Map(lines.map((line) => [String(line.headId), line]));
  const discountEntries = [];
  for (const entry of discounts || []) {
    const headId = optionalObjectId(entry.headId, "discount headId");
    const ruleId = optionalObjectId(entry.ruleId, "discount ruleId");
    if (headId && !lineByHead.has(String(headId))) {
      throw badRequest("Discount head is not part of this assignment");
    }

    let amountPaise = null;
    if (ruleId) {
      const rule = await FeeNewDiscountRule.findOne({ _id: ruleId, schoolId });
      if (!rule || !rule.active) throw badRequest("Discount rule is invalid or inactive");
      if (rule.type === "flat") {
        amountPaise = Number(rule.valuePaise || 0);
      } else {
        const basis = Number(rule.rateBasisPoints || 0);
        const head = headId ? lineByHead.get(String(headId)) : null;
        const base = head ? head.originalPaise : sumPaise(lines.map((l) => l.originalPaise));
        amountPaise = Math.round((base * basis) / 10000);
      }
    } else if (entry.amountPaise !== undefined && entry.amountPaise !== null) {
      amountPaise = parsePaiseValue(entry.amountPaise, "discount amountPaise");
    } else {
      throw badRequest("Provide a discount rule or a discount amount");
    }

    if (!Number.isSafeInteger(amountPaise) || amountPaise < 0) {
      throw badRequest("Invalid discount amount");
    }
    const targets = headId ? [lineByHead.get(String(headId))] : lines;
    const share = headId ? amountPaise : Math.floor(amountPaise / lines.length);
    for (const target of targets) {
      if (!target) continue;
      const allowed = Math.min(share, target.originalPaise - target.discountPaise);
      target.discountPaise += Math.max(0, allowed);
    }
    discountEntries.push({
      headId,
      ruleId,
      amountPaise,
      reason: String(entry.reason || "").trim(),
    });
  }

  const adjustmentEntries = [];
  for (const entry of customAdjustments || []) {
    const headId = optionalObjectId(entry.headId, "adjustment headId");
    const label = requireString(entry.label, "Adjustment label", { max: 120 });
    const reason = requireString(entry.reason, "Adjustment reason", { max: 300 });
    const amountPaise = parsePaiseValue(entry.amountPaise, "adjustment amountPaise", {
      allowNegative: true,
    });
    const target = headId ? lineByHead.get(String(headId)) : lines[0];
    if (!target) throw badRequest("Adjustment head is not part of this assignment");
    target.adjustmentPaise += amountPaise;
    adjustmentEntries.push({ headId, label, amountPaise, reason });
  }

  for (const line of lines) {
    line.netPaise =
      line.originalPaise - line.discountPaise + line.adjustmentPaise;
    if (!Number.isSafeInteger(line.netPaise) || line.netPaise < 0) {
      throw badRequest("Assignment net amount cannot be negative");
    }
  }

  return {
    structure,
    lines,
    discountEntries,
    adjustmentEntries,
    originalPaise: sumPaise(lines.map((line) => line.originalPaise)),
    discountPaise: sumPaise(lines.map((line) => line.discountPaise)),
    adjustmentPaise: sumPaise(lines.map((line) => line.adjustmentPaise), {
      allowNegative: true,
    }),
    netPaise: sumPaise(lines.map((line) => line.netPaise)),
  };
}

async function validateAssignmentReferences({
  schoolId,
  studentId,
  classId,
  planId,
}) {
  const student = await Student.findOne(
    { _id: studentId, schoolId },
    "_id classId",
  ).lean();
  if (!student) throw badRequest("Student not found for this school");
  if (!student.classId) throw badRequest("Student has no class assigned");
  if (classId && String(classId) !== String(student.classId)) {
    throw badRequest("Class must match the student's current class");
  }

  const klass = await Class.findOne({ _id: student.classId, schoolId }, "_id").lean();
  if (!klass) throw badRequest("Class not found for this school");

  if (planId) {
    const plan = await FeeNewInstallmentPlan.findOne(
      { _id: planId, schoolId },
      "_id",
    ).lean();
    if (!plan) throw badRequest("Installment plan not found for this school");
  }
  return student.classId;
}

/** Create an assignment (Draft). `basedOnAssignmentId` clones an older one. */
export async function createAssignment(req, body = {}) {
  const schoolId = schoolIdFromReq(req);
  const year = academicYearFromReq(req);
  let base = null;
  if (body.basedOnAssignmentId) {
    base = await findOwned(
      FeeNewAssignment,
      body.basedOnAssignmentId,
      schoolId,
      "Base assignment",
    );
  }

  const pick = (key, fallback) =>
    body[key] !== undefined && body[key] !== null ? body[key] : fallback;

  const studentId = requireObjectId(
    pick("studentId", base?.studentId),
    "studentId",
  );
  const requestedClassId = optionalObjectId(pick("classId", base?.classId), "classId");
  const structureVersionId = requireObjectId(
    pick("structureVersionId", base?.structureVersionId),
    "structureVersionId",
  );
  const planId = optionalObjectId(pick("planId", base?.planId), "planId");
  const optionalHeadIds = (pick("optionalHeadIds", base?.optionalHeadIds || []) || [])
    .map((id) => requireObjectId(id, "optional head"))
    .filter(Boolean);
  const discounts = pick("discounts", base?.discounts || []) || [];
  const customAdjustments =
    pick("customAdjustments", base?.customAdjustments || []) || [];
  const startDate = optionalDate(pick("startDate", base?.startDate), "startDate");

  const classId = await validateAssignmentReferences({
    schoolId,
    studentId,
    classId: requestedClassId,
    planId,
  });

  const snapshot = await buildAssignmentSnapshot({
    schoolId,
    studentId,
    classId,
    structureVersionId,
    optionalHeadIds,
    discounts,
    customAdjustments,
  });

  const assignment = new FeeNewAssignment({
    schoolId,
    academicYear: year,
    studentId,
    classId,
    structureVersionId: snapshot.structure._id,
    planId,
    optionalHeadIds,
    startDate,
    discounts: snapshot.discountEntries,
    customAdjustments: snapshot.adjustmentEntries,
    snapshot: {
      structureVersionId: snapshot.structure._id,
      version: snapshot.structure.version,
      lines: snapshot.lines,
    },
    originalPaise: snapshot.originalPaise,
    discountPaise: snapshot.discountPaise,
    adjustmentPaise: snapshot.adjustmentPaise,
    netPaise: snapshot.netPaise,
    approval: { status: "draft" },
    basedOnAssignmentId: base?._id || null,
  });
  await assignment.save();

  await writeFeeNewAudit(req, {
    action: base ? "assignment_revision_created" : "assignment_created",
    entityType: "FeeNewAssignment",
    entityId: assignment._id,
    summary: `Draft assignment for student ${studentId} with net ${snapshot.netPaise} paise`,
  });
  return assignment;
}

/** Draft/rejected assignments only; approved assignments need a new revision. */
export async function updateAssignment(req, id, body = {}) {
  const schoolId = schoolIdFromReq(req);
  const assignment = await findOwned(
    FeeNewAssignment,
    id,
    schoolId,
    "Assignment",
  );
  if (assignment.approval.status === "approved") {
    throw conflict(
      "Approved assignments are immutable; create a revision with basedOnAssignmentId",
    );
  }
  if (!["draft", "rejected"].includes(assignment.approval.status)) {
    throw conflict("Only draft or rejected assignments can be edited");
  }

  const studentId = assignment.studentId;
  const classId = requireObjectId(
    body.classId !== undefined ? body.classId : assignment.classId,
    "classId",
  );
  if (String(classId) !== String(assignment.classId)) {
    throw badRequest("An assignment's class cannot be changed; create a revision");
  }

  const structureVersionId = requireObjectId(
    body.structureVersionId !== undefined
      ? body.structureVersionId
      : assignment.structureVersionId,
    "structureVersionId",
  );
  const planId =
    body.planId !== undefined
      ? optionalObjectId(body.planId, "planId")
      : assignment.planId;
  const optionalHeadIds = (
    body.optionalHeadIds !== undefined
      ? body.optionalHeadIds
      : assignment.optionalHeadIds
  )
    .map((headId) => requireObjectId(headId, "optional head"))
    .filter(Boolean);
  const discounts =
    body.discounts !== undefined ? body.discounts : assignment.discounts;
  const customAdjustments =
    body.customAdjustments !== undefined
      ? body.customAdjustments
      : assignment.customAdjustments;
  const startDate =
    body.startDate !== undefined
      ? optionalDate(body.startDate, "startDate")
      : assignment.startDate;

  const snapshot = await buildAssignmentSnapshot({
    schoolId,
    studentId,
    classId,
    structureVersionId,
    optionalHeadIds,
    discounts,
    customAdjustments,
  });

  assignment.planId = planId;
  assignment.optionalHeadIds = optionalHeadIds;
  assignment.startDate = startDate;
  assignment.discounts = snapshot.discountEntries;
  assignment.customAdjustments = snapshot.adjustmentEntries;
  assignment.snapshot = {
    structureVersionId: snapshot.structure._id,
    version: snapshot.structure.version,
    lines: snapshot.lines,
  };
  assignment.originalPaise = snapshot.originalPaise;
  assignment.discountPaise = snapshot.discountPaise;
  assignment.adjustmentPaise = snapshot.adjustmentPaise;
  assignment.netPaise = snapshot.netPaise;
  assignment.approval.status = "draft";
  assignment.approval.rejectedReason = "";
  await assignment.save();

  await writeFeeNewAudit(req, {
    action: "assignment_updated",
    entityType: "FeeNewAssignment",
    entityId: assignment._id,
    summary: "Draft assignment updated",
  });
  return assignment;
}

export async function approveAssignment(req, id) {
  const schoolId = schoolIdFromReq(req);
  const assignment = await findOwned(
    FeeNewAssignment,
    id,
    schoolId,
    "Assignment",
  );
  if (assignment.approval.status === "approved") {
    throw conflict("Assignment is already approved");
  }
  if (assignment.netPaise < 0 || !assignment.snapshot.lines.length) {
    throw badRequest("Assignment snapshot is invalid");
  }
  const publishedStructure = await FeeNewStructureVersion.findOne(
    { _id: assignment.structureVersionId, schoolId, status: "Published" },
    "_id",
  ).lean();
  if (!publishedStructure) {
    throw conflict(
      "This fee structure is not published. Only published structures can be added to student fees.",
    );
  }

  assignment.approval.status = "approved";
  assignment.approval.approvedBy = actorFromReq(req);
  assignment.approval.approvedAt = new Date();
  assignment.approval.rejectedReason = "";
  await assignment.save();

  await writeFeeNewAudit(req, {
    action: "assignment_approved",
    entityType: "FeeNewAssignment",
    entityId: assignment._id,
    summary: "Assignment approved for due generation",
  });
  return assignment;
}

/** Enrollment lookup used when deciding service-linked heads. */
async function eligibleEnrollments(schoolId, studentId, session = null) {
  return FeeNewServiceEnrollment.find(
    { schoolId, studentId, active: true },
    null,
    opts(session),
  );
}

function serviceWindow(planLine, assignment) {
  return {
    serviceStart: planLine.serviceStart || assignment.startDate || null,
    serviceEnd: planLine.serviceEnd || planLine.dueDate || null,
  };
}

function matchingEnrollment(enrollments, serviceType, window) {
  if (!["transport", "hostel"].includes(serviceType)) return null;
  return (
    enrollments.find(
      (enrollment) =>
        enrollment.type === serviceType &&
        windowsOverlap(
          enrollment.startDate,
          enrollment.endDate,
          window.serviceStart,
          window.serviceEnd,
        ),
    ) || null
  );
}

const ONE_TIME_COLLECTION = "One Time";

function isOneTimeHead(head) {
  return head?.collectionType === ONE_TIME_COLLECTION;
}

/**
 * Lines with an explicit installmentNo win; older plans fall back to dueDate.
 * Every line sharing the smallest value forms the first installment.
 */
function firstInstallmentLineIds(plan) {
  const numbered = plan.lines
    .map((line) => ({
      id: String(line._id),
      order: Number(line.installmentNo),
    }))
    .filter(
      (entry) => Number.isSafeInteger(entry.order) && entry.order > 0,
    );
  const candidates = numbered.length
    ? numbered
    : plan.lines.map((line) => ({
        id: String(line._id),
        order: new Date(line.dueDate).getTime(),
      }));
  if (!candidates.length) return new Set();
  const firstOrder = Math.min(...candidates.map((entry) => entry.order));
  return new Set(
    candidates
      .filter((entry) => entry.order === firstOrder)
      .map((entry) => entry.id),
  );
}

function eligiblePlanHeads({ line, assignment, headLines, enrollments }) {
  const window = serviceWindow(line, assignment);
  return headLines.filter((head) => {
    if (!["transport", "hostel"].includes(head.serviceType)) return true;
    return Boolean(matchingEnrollment(enrollments, head.serviceType, window));
  });
}

function pushResolvedRow({
  output,
  line,
  head,
  netPaise,
  originalPaise,
  prorate,
  assignment,
  enrollments,
}) {
  const window = serviceWindow(line, assignment);
  const enrollment = matchingEnrollment(enrollments, head.serviceType, window);
  let effectiveStart = assignment.startDate || null;
  if (
    enrollment?.startDate &&
    (!effectiveStart || enrollment.startDate > effectiveStart)
  ) {
    effectiveStart = enrollment.startDate;
  }
  const ratio = prorate
    ? prorateRatio({
        serviceStart: window.serviceStart,
        serviceEnd: window.serviceEnd,
        startDate: effectiveStart,
      })
    : 1;
  const finalNet = ratio === 1 ? netPaise : Math.floor(netPaise * ratio);
  const finalOriginal =
    ratio === 1 ? originalPaise : Math.floor(originalPaise * ratio);
  const discountPaise = Math.max(0, finalOriginal - finalNet);
  output.push({
    planLineId: line._id,
    head,
    label: line.label,
    dueDate: line.dueDate,
    lateFee: head.lateFee || {
      enabled: false,
      amountPaise: 0,
      frequency: "monthly",
    },
    originalPaise: finalNet + discountPaise,
    discountPaise,
    netPaise: finalNet,
  });
}

/** Resolve plan amounts into per-head, per-line dues. */
function resolvePlanAmounts({ plan, assignment, headLines, enrollments }) {
  const expected = Number(assignment.netPaise || 0);
  const hasApprovedAdjustment =
    Number(assignment.adjustmentPaise || 0) !== 0 &&
    assignment.approval.status === "approved";
  const firstLineIds = firstInstallmentLineIds(plan);
  const output = [];

  if (plan.mode === "overall") {
    const eligibleByLine = plan.lines.map((line) => ({
      line,
      eligible: eligiblePlanHeads({ line, assignment, headLines, enrollments }),
    }));
    const oneTimeEntry = eligibleByLine.find(
      (entry) =>
        firstLineIds.has(String(entry.line._id)) && entry.eligible.length,
    );
    const oneTimeLineId = oneTimeEntry ? String(oneTimeEntry.line._id) : "";
    const active = eligibleByLine
      .map((entry) => {
        const isOneTimeLine =
          Boolean(oneTimeLineId) && String(entry.line._id) === oneTimeLineId;
        return {
          line: entry.line,
          oneTimeHeads: isOneTimeLine
            ? entry.eligible.filter(isOneTimeHead)
            : [],
          heads: isOneTimeLine
            ? entry.eligible
            : entry.eligible.filter((head) => !isOneTimeHead(head)),
        };
      })
      .filter((entry) => entry.heads.length || entry.oneTimeHeads.length);

    const defined = active.filter((entry) => entry.line.amountPaise !== null);
    const definedSum = defined.reduce(
      (sum, entry) => sum + Number(entry.line.amountPaise),
      0,
    );
    const allDefined = defined.length === active.length;
    if (allDefined && !hasApprovedAdjustment && definedSum !== expected) {
      throw badRequest("Overall installment totals must equal the assignment net total");
    }
    if (!hasApprovedAdjustment && definedSum > expected) {
      throw badRequest("Installment line amounts exceed the assignment net total");
    }

    const missing = active.filter((entry) => entry.line.amountPaise === null);
    const remaining = Math.max(0, expected - definedSum);
    const missingAmounts = missing.length ? splitPaise(remaining, missing.length) : [];
    const amountByLine = new Map();
    defined.forEach((entry) =>
      amountByLine.set(String(entry.line._id), Number(entry.line.amountPaise)),
    );
    missing.forEach((entry, index) =>
      amountByLine.set(String(entry.line._id), missingAmounts[index]),
    );

    for (const entry of active) {
      const lineAmount = amountByLine.get(String(entry.line._id));
      if (!Number.isSafeInteger(lineAmount) || lineAmount < 0) {
        throw badRequest("Invalid installment line amount");
      }

      if (entry.oneTimeHeads.length) {
        const oneTimeTotal = sumPaise(
          entry.oneTimeHeads.map((head) => head.netPaise),
        );
        if (lineAmount < oneTimeTotal) {
          throw badRequest(
            "First installment amount must cover all one-time fee heads",
          );
        }
        for (const head of entry.oneTimeHeads) {
          pushResolvedRow({
            output,
            line: entry.line,
            head,
            netPaise: head.netPaise,
            originalPaise: head.originalPaise,
            prorate: false,
            assignment,
            enrollments,
          });
        }
        const recurringAmount = lineAmount - oneTimeTotal;
        const recurringHeads = entry.heads.filter((head) => !isOneTimeHead(head));
        if (recurringAmount > 0) {
          if (!recurringHeads.length) {
            throw badRequest("First installment amount exceeds one-time fee heads");
          }
          const originalWeights = recurringHeads.map((head) => head.originalPaise);
          const originalSplit = splitPaiseByWeight(
            sumPaise(originalWeights),
            originalWeights,
          );
          const netSplit = splitPaiseByWeight(
            recurringAmount,
            recurringHeads.map((head) => head.netPaise),
          );
          recurringHeads.forEach((head, index) =>
            pushResolvedRow({
              output,
              line: entry.line,
              head,
              netPaise: netSplit[index],
              originalPaise: originalSplit[index],
              prorate: entry.line.prorate,
              assignment,
              enrollments,
            }),
          );
        }
        continue;
      }

      const originalWeights = entry.heads.map((head) => head.originalPaise);
      const originalSplit = splitPaiseByWeight(
        sumPaise(originalWeights),
        originalWeights,
      );
      const netSplit = splitPaiseByWeight(
        lineAmount,
        entry.heads.map((head) => head.netPaise),
      );
      entry.heads.forEach((head, index) =>
        pushResolvedRow({
          output,
          line: entry.line,
          head,
          netPaise: netSplit[index],
          originalPaise: originalSplit[index],
          prorate: entry.line.prorate,
          assignment,
          enrollments,
        }),
      );
    }
    return output;
  }

  // head-wise mode: a one-time head is emitted once, in the first installment.
  const active = [];
  const seenOneTimeHeads = new Set();
  for (const line of plan.lines) {
    const head = headLines.find(
      (candidate) =>
        line.headId && String(candidate.headId) === String(line.headId),
    );
    if (!head) continue; // head filtered out by service enrollment rules
    const window = serviceWindow(line, assignment);
    const enrollment = matchingEnrollment(enrollments, head.serviceType, window);
    if (["transport", "hostel"].includes(head.serviceType) && !enrollment) {
      continue;
    }
    const oneTime = isOneTimeHead(head);
    if (oneTime) {
      if (!firstLineIds.has(String(line._id))) continue;
      const key = String(head.headId);
      if (seenOneTimeHeads.has(key)) continue;
      seenOneTimeHeads.add(key);
    }
    active.push({ line, head, enrollment, oneTime });
  }

  const derived = new Map();
  const byHead = new Map();
  for (const entry of active.filter((item) => !item.oneTime)) {
    const key = String(entry.head.headId);
    if (!key) throw badRequest("Head-wise installment lines require headId");
    if (!byHead.has(key)) byHead.set(key, []);
    byHead.get(key).push(entry);
  }

  for (const entries of byHead.values()) {
    const head = entries[0].head;
    const defined = entries.filter((entry) => entry.line.amountPaise !== null);
    const definedSum = sumPaise(
      defined.map((entry) => Number(entry.line.amountPaise)),
    );
    if (!hasApprovedAdjustment && definedSum > head.netPaise) {
      throw badRequest("Installment line amount exceeds this head's net amount");
    }
    const missing = entries.filter((entry) => entry.line.amountPaise === null);
    const missingAmounts = missing.length
      ? splitPaise(Math.max(0, head.netPaise - definedSum), missing.length)
      : [];
    missing.forEach((entry, index) =>
      derived.set(String(entry.line._id), missingAmounts[index]),
    );
    defined.forEach((entry) =>
      derived.set(String(entry.line._id), Number(entry.line.amountPaise)),
    );
  }

  for (const entry of active.filter((item) => item.oneTime)) {
    derived.set(String(entry.line._id), entry.head.netPaise);
  }

  const generatedTotal = sumPaise([...derived.values()]);
  if (!hasApprovedAdjustment && generatedTotal !== expected) {
    throw badRequest(
      "Installment head-wise totals must equal the assignment net total",
    );
  }

  for (const entry of active) {
    const { line, head, enrollment, oneTime } = entry;
    const baseNet = derived.get(String(line._id));
    if (!Number.isSafeInteger(baseNet) || baseNet < 0) {
      throw badRequest("Invalid head-wise installment amount");
    }
    const baseOriginal = head.netPaise
      ? Math.round((baseNet * head.originalPaise) / head.netPaise)
      : 0;
    let effectiveStart = assignment.startDate || null;
    if (
      enrollment?.startDate &&
      (!effectiveStart || enrollment.startDate > effectiveStart)
    ) {
      effectiveStart = enrollment.startDate;
    }
    const window = serviceWindow(line, assignment);
    const ratio =
      !oneTime && line.prorate
        ? prorateRatio({
            serviceStart: window.serviceStart,
            serviceEnd: window.serviceEnd,
            startDate: effectiveStart,
          })
        : 1;
    const netPaise = ratio === 1 ? baseNet : Math.floor(baseNet * ratio);
    const originalPaise =
      ratio === 1 ? baseOriginal : Math.floor(baseOriginal * ratio);
    const discountPaise = Math.max(0, originalPaise - netPaise);
    output.push({
      planLineId: line._id,
      head,
      label: line.label,
      dueDate: line.dueDate,
      lateFee: head.lateFee || {
        enabled: false,
        amountPaise: 0,
        frequency: "monthly",
      },
      originalPaise: netPaise + discountPaise,
      discountPaise,
      netPaise,
    });
  }
  return output;
}

/**
 * Build dues directly from a structure snapshot when no separate installment
 * plan is attached. Frequency and the line's day-of-month drive the schedule:
 * monthly uses that date every month, quarterly/half-yearly/annual use it in
 * the first month of each period. One Time heads are collected once with the
 * first recurring installment; late-fee settings are copied onto every due.
 */
function resolveStructureRows({ assignment, headLines, enrollments }) {
  const academicYear = assignment.academicYear || "";
  const eligible = [];
  for (const [lineIndex, line] of headLines.entries()) {
    const window = serviceWindow(
      {
        dueDate: line.dueDate || assignment.startDate,
        serviceStart: null,
        serviceEnd: null,
      },
      assignment,
    );
    if (
      ["transport", "hostel"].includes(line.serviceType) &&
      !matchingEnrollment(enrollments, line.serviceType, window)
    ) {
      continue;
    }
    const oneTime = isOneTimeHead(line);
    const derivedBaseDate = line.dueDay
      ? feeDueDateForPeriod({
          academicYear,
          dueDay: line.dueDay,
          frequency: oneTime ? "annually" : line.frequency || "annually",
          index: 0,
        })
      : null;
    const baseDate = derivedBaseDate || new Date(line.dueDate || assignment.startDate);
    if (Number.isNaN(baseDate.getTime())) {
      throw badRequest("A structure line is missing a valid due date");
    }
    eligible.push({ line, lineIndex, oneTime, baseDate });
  }

  // The first installment is the earliest eligible recurring due date. One
  // Time heads join that installment instead of creating a later standalone
  // charge. If there are no recurring heads, their own due date is used.
  const firstRecurringDate = eligible
    .filter((entry) => !entry.oneTime)
    .map((entry) => entry.baseDate.getTime())
    .sort((left, right) => left - right)[0];

  const output = [];
  for (const entry of eligible) {
    const { line, lineIndex, oneTime, baseDate } = entry;
    const frequency = oneTime ? null : line.frequency || "annually";
    const count = oneTime ? 1 : feeFrequencyMeta(frequency).count;
    const effectiveDate =
      oneTime && Number.isFinite(firstRecurringDate)
        ? new Date(firstRecurringDate)
        : baseDate;

    const netAmounts = splitPaise(Number(line.netPaise || 0), count);
    const originalAmounts = splitPaise(Number(line.originalPaise || 0), count);
    for (let index = 0; index < count; index += 1) {
      const netPaise = netAmounts[index];
      const originalBase = originalAmounts[index];
      const discountPaise = Math.max(0, originalBase - netPaise);
      const derivedDueDate =
        line.dueDay && !oneTime
          ? feeDueDateForPeriod({
              academicYear,
              dueDay: line.dueDay,
              frequency,
              index,
            })
          : null;
      const dueDate =
        index === 0
          ? effectiveDate
          : derivedDueDate || addFeeFrequency(baseDate, frequency, index);
      output.push({
        planLineId: deterministicObjectId(
          `${assignment._id}:${line._id || lineIndex}:${index}`,
        ),
        head: line,
        label: oneTime
          ? `${line.headName} Â· One Time`
          : `${line.headName} Â· Installment ${index + 1}`,
        dueDate,
        lateFee: line.lateFee || {
          enabled: false,
          amountPaise: 0,
          frequency: "monthly",
        },
        originalPaise: netPaise + discountPaise,
        discountPaise,
        netPaise,
      });
    }
  }
  return output;
}

/** Idempotent due generation. Existing paid/outstanding values are untouched. */
export async function generateDues(req, body = {}) {
  const schoolId = schoolIdFromReq(req);
  const year = academicYearFromReq(req);
  const overridePlanId = optionalObjectId(body.planId, "planId");

  let assignmentIds = [];
  if (body.assignmentId) {
    const assignment = await findOwned(
      FeeNewAssignment,
      body.assignmentId,
      schoolId,
      "Assignment",
    );
    if (assignment.approval.status !== "approved") {
      throw conflict("Only approved assignments can generate dues");
    }
    assignmentIds = [assignment._id];
  } else if (body.classId) {
    const classId = requireObjectId(body.classId, "classId");
    const assignments = await FeeNewAssignment.find(
      { schoolId, classId, "approval.status": "approved" },
      null,
      opts(null),
    );
    if (!assignments.length) {
      throw notFound("No approved assignments found for this class");
    }
    assignmentIds = assignments.map((assignment) => assignment._id);
  } else {
    throw badRequest("Provide assignmentId or classId");
  }

  return withFeeNewTransaction(async (session) => {
    let generated = 0;
    let skipped = 0;

    for (const assignmentId of assignmentIds) {
      const assignment = await findOwned(
        FeeNewAssignment,
        assignmentId,
        schoolId,
        "Assignment",
        session,
      );
      const publishedStructure = await FeeNewStructureVersion.findOne(
        {
          _id: assignment.structureVersionId,
          schoolId,
          status: "Published",
        },
        "_id",
        opts(session),
      ).lean();
      if (!publishedStructure) {
        throw conflict(
          "Only published fee structures can generate student dues",
        );
      }
      const planId = overridePlanId || assignment.planId;
      let plan = null;
      if (planId) {
        plan = await findOwned(
          FeeNewInstallmentPlan,
          planId,
          schoolId,
          "Installment plan",
          session,
        );
        if (!plan.lines.length) throw badRequest("Installment plan has no lines");
      }

      const [enrollments, student] = await Promise.all([
        eligibleEnrollments(schoolId, assignment.studentId, session),
        Student.findOne(
          { _id: assignment.studentId, schoolId },
          "feeBatch",
          opts(session),
        ).lean(),
      ]);
      const feeBatch = String(student?.feeBatch || "New");
      const selectedIds = assignment.optionalHeadIds.length
        ? new Set(assignment.optionalHeadIds.map(String))
        : null;
      const headLines = assignment.snapshot.lines.filter((line) => {
        const appliesTo = String(line.appliesTo || "All");
        if (appliesTo !== "All" && appliesTo !== feeBatch) return false;
        return !selectedIds || selectedIds.has(String(line.headId));
      });
      const rows = plan
        ? resolvePlanAmounts({ plan, assignment, headLines, enrollments })
        : resolveStructureRows({ assignment, headLines, enrollments });

      for (const row of rows) {
        if (row.netPaise <= 0) {
          skipped += 1;
          continue;
        }
        const outstanding = row.netPaise;
        const write = await FeeNewDue.updateOne(
          {
            schoolId,
            academicYear: year,
            assignmentId: assignment._id,
            headId: row.head.headId,
            planLineId: row.planLineId,
          },
          {
            $setOnInsert: {
              schoolId,
              academicYear: year,
              assignmentId: assignment._id,
              planId: plan?._id || null,
              planLineId: row.planLineId,
              studentId: assignment.studentId,
              classId: assignment.classId,
              headId: row.head.headId,
              headName: row.head.headName,
              collectionType: row.head.collectionType || "Recurring",
              label: row.label,
              originalPaise: row.originalPaise,
              discountPaise: row.discountPaise,
              netPaise: row.netPaise,
              concessionPaise: 0,
              dueDay: row.head?.dueDay || null,
              dueDate: row.dueDate,
              lateFee: row.lateFee || {
                enabled: false,
                amountPaise: 0,
                frequency: "monthly",
              },
              lateFeeAssessedPaise: 0,
              lateFeeDays: 0,
              lateFeeLastAssessedOn: null,
              lateFeePaidPaise: 0,
              lateFeeWaivedPaise: 0,
              lateFeeRefundedPaise: 0,
              paidPaise: 0,
              refundedPaise: 0,
              baseOutstandingPaise: outstanding,
              outstandingPaise: outstanding,
              status: "pending",
            },
          },
          { ...opts(session), upsert: true },
        );
        if (write?.upsertedCount) generated += 1;
        else skipped += 1;
      }
    }

    // Recalculate only status; paid/outstanding are never overwritten here.
    const dues = await FeeNewDue.find(
      { schoolId, assignmentId: { $in: assignmentIds } },
      null,
      opts(session),
    );
    for (const due of dues) {
      await syncDueAmounts(due, session);
    }

    await writeFeeNewAudit(req, {
      action: "dues_generated",
      entityType: "FeeNewDue",
      entityId: assignmentIds.join(","),
      summary: `Generated ${generated} dues, skipped ${skipped}`,
    }, session);

    return { generated, skipped, assignments: assignmentIds.length };
  });
}

/**
 * Assign one published structure to a class, a student group, a fee group's
 * classes, or explicit students. Existing assignments are reused, drafts are
 * approved, and dues are generated. Re-running this is safe and never creates a
 * second assignment for the same student + structure.
 */
export async function bulkAssignStructure(req, body = {}) {
  const schoolId = schoolIdFromReq(req);
  const structureVersionId = requireObjectId(
    body.structureVersionId,
    "structureVersionId",
  );
  const structure = await FeeNewStructureVersion.findOne({
    _id: structureVersionId,
    schoolId,
    status: "Published",
  }).lean();
  if (!structure) {
    throw notFound("Published fee structure version not found");
  }

  const requestedClassId = optionalObjectId(body.classId, "classId");
  const startDate = optionalDate(body.startDate, "startDate");
  const studentIds = Array.isArray(body.studentIds)
    ? uniqueIds(body.studentIds, "studentId")
    : [];
  const studentFilter = { schoolId, isActive: { $ne: false } };

  if (structure.targetType === "class") {
    if (!structure.classId) {
      throw badRequest("Class on this fee structure is invalid");
    }
    if (
      requestedClassId &&
      String(requestedClassId) !== String(structure.classId)
    ) {
      throw badRequest("Selected class does not match this fee structure");
    }
    studentFilter.classId = structure.classId;
  } else if (structure.targetType === "studentGroup") {
    if (!structure.studentGroupId) {
      throw badRequest("Student group on this fee structure is invalid");
    }
    studentFilter.studentGroupId = structure.studentGroupId;
    if (requestedClassId) studentFilter.classId = requestedClassId;
  } else if (structure.targetType === "group") {
    const group = await FeeNewGroup.findOne(
      { _id: structure.groupId, schoolId, active: true },
      "classIds",
    ).lean();
    if (!group) throw badRequest("Fee group on this structure is invalid");
    if (requestedClassId) {
      const belongs = (group.classIds || []).some(
        (classId) => String(classId) === String(requestedClassId),
      );
      if (!belongs) {
        throw badRequest("Selected class is not part of this fee group");
      }
      studentFilter.classId = requestedClassId;
    } else {
      studentFilter.classId = { $in: group.classIds || [] };
    }
  } else {
    throw badRequest("Unsupported fee structure target");
  }

  if (studentIds.length) {
    studentFilter._id = { $in: studentIds };
  }

  const students = await Student.find(
    studentFilter,
    "_id studentId firstName lastName classId",
  ).lean();
  if (!students.length) {
    throw notFound("No active students match this fee assignment scope");
  }

  const results = [];
  let created = 0;
  let approved = 0;
  let alreadyApproved = 0;
  let duesGenerated = 0;
  let failed = 0;

  for (const student of students) {
    try {
      const existing = await FeeNewAssignment.find({
        schoolId,
        studentId: student._id,
        structureVersionId: structure._id,
      })
        .sort({ "approval.approvedAt": -1, createdAt: -1 })
        .select("_id approval.status")
        .lean();

      const approvedRow = existing.find(
        (row) => row.approval?.status === "approved",
      );
      let assignmentId = approvedRow?._id || existing[0]?._id || null;
      let wasApproved = Boolean(approvedRow);
      let outcome = "already_assigned";

      if (!assignmentId) {
        const assignment = await createAssignment(req, {
          studentId: student._id,
          classId: student.classId,
          structureVersionId: structure._id,
          optionalHeadIds: [],
          discounts: [],
          customAdjustments: [],
          startDate,
        });
        assignmentId = assignment._id;
        created += 1;
        outcome = "assigned";
      }

      if (!wasApproved) {
        await approveAssignment(req, assignmentId);
        approved += 1;
        if (outcome !== "assigned") outcome = "approved";
      } else {
        alreadyApproved += 1;
      }

      const generated = await generateDues(req, {
        assignmentId: String(assignmentId),
      });
      duesGenerated += generated.generated;

      results.push({
        studentId: student._id,
        admissionNumber: student.studentId || "",
        name: `${student.firstName || ""} ${student.lastName || ""}`.trim(),
        status: outcome,
        assignmentId,
        duesGenerated: generated.generated,
        duesSkipped: generated.skipped,
      });
    } catch (error) {
      failed += 1;
      results.push({
        studentId: student._id,
        admissionNumber: student.studentId || "",
        name: `${student.firstName || ""} ${student.lastName || ""}`.trim(),
        status: "error",
        assignmentId: null,
        duesGenerated: 0,
        duesSkipped: 0,
        error: error?.message || "Bulk assignment failed",
      });
    }
  }

  await writeFeeNewAudit(req, {
    action: "assignments_bulk_assigned",
    entityType: "FeeNewStructureVersion",
    entityId: structure._id,
    summary: `Bulk assignment for ${students.length} student(s): ${created} created, ${approved} approved, ${duesGenerated} dues generated`,
  });

  return {
    structure: {
      id: structure._id,
      name: structure.name,
      targetType: structure.targetType,
      academicYear: structure.academicYear,
    },
    total: students.length,
    created,
    approved,
    alreadyApproved,
    duesGenerated,
    failed,
    results,
  };
}

const staffApprovalSnapshot = (staff) => ({
  id: String(staff?._id || ""),
  staffId: String(staff?.staffId || ""),
  role: String(staff?.staffRoleCustom || staff?.staffRole || ""),
  name: String(staff?.fullName || ""),
  email: String(staff?.email || ""),
});

async function findActiveApprovalStaff(schoolId, id, label) {
  const staff = await Staff.findOne(
    { _id: requireObjectId(id, label), schoolId, status: "Active" },
    "fullName email staffRole staffRoleCustom staffId",
  ).lean();
  if (!staff) throw badRequest(`${label} is not an active employee of this school`);
  return staff;
}

function assertDiscountApprovalActor(req, approval, field) {
  if (req?.user?.role === "school_admin") return;
  const actorId = String(req?.user?.staff_id || req?.user?._id || "");
  const targetId = String(approval?.[field] || "");
  if (!actorId || actorId !== targetId) {
    throw forbidden(`Only the selected ${field === "approverId" ? "approver" : "verifier"} can perform this action`);
  }
}

/** Collection with counter + payment + allocations + dues + audit in one txn. */
export async function collectFee(req, body = {}) {
  const schoolId = schoolIdFromReq(req);
  const year = academicYearFromReq(req);
  const studentId = requireObjectId(body.studentId, "studentId");

  const idempotencyKey = requireString(body.idempotencyKey, "idempotencyKey", {
    max: 180,
  });
  const paymentMode = String(body.mode || body.paymentMode || "").trim();
  const school = await School.findById(schoolId)
    .select("feeSettings.paymentModes")
    .lean();
  const allowedPaymentModes = readFeePaymentModes(school);
  if (!allowedPaymentModes.includes(paymentMode)) {
    throw badRequest(
      `Payment mode must be one of: ${allowedPaymentModes.join(", ")}.`,
    );
  }
  const utrs = parseUtrList(body);
  if (paymentModeRequiresUtr(paymentMode) && utrs.length === 0) {
    throw badRequest("UTR is required for UPI payments.");
  }
  const paymentDate = body.paymentDate
    ? new Date(requireString(body.paymentDate, "paymentDate"))
    : new Date();
  if (Number.isNaN(paymentDate.getTime())) throw badRequest("Invalid paymentDate");

  if (!Array.isArray(body.allocation) || !body.allocation.length) {
    throw badRequest("allocation must be a non-empty array");
  }
  const dueIds = body.allocation.map((item) =>
    requireObjectId(item?.dueId, "dueId"),
  );
  if (new Set(dueIds.map(String)).size !== dueIds.length) {
    throw badRequest("Duplicate dueId in allocation");
  }
  const student = await Student.findOne(
    { _id: studentId, schoolId },
    "category",
  ).lean();
  if (!student) throw badRequest("Student not found for this school");
  const allocationAmounts = body.allocation.map((item) => {
    if (hasMoneyValue(item?.amountPaise)) {
      return parsePaiseValue(item.amountPaise, "allocation amountPaise");
    }
    return parseRupeeValue(item?.amount, "allocation amount");
  });
  if (allocationAmounts.some((amount) => amount <= 0)) {
    throw badRequest("Allocation amounts must be positive");
  }

  const grossPaise = sumPaise(allocationAmounts);
  const discountInput =
    body.discount && typeof body.discount === "object" ? body.discount : {};
  let discountPaise = 0;
  if (hasMoneyValue(discountInput.amountPaise)) {
    discountPaise = parsePaiseValue(discountInput.amountPaise, "discount amountPaise");
  } else if (hasMoneyValue(body.discountPaise)) {
    discountPaise = parsePaiseValue(body.discountPaise, "discountPaise");
  }
  if (!Number.isSafeInteger(discountPaise) || discountPaise < 0) {
    throw badRequest("Invalid discount amount");
  }
  if (discountPaise > grossPaise) {
    throw badRequest("Discount cannot exceed the selected dues total");
  }

  let discountRuleId = null;
  let discountRequiresApproval = false;
  if (discountInput.ruleId) {
    discountRuleId = requireObjectId(discountInput.ruleId, "discount ruleId");
    const rule = await FeeNewDiscountRule.findOne({
      _id: discountRuleId,
      schoolId,
      active: true,
    })
      .select("_id name requiresApproval")
      .lean();
    if (!rule) throw badRequest("Discount rule is invalid or inactive");
    discountRequiresApproval = Boolean(rule.requiresApproval);
  }
  let discountLabel = String(
    discountInput.label || discountInput.reason || "",
  ).trim();

  const approvalRequired =
    discountPaise > 0 && (!discountRuleId || discountRequiresApproval);
  let discountApproval = null;
  if (approvalRequired) {
    const approvalId = requireObjectId(
      discountInput.approvalId,
      "discount approvalId",
    );
    discountApproval = await FeeNewDiscountApproval.findOne({
      _id: approvalId,
      schoolId,
      studentId,
      status: "verified",
      paymentId: null,
    }).lean();
    if (!discountApproval) {
      throw badRequest("Discount must be approved and verified before collection");
    }
    if (discountApproval.amountPaise !== discountPaise) {
      throw badRequest("Discount approval amount does not match this collection");
    }
    if (String(discountApproval.ruleId || "") !== String(discountRuleId || "")) {
      throw badRequest("Discount approval does not match the selected discount");
    }
  }

  let amountPaise = grossPaise - discountPaise;

  const existing = await FeeNewPayment.findOne({ schoolId, idempotencyKey });
  if (existing) throw conflict("idempotencyKey already used");

  return withFeeNewTransaction(async (session) => {
    const dues = await FeeNewDue.find(
      { _id: { $in: dueIds }, schoolId, studentId },
      null,
      opts(session),
    );
    if (dues.length !== dueIds.length) {
      throw badRequest("One or more dues were not found for this student");
    }
    const dueMap = new Map(dues.map((due) => [String(due._id), due]));
    const availablePaise = dues.reduce(
      (total, due) => total + dueOutstandingPaise(due, paymentDate),
      0,
    );
    if (availablePaise < grossPaise) {
      throw conflict("Selected dues changed; please refresh and retry");
    }
    // Validate each selected due before creating the payment so a stale or
    // changed balance cannot leave a settled payment with no allocations.
    for (let index = 0; index < dueIds.length; index += 1) {
      const due = dueMap.get(String(dueIds[index]));
      const available = dueOutstandingPaise(due, paymentDate);
      if (allocationAmounts[index] > available) {
        throw conflict(
          `Due ${dueIds[index]} outstanding amount changed before payment; refresh and retry`,
        );
      }
    }

    if (discountRuleId) {
      const rule = await FeeNewDiscountRule.findOne({
        _id: discountRuleId,
        schoolId,
        active: true,
      })
        .select(
          "name academicYear type valuePaise rateBasisPoints appliesToHeadIds studentCategory fromDate toDate",
        )
        .lean()
        .session(session);
      if (!rule) throw badRequest("Discount rule is invalid or inactive");

      const paymentDateKey = paymentDate.toISOString().slice(0, 10);
      const fromDateKey = rule.fromDate
        ? new Date(rule.fromDate).toISOString().slice(0, 10)
        : "";
      const toDateKey = rule.toDate
        ? new Date(rule.toDate).toISOString().slice(0, 10)
        : "";
      if (fromDateKey && paymentDateKey < fromDateKey) {
        throw badRequest("Discount rule is not active on this payment date");
      }
      if (toDateKey && paymentDateKey > toDateKey) {
        throw badRequest("Discount rule is not active on this payment date");
      }
      if (rule.academicYear && rule.academicYear !== year) {
        throw badRequest("Discount rule belongs to another academic year");
      }
      if (
        rule.studentCategory &&
        String(student.category || "").trim() !== rule.studentCategory
      ) {
        throw badRequest("Discount rule does not apply to this student");
      }

      const ruleHeadIds = new Set(
        (Array.isArray(rule.appliesToHeadIds) ? rule.appliesToHeadIds : []).map(
          String,
        ),
      );
      const eligibleAmounts = allocationAmounts.filter((amount, index) => {
        if (!ruleHeadIds.size) return true;
        return ruleHeadIds.has(String(dueMap.get(String(dueIds[index]))?.headId));
      });
      const eligiblePaise = sumPaise(eligibleAmounts);
      if (!eligiblePaise) {
        throw badRequest("Discount rule does not apply to the selected dues");
      }

      const rawDiscount =
        rule.type === "flat"
          ? Number(rule.valuePaise || 0)
          : Math.round(
              (eligiblePaise * Number(rule.rateBasisPoints || 0)) / 10000,
            );
      if (!Number.isSafeInteger(rawDiscount) || rawDiscount <= 0) {
        throw badRequest("Discount rule has an invalid value");
      }
      const allowedDiscount = Math.min(rawDiscount, eligiblePaise, grossPaise);
      if (discountPaise !== allowedDiscount) {
        throw badRequest("Discount amount does not match the selected rule");
      }
      discountPaise = allowedDiscount;
      discountLabel = rule.name;
    }

    if (approvalRequired) {
      discountApproval = await FeeNewDiscountApproval.findOne(
        {
          _id: discountApproval._id,
          schoolId,
          studentId,
          status: "verified",
          paymentId: null,
        },
        null,
        opts(session),
      );
      if (!discountApproval) {
        throw conflict("Discount approval is no longer valid; refresh and retry");
      }
      if (discountApproval.amountPaise !== discountPaise) {
        throw badRequest("Discount approval amount does not match this collection");
      }
      if (String(discountApproval.ruleId || "") !== String(discountRuleId || "")) {
        throw badRequest("Discount approval does not match the selected discount");
      }
    }

    amountPaise = grossPaise - discountPaise;
    if (amountPaise <= 0) {
      throw badRequest("Collection amount must be greater than zero after discount");
    }
    if (
      hasMoneyValue(body.amountPaise) &&
      parsePaiseValue(body.amountPaise, "amountPaise") !== amountPaise
    ) {
      throw badRequest("amountPaise must equal the selected dues total less discount");
    }
    if (
      hasMoneyValue(body.amount) &&
      parseRupeeValue(body.amount, "amount") !== amountPaise
    ) {
      throw badRequest("amount must equal the selected dues total less discount");
    }

    const discountShares = splitPaiseByWeight(discountPaise, allocationAmounts);

    const seq = await FeeNewCounter.nextReceiptSequence(schoolId, session);
    const receiptNo = `FNRCP-${String(seq).padStart(6, "0")}`;

    const payment = new FeeNewPayment({
      schoolId,
      academicYear: year,
      studentId,
      receiptNo,
      grossPaise,
      discountPaise,
      discountRuleId,
      discountLabel,
      discountApprovalId: discountApproval?._id || null,
      discountApproval: approvalRequired
        ? {
            approvalId: discountApproval._id,
            source: discountApproval.source,
            reason: discountApproval.reason,
            requester: discountApproval.requestedBy,
            approver: discountApproval.approvedBy,
            verifier: discountApproval.verifiedBy,
            approvedAt: discountApproval.approvedAt,
            verifiedAt: discountApproval.verifiedAt,
            status: "verified",
          }
        : { status: "not_required" },
      basePaise: 0,
      lateFeePaise: 0,
      amountPaise,
      allocatedPaise: amountPaise,
      refundedPaise: 0,
      paymentMode,
      paymentDate,
      referenceNo: String(body.referenceNo || "").trim(),
      utr: utrs[0] || "",
      utrs,
      gatewayReference: body.gatewayReference
        ? String(body.gatewayReference).trim()
        : undefined,
      idempotencyKey,
      remarks: String(body.remarks || "").trim(),
      status: "settled",
    });
    await payment.save(opts(session));

    const updatedDues = [];
    let collectedBasePaise = 0;
    let collectedLateFeePaise = 0;
    for (let index = 0; index < dueIds.length; index += 1) {
      const dueId = dueIds[index];
      const grossAmount = allocationAmounts[index];
      const discountShare = discountShares[index];
      const due = dueMap.get(String(dueId));

      // Settle assessed late fee first; any remainder reduces the base due.
      const lateAvailable = lateFeePayablePaise(due, paymentDate);
      const baseAvailable = baseOutstandingPaise(due);
      if (grossAmount > baseAvailable + lateAvailable) {
        throw conflict(`Due ${dueId} outstanding amount changed; refresh and retry`);
      }
      const lateGross = Math.min(grossAmount, lateAvailable);
      const baseGross = grossAmount - lateGross;

      let discountRemaining = discountShare;
      const baseDiscount = Math.min(discountRemaining, baseGross);
      discountRemaining -= baseDiscount;
      const lateDiscount = Math.min(discountRemaining, lateGross);
      discountRemaining -= lateDiscount;
      if (discountRemaining > 0) {
        throw badRequest("Discount allocation exceeded the selected amount");
      }

      const baseNet = baseGross - baseDiscount;
      const lateNet = lateGross - lateDiscount;
      const netAmount = baseNet + lateNet;
      collectedBasePaise += baseGross;
      collectedLateFeePaise += lateGross;

      const updated = await FeeNewDue.findOneAndUpdate(
        {
          _id: dueId,
          schoolId,
          studentId,
          netPaise: Number(due.netPaise),
          concessionPaise: { $in: [Number(due.concessionPaise || 0), null] },
          paidPaise: { $in: [Number(due.paidPaise || 0), null] },
          refundedPaise: { $in: [Number(due.refundedPaise || 0), null] },
          lateFeePaidPaise: { $in: [Number(due.lateFeePaidPaise || 0), null] },
          lateFeeWaivedPaise: { $in: [Number(due.lateFeeWaivedPaise || 0), null] },
          lateFeeRefundedPaise: { $in: [Number(due.lateFeeRefundedPaise || 0), null] },
        },
        {
          $inc: {
            paidPaise: baseNet,
            concessionPaise: baseDiscount,
            lateFeePaidPaise: lateNet,
            lateFeeWaivedPaise: lateDiscount,
          },
          $set: {
            lateFeeAssessedPaise: lateFeeAssessmentPaise(due, paymentDate),
            lateFeeDays: lateFeeOverdueDays(due, paymentDate),
            lateFeeLastAssessedOn: paymentDate,
          },
        },
        { new: true, ...opts(session) },
      );
      if (!updated) throw conflict(`Due ${dueId} outstanding amount changed during update; refresh and retry`);

      const outstanding = await syncDueAmounts(updated, session, paymentDate);
      const status = deriveDueStatus({
        ...updated.toObject(),
        outstandingPaise: outstanding,
      });
      updatedDues.push({
        dueId,
        grossPaise: grossAmount,
        basePaise: baseGross,
        lateFeePaise: lateGross,
        discountPaise: discountShare,
        amountPaise: netAmount,
        status,
        outstanding,
      });

      if (netAmount > 0) {
        const allocation = new FeeNewPaymentAllocation({
          schoolId,
          academicYear: year,
          paymentId: payment._id,
          studentId,
          dueId,
          headId: due.headId,
          amountPaise: netAmount,
          basePaise: baseNet,
          lateFeePaise: lateNet,
          refundedPaise: 0,
          lateFeeRefundedPaise: 0,
          netPaise: netAmount,
          status: "active",
        });
        await allocation.save(opts(session));
      }
    }

    if (collectedBasePaise || collectedLateFeePaise) {
      await FeeNewPayment.updateOne(
        { _id: payment._id, schoolId },
        { $set: { basePaise: collectedBasePaise, lateFeePaise: collectedLateFeePaise } },
        opts(session),
      );
      payment.basePaise = collectedBasePaise;
      payment.lateFeePaise = collectedLateFeePaise;
    }

    if (discountApproval) {
      await FeeNewDiscountApproval.updateOne(
        { _id: discountApproval._id, schoolId, status: "verified" },
        {
          $set: {
            status: "applied",
            paymentId: payment._id,
            paymentReceiptNo: receiptNo,
          },
        },
        opts(session),
      );
    }

    await writeFeeNewAudit(req, {
      action: "collection_created",
      entityType: "FeeNewPayment",
      entityId: payment._id,
      summary: `Collected ${amountPaise} paise (gross ${grossPaise}, base ${collectedBasePaise}, late fee ${collectedLateFeePaise}, discount ${discountPaise}) via receipt ${receiptNo}`,
    }, session);

    return {
      ...payment.toObject(),
      allocations: updatedDues,
      grossPaise,
      basePaise: collectedBasePaise,
      lateFeePaise: collectedLateFeePaise,
      discountPaise,
      amountPaise,
    };
  });
}

/** Validate a refund/reversal request without posting any money movement. */
async function validateRefundRequest({
  schoolId,
  paymentId,
  type,
  allocationsInput,
  session = null,
  excludeRefundId = null,
}) {
  const payment = await findOwned(
    FeeNewPayment,
    paymentId,
    schoolId,
    "Payment",
    session,
  );
  if (payment.status !== "settled") {
    throw conflict("Only settled payments can be refunded");
  }

  const allocations = await FeeNewPaymentAllocation.find(
    { schoolId, paymentId },
    null,
    opts(session),
  );
  if (!allocations.length) throw badRequest("Payment has no allocations");

  if (!Array.isArray(allocationsInput) || !allocationsInput.length) {
    throw badRequest("allocations must be a non-empty array");
  }
  const requestedIds = allocationsInput.map((item) =>
    requireObjectId(item?.allocationId, "allocationId"),
  );
  if (new Set(requestedIds.map(String)).size !== requestedIds.length) {
    throw badRequest("Duplicate allocationId in refund");
  }
  const requestedAmounts = allocationsInput.map((item) => {
    if (hasMoneyValue(item?.amountPaise)) {
      return parsePaiseValue(item.amountPaise, "refund amountPaise");
    }
    return parseRupeeValue(item?.amount, "refund amount");
  });
  if (requestedAmounts.some((amount) => amount <= 0)) {
    throw badRequest("Refund amounts must be positive");
  }
  const amountPaise = sumPaise(requestedAmounts);
  const allocationMap = new Map(
    allocations.map((allocation) => [String(allocation._id), allocation]),
  );

  for (let index = 0; index < requestedIds.length; index += 1) {
    const allocation = allocationMap.get(String(requestedIds[index]));
    if (!allocation) throw badRequest("Refund allocation not found for this payment");
    const available =
      Number(allocation.amountPaise) -
      Number(allocation.refundedPaise) -
      Number(allocation.lateFeeRefundedPaise || 0);
    if (requestedAmounts[index] > available) {
      throw badRequest("Refund amount exceeds allocation net paid");
    }
  }

  if (type === "reversal") {
    const reversalFilter = { schoolId, paymentId, type: "reversal" };
    if (excludeRefundId) reversalFilter._id = { $ne: excludeRefundId };
    const previousRefund = await FeeNewRefund.findOne(
      reversalFilter,
      null,
      opts(session),
    );
    if (previousRefund) throw conflict("Payment already reversed");
    if (Number(payment.refundedPaise) !== 0) {
      throw conflict("Reversal requires a fully unrefunded payment");
    }
    if (
      requestedIds.length !== allocations.length ||
      amountPaise !== Number(payment.amountPaise)
    ) {
      throw badRequest("Reversal must cover the full unrefunded payment");
    }
    for (const allocation of allocations) {
      const index = requestedIds.findIndex(
        (id) => String(id) === String(allocation._id),
      );
      if (index < 0 || requestedAmounts[index] !== Number(allocation.netPaise)) {
        throw badRequest("Reversal must cover every allocation in full");
      }
    }
  }

  return { payment, allocations, requestedIds, requestedAmounts, amountPaise, allocationMap };
}

function assertRefundReviewer(req, refund) {
  const actorId = String(req?.user?.staff_id || req?.user?._id || "");
  if (req?.user?.role === "school_admin") return;
  if (!actorId || actorId !== String(refund.approverId)) {
    throw forbidden("Only the selected approver can review this request");
  }
}

/** Create a pending refund/reversal request; no money is moved until approval. */
export async function createRefund(req, body = {}) {
  const schoolId = schoolIdFromReq(req);
  const year = academicYearFromReq(req);
  const paymentId = requireObjectId(body.paymentId, "paymentId");
  const type = String(body.type || "").trim();
  if (!["refund", "reversal"].includes(type)) {
    throw badRequest("type must be refund or reversal");
  }
  const reason = requireString(body.reason, "reason", { max: 300 });
  const idempotencyKey = requireString(body.idempotencyKey, "idempotencyKey", {
    max: 180,
  });
  const approverId = requireObjectId(body.approverId, "approverId");

  const approver = await Staff.findOne(
    { _id: approverId, schoolId, status: "Active" },
    "fullName email staffRole",
  ).lean();
  if (!approver) {
    throw badRequest("Approver is not an active employee of this school");
  }

  const existing = await FeeNewRefund.findOne({ schoolId, idempotencyKey });
  if (existing) throw conflict("idempotencyKey already used");

  const validated = await validateRefundRequest({
    schoolId,
    paymentId,
    type,
    allocationsInput: body.allocations,
  });

  const refund = new FeeNewRefund({
    schoolId,
    academicYear: year,
    paymentId,
    studentId: validated.payment.studentId,
    type,
    amountPaise: validated.amountPaise,
    allocations: validated.requestedIds.map((allocationId, index) => ({
      allocationId,
      amountPaise: validated.requestedAmounts[index],
    })),
    reason,
    idempotencyKey,
    approverId,
    approverName: String(approver.fullName || ""),
    requestedBy: actorFromReq(req),
    status: "pending",
  });
  await refund.save();

  await writeFeeNewAudit(req, {
    action: type === "reversal" ? "reversal_requested" : "refund_requested",
    entityType: "FeeNewRefund",
    entityId: refund._id,
    summary: `Approval requested from ${approver.fullName} for ${type} of ${validated.amountPaise} paise on receipt ${validated.payment.receiptNo}`,
  });

  return refund;
}

/** Approve a pending request and post the money movement atomically. */
export async function approveRefund(req, id, body = {}) {
  const schoolId = schoolIdFromReq(req);
  const refundId = requireObjectId(id, "refundId");
  const actor = actorFromReq(req);

  const requested = await FeeNewRefund.findOne({ _id: refundId, schoolId });
  if (!requested) throw notFound("Refund request not found");
  if (requested.status !== "pending") {
    throw conflict("This request has already been reviewed");
  }
  assertRefundReviewer(req, requested);

  return withFeeNewTransaction(async (session) => {
    const refund = await FeeNewRefund.findOne(
      { _id: refundId, schoolId, status: "pending" },
      null,
      opts(session),
    );
    if (!refund) throw conflict("This request has already been reviewed");

    const validated = await validateRefundRequest({
      schoolId,
      paymentId: refund.paymentId,
      type: refund.type,
      allocationsInput: refund.allocations.map((item) => ({
        allocationId: item.allocationId,
        amountPaise: item.amountPaise,
      })),
      session,
      excludeRefundId: refund._id,
    });

    for (let index = 0; index < validated.requestedIds.length; index += 1) {
      const allocation = validated.allocationMap.get(String(validated.requestedIds[index]));
      const amount = validated.requestedAmounts[index];
      const availableLateRefund = Math.max(
        0,
        Number(allocation.lateFeePaise || 0) -
          Number(allocation.lateFeeRefundedPaise || 0),
      );
      const lateRefund = Math.min(amount, availableLateRefund);
      const baseRefund = amount - lateRefund;

      const updatedAllocation = await FeeNewPaymentAllocation.findOneAndUpdate(
        {
          _id: validated.requestedIds[index],
          schoolId,
          paymentId: refund.paymentId,
          refundedPaise: { $lte: Number(allocation.amountPaise) - amount },
          lateFeeRefundedPaise: {
            $lte: Number(allocation.lateFeePaise || 0) - lateRefund,
          },
        },
        {
          $inc: {
            refundedPaise: baseRefund,
            lateFeeRefundedPaise: lateRefund,
          },
        },
        { new: true, ...opts(session) },
      );
      if (!updatedAllocation) throw conflict("Allocation refund state changed");

      const netPaise =
        Number(updatedAllocation.amountPaise) -
        Number(updatedAllocation.refundedPaise) -
        Number(updatedAllocation.lateFeeRefundedPaise || 0);
      const allocationStatus =
        refund.type === "reversal"
          ? "reversed"
          : netPaise === 0
            ? "refunded"
            : "partially_refunded";
      await FeeNewPaymentAllocation.updateOne(
        { _id: updatedAllocation._id, schoolId },
        { $set: { netPaise, status: allocationStatus } },
        opts(session),
      );

      const updatedDue = await FeeNewDue.findOneAndUpdate(
        { _id: updatedAllocation.dueId, schoolId },
        { $inc: { refundedPaise: baseRefund, lateFeeRefundedPaise: lateRefund } },
        { new: true, ...opts(session) },
      );
      if (!updatedDue) throw conflict("Linked due not found");
      await syncDueAmounts(updatedDue, session);
    }

    await FeeNewPayment.updateOne(
      { _id: refund.paymentId, schoolId },
      { $inc: { refundedPaise: validated.amountPaise } },
      opts(session),
    );

    refund.status = "processed";
    refund.approvedBy = String(actor.name || actor.email || actor.id || "");
    refund.approvedByActor = actor;
    refund.approvedAt = new Date();
    await refund.save(opts(session));

    await writeFeeNewAudit(req, {
      action: refund.type === "reversal" ? "reversal_approved" : "refund_approved",
      entityType: "FeeNewRefund",
      entityId: refund._id,
      summary: `Approved and posted ${refund.type} of ${validated.amountPaise} paise for receipt ${validated.payment.receiptNo}`,
    }, session);

    return refund;
  });
}

/** Reject a pending request. The row is removed so a corrected request can be sent. */
export async function rejectRefund(req, id, body = {}) {
  const schoolId = schoolIdFromReq(req);
  const refundId = requireObjectId(id, "refundId");
  const rejectionReason = requireString(
    body.reason || body.rejectionReason,
    "reason",
    { max: 300 },
  );

  const requested = await FeeNewRefund.findOne({ _id: refundId, schoolId });
  if (!requested) throw notFound("Refund request not found");
  if (requested.status !== "pending") {
    throw conflict("This request has already been reviewed");
  }
  assertRefundReviewer(req, requested);

  return withFeeNewTransaction(async (session) => {
    const refund = await FeeNewRefund.findOne(
      { _id: refundId, schoolId, status: "pending" },
      null,
      opts(session),
    );
    if (!refund) throw conflict("This request has already been reviewed");

    const rejected = {
      ...refund.toObject(),
      status: "rejected",
      rejectionReason,
    };
    await FeeNewRefund.deleteOne({ _id: refundId, schoolId }, opts(session));
    await writeFeeNewAudit(req, {
      action: refund.type === "reversal" ? "reversal_rejected" : "refund_rejected",
      entityType: "FeeNewRefund",
      entityId: refund._id,
      summary: `Rejected ${refund.type} request: ${rejectionReason}`,
    }, session);
    return rejected;
  });
}

/** Persist receipt cancellation details; never delete the old record. */
export async function cancelReceipt(req, id, body = {}) {
  const schoolId = schoolIdFromReq(req);
  const reason = requireString(body.reason, "reason", { max: 300 });

  return withFeeNewTransaction(async (session) => {
    const payment = await findOwned(
      FeeNewPayment,
      id,
      schoolId,
      "Receipt",
      session,
    );
    if (payment.status === "cancelled") throw conflict("Receipt already cancelled");

    // A cancelled receipt must never leave paid allocations or refunds behind.
    // Any receipt that touched a due has to be corrected with the refund /
    // reversal flow instead of being flagged cancelled.
    const [allocationCount, refundCount] = await Promise.all([
      FeeNewPaymentAllocation.countDocuments(
        { schoolId, paymentId: payment._id },
        opts(session),
      ),
      FeeNewRefund.countDocuments(
        { schoolId, paymentId: payment._id },
        opts(session),
      ),
    ]);
    if (
      allocationCount > 0 ||
      refundCount > 0 ||
      Number(payment.refundedPaise || 0) > 0
    ) {
      throw conflict(
        "This receipt has fee allocations or refunds. Post a refund/reversal instead; only receipts without allocations can be cancelled.",
      );
    }

    payment.status = "cancelled";
    payment.cancellation = {
      reason,
      cancelledBy: actorFromReq(req),
      cancelledAt: new Date(),
    };
    await payment.save(opts(session));

    await writeFeeNewAudit(req, {
      action: "receipt_cancelled",
      entityType: "FeeNewPayment",
      entityId: payment._id,
      summary: `Cancelled receipt ${payment.receiptNo}`,
    }, session);

    return payment;
  });
}

/* â”€â”€â”€ Student concessions â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */

/* ─── Discount approval / verification ─────────────────────────── */

async function approvalActorFromReq(req, schoolId) {
  const actor = actorFromReq(req);
  const rawId = String(req?.user?.staff_id || req?.user?._id || "");
  if (rawId && mongoose.Types.ObjectId.isValid(rawId)) {
    const staff = await Staff.findOne(
      { _id: rawId, schoolId, status: "Active" },
      "fullName email staffRole staffRoleCustom staffId",
    ).lean();
    if (staff) return staffApprovalSnapshot(staff);
  }
  return {
    id: String(actor.id || ""),
    staffId: "",
    role: String(actor.role || ""),
    name: String(actor.name || ""),
    email: String(actor.email || ""),
  };
}

/** Request approval for a custom/rule discount before collecting it. */
export async function createDiscountApproval(req, body = {}) {
  const schoolId = schoolIdFromReq(req);
  const year = academicYearFromReq(req);
  const studentId = requireObjectId(body.studentId, "studentId");
  const amountPaise = parseMoneyAmount(body);
  if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0) {
    throw badRequest("Discount amount must be greater than zero");
  }
  const reason = requireString(body.reason, "reason", { max: 300 });
  const idempotencyKey = requireString(body.idempotencyKey, "idempotencyKey", {
    max: 180,
  });
  const ruleId = optionalObjectId(body.ruleId, "ruleId");
  const source = ruleId ? "rule" : "custom";

  const [student, approver, verifier] = await Promise.all([
    Student.findOne({ _id: studentId, schoolId }, "_id").lean(),
    findActiveApprovalStaff(schoolId, body.approverId, "approverId"),
    findActiveApprovalStaff(schoolId, body.verifierId, "verifierId"),
  ]);
  if (!student) throw badRequest("Student not found for this school");
  if (String(approver._id) === String(verifier._id)) {
    throw badRequest("Approver and verifier must be different employees");
  }
  if (ruleId) {
    const rule = await FeeNewDiscountRule.findOne({
      _id: ruleId,
      schoolId,
      active: true,
    })
      .select("_id name")
      .lean();
    if (!rule) throw badRequest("Discount rule is invalid or inactive");
  }
  if (await FeeNewDiscountApproval.findOne({ schoolId, idempotencyKey })) {
    throw conflict("idempotencyKey already used");
  }

  const doc = new FeeNewDiscountApproval({
    schoolId,
    academicYear: year,
    studentId,
    amountPaise,
    source,
    ruleId,
    label: String(body.label || "").trim(),
    reason,
    idempotencyKey,
    approverId: approver._id,
    approverSnapshot: staffApprovalSnapshot(approver),
    verifierId: verifier._id,
    verifierSnapshot: staffApprovalSnapshot(verifier),
    requestedBy: await approvalActorFromReq(req, schoolId),
    status: "pending_approval",
  });
  await doc.save();

  await writeFeeNewAudit(req, {
    action: "discount_approval_requested",
    entityType: "FeeNewDiscountApproval",
    entityId: doc._id,
    summary: `Discount approval requested for ${amountPaise} paise; approver ${approver.fullName}, verifier ${verifier.fullName}`,
  });
  return doc;
}

export async function approveDiscountApproval(req, id, body = {}) {
  const schoolId = schoolIdFromReq(req);
  const doc = await FeeNewDiscountApproval.findOne({
    _id: requireObjectId(id, "approvalId"),
    schoolId,
  });
  if (!doc) throw notFound("Discount approval not found");
  if (doc.status !== "pending_approval") {
    throw conflict("This discount request is not awaiting approval");
  }
  assertDiscountApprovalActor(req, doc, "approverId");

  doc.status = "pending_verification";
  doc.approvedBy = await approvalActorFromReq(req, schoolId);
  doc.approvedAt = new Date();
  doc.rejectionReason = "";
  await doc.save();

  await writeFeeNewAudit(req, {
    action: "discount_approved",
    entityType: "FeeNewDiscountApproval",
    entityId: doc._id,
    summary: `Approved discount of ${doc.amountPaise} paise for student ${doc.studentId}`,
  });
  return doc;
}

export async function verifyDiscountApproval(req, id, body = {}) {
  const schoolId = schoolIdFromReq(req);
  const doc = await FeeNewDiscountApproval.findOne({
    _id: requireObjectId(id, "approvalId"),
    schoolId,
  });
  if (!doc) throw notFound("Discount approval not found");
  if (doc.status !== "pending_verification") {
    throw conflict("This discount request is not awaiting verification");
  }
  assertDiscountApprovalActor(req, doc, "verifierId");

  doc.status = "verified";
  doc.verifiedBy = await approvalActorFromReq(req, schoolId);
  doc.verifiedAt = new Date();
  await doc.save();

  await writeFeeNewAudit(req, {
    action: "discount_verified",
    entityType: "FeeNewDiscountApproval",
    entityId: doc._id,
    summary: `Verified discount of ${doc.amountPaise} paise for student ${doc.studentId}`,
  });
  return doc;
}

export async function rejectDiscountApproval(req, id, body = {}) {
  const schoolId = schoolIdFromReq(req);
  const reason = requireString(body.reason, "reason", { max: 300 });
  const doc = await FeeNewDiscountApproval.findOne({
    _id: requireObjectId(id, "approvalId"),
    schoolId,
  });
  if (!doc) throw notFound("Discount approval not found");
  if (!["pending_approval", "pending_verification"].includes(doc.status)) {
    throw conflict("This discount request has already been reviewed");
  }
  if (req?.user?.role !== "school_admin") {
    const actorId = String(req?.user?.staff_id || req?.user?._id || "");
    const allowed = [String(doc.approverId), String(doc.verifierId)];
    if (!actorId || !allowed.includes(actorId)) {
      throw forbidden("Only the selected approver or verifier can reject this request");
    }
  }

  doc.status = "rejected";
  doc.rejectionReason = reason;
  await doc.save();
  await writeFeeNewAudit(req, {
    action: "discount_rejected",
    entityType: "FeeNewDiscountApproval",
    entityId: doc._id,
    summary: `Rejected discount request: ${reason}`,
  });
  return doc;
}

export async function getDiscountApproval(req, id) {
  const schoolId = schoolIdFromReq(req);
  const doc = await FeeNewDiscountApproval.findOne({
    _id: requireObjectId(id, "approvalId"),
    schoolId,
  }).lean();
  if (!doc) throw notFound("Discount approval not found");
  return doc;
}

export async function listDiscountApprovals(req, query = {}) {
  const schoolId = schoolIdFromReq(req);
  const filter = { schoolId };
  if (query.studentId) filter.studentId = requireObjectId(query.studentId, "studentId");
  if (query.status) {
    const status = String(query.status).trim();
    if (!["pending_approval", "pending_verification", "verified", "applied", "rejected"].includes(status)) {
      throw badRequest("Invalid discount approval status");
    }
    filter.status = status;
  }
  return FeeNewDiscountApproval.find(filter).sort({ createdAt: -1 }).limit(100).lean();
}

async function concessionEligibleDues({
  schoolId,
  academicYear,
  studentId,
  headId,
  session = null,
}) {
  const filter = {
    schoolId,
    academicYear,
    studentId,
    status: { $ne: "cancelled" },
  };
  if (headId) filter.headId = headId;
  return FeeNewDue.find(filter, null, opts(session)).sort({
    dueDate: 1,
    createdAt: 1,
  });
}

/** Apply a concession oldest-due-first and return the per-due allocations. */
async function applyConcessionAllocations({
  schoolId,
  academicYear,
  studentId,
  headId,
  amountPaise,
  session = null,
}) {
  const dues = await concessionEligibleDues({
    schoolId,
    academicYear,
    studentId,
    headId,
    session,
  });
  const capacity = dues.reduce(
    (total, due) => total + baseOutstandingPaise(due),
    0,
  );
  if (capacity < amountPaise) {
    throw badRequest(
      headId
        ? "Concession amount exceeds this student's outstanding dues for the selected head"
        : "Concession amount exceeds this student's outstanding dues",
    );
  }

  const allocations = [];
  let remaining = amountPaise;
  for (const due of dues) {
    if (remaining <= 0) break;
    const available = baseOutstandingPaise(due);
    if (available <= 0) continue;

    const amount = Math.min(remaining, available);
    const updated = await FeeNewDue.findOneAndUpdate(
      {
        _id: due._id,
        schoolId,
        concessionPaise: Number(due.concessionPaise || 0),
        paidPaise: Number(due.paidPaise || 0),
        refundedPaise: Number(due.refundedPaise || 0),
      },
      { $inc: { concessionPaise: amount } },
      { new: true, ...opts(session) },
    );
    if (!updated) {
      throw conflict("A due changed while applying this concession; please retry");
    }
    await syncDueAmounts(updated, session);
    allocations.push({ dueId: updated._id, amountPaise: amount });
    remaining -= amount;
  }
  return allocations;
}

/** Return previously granted concession amounts back onto their dues. */
async function reverseConcessionAllocations({
  schoolId,
  allocations = [],
  session = null,
}) {
  for (const allocation of allocations) {
    const amount = Number(allocation.amountPaise || 0);
    if (!amount) continue;
    const updated = await FeeNewDue.findOneAndUpdate(
      {
        _id: allocation.dueId,
        schoolId,
        concessionPaise: { $gte: amount },
      },
      { $inc: { concessionPaise: -amount } },
      { new: true, ...opts(session) },
    );
    if (!updated) {
      throw conflict("A due changed while reversing this concession; please retry");
    }
    await syncDueAmounts(updated, session);
  }
}

async function findStudentForConcession(schoolId, studentId) {
  const student = await Student.findOne(
    { _id: studentId, schoolId },
    "classId",
  ).lean();
  if (!student) throw badRequest("Student not found for this school");
  return student;
}

/** One-off discount for one student, consumed against that student's dues. */
export async function createConcession(req, body = {}) {
  const schoolId = schoolIdFromReq(req);
  const year = academicYearFromReq(req);
  const studentId = requireObjectId(body.studentId, "studentId");
  const headId = optionalObjectId(body.headId, "headId");
  const amountPaise = parseMoneyAmount(body);
  if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0) {
    throw badRequest("Concession amount must be greater than zero");
  }
  const reason = requireString(body.reason, "reason", { max: 300 });
  const student = await findStudentForConcession(schoolId, studentId);
  if (headId) await findOwned(FeeNewHead, headId, schoolId, "Fee head");

  return withFeeNewTransaction(async (session) => {
    const allocations = await applyConcessionAllocations({
      schoolId,
      academicYear: year,
      studentId,
      headId,
      amountPaise,
      session,
    });
    const doc = new FeeNewConcession({
      schoolId,
      academicYear: year,
      studentId,
      classId: student.classId || null,
      headId,
      amountPaise,
      appliedPaise: amountPaise,
      reason,
      status: "active",
      allocations,
      createdBy: actorFromReq(req),
    });
    await doc.save(opts(session));
    await writeFeeNewAudit(req, {
      action: "concession_created",
      entityType: "FeeNewConcession",
      entityId: doc._id,
      summary: `Concession of ${amountPaise} paise for student ${studentId}`,
    }, session);
    return doc;
  });
}

/** Edit an active concession: reverse the old allocation, then reapply. */
export async function updateConcession(req, id, body = {}) {
  const schoolId = schoolIdFromReq(req);
  const hasAmount =
    (body.amountPaise !== undefined &&
      body.amountPaise !== null &&
      body.amountPaise !== "") ||
    (body.amount !== undefined && body.amount !== null && body.amount !== "");
  const hasReason = body.reason !== undefined;
  const headProvided = body.headId !== undefined;
  const requestedHeadId = headProvided
    ? optionalObjectId(body.headId, "headId")
    : null;
  if (requestedHeadId) {
    await findOwned(FeeNewHead, requestedHeadId, schoolId, "Fee head");
  }

  return withFeeNewTransaction(async (session) => {
    const doc = await findOwned(
      FeeNewConcession,
      id,
      schoolId,
      "Concession",
      session,
    );
    if (doc.status !== "active") {
      throw conflict("Cancelled concessions cannot be edited");
    }

    const amountPaise = hasAmount
      ? parseMoneyAmount(body)
      : Number(doc.amountPaise);
    if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0) {
      throw badRequest("Concession amount must be greater than zero");
    }
    const headId = headProvided ? requestedHeadId : doc.headId;
    const reason = hasReason
      ? requireString(body.reason, "reason", { max: 300 })
      : doc.reason;

    await reverseConcessionAllocations({
      schoolId,
      allocations: doc.allocations,
      session,
    });
    const allocations = await applyConcessionAllocations({
      schoolId,
      academicYear: doc.academicYear,
      studentId: doc.studentId,
      headId,
      amountPaise,
      session,
    });

    doc.headId = headId;
    doc.amountPaise = amountPaise;
    doc.appliedPaise = amountPaise;
    doc.reason = reason;
    doc.allocations = allocations;
    await doc.save(opts(session));

    await writeFeeNewAudit(req, {
      action: "concession_updated",
      entityType: "FeeNewConcession",
      entityId: doc._id,
      summary: `Concession updated to ${amountPaise} paise for student ${doc.studentId}`,
    }, session);
    return doc;
  });
}

/** Cancel an active concession and restore its applied amount to the dues. */
export async function cancelConcession(req, id, body = {}) {
  const schoolId = schoolIdFromReq(req);
  const reason = requireString(body.reason, "reason", { max: 300 });

  return withFeeNewTransaction(async (session) => {
    const doc = await findOwned(
      FeeNewConcession,
      id,
      schoolId,
      "Concession",
      session,
    );
    if (doc.status === "cancelled") {
      throw conflict("Concession is already cancelled");
    }

    await reverseConcessionAllocations({
      schoolId,
      allocations: doc.allocations,
      session,
    });
    doc.status = "cancelled";
    doc.cancellationReason = reason;
    doc.cancelledBy = actorFromReq(req);
    doc.cancelledAt = new Date();
    await doc.save(opts(session));

    await writeFeeNewAudit(req, {
      action: "concession_cancelled",
      entityType: "FeeNewConcession",
      entityId: doc._id,
      summary: `Cancelled ${doc.appliedPaise} paise concession for student ${doc.studentId}`,
    }, session);
    return doc;
  });
}

/** Shared DB handles for report composition. */
export const feeNewModels = {
  FeeNewAssignment,
  FeeNewConcession,
  FeeNewDue,
  FeeNewPayment,
  FeeNewPaymentAllocation,
  FeeNewRefund,
  FeeNewAuditLog,
  FeeNewServiceEnrollment,
  FeeNewHead,
  FeeNewStructureVersion,
};

export const feeNewObjectId = mongoose.Types.ObjectId;
