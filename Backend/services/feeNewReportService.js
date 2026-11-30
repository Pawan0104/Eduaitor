/**
 * Report composition for the isolated fee-new module.
 * Collection reports only use settled FeeNewPayment rows; refunds/reversals and
 * cancellations are reported from their own collections and never netted into
 * collection totals.
 */
import FeeNewAssignment from "../models/feeNewAssignment.js";
import FeeNewAuditLog from "../models/feeNewAuditLog.js";
import FeeNewConcession from "../models/feeNewConcession.js";
import FeeNewDue from "../models/feeNewDue.js";
import FeeNewHead from "../models/feeNewHead.js";
import FeeNewPayment from "../models/feeNewPayment.js";
import FeeNewPaymentAllocation from "../models/feeNewPaymentAllocation.js";
import FeeNewRefund from "../models/feeNewRefund.js";
import FeeNewServiceEnrollment from "../models/feeNewServiceEnrollment.js";
import Student from "../models/student.js";

import {
  academicYearFromReq,
  badRequest,
  dateRangeFilter,
  optionalObjectId,
  parseFeeNewPagination,
  requireObjectId,
  requireString,
  schoolIdFromReq,
} from "../utils/feeNewUtils.js";

const REPORT_TYPES = [
  "daily",
  "class",
  "head",
  "outstanding",
  "defaulters",
  "discount",
  "mode",
  "refund",
  "ledger",
  "audit",
  "transport_route",
  "transport_bus",
  "hostel",
];

const pageSlice = (rows, page, limit, skip) => ({
  data: rows.slice(skip, skip + limit),
  total: rows.length,
  page,
  limit,
});

const studentMap = async (schoolId, ids) => {
  if (!ids.length) return new Map();
  const students = await Student.find(
    { schoolId, _id: { $in: [...new Set(ids)] } },
    "firstName lastName studentId rollNo",
  ).lean();
  return new Map(
    students.map((student) => [
      String(student._id),
      {
        name: `${student.firstName || ""} ${student.lastName || ""}`.trim(),
        studentId: student.studentId || "",
        rollNo: student.rollNo || "",
      },
    ]),
  );
};

const addStudentInfo = (rows, map, key = "studentId") =>
  rows.map((row) => ({
    ...row,
    student:
      map.get(String(row[key])) || { name: "", studentId: "", rollNo: "" },
  }));

async function dailyReport(schoolId, query, paging) {
  const match = {
    schoolId,
    status: "settled",
    ...dateRangeFilter(query, "paymentDate"),
  };
  if (query.studentId) {
    match.studentId = requireObjectId(query.studentId, "studentId");
  }
  const rows = await FeeNewPayment.aggregate([
    { $match: match },
    {
      $group: {
        _id: {
          $dateToString: { format: "%Y-%m-%d", date: "$paymentDate" },
        },
        collectedPaise: { $sum: "$amountPaise" },
        count: { $sum: 1 },
      },
    },
    { $sort: { _id: -1 } },
  ]);
  return pageSlice(
    rows.map((row) => ({
      date: row._id,
      collectedPaise: row.collectedPaise,
      count: row.count,
    })),
    paging.page,
    paging.limit,
    paging.skip,
  );
}

async function allocationGroupReport(schoolId, query, paging, groupKey) {
  const match = {
    schoolId,
    status: "settled",
    ...dateRangeFilter(query, "paymentDate"),
  };
  if (query.studentId) {
    match.studentId = requireObjectId(query.studentId, "studentId");
  }

  const pipeline = [
    { $match: match },
    {
      $lookup: {
        from: FeeNewPaymentAllocation.collection.name,
        localField: "_id",
        foreignField: "paymentId",
        as: "alloc",
      },
    },
    { $unwind: "$alloc" },
    {
      $lookup: {
        from: FeeNewDue.collection.name,
        localField: "alloc.dueId",
        foreignField: "_id",
        as: "due",
      },
    },
    { $unwind: "$due" },
  ];

  if (query.classId) {
    pipeline.push({
      $match: { "due.classId": requireObjectId(query.classId, "classId") },
    });
  }
  if (query.headId) {
    pipeline.push({
      $match: { "due.headId": requireObjectId(query.headId, "headId") },
    });
  }

  pipeline.push(
    {
      $group: {
        _id: groupKey === "class" ? "$due.classId" : "$due.headId",
        collectedPaise: { $sum: "$alloc.netPaise" },
        refundedPaise: { $sum: "$alloc.refundedPaise" },
        paymentCount: { $addToSet: "$_id" },
        dueCount: { $addToSet: "$due._id" },
      },
    },
    {
      $project: {
        collectedPaise: 1,
        refundedPaise: 1,
        paymentCount: { $size: "$paymentCount" },
        dueCount: { $size: "$dueCount" },
      },
    },
    { $sort: { collectedPaise: -1 } },
    {
      $facet: {
        items: [{ $skip: paging.skip }, { $limit: paging.limit }],
        total: [{ $count: "count" }],
      },
    },
  );

  const [result] = await FeeNewPayment.aggregate(pipeline);
  const items = result?.items || [];
  const mapped = items.map((row) => ({
    [groupKey === "class" ? "classId" : "headId"]: row._id,
    collectedPaise: row.collectedPaise,
    refundedPaise: row.refundedPaise,
    paymentCount: row.paymentCount,
    dueCount: row.dueCount,
  }));

  if (groupKey === "head") {
    const heads = await FeeNewHead.find(
      {
        schoolId,
        _id: { $in: mapped.map((row) => row.headId) },
      },
      "name",
    ).lean();
    const headMap = new Map(heads.map((head) => [String(head._id), head.name]));
    mapped.forEach((row) => {
      row.headName = headMap.get(String(row.headId)) || "";
    });
  }

  return {
    data: mapped,
    total: Number(result?.total?.[0]?.count) || 0,
    page: paging.page,
    limit: paging.limit,
  };
}

async function outstandingReport(schoolId, query, paging) {
  const filter = {
    schoolId,
    outstandingPaise: { $gt: 0 },
    status: { $ne: "cancelled" },
    ...dateRangeFilter(query, "dueDate"),
  };
  if (query.studentId) {
    filter.studentId = requireObjectId(query.studentId, "studentId");
  }
  if (query.classId) {
    filter.classId = requireObjectId(query.classId, "classId");
  }
  if (query.headId) {
    filter.headId = requireObjectId(query.headId, "headId");
  }

  const [rows, total] = await Promise.all([
    FeeNewDue.find(filter)
      .sort({ dueDate: 1, outstandingPaise: -1 })
      .skip(paging.skip)
      .limit(paging.limit)
      .lean(),
    FeeNewDue.countDocuments(filter),
  ]);

  const students = await studentMap(
    schoolId,
    rows.map((row) => row.studentId),
  );
  return {
    data: addStudentInfo(
      rows.map((due) => ({
        dueId: due._id,
        studentId: due.studentId,
        classId: due.classId,
        headId: due.headId,
        headName: due.headName,
        label: due.label,
        netPaise: due.netPaise,
        concessionPaise: due.concessionPaise || 0,
        paidPaise: due.paidPaise,
        refundedPaise: due.refundedPaise,
        outstandingPaise: due.outstandingPaise,
        dueDate: due.dueDate,
        status: due.status,
      })),
      students,
    ),
    total,
    page: paging.page,
    limit: paging.limit,
  };
}

async function defaultersReport(schoolId, query, paging) {
  const dueDateClause = dateRangeFilter(query, "dueDate").dueDate || {};
  const match = {
    schoolId,
    outstandingPaise: { $gt: 0 },
    dueDate: { $lt: new Date(), ...dueDateClause },
  };
  if (query.studentId) {
    match.studentId = requireObjectId(query.studentId, "studentId");
  }
  if (query.classId) {
    match.classId = requireObjectId(query.classId, "classId");
  }

  const [result] = await FeeNewDue.aggregate([
    { $match: match },
    {
      $group: {
        _id: "$studentId",
        outstandingPaise: { $sum: "$outstandingPaise" },
        dueCount: { $sum: 1 },
        oldestDueDate: { $min: "$dueDate" },
      },
    },
    { $sort: { outstandingPaise: -1 } },
    {
      $facet: {
        items: [{ $skip: paging.skip }, { $limit: paging.limit }],
        total: [{ $count: "count" }],
      },
    },
  ]);

  const items = result?.items || [];
  const students = await studentMap(
    schoolId,
    items.map((row) => row._id),
  );
  return {
    data: items.map((row) => ({
      studentId: row._id,
      student: students.get(String(row._id)) || {
        name: "",
        studentId: "",
        rollNo: "",
      },
      outstandingPaise: row.outstandingPaise,
      dueCount: row.dueCount,
      oldestDueDate: row.oldestDueDate,
    })),
    total: Number(result?.total?.[0]?.count) || 0,
    page: paging.page,
    limit: paging.limit,
  };
}

async function discountReport(schoolId, query, paging) {
  const dateFilter = dateRangeFilter(query, "createdAt");
  const assignmentFilter = {
    schoolId,
    "approval.status": "approved",
    ...dateFilter,
  };
  const concessionFilter = { schoolId, status: "active", ...dateFilter };
  if (query.studentId) {
    const studentId = requireObjectId(query.studentId, "studentId");
    assignmentFilter.studentId = studentId;
    concessionFilter.studentId = studentId;
  }
  if (query.classId) {
    const classId = requireObjectId(query.classId, "classId");
    assignmentFilter.classId = classId;
    concessionFilter.classId = classId;
  }
  if (query.headId) {
    const headId = requireObjectId(query.headId, "headId");
    assignmentFilter["snapshot.lines.headId"] = headId;
    concessionFilter.headId = headId;
  }

  const [assignments, concessions] = await Promise.all([
    FeeNewAssignment.find(assignmentFilter).lean(),
    FeeNewConcession.find(concessionFilter).lean(),
  ]);

  const headIds = new Set();
  for (const assignment of assignments) {
    for (const line of assignment.snapshot?.lines || []) {
      if (line.headId) headIds.add(String(line.headId));
    }
  }
  for (const concession of concessions) {
    if (concession.headId) headIds.add(String(concession.headId));
  }
  const heads = await FeeNewHead.find(
    { schoolId, _id: { $in: [...headIds] } },
    "name",
  ).lean();
  const headMap = new Map(heads.map((head) => [String(head._id), head.name]));

  const rows = [];
  for (const assignment of assignments) {
    for (const line of assignment.snapshot?.lines || []) {
      if (!line.discountPaise) continue;
      if (query.headId && String(line.headId) !== String(query.headId)) continue;
      rows.push({
        kind: "assignment_discount",
        assignmentId: assignment._id,
        studentId: assignment.studentId,
        classId: assignment.classId,
        headId: line.headId,
        headName: line.headName || headMap.get(String(line.headId)) || "",
        discountPaise: line.discountPaise,
        originalPaise: line.originalPaise,
        netPaise: line.netPaise,
        createdAt: assignment.createdAt,
      });
    }
  }
  for (const concession of concessions) {
    if (!concession.appliedPaise) continue;
    rows.push({
      kind: "student_concession",
      concessionId: concession._id,
      studentId: concession.studentId,
      classId: concession.classId,
      headId: concession.headId,
      headName: concession.headId
        ? headMap.get(String(concession.headId)) || ""
        : "All heads",
      discountPaise: concession.appliedPaise,
      amountPaise: concession.appliedPaise,
      reason: concession.reason,
      status: concession.status,
      createdAt: concession.createdAt,
    });
  }
  rows.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  const paged = pageSlice(rows, paging.page, paging.limit, paging.skip);
  const students = await studentMap(
    schoolId,
    paged.data.map((row) => row.studentId),
  );
  return { ...paged, data: addStudentInfo(paged.data, students) };
}

async function modeReport(schoolId, query, paging) {
  const match = {
    schoolId,
    status: "settled",
    ...dateRangeFilter(query, "paymentDate"),
  };
  if (query.studentId) {
    match.studentId = requireObjectId(query.studentId, "studentId");
  }
  const [result] = await FeeNewPayment.aggregate([
    { $match: match },
    {
      $group: {
        _id: "$paymentMode",
        collectedPaise: { $sum: "$amountPaise" },
        count: { $sum: 1 },
      },
    },
    { $sort: { collectedPaise: -1 } },
    {
      $facet: {
        items: [{ $skip: paging.skip }, { $limit: paging.limit }],
        total: [{ $count: "count" }],
      },
    },
  ]);
  return {
    data: (result?.items || []).map((row) => ({
      mode: row._id,
      collectedPaise: row.collectedPaise,
      count: row.count,
    })),
    total: Number(result?.total?.[0]?.count) || 0,
    page: paging.page,
    limit: paging.limit,
  };
}

async function refundReport(schoolId, query, paging) {
  const filter = {
    schoolId,
    ...dateRangeFilter(query, "createdAt"),
  };
  if (query.studentId) {
    filter.studentId = requireObjectId(query.studentId, "studentId");
  }
  const [rows, total] = await Promise.all([
    FeeNewRefund.find(filter)
      .sort({ createdAt: -1 })
      .skip(paging.skip)
      .limit(paging.limit)
      .lean(),
    FeeNewRefund.countDocuments(filter),
  ]);
  const students = await studentMap(
    schoolId,
    rows.map((row) => row.studentId),
  );
  return {
    data: addStudentInfo(
      rows.map((refund) => ({
        refundId: refund._id,
        paymentId: refund.paymentId,
        studentId: refund.studentId,
        type: refund.type,
        amountPaise: refund.amountPaise,
        reason: refund.reason,
        approvedBy: refund.approvedBy,
        createdAt: refund.createdAt,
      })),
      students,
    ),
    total,
    page: paging.page,
    limit: paging.limit,
  };
}

async function ledgerReport(schoolId, query, paging) {
  const studentId = requireObjectId(query.studentId, "studentId");
  const dateFilter = dateRangeFilter(query, "date");

  const [assignments, dues, payments, allocations, refunds, concessions] =
    await Promise.all([
      FeeNewAssignment.find({ schoolId, studentId }).lean(),
      FeeNewDue.find({ schoolId, studentId }).lean(),
      FeeNewPayment.find({ schoolId, studentId, status: "settled" }).lean(),
      FeeNewPaymentAllocation.find({ schoolId, studentId }).lean(),
      FeeNewRefund.find({ schoolId, studentId }).lean(),
      FeeNewConcession.find({ schoolId, studentId, status: "active" }).lean(),
    ]);

  const rows = [];
  const inRange = (date) => {
    if (!dateFilter.date) return true;
    const time = new Date(date).getTime();
    const { $gte, $lte } = dateFilter.date;
    return (
      (!$gte || time >= new Date($gte).getTime()) &&
      (!$lte || time <= new Date($lte).getTime())
    );
  };

  for (const assignment of assignments) {
    const date = assignment.approval?.approvedAt || assignment.createdAt;
    if (!inRange(date)) continue;
    rows.push({
      kind: "assessment",
      date,
      referenceId: assignment._id,
      description: `Fee assignment v${assignment.snapshot?.version || 0}`,
      amountPaise: assignment.netPaise,
      signedPaise: assignment.netPaise,
    });
  }

  for (const due of dues) {
    if (!inRange(due.dueDate)) continue;
    rows.push({
      kind: "due",
      date: due.dueDate,
      referenceId: due._id,
      description: `${due.headName} — ${due.label}`,
      amountPaise: due.netPaise,
      paidPaise: due.paidPaise,
      refundedPaise: due.refundedPaise,
      outstandingPaise: due.outstandingPaise,
      signedPaise: 0,
      status: due.status,
    });
  }

  const allocByPayment = new Map();
  for (const allocation of allocations) {
    if (!allocByPayment.has(String(allocation.paymentId))) {
      allocByPayment.set(String(allocation.paymentId), []);
    }
    allocByPayment.get(String(allocation.paymentId)).push(allocation);
  }

  for (const payment of payments) {
    if (!inRange(payment.paymentDate)) continue;
    const linked = allocByPayment.get(String(payment._id)) || [];
    rows.push({
      kind: "payment",
      date: payment.paymentDate,
      referenceId: payment._id,
      description: `Receipt ${payment.receiptNo}`,
      amountPaise: payment.amountPaise,
      signedPaise: -payment.amountPaise,
      mode: payment.paymentMode,
      allocationCount: linked.length,
    });
  }

  for (const refund of refunds) {
    if (!inRange(refund.createdAt)) continue;
    rows.push({
      kind: refund.type === "reversal" ? "reversal" : "refund",
      date: refund.createdAt,
      referenceId: refund._id,
      description: `${refund.type}: ${refund.reason}`,
      amountPaise: refund.amountPaise,
      signedPaise: refund.amountPaise,
    });
  }

  for (const concession of concessions) {
    if (!inRange(concession.createdAt)) continue;
    rows.push({
      kind: "concession",
      date: concession.createdAt,
      referenceId: concession._id,
      description: `Student concession: ${concession.reason}`,
      amountPaise: concession.appliedPaise,
      creditPaise: concession.appliedPaise,
      signedPaise: -concession.appliedPaise,
      status: concession.status,
    });
  }

  rows.sort((a, b) => new Date(a.date) - new Date(b.date));
  return pageSlice(rows, paging.page, paging.limit, paging.skip);
}

/**
 * Service-wise fee report. Transport can be grouped by route or bus; hostel is
 * grouped by hostel name (falling back to room type for older enrollment rows).
 */
async function serviceWiseReport(schoolId, query, paging, kind) {
  const serviceType = kind === "hostel" ? "hostel" : "transport";
  const groupKey =
    kind === "transport_bus" ? "bus" : kind === "hostel" ? "hostel" : "route";
  const enrollmentFilter = {
    schoolId,
    type: serviceType,
    active: true,
    ...dateRangeFilter(query, "startDate"),
  };
  if (query.studentId) {
    enrollmentFilter.studentId = requireObjectId(query.studentId, "studentId");
  }

  const enrollments = await FeeNewServiceEnrollment.find(enrollmentFilter).lean();
  const headDocs = await FeeNewHead.find(
    { schoolId, serviceType },
    "_id",
  ).lean();
  const headIds = headDocs.map((head) => String(head._id));
  const studentIds = [...new Set(enrollments.map((row) => String(row.studentId)))];

  const groupsByStudent = new Map();
  for (const enrollment of enrollments) {
    const raw =
      groupKey === "hostel"
        ? enrollment.hostel || enrollment.roomType
        : enrollment[groupKey] || enrollment.referenceNo;
    const label = String(raw || "").trim() || `Unassigned ${groupKey}`;
    if (!groupsByStudent.has(String(enrollment.studentId))) {
      groupsByStudent.set(String(enrollment.studentId), new Set());
    }
    groupsByStudent.get(String(enrollment.studentId)).add(label);
  }

  const dueFilter = {
    schoolId,
    studentId: { $in: studentIds.map((id) => requireObjectId(id, "studentId")) },
  };
  if (headIds.length) dueFilter.headId = { $in: headIds.map((id) => requireObjectId(id, "headId")) };
  const dues = headIds.length ? await FeeNewDue.find(dueFilter).lean() : [];
  const dueIds = dues.map((due) => String(due._id));
  const allocations = dueIds.length
    ? await FeeNewPaymentAllocation.find({
        schoolId,
        dueId: { $in: dueIds.map((id) => requireObjectId(id, "dueId")) },
      }).lean()
    : [];

  const collectedByDue = new Map();
  for (const allocation of allocations) {
    const key = String(allocation.dueId);
    collectedByDue.set(
      key,
      (collectedByDue.get(key) || 0) + Number(allocation.netPaise || 0),
    );
  }

  const groups = new Map();
  const ensureGroup = (label) => {
    if (!groups.has(label)) {
      groups.set(label, {
        [groupKey]: label,
        serviceType,
        studentIds: new Set(),
        dueCount: 0,
        billedPaise: 0,
        collectedPaise: 0,
        outstandingPaise: 0,
      });
    }
    return groups.get(label);
  };

  for (const enrollment of enrollments) {
    const raw =
      groupKey === "hostel"
        ? enrollment.hostel || enrollment.roomType
        : enrollment[groupKey] || enrollment.referenceNo;
    const label = String(raw || "").trim() || `Unassigned ${groupKey}`;
    ensureGroup(label).studentIds.add(String(enrollment.studentId));
  }
  for (const due of dues) {
    const labels = groupsByStudent.get(String(due.studentId));
    if (!labels?.size) continue;
    const collected = collectedByDue.get(String(due._id)) || 0;
    for (const label of labels) {
      const row = ensureGroup(label);
      row.dueCount += 1;
      row.billedPaise += Number(due.netPaise || 0);
      row.collectedPaise += collected;
      row.outstandingPaise += Number(due.outstandingPaise || 0);
    }
  }

  const rows = [...groups.values()]
    .map(({ studentIds, ...row }) => ({
      ...row,
      studentCount: studentIds.size,
    }))
    .sort((left, right) => right.collectedPaise - left.collectedPaise);

  return pageSlice(rows, paging.page, paging.limit, paging.skip);
}

async function auditReport(schoolId, query, paging) {
  const filter = { schoolId, ...dateRangeFilter(query, "at") };
  const [rows, total] = await Promise.all([
    FeeNewAuditLog.find(filter)
      .sort({ at: -1 })
      .skip(paging.skip)
      .limit(paging.limit)
      .lean(),
    FeeNewAuditLog.countDocuments(filter),
  ]);
  return {
    data: rows.map((row) => ({
      auditId: row._id,
      action: row.action,
      entityType: row.entityType,
      entityId: row.entityId,
      actor: row.actor,
      summary: row.summary,
      at: row.at,
    })),
    total,
    page: paging.page,
    limit: paging.limit,
  };
}

/** Returns { data, total, page, limit } for the controller's paginated envelope. */
export async function buildFeeNewReport(req, query = {}) {
  schoolIdFromReq(req);
  academicYearFromReq(req);
  const type = requireString(query.type, "report type", { max: 40 });
  if (!REPORT_TYPES.includes(type)) {
    throw badRequest(`Unknown report type: ${type}`);
  }
  // Validate optional filters even when a particular report ignores them.
  if (query.classId) optionalObjectId(query.classId, "classId");
  if (query.headId) optionalObjectId(query.headId, "headId");

  const schoolId = schoolIdFromReq(req);
  const paging = parseFeeNewPagination(query);

  switch (type) {
    case "daily":
      return dailyReport(schoolId, query, paging);
    case "class":
      return allocationGroupReport(schoolId, query, paging, "class");
    case "head":
      return allocationGroupReport(schoolId, query, paging, "head");
    case "outstanding":
      return outstandingReport(schoolId, query, paging);
    case "defaulters":
      return defaultersReport(schoolId, query, paging);
    case "discount":
      return discountReport(schoolId, query, paging);
    case "mode":
      return modeReport(schoolId, query, paging);
    case "refund":
      return refundReport(schoolId, query, paging);
    case "ledger":
      return ledgerReport(schoolId, query, paging);
    case "audit":
      return auditReport(schoolId, query, paging);
    case "transport_route":
      return serviceWiseReport(schoolId, query, paging, "transport_route");
    case "transport_bus":
      return serviceWiseReport(schoolId, query, paging, "transport_bus");
    case "hostel":
      return serviceWiseReport(schoolId, query, paging, "hostel");
    default:
      throw badRequest(`Unknown report type: ${type}`);
  }
}
