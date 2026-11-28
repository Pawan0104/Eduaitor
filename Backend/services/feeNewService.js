/**
 * Business logic for the isolated fee-new module.
 * The legacy fee controller/models/routes are never imported here.
 */
import mongoose from "mongoose";

import FeeNewAssignment from "../models/feeNewAssignment.js";
import FeeNewAuditLog from "../models/feeNewAuditLog.js";
import FeeNewConcession from "../models/feeNewConcession.js";
import FeeNewCounter from "../models/feeNewCounter.js";
import FeeNewDiscountRule from "../models/feeNewDiscountRule.js";
import FeeNewDue from "../models/feeNewDue.js";
import FeeNewHead from "../models/feeNewHead.js";
import FeeNewInstallmentPlan from "../models/feeNewInstallmentPlan.js";
import FeeNewPayment from "../models/feeNewPayment.js";
import FeeNewPaymentAllocation from "../models/feeNewPaymentAllocation.js";
import FeeNewRefund from "../models/feeNewRefund.js";
import FeeNewServiceEnrollment from "../models/feeNewServiceEnrollment.js";
import FeeNewStructureVersion from "../models/feeNewStructureVersion.js";
import Class from "../models/class.js";
import Student from "../models/student.js";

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
import { withFeeNewTransaction } from "./feeNewTransaction.js";

// Local convenience: Mongo options always carry the active transaction.
const opts = (session) => (session ? { session } : {});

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

/** Status is derived from dueDate + outstandingPaise (never from client input). */
export function deriveDueStatus(due) {
  const outstanding = Number(due.outstandingPaise || 0);
  const paid = Number(due.paidPaise || 0);
  const refunded = Number(due.refundedPaise || 0);
  if (outstanding <= 0) return "paid";
  const dueDate = due.dueDate ? new Date(due.dueDate).getTime() : NaN;
  if (Number.isFinite(dueDate) && dueDate < Date.now()) return "overdue";
  if (paid - refunded > 0) return "partial";
  return "pending";
}

/**
 * Authoritative due balance. Assignment discounts are already frozen into
 * `netPaise`; student concessions are subtracted separately so they can be
 * reversed without regenerating dues.
 */
export function dueOutstandingPaise(due) {
  return Math.max(
    0,
    Number(due.netPaise || 0) -
      Number(due.concessionPaise || 0) -
      Number(due.paidPaise || 0) +
      Number(due.refundedPaise || 0),
  );
}

/** Persist the derived balance and status for one due. */
async function syncDueAmounts(due, session = null) {
  const outstandingPaise = dueOutstandingPaise(due);
  const status = deriveDueStatus({ ...due, outstandingPaise });
  await FeeNewDue.updateOne(
    { _id: due._id, schoolId: due.schoolId },
    { $set: { outstandingPaise, status } },
    opts(session),
  );
  return outstandingPaise;
}

/** Accept either a strict rupee amount or an explicit paise integer. */
function parseMoneyAmount(body, field = "amount") {
  try {
    if (
      body?.amountPaise !== undefined &&
      body?.amountPaise !== null &&
      body?.amountPaise !== ""
    ) {
      return requirePaise(body.amountPaise, { field: "amountPaise" });
    }
    return toPaise(body?.[field], { field });
  } catch (error) {
    throw badRequest(error?.message || "Invalid concession amount");
  }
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

    const key = String(head._id);
    const existing = merged.get(key);
    if (existing) {
      existing.amountPaise += amountPaise;
    } else {
      merged.set(key, {
        headId: head._id,
        headName: head.name,
        serviceType: head.serviceType,
        amountPaise,
        appliesTo: line.appliesTo || "All",
      });
    }
  }

  const latestPublished = await FeeNewStructureVersion.findOne(
    {
      schoolId,
      academicYear: structure.academicYear || year,
      classId: structure.classId,
      status: "Published",
    },
    null,
    opts(null),
  )
    .sort({ version: -1 })
    .lean();

  structure.lines = [...merged.values()];
  structure.version = (Number(latestPublished?.version) || 0) + 1;
  structure.status = "Published";
  structure.publishedAt = new Date();
  structure.publishedBy = actorFromReq(req);
  await structure.save();

  await writeFeeNewAudit(req, {
    action: "structure_published",
    entityType: "FeeNewStructureVersion",
    entityId: structure._id,
    summary: `Published version ${structure.version} with ${structure.lines.length} heads`,
  });

  return structure;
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
}) {
  const structure = await FeeNewStructureVersion.findOne({
    _id: requireObjectId(structureVersionId, "structureVersionId"),
    schoolId,
    status: "Published",
  });
  if (!structure) throw badRequest("Published fee structure version not found");
  if (String(structure.classId) !== String(classId)) {
    throw badRequest("Fee structure version does not belong to this class");
  }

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
      appliesTo: line.appliesTo,
      originalPaise: Number(line.amountPaise),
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
      amountPaise = requirePaise(entry.amountPaise, { field: "discount amountPaise" });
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
    const amountPaise = requirePaise(entry.amountPaise, {
      allowNegative: true,
      field: "adjustment amountPaise",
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
    "_id",
  ).lean();
  if (!student) throw badRequest("Student not found for this school");

  const klass = await Class.findOne({ _id: classId, schoolId }, "_id").lean();
  if (!klass) throw badRequest("Class not found for this school");

  if (planId) {
    const plan = await FeeNewInstallmentPlan.findOne(
      { _id: planId, schoolId },
      "_id",
    ).lean();
    if (!plan) throw badRequest("Installment plan not found for this school");
  }
  return studentId;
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
  const classId = requireObjectId(pick("classId", base?.classId), "classId");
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

  await validateAssignmentReferences({ schoolId, studentId, classId, planId });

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

/** Resolve plan amounts into per-head, per-line dues. */
function resolvePlanAmounts({ plan, assignment, headLines, enrollments }) {
  const expected = Number(assignment.netPaise || 0);
  const hasApprovedAdjustment =
    Number(assignment.adjustmentPaise || 0) !== 0 &&
    assignment.approval.status === "approved";
  const output = [];

  if (plan.mode === "overall") {
    const defined = plan.lines.filter((line) => line.amountPaise !== null);
    const definedSum = defined.reduce(
      (sum, line) => sum + Number(line.amountPaise),
      0,
    );
    const allDefined = defined.length === plan.lines.length;
    if (allDefined && !hasApprovedAdjustment && definedSum !== expected) {
      throw badRequest("Overall installment totals must equal the assignment net total");
    }
    if (!hasApprovedAdjustment && definedSum > expected) {
      throw badRequest("Installment line amounts exceed the assignment net total");
    }

    const missing = plan.lines.filter((line) => line.amountPaise === null);
    const remaining = Math.max(0, expected - definedSum);
    const missingAmounts = missing.length ? splitPaise(remaining, missing.length) : [];
    const missingMap = new Map(
      missing.map((line, index) => [String(line._id), missingAmounts[index]]),
    );

    for (const line of plan.lines) {
      const lineAmount =
        line.amountPaise === null
          ? missingMap.get(String(line._id))
          : Number(line.amountPaise);
      if (!Number.isSafeInteger(lineAmount) || lineAmount < 0) {
        throw badRequest("Invalid installment line amount");
      }

      const window = serviceWindow(line, assignment);
      const applicable = headLines.filter((head) => {
        if (
          !matchingEnrollment(
            enrollments,
            head.serviceType,
            window,
          ) &&
          ["transport", "hostel"].includes(head.serviceType)
        ) {
          return false;
        }
        return true;
      });
      if (!applicable.length) continue;

      const originalSplit = splitPaiseByWeight(
        sumPaise(applicable.map((head) => head.originalPaise)),
        applicable.map((head) => head.originalPaise),
      );
      const netSplit = splitPaiseByWeight(
        lineAmount,
        applicable.map((head) => head.netPaise),
      );

      applicable.forEach((head, index) => {
        const enrollment = matchingEnrollment(
          enrollments,
          head.serviceType,
          window,
        );
        let effectiveStart = assignment.startDate || null;
        if (
          enrollment?.startDate &&
          (!effectiveStart || enrollment.startDate > effectiveStart)
        ) {
          effectiveStart = enrollment.startDate;
        }
        const ratio = line.prorate
          ? prorateRatio({
              serviceStart: window.serviceStart,
              serviceEnd: window.serviceEnd,
              startDate: effectiveStart,
            })
          : 1;
        const baseNet = netSplit[index];
        const baseOriginal = originalSplit[index];
        const netPaise = ratio === 1 ? baseNet : Math.floor(baseNet * ratio);
        const originalPaise =
          ratio === 1 ? baseOriginal : Math.floor(baseOriginal * ratio);
        const discountPaise = Math.max(0, originalPaise - netPaise);
        output.push({
          planLineId: line._id,
          head,
          label: line.label,
          dueDate: line.dueDate,
          originalPaise: netPaise + discountPaise,
          discountPaise,
          netPaise,
        });
      });
    }
    return output;
  }

  // head-wise mode
  const allDefined = plan.lines.every((line) => line.amountPaise !== null);
  if (allDefined) {
    const total = sumPaise(plan.lines.map((line) => line.amountPaise));
    if (!hasApprovedAdjustment && total !== expected) {
      throw badRequest("Installment head-wise totals must equal the assignment net total");
    }
  }

  const byHead = new Map();
  for (const line of plan.lines) {
    const headId = line.headId ? String(line.headId) : "";
    if (!byHead.has(headId)) byHead.set(headId, []);
    byHead.get(headId).push(line);
  }

  const derived = new Map();
  for (const [headId, lines] of byHead.entries()) {
    if (!headId) throw badRequest("Head-wise installment lines require headId");
    const head = headLines.find((candidate) => String(candidate.headId) === headId);
    if (!head) continue; // head filtered out by service enrollment rules

    const defined = lines.filter((line) => line.amountPaise !== null);
    const definedSum = sumPaise(defined.map((line) => line.amountPaise));
    if (!hasApprovedAdjustment && definedSum > head.netPaise) {
      throw badRequest("Installment line amount exceeds this head's net amount");
    }
    const missing = lines.filter((line) => line.amountPaise === null);
    const missingAmounts = missing.length
      ? splitPaise(Math.max(0, head.netPaise - definedSum), missing.length)
      : [];
    missing.forEach((line, index) =>
      derived.set(String(line._id), missingAmounts[index]),
    );
    defined.forEach((line) =>
      derived.set(String(line._id), Number(line.amountPaise)),
    );
  }

  for (const line of plan.lines) {
    const head = headLines.find(
      (candidate) => line.headId && String(candidate.headId) === String(line.headId),
    );
    if (!head) continue;
    const window = serviceWindow(line, assignment);
    const enrollment = matchingEnrollment(enrollments, head.serviceType, window);
    if (["transport", "hostel"].includes(head.serviceType) && !enrollment) {
      continue;
    }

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
    const ratio = line.prorate
      ? prorateRatio({
          serviceStart: window.serviceStart,
          serviceEnd: window.serviceEnd,
          startDate: effectiveStart,
        })
      : 1;
    const netPaise = ratio === 1 ? baseNet : Math.floor(baseNet * ratio);
    const originalPaise = ratio === 1 ? baseOriginal : Math.floor(baseOriginal * ratio);
    const discountPaise = Math.max(0, originalPaise - netPaise);
    output.push({
      planLineId: line._id,
      head,
      label: line.label,
      dueDate: line.dueDate,
      originalPaise: netPaise + discountPaise,
      discountPaise,
      netPaise,
    });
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
      const planId = overridePlanId || assignment.planId;
      if (!planId) {
        throw badRequest("Assignment has no installment plan; provide planId");
      }
      const plan = await findOwned(
        FeeNewInstallmentPlan,
        planId,
        schoolId,
        "Installment plan",
        session,
      );
      if (!plan.lines.length) throw badRequest("Installment plan has no lines");

      const enrollments = await eligibleEnrollments(
        schoolId,
        assignment.studentId,
        session,
      );
      const selectedIds = assignment.optionalHeadIds.length
        ? new Set(assignment.optionalHeadIds.map(String))
        : null;
      const headLines = assignment.snapshot.lines.filter(
        (line) => !selectedIds || selectedIds.has(String(line.headId)),
      );
      const rows = resolvePlanAmounts({ plan, assignment, headLines, enrollments });

      for (const row of rows) {
        if (row.netPaise <= 0) {
          skipped += 1;
          continue;
        }
        const outstanding = row.netPaise;
        await FeeNewDue.updateOne(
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
              planId: plan._id,
              planLineId: row.planLineId,
              studentId: assignment.studentId,
              classId: assignment.classId,
              headId: row.head.headId,
              headName: row.head.headName,
              label: row.label,
              originalPaise: row.originalPaise,
              discountPaise: row.discountPaise,
              netPaise: row.netPaise,
              concessionPaise: 0,
              dueDate: row.dueDate,
              paidPaise: 0,
              refundedPaise: 0,
              outstandingPaise: outstanding,
              status: "pending",
            },
          },
          { ...opts(session), upsert: true },
        );
        generated += 1;
      }
    }

    // Recalculate only status; paid/outstanding are never overwritten here.
    const dues = await FeeNewDue.find(
      { schoolId, assignmentId: { $in: assignmentIds } },
      null,
      opts(session),
    );
    const bulk = dues
      .map((due) => ({
        updateOne: {
          filter: { _id: due._id, schoolId },
          update: { $set: { status: deriveDueStatus(due) } },
        },
      }))
      .filter((op) => op.updateOne.update.$set.status);
    if (bulk.length) await FeeNewDue.bulkWrite(bulk, opts(session));

    await writeFeeNewAudit(req, {
      action: "dues_generated",
      entityType: "FeeNewDue",
      entityId: assignmentIds.join(","),
      summary: `Generated ${generated} dues, skipped ${skipped}`,
    }, session);

    return { generated, skipped, assignments: assignmentIds.length };
  });
}

/** Collection with counter + payment + allocations + dues + audit in one txn. */
export async function collectFee(req, body = {}) {
  const schoolId = schoolIdFromReq(req);
  const year = academicYearFromReq(req);
  const studentId = requireObjectId(body.studentId, "studentId");
  const amountPaise = toPaise(body.amount, { field: "amount" });
  if (amountPaise <= 0) throw badRequest("amount must be greater than zero");

  const idempotencyKey = requireString(body.idempotencyKey, "idempotencyKey", {
    max: 180,
  });
  const paymentMode = String(body.mode || body.paymentMode || "").trim();
  if (
    !["Cash", "UPI", "Cheque", "Online", "NetBanking", "DD", "Other"].includes(
      paymentMode,
    )
  ) {
    throw badRequest("Invalid payment mode");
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
  const allocationAmounts = body.allocation.map((item) => {
    if (item?.amountPaise !== undefined && item?.amountPaise !== null && item?.amountPaise !== "") {
      return requirePaise(item.amountPaise, { field: "allocation amountPaise" });
    }
    return toPaise(item?.amount, { field: "allocation amount" });
  });
  if (allocationAmounts.some((amount) => amount <= 0)) {
    throw badRequest("Allocation amounts must be positive");
  }
  if (sumPaise(allocationAmounts) !== amountPaise) {
    throw badRequest("Allocation amounts must equal the payment amount");
  }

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

    const seq = await FeeNewCounter.nextReceiptSequence(schoolId, session);
    const receiptNo = `FNRCP-${String(seq).padStart(6, "0")}`;

    const payment = new FeeNewPayment({
      schoolId,
      academicYear: year,
      studentId,
      receiptNo,
      amountPaise,
      allocatedPaise: amountPaise,
      refundedPaise: 0,
      paymentMode,
      paymentDate,
      referenceNo: String(body.referenceNo || "").trim(),
      utr: String(body.utr || "").trim(),
      gatewayReference: body.gatewayReference
        ? String(body.gatewayReference).trim()
        : undefined,
      idempotencyKey,
      remarks: String(body.remarks || "").trim(),
      status: "settled",
    });
    await payment.save(opts(session));

    const updatedDues = [];
    for (let index = 0; index < dueIds.length; index += 1) {
      const dueId = dueIds[index];
      const amount = allocationAmounts[index];
      const due = dueMap.get(String(dueId));

      const updated = await FeeNewDue.findOneAndUpdate(
        {
          _id: dueId,
          schoolId,
          studentId,
          outstandingPaise: { $gte: amount },
        },
        { $inc: { paidPaise: amount } },
        { new: true, ...opts(session) },
      );
      if (!updated) throw conflict(`Due ${dueId} outstanding amount changed`);

      const outstanding = dueOutstandingPaise(updated);
      const status = deriveDueStatus({
        ...updated.toObject(),
        outstandingPaise: outstanding,
      });
      await FeeNewDue.updateOne(
        { _id: dueId, schoolId },
        { $set: { outstandingPaise: outstanding, status } },
        opts(session),
      );
      updatedDues.push({ dueId, amount, status, outstanding });

      const allocation = new FeeNewPaymentAllocation({
        schoolId,
        academicYear: year,
        paymentId: payment._id,
        studentId,
        dueId,
        headId: due.headId,
        amountPaise: amount,
        refundedPaise: 0,
        netPaise: amount,
        status: "active",
      });
      await allocation.save(opts(session));
    }

    await writeFeeNewAudit(req, {
      action: "collection_created",
      entityType: "FeeNewPayment",
      entityId: payment._id,
      summary: `Collected ${amountPaise} paise via receipt ${receiptNo}`,
    }, session);

    return { ...payment.toObject(), allocations: updatedDues };
  });
}

/** Full reversal or partial refund, transactionally applied to allocations. */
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
  const approvedBy = String(body.approvedBy || "").trim();
  if (!approvedBy) throw badRequest("approvedBy is required");

  const existing = await FeeNewRefund.findOne({ schoolId, idempotencyKey });
  if (existing) throw conflict("idempotencyKey already used");

  return withFeeNewTransaction(async (session) => {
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

    if (!Array.isArray(body.allocations) || !body.allocations.length) {
      throw badRequest("allocations must be a non-empty array");
    }
    const requestedIds = body.allocations.map((item) =>
      requireObjectId(item?.allocationId, "allocationId"),
    );
    if (new Set(requestedIds.map(String)).size !== requestedIds.length) {
      throw badRequest("Duplicate allocationId in refund");
    }
    const requestedAmounts = body.allocations.map((item) => {
      if (item?.amountPaise !== undefined && item?.amountPaise !== null && item?.amountPaise !== "") {
        return requirePaise(item.amountPaise, { field: "refund amountPaise" });
      }
      return toPaise(item?.amount, { field: "refund amount" });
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
      const available = Number(allocation.amountPaise) - Number(allocation.refundedPaise);
      if (requestedAmounts[index] > available) {
        throw badRequest("Refund amount exceeds allocation net paid");
      }
    }

    if (type === "reversal") {
      const previousRefund = await FeeNewRefund.findOne(
        { schoolId, paymentId, type: "reversal" },
        null,
        opts(session),
      );
      if (previousRefund) throw conflict("Payment already reversed");
      if (Number(payment.refundedPaise) !== 0) {
        throw conflict("Reversal requires a fully unrefunded payment");
      }
      if (
        requestedIds.length !== allocations.length ||
        requestedAmounts.reduce((a, b) => a + b, 0) !== Number(payment.amountPaise)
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

    const refund = new FeeNewRefund({
      schoolId,
      academicYear: year,
      paymentId,
      studentId: payment.studentId,
      type,
      amountPaise,
      allocations: requestedIds.map((allocationId, index) => ({
        allocationId,
        amountPaise: requestedAmounts[index],
      })),
      reason,
      idempotencyKey,
      approvedBy,
      status: "processed",
    });
    await refund.save(opts(session));

    for (let index = 0; index < requestedIds.length; index += 1) {
      const allocation = allocationMap.get(String(requestedIds[index]));
      const amount = requestedAmounts[index];
      const updatedAllocation = await FeeNewPaymentAllocation.findOneAndUpdate(
        {
          _id: requestedIds[index],
          schoolId,
          paymentId,
          refundedPaise: { $lte: Number(allocation.amountPaise) - amount },
        },
        { $inc: { refundedPaise: amount } },
        { new: true, ...opts(session) },
      );
      if (!updatedAllocation) throw conflict("Allocation refund state changed");

      const netPaise = Number(updatedAllocation.amountPaise) - Number(updatedAllocation.refundedPaise);
      const allocationStatus =
        type === "reversal"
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
        { $inc: { refundedPaise: amount } },
        { new: true, ...opts(session) },
      );
      if (!updatedDue) throw conflict("Linked due not found");
      const outstanding = dueOutstandingPaise(updatedDue);
      await FeeNewDue.updateOne(
        { _id: updatedDue._id, schoolId },
        {
          $set: {
            outstandingPaise: outstanding,
            status: deriveDueStatus({
              ...updatedDue.toObject(),
              outstandingPaise: outstanding,
            }),
          },
        },
        opts(session),
      );
    }

    await FeeNewPayment.updateOne(
      { _id: paymentId, schoolId },
      { $inc: { refundedPaise: amountPaise } },
      opts(session),
    );

    await writeFeeNewAudit(req, {
      action: type === "reversal" ? "payment_reversed" : "refund_created",
      entityType: "FeeNewRefund",
      entityId: refund._id,
      summary: `${type} of ${amountPaise} paise for receipt ${payment.receiptNo}`,
    }, session);

    return refund;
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

/* ─── Student concessions ─────────────────────────────────────── */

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
    (total, due) => total + dueOutstandingPaise(due),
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
    const available = dueOutstandingPaise(due);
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
