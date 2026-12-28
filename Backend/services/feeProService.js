/**
 * Independent Fee Management ("Fee Pro") business logic.
 * No import from the legacy or fee-new fee modules.
 */
import mongoose from "mongoose";
import Student from "../models/student.js";
import Class from "../models/class.js";
import Section from "../models/section.js";
import School from "../models/school.js";
import {
  FeeProAllocation,
  FeeProAssignment,
  FeeProAudit,
  FeeProConcession,
  FeeProCounter,
  FeeProDiscountApplication,
  FeeProDiscountRule,
  FeeProHead,
  FeeProInstallment,
  FeeProLateFeeAssessment,
  FeeProLateFeePolicy,
  FeeProLedger,
  FeeProRefund,
  FeeProSetting,
  FeeProStructure,
  FeeProTransaction,
} from "../models/feeProModels.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const FREQUENCY_COUNT = {
  one_time: 1,
  monthly: 12,
  quarterly: 4,
  half_yearly: 2,
  yearly: 1,
};
const FREQUENCY_MONTHS = {
  one_time: 0,
  monthly: 1,
  quarterly: 3,
  half_yearly: 6,
  yearly: 12,
};

export class FeeProError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
export const badRequest = (m) => new FeeProError(400, m);
export const notFound = (m) => new FeeProError(404, m);
export const conflict = (m) => new FeeProError(409, m);
export const forbidden = (m) => new FeeProError(403, m);

export const schoolIdFromReq = (req) => {
  const schoolId = req?.user?.school_id;
  if (!schoolId) throw badRequest("School context is missing");
  return new mongoose.Types.ObjectId(String(schoolId));
};

export const academicYearFromReq = (req) => {
  const year = String(
    req?.academicYear ||
      req?.headers?.["x-academic-year"] ||
      req?.user?.academicYear ||
      "",
  ).trim();
  if (!year || year.toLowerCase() === "all") {
    throw badRequest("Select a single academic session first");
  }
  return year;
};

export const actorFromReq = (req) => ({
  id: req?.user?.staff_id || req?.user?._id || null,
  role: req?.user?.role || "",
  name: req?.user?.name || req?.user?.fullName || req?.user?.email || "",
  email: req?.user?.email || "",
});

export const objectId = (value, label) => {
  const id = String(value || "").trim();
  if (!mongoose.Types.ObjectId.isValid(id)) throw badRequest(`${label} is invalid`);
  return new mongoose.Types.ObjectId(id);
};
export const optionalObjectId = (value, label) =>
  value === undefined || value === null || value === "" ? null : objectId(value, label);
export const optionalString = (value, max = 200) =>
  String(value ?? "").trim().slice(0, max);
export const requiredString = (value, label, max = 200) => {
  const text = optionalString(value, max);
  if (!text) throw badRequest(`${label} is required`);
  return text;
};
export const money = (value, label) => {
  const amount = Number(value);
  if (!Number.isSafeInteger(amount) || amount < 0) {
    throw badRequest(`${label} must be a non-negative integer amount in paise`);
  }
  return amount;
};
export const allowed = (value, list, label, fallback) => {
  if (value === undefined || value === null || value === "") return fallback;
  if (!list.includes(value)) throw badRequest(`Invalid ${label}`);
  return value;
};

export const withTransaction = async (fn) => {
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await fn(session);
    });
    return result;
  } finally {
    await session.endSession();
  }
};

export const audit = async (req, action, entityType, entityId, summary, session = null) => {
  await FeeProAudit.create(
    [
      {
        schoolId: schoolIdFromReq(req),
        action,
        entityType,
        entityId: entityId || null,
        summary,
        actor: actorFromReq(req),
      },
    ],
    session ? { session } : undefined,
  );
};

const splitPaise = (total, count) => {
  if (count <= 0) return [];
  const base = Math.floor(total / count);
  let remainder = total - base * count;
  return Array.from({ length: count }, () => {
    const value = base + (remainder > 0 ? 1 : 0);
    if (remainder > 0) remainder -= 1;
    return value;
  });
};

const dueDateFor = (year, index, frequency, dueDay) => {
  const startYear = Number(String(year).slice(0, 4));
  const safeStart = Number.isFinite(startYear) ? startYear : new Date().getFullYear();
  const date = new Date(safeStart, 3 + index * FREQUENCY_MONTHS[frequency], dueDay || 10);
  return date;
};

export const lateFeeFor = (installment, asOf = new Date()) => {
  if (!installment || installment.status === "cancelled") return 0;
  const waived = Number(installment.lateFeeWaivedPaise || 0);
  const paid = Number(installment.lateFeePaidPaise || 0);
  // Late Fee policy assessments are stored on the installment and take
  // precedence over the line-level rules.
  const assessed = Number(installment.lateFeeAssessedPaise || 0);
  if (assessed > 0) return Math.max(0, assessed - waived - paid);
  const dueDate = new Date(installment.dueDate);
  if (Number.isNaN(dueDate.getTime())) return 0;
  const graceMs = (Number(installment.graceDays) || 0) * DAY_MS;
  const overdueMs = asOf.getTime() - (dueDate.getTime() + graceMs);
  if (overdueMs <= 0) return 0;
  const overdueDays = Math.floor(overdueMs / DAY_MS);
  const value = Number(installment.lateFeeValue) || 0;
  const base = Number(installment.amountPaise || 0);
  let multiplier = 1;
  const repeat = installment.lateFeeRepeatFrequency || "none";
  if (repeat === "daily") multiplier = overdueDays;
  else if (repeat === "weekly") multiplier = Math.ceil(overdueDays / 7);
  else if (repeat === "monthly") multiplier = Math.ceil(overdueDays / 30);
  
  let fee = 0;
  if (installment.lateFeeType === "fixed") fee = value * multiplier;
  else if (installment.lateFeeType === "percent") fee = Math.round((base * value) / 100) * multiplier;
  else if (installment.lateFeeType === "per_day") fee = value * overdueDays;
  if (Number(installment.lateFeeMaxPaise) > 0) {
    fee = Math.min(fee, Number(installment.lateFeeMaxPaise));
  }
  return Math.max(0, fee - waived - paid);
};

export const installmentOutstanding = (installment, asOf = new Date()) =>
  installment.status === "cancelled"
    ? 0
    : Math.max(
        0,
        Number(installment.amountPaise || 0) -
          Number(installment.concessionPaise || 0) -
          Number(installment.discountPaise || 0) -
          Number(installment.paidPaise || 0) +
          Number(installment.refundedPaise || 0),
      ) + lateFeeFor(installment, asOf);

export const statusFor = (installment, asOf = new Date()) => {
  if (installment.status === "cancelled") return "cancelled";
  const outstanding = installmentOutstanding(installment, asOf);
  if (outstanding <= 0) return "paid";
  if (Number(installment.paidPaise || 0) > 0) return "partial";
  if (new Date(installment.dueDate).getTime() < asOf.getTime()) return "overdue";
  if (new Date(installment.dueDate).getTime() > asOf.getTime()) return "upcoming";
  return "pending";
};

export const serializeInstallment = (doc, asOf = new Date()) => {
  const plain = typeof doc.toObject === "function" ? doc.toObject() : { ...doc };
  return {
    ...plain,
    lateFeePaise: lateFeeFor(plain, asOf),
    outstandingPaise: installmentOutstanding(plain, asOf),
    status: statusFor(plain, asOf),
  };
};

export const addLedger = async (rows, session = null) => {
  if (!rows.length) return;
  await FeeProLedger.insertMany(rows, session ? { session } : undefined);
};

/* ── Meta / dashboard ─────────────────────────────────────────────────── */
export async function getMeta(req) {
  const schoolId = schoolIdFromReq(req);
  const year = academicYearFromReq(req);
  const [heads, classes, structures, sections, schoolDoc] = await Promise.all([
    FeeProHead.find({ schoolId, active: true }).sort({ name: 1 }).lean(),
    Class.find({ schoolId }).sort({ name: 1 }).select("name details").lean(),
    FeeProStructure.find({ schoolId, academicYear: year, status: "Published" })
      .sort({ createdAt: -1 })
      .lean(),
    Section.find({ schoolId }).sort({ name: 1 }).select("name").lean(),
    School.findById(schoolId)
      .select("school_name address contact_email contact_phone school_logo")
      .lean(),
  ]);
  // Sections are school-wide documents; their class links live in
  // Class.details[].sectionId, so expose the resolved class mapping.
  const sectionClassMap = new Map();
  for (const klass of classes) {
    for (const detail of klass.details || []) {
      const sectionId = String(detail.sectionId?._id || detail.sectionId || "");
      if (!sectionId) continue;
      if (!sectionClassMap.has(sectionId)) sectionClassMap.set(sectionId, []);
      sectionClassMap
        .get(sectionId)
        .push({ classId: String(klass._id), className: klass.name });
    }
  }
  const mappedSections = sections.map((section) => {
    const links = sectionClassMap.get(String(section._id)) || [];
    return {
      ...section,
      classIds: links.map((link) => link.classId),
      classNames: links.map((link) => link.className),
    };
  });
  const students = await Student.find({ schoolId, isActive: { $ne: false } })
    .sort({ firstName: 1 })
    .select(
      "firstName lastName studentId rollNo classId sectionId fatherName motherName fatherMobile motherMobile guardianName guardianMobile category studentType hostelOpted dayBoardingOpted transportOpted isActive",
    )
    .populate("classId", "name")
    .populate("sectionId", "name")
    .lean();
  return {
    academicYear: year,
    heads,
    classes,
    sections: mappedSections,
    structures,
    students,
    school: {
      name: schoolDoc?.school_name || "",
      address: schoolDoc?.address || "",
      email: schoolDoc?.contact_email || "",
      phone: schoolDoc?.contact_phone || "",
      logo: schoolDoc?.school_logo || "",
    },
  };
}

export async function getDashboard(req) {
  const schoolId = schoolIdFromReq(req);
  const year = academicYearFromReq(req);
  const base = { schoolId, academicYear: year };
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const monthStart = new Date(todayStart.getFullYear(), todayStart.getMonth(), 1);

  const [installments, transactions] = await Promise.all([
    FeeProInstallment.find(base).lean(),
    FeeProTransaction.find({ ...base, status: "settled" }).lean(),
  ]);
  const rows = installments
    .map((item) => serializeInstallment(item))
    .filter((item) => item.status !== "cancelled");
  const collectedPaise = transactions.reduce(
    (sum, item) => sum + Number(item.amountPaise || 0),
    0,
  );
  const expectedPaise = rows.reduce(
    (sum, item) => sum + Number(item.amountPaise || 0) - Number(item.concessionPaise || 0),
    0,
  );
  const outstandingPaise = rows.reduce(
    (sum, item) => sum + Number(item.outstandingPaise || 0),
    0,
  );
  const pendingStudents = new Set(
    rows.filter((item) => item.outstandingPaise > 0).map((item) => String(item.studentId)),
  );
  const now = new Date();
  return {
    academicYear: year,
    totalExpectedPaise: expectedPaise,
    totalCollectedPaise: collectedPaise,
    totalOutstandingPaise: outstandingPaise,
    todayCollectionPaise: transactions
      .filter((item) => new Date(item.paymentDate) >= todayStart)
      .reduce((sum, item) => sum + Number(item.amountPaise || 0), 0),
    monthlyCollectionPaise: transactions
      .filter((item) => new Date(item.paymentDate) >= monthStart)
      .reduce((sum, item) => sum + Number(item.amountPaise || 0), 0),
    studentsWithPendingFees: pendingStudents.size,
    upcomingInstallments: rows.filter(
      (item) => item.outstandingPaise > 0 && new Date(item.dueDate) >= now,
    ).length,
    overdueInstallments: rows.filter(
      (item) => item.outstandingPaise > 0 && new Date(item.dueDate) < now,
    ).length,
    recentTransactions: [...transactions]
      .sort((a, b) => new Date(b.paymentDate) - new Date(a.paymentDate))
      .slice(0, 10),
  };
}

/* ── Fee heads ───────────────────────────────────────────────────────── */
export async function listHeads(req, query = {}) {
  const schoolId = schoolIdFromReq(req);
  const filter = { schoolId };
  if (query.active !== undefined) filter.active = String(query.active) === "true";
  if (query.search) filter.name = { $regex: String(query.search).trim(), $options: "i" };
  return FeeProHead.find(filter).sort({ name: 1 }).lean();
}

export async function createHead(req, body = {}) {
  const schoolId = schoolIdFromReq(req);
  const name = requiredString(body.name, "Fee head name", 120);
  if (await FeeProHead.findOne({ schoolId, name })) {
    throw conflict("A fee head with this name already exists");
  }
  const doc = await FeeProHead.create({
    schoolId,
    name,
    code: optionalString(body.code, 60),
    category: optionalString(body.category, 80),
    serviceType: allowed(body.serviceType, ["none", "transport", "hostel"], "service type", "none"),
    collectionType: allowed(body.collectionType, ["Recurring", "One Time"], "collection type", "Recurring"),
    compulsory: body.compulsory !== false,
    active: body.active !== false,
    createdBy: actorFromReq(req),
  });
  await audit(req, "head_created", "FeeProHead", doc._id, name);
  return doc;
}

export async function updateHead(req, id, body = {}) {
  const schoolId = schoolIdFromReq(req);
  const doc = await FeeProHead.findOne({ _id: objectId(id, "headId"), schoolId });
  if (!doc) throw notFound("Fee head not found");
  if (body.name !== undefined) doc.name = requiredString(body.name, "Fee head name", 120);
  if (body.code !== undefined) doc.code = optionalString(body.code, 60);
  if (body.category !== undefined) doc.category = optionalString(body.category, 80);
  if (body.serviceType !== undefined) doc.serviceType = allowed(body.serviceType, ["none", "transport", "hostel"], "service type", "none");
  if (body.collectionType !== undefined) doc.collectionType = allowed(body.collectionType, ["Recurring", "One Time"], "collection type", "Recurring");
  if (body.compulsory !== undefined) doc.compulsory = Boolean(body.compulsory);
  if (body.active !== undefined) doc.active = Boolean(body.active);
  doc.updatedBy = actorFromReq(req);
  await doc.save();
  await audit(req, "head_updated", "FeeProHead", doc._id, doc.name);
  return doc;
}

export async function deleteHead(req, id) {
  const schoolId = schoolIdFromReq(req);
  const doc = await FeeProHead.findOne({ _id: objectId(id, "headId"), schoolId });
  if (!doc) throw notFound("Fee head not found");
  const used =
    (await FeeProStructure.countDocuments({ schoolId, "lines.headId": doc._id })) +
    (await FeeProAssignment.countDocuments({ schoolId, "lines.headId": doc._id })) +
    (await FeeProInstallment.countDocuments({ schoolId, headId: doc._id })) +
    (await FeeProConcession.countDocuments({ schoolId, headId: doc._id }));
  if (used > 0) {
    throw conflict("This fee head is used in fee records. Deactivate it instead.");
  }
  await doc.deleteOne();
  await audit(req, "head_deleted", "FeeProHead", doc._id, doc.name);
  return { deleted: true };
}

/* ── Structures ──────────────────────────────────────────────────────── */
const structureQuery = (schoolId, year, filters = {}) => {
  const query = { schoolId, academicYear: year };
  if (filters.status) query.status = filters.status;
  if (filters.classId) query.classId = objectId(filters.classId, "classId");
  return query;
};

export async function listStructures(req, query = {}) {
  const schoolId = schoolIdFromReq(req);
  const year = String(query.academicYear || academicYearFromReq(req)).trim();
  return FeeProStructure.find(structureQuery(schoolId, year, query))
    .sort({ createdAt: -1 })
    .lean();
}

const normalizeLines = async (schoolId, lines) => {
  if (!Array.isArray(lines) || !lines.length) {
    throw badRequest("Add at least one fee head to the structure");
  }
  const headIds = lines.map((line) => objectId(line.headId, "fee head"));
  const heads = await FeeProHead.find({ schoolId, _id: { $in: headIds }, active: true }).lean();
  const byId = new Map(heads.map((head) => [String(head._id), head]));
  const normalized = lines.map((line) => {
    const head = byId.get(String(line.headId));
    if (!head) throw badRequest("A fee head on this structure is invalid or inactive");
    const amountPaise = money(line.amountPaise, "amount");
    if (amountPaise <= 0) throw badRequest("Fee head amount must be greater than zero");
    return {
      headId: head._id,
      headName: head.name,
      serviceType: head.serviceType,
      collectionType: head.collectionType,
      amountPaise,
      frequency: allowed(line.frequency, Object.keys(FREQUENCY_COUNT), "frequency", "yearly"),
      dueDay: Math.min(Math.max(Number(line.dueDay) || 10, 1), 31),
      graceDays: Math.max(0, Number(line.graceDays) || 0),
      lateFeeType: allowed(line.lateFeeType, ["none", "fixed", "percent", "per_day"], "late fee type", "none"),
      lateFeeValue: Math.max(0, Number(line.lateFeeValue) || 0),
      lateFeeMaxPaise: Math.max(0, Number(line.lateFeeMaxPaise) || 0),
      lateFeeRepeatFrequency: allowed(
        line.lateFeeRepeatFrequency,
        ["none", "daily", "weekly", "monthly"],
        "late fee repeat frequency",
        "none",
      ),
    };
  });
  const totalPaise = normalized.reduce((sum, line) => sum + line.amountPaise, 0);
  return { lines: normalized, totalPaise };
};

export async function createStructure(req, body = {}) {
  const schoolId = schoolIdFromReq(req);
  const year = academicYearFromReq(req);
  const { lines, totalPaise } = await normalizeLines(schoolId, body.lines);
  const targetType = allowed(body.targetType, ["class", "section", "student"], "target type", "class");
  const rawClassIds = Array.isArray(body.classIds)
    ? body.classIds
    : body.classId
      ? [body.classId]
      : [];
  const classIds = [
    ...new Set(
      rawClassIds
        .filter((value) => value !== null && value !== undefined && value !== "")
        .map((value) => String(objectId(value, "classId"))),
    ),
  ].map((value) => new mongoose.Types.ObjectId(value));
  const classId = classIds[0] || null;
  if (classIds.length) {
    const count = await Class.countDocuments({ schoolId, _id: { $in: classIds } });
    if (count !== classIds.length) throw badRequest("One or more classes are invalid");
  }
  const sectionId = optionalObjectId(body.sectionId, "sectionId");
  const studentId = optionalObjectId(body.studentId, "studentId");
  if (targetType === "class" && !classIds.length) throw badRequest("Select at least one class");
  if (targetType === "section" && (!classId || !sectionId)) throw badRequest("Select a class and section");
  if (targetType === "student" && !studentId) throw badRequest("Select a student");

  const doc = await FeeProStructure.create({
    schoolId,
    academicYear: year,
    name: requiredString(body.name, "Structure name", 160),
    targetType,
    classId,
    classIds,
    sectionId,
    studentId,
    lines,
    totalPaise,
    status: "Draft",
    createdBy: actorFromReq(req),
  });
  await audit(req, "structure_created", "FeeProStructure", doc._id, doc.name);
  return doc;
}

export async function updateStructure(req, id, body = {}) {
  const schoolId = schoolIdFromReq(req);
  const doc = await FeeProStructure.findOne({ _id: objectId(id, "structureId"), schoolId });
  if (!doc) throw notFound("Fee structure not found");
  if (doc.status !== "Draft") throw conflict("Only draft structures can be edited");
  if (body.name !== undefined) doc.name = requiredString(body.name, "Structure name", 160);
  if (body.lines !== undefined) {
    const { lines, totalPaise } = await normalizeLines(schoolId, body.lines);
    doc.lines = lines;
    doc.totalPaise = totalPaise;
  }
  doc.updatedBy = actorFromReq(req);
  await doc.save();
  await audit(req, "structure_updated", "FeeProStructure", doc._id, doc.name);
  return doc;
}

/**
 * Unpublishing a structure must stop it from adding to student fees: cancel
 * its active assignments and every fully unpaid installment. Installments with
 * payments stay for receipts, refunds and audit history.
 */
async function closeAssignmentsForStructure(req, structureId, reason) {
  const schoolId = schoolIdFromReq(req);
  const assignments = await FeeProAssignment.find({
    schoolId,
    structureId,
    status: "active",
  })
    .select("_id")
    .lean();
  if (!assignments.length) return { assignments: 0, cancelledInstallments: 0 };
  const assignmentIds = assignments.map((row) => row._id);
  const result = await FeeProInstallment.updateMany(
    {
      schoolId,
      assignmentId: { $in: assignmentIds },
      status: { $ne: "cancelled" },
      paidPaise: { $in: [0, null] },
      lateFeePaidPaise: { $in: [0, null] },
    },
    { $set: { status: "cancelled" } },
  );
  await FeeProAssignment.updateMany(
    { schoolId, _id: { $in: assignmentIds } },
    { $set: { status: "cancelled" } },
  );
  await audit(
    req,
    "assignments_closed",
    "FeeProAssignment",
    null,
    `${assignmentIds.length} assignment(s) closed: ${reason}`,
  );
  return {
    assignments: assignmentIds.length,
    cancelledInstallments: result.modifiedCount || 0,
  };
}

export async function publishStructure(req, id) {
  const schoolId = schoolIdFromReq(req);
  const doc = await FeeProStructure.findOne({ _id: objectId(id, "structureId"), schoolId });
  if (!doc) throw notFound("Fee structure not found");
  if (doc.status === "Published") throw conflict("Fee structure is already published");
  if (!doc.lines.length) throw badRequest("Add fee heads before publishing");

  const targetFilter = {
    schoolId,
    academicYear: doc.academicYear,
    targetType: doc.targetType,
    status: "Published",
  };
  if (doc.targetType === "class") {
    const ids = doc.classIds?.length ? doc.classIds : doc.classId ? [doc.classId] : [];
    targetFilter.$or = [
      { classId: { $in: ids } },
      { classIds: { $in: ids } },
    ];
  } else if (doc.targetType === "section") {
    targetFilter.classId = doc.classId;
    targetFilter.sectionId = doc.sectionId;
  } else {
    targetFilter.studentId = doc.studentId;
  }
  const previous = await FeeProStructure.find(targetFilter).sort({ version: -1 }).lean();
  if (previous.length) {
    await FeeProStructure.updateMany(
      { _id: { $in: previous.map((row) => row._id) }, schoolId },
      { $set: { status: "Archived" } },
    );
  }
  doc.status = "Published";
  doc.version = (Number(previous[0]?.version) || 0) + 1;
  doc.publishedAt = new Date();
  doc.publishedBy = actorFromReq(req);
  await doc.save();
  for (const prev of previous) {
    await closeAssignmentsForStructure(
      req,
      prev._id,
      `Replaced by ${doc.name} v${doc.version}`,
    );
  }
  await audit(req, "structure_published", "FeeProStructure", doc._id, `${doc.name} v${doc.version}`);
  return doc;
}

export async function archiveStructure(req, id) {
  const schoolId = schoolIdFromReq(req);
  const doc = await FeeProStructure.findOne({ _id: objectId(id, "structureId"), schoolId });
  if (!doc) throw notFound("Fee structure not found");
  if (doc.status === "Archived") return doc;
  doc.status = "Archived";
  await doc.save();
  await closeAssignmentsForStructure(req, doc._id, "Fee structure archived");
  await audit(req, "structure_archived", "FeeProStructure", doc._id, doc.name);
  return doc;
}

/** Bring an archived structure back as an editable draft. */
export async function reactivateStructure(req, id) {
  const schoolId = schoolIdFromReq(req);
  const doc = await FeeProStructure.findOne({ _id: objectId(id, "structureId"), schoolId });
  if (!doc) throw notFound("Fee structure not found");
  if (doc.status !== "Archived") {
    throw conflict("Only archived fee structures can be reactivated");
  }
  doc.status = "Draft";
  await doc.save();
  await audit(req, "structure_reactivated", "FeeProStructure", doc._id, doc.name);
  return doc;
}

/** Hard delete is only allowed for unused drafts/archived structures. */
export async function deleteStructure(req, id) {
  const schoolId = schoolIdFromReq(req);
  const doc = await FeeProStructure.findOne({ _id: objectId(id, "structureId"), schoolId });
  if (!doc) throw notFound("Fee structure not found");
  if (doc.status === "Published") {
    throw conflict("Published fee structures cannot be deleted. Archive it first.");
  }
  const assignmentCount = await FeeProAssignment.countDocuments({ schoolId, structureId: doc._id });
  if (assignmentCount > 0) {
    throw conflict("This fee structure has student assignments. Archive it instead of deleting.");
  }
  await doc.deleteOne();
  await audit(req, "structure_deleted", "FeeProStructure", doc._id, doc.name);
  return { deleted: true };
}

/* ── Assignment + installments ──────────────────────────────────────── */
export async function assignStudents(req, body = {}) {
  const schoolId = schoolIdFromReq(req);
  const year = academicYearFromReq(req);
  const structure = await FeeProStructure.findOne({
    _id: objectId(body.structureId, "structureId"),
    schoolId,
    academicYear: year,
    status: "Published",
  }).lean();
  if (!structure) throw notFound("Published fee structure not found");

  // Optional per-student deltas from the admission fee breakdown.
  const adjustmentByHead = new Map();
  const adjustments = [];
  for (const entry of Array.isArray(body.customAdjustments) ? body.customAdjustments : []) {
    const headId = String(entry?.headId || "");
    const amountPaise = Number(entry?.amountPaise);
    if (!headId || !Number.isSafeInteger(amountPaise) || amountPaise === 0) continue;
    if (!structure.lines.some((line) => String(line.headId) === headId)) {
      throw badRequest("Adjustment head is not part of this structure");
    }
    adjustmentByHead.set(headId, (adjustmentByHead.get(headId) || 0) + amountPaise);
    adjustments.push({
      headId,
      label: String(entry?.label || "Admission fee edit").slice(0, 120),
      amountPaise,
      reason: String(entry?.reason || "Admission fee breakdown edited").slice(0, 300),
    });
  }
  const assignedLines = structure.lines
    .filter(
      (line) =>
        !new Set(
          (Array.isArray(body.skipServiceTypes) ? body.skipServiceTypes : []).map(String),
        ).has(String(line.serviceType || "none")),
    )
    .map((line) => ({
      ...line,
      amountPaise: Math.max(
        0,
        Number(line.amountPaise) + (adjustmentByHead.get(String(line.headId)) || 0),
      ),
    }));
  const assignedTotal = assignedLines.reduce(
    (sum, line) => sum + Number(line.amountPaise || 0),
    0,
  );

  const studentFilter = { schoolId, isActive: { $ne: false } };
  if (structure.targetType === "student") studentFilter._id = structure.studentId;
  else {
    const classIds = structure.classIds?.length
      ? structure.classIds
      : structure.classId
        ? [structure.classId]
        : [];
    if (classIds.length) studentFilter.classId = { $in: classIds };
    if (structure.targetType === "section" && structure.sectionId) {
      studentFilter.sectionId = structure.sectionId;
    }
  }
  if (Array.isArray(body.studentIds) && body.studentIds.length) {
    studentFilter._id = { $in: body.studentIds.map((value) => objectId(value, "studentId")) };
  }
  const students = await Student.find(
    studentFilter,
    "_id classId sectionId firstName lastName studentId",
  ).lean();
  if (!students.length) throw notFound("No active students match this structure");

  const studentLabel = (student) =>
    `${student.firstName || ""} ${student.lastName || ""}`.trim() ||
    student.studentId ||
    String(student._id);
  const actor = actorFromReq(req);
  const results = [];
  for (const student of students) {
    const existing = await FeeProAssignment.findOne({
      schoolId,
      academicYear: year,
      studentId: student._id,
      structureId: structure._id,
      status: "active",
    }).lean();
    if (existing) {
      results.push({
        studentId: student._id,
        name: studentLabel(student),
        admissionNumber: student.studentId || "",
        status: "already_assigned",
      });
      continue;
    }
    if (assignedTotal <= 0) {
      results.push({
        studentId: student._id,
        name: studentLabel(student),
        admissionNumber: student.studentId || "",
        status: "no_applicable_heads",
      });
      continue;
    }
    const assignment = await withTransaction(async (session) => {
      const row = new FeeProAssignment({
        schoolId,
        academicYear: year,
        studentId: student._id,
        classId: student.classId,
        sectionId: student.sectionId || null,
        structureId: structure._id,
        structureVersion: structure.version,
        lines: assignedLines,
        adjustments,
        totalPaise: assignedTotal,
        concessionPaise: 0,
        payablePaise: assignedTotal,
        status: "active",
        assignedBy: actor,
      });
      await row.save({ session });

      const installments = [];
      for (const line of assignedLines) {
        if (Number(line.amountPaise) <= 0) continue;
        const count = FREQUENCY_COUNT[line.frequency] || 1;
        const amounts = splitPaise(Number(line.amountPaise), count);
        amounts.forEach((amount, index) => {
          installments.push({
            schoolId,
            academicYear: year,
            assignmentId: row._id,
            studentId: student._id,
            classId: student.classId,
            headId: line.headId,
            headName: line.headName,
            label: `${line.headName} #${index + 1}`,
            periodIndex: index + 1,
            dueDate: dueDateFor(year, index, line.frequency, line.dueDay),
            graceDays: line.graceDays,
            lateFeeType: line.lateFeeType,
            lateFeeValue: line.lateFeeValue,
            lateFeeMaxPaise: line.lateFeeMaxPaise,
            lateFeeRepeatFrequency: line.lateFeeRepeatFrequency || "none",
            amountPaise: amount,
            status: "pending",
          });
        });
      }
      await FeeProInstallment.insertMany(installments, { session });
      await addLedger(
        [
          {
            schoolId,
            academicYear: year,
            studentId: student._id,
            entryDate: new Date(),
            kind: "charge",
            refType: "assignment",
            refId: row._id,
            debitPaise: assignedTotal,
            note: `Fee assigned from ${structure.name}`,
          },
        ],
        session,
      );
      return row;
    });
    let discount = null;
    if (Array.isArray(body.discountRuleIds) && body.discountRuleIds.length) {
      try {
        discount = await applyAdmissionDiscounts(
          req,
          assignment._id,
          body.discountRuleIds,
        );
      } catch (discountError) {
        discount = { error: discountError.message };
      }
    }
    results.push({
      studentId: student._id,
      name: studentLabel(student),
      admissionNumber: student.studentId || "",
      status: "assigned",
      assignmentId: assignment._id,
      discount,
    });
  }
  await audit(req, "fees_assigned", "FeeProAssignment", null, `${results.filter((r) => r.status === "assigned").length} student(s) assigned`);
  return { structure: { id: structure._id, name: structure.name }, total: students.length, assigned: results.filter((r) => r.status === "assigned").length, results };
}

export async function listAssignments(req, query = {}) {
  const schoolId = schoolIdFromReq(req);
  const year = String(query.academicYear || academicYearFromReq(req)).trim();
  const filter = { schoolId, academicYear: year };
  if (query.studentId) filter.studentId = objectId(query.studentId, "studentId");
  if (query.classId) filter.classId = objectId(query.classId, "classId");
  if (query.status) filter.status = query.status;
  return FeeProAssignment.find(filter).sort({ createdAt: -1 }).lean();
}

export async function listInstallments(req, query = {}) {
  const schoolId = schoolIdFromReq(req);
  const year = String(query.academicYear || academicYearFromReq(req)).trim();
  const filter = { schoolId, academicYear: year };
  if (query.studentId) filter.studentId = objectId(query.studentId, "studentId");
  if (query.assignmentId) filter.assignmentId = objectId(query.assignmentId, "assignmentId");
  if (query.classId) filter.classId = objectId(query.classId, "classId");
  const docs = await FeeProInstallment.find(filter).sort({ dueDate: 1 }).lean();
  const rows = docs.map((doc) => serializeInstallment(doc));
  if (query.status) return rows.filter((row) => row.status === query.status);
  return rows;
}

export async function getStudentFeeSummary(req, studentId) {
  const schoolId = schoolIdFromReq(req);
  const year = academicYearFromReq(req);
  const id = objectId(studentId, "studentId");
  const [student, installments, transactions] = await Promise.all([
    Student.findOne({ _id: id, schoolId }).select("firstName lastName studentId classId sectionId").populate("classId", "name").populate("sectionId", "name").lean(),
    FeeProInstallment.find({ schoolId, academicYear: year, studentId: id }).lean(),
    FeeProTransaction.find({ schoolId, academicYear: year, studentId: id, status: "settled" }).sort({ paymentDate: -1 }).lean(),
  ]);
  if (!student) throw notFound("Student not found");
  const rows = installments.map((row) => serializeInstallment(row));
  const activeRows = rows.filter((row) => row.status !== "cancelled");
  return {
    student,
    academicYear: year,
    totalPayablePaise: activeRows.reduce((sum, row) => sum + Number(row.amountPaise || 0) - Number(row.concessionPaise || 0), 0),
    totalPaidPaise: activeRows.reduce((sum, row) => sum + Number(row.paidPaise || 0) + Number(row.lateFeePaidPaise || 0), 0),
    outstandingPaise: activeRows.reduce((sum, row) => sum + Number(row.outstandingPaise || 0), 0),
    advancePaise: transactions.reduce((sum, row) => sum + Number(row.advancePaise || 0), 0),
    installments: rows,
    transactions,
  };
}

/* ── Collection ─────────────────────────────────────────────────────── */
export async function collectFee(req, body = {}) {
  const schoolId = schoolIdFromReq(req);
  const year = academicYearFromReq(req);
  const studentId = objectId(body.studentId, "studentId");
  const student = await Student.findOne({ _id: studentId, schoolId }, "_id").lean();
  if (!student) throw notFound("Student not found");

  const mode = allowed(body.mode, ["Cash", "UPI", "Bank Transfer", "Cheque", "Online"], "payment mode", "Cash");
  const referenceNo = optionalString(body.referenceNo, 120);
  if (["UPI", "Bank Transfer", "Cheque", "Online"].includes(mode) && !referenceNo) {
    throw badRequest(`Reference number is required for ${mode}`);
  }
  const idempotencyKey = requiredString(body.idempotencyKey, "idempotencyKey", 180);
  if (await FeeProTransaction.findOne({ schoolId, idempotencyKey })) {
    throw conflict("This payment was already submitted");
  }
  const requestedAmount = money(body.amountPaise, "amountPaise");
  if (requestedAmount <= 0) throw badRequest("Payment amount must be greater than zero");
  const remarks = optionalString(body.remarks, 300);
  const paymentDate = body.paymentDate ? new Date(body.paymentDate) : new Date();
  if (Number.isNaN(paymentDate.getTime())) throw badRequest("Invalid payment date");

  const discountRuleIds = Array.isArray(body.discountRuleIds)
    ? body.discountRuleIds.map((value) => String(value)).filter(Boolean)
    : [];
  let ruleQuote = null;
  if (discountRuleIds.length) {
    ruleQuote = await quoteDiscounts(req, {
      studentId,
      applicationType: "payment",
      ruleIds: discountRuleIds,
      installmentIds: Array.isArray(body.installmentIds)
        ? body.installmentIds
        : undefined,
    });
    if ((ruleQuote.lines || []).some((line) => line.requiresApproval)) {
      throw badRequest("One or more selected discounts need admin approval before collection");
    }
  }

  return withTransaction(async (session) => {
    let ruleDiscountPaise = 0;
    if (ruleQuote) {
      const applied = await applyDiscountLines(req, ruleQuote, {
        applicationType: "payment",
        studentId,
        session,
      });
      ruleDiscountPaise = applied.appliedPaise;
    }
    const installments = await FeeProInstallment.find({
      schoolId,
      academicYear: year,
      studentId,
      status: { $ne: "cancelled" },
    })
      .sort({ dueDate: 1, periodIndex: 1 })
      .session(session);
    const requestedIds = Array.isArray(body.installmentIds)
      ? body.installmentIds.map((value) => String(value))
      : [];
    const eligible = requestedIds.length
      ? installments.filter((row) => requestedIds.includes(String(row._id)))
      : installments;
    if (requestedIds.length && eligible.length !== requestedIds.length) {
      throw badRequest("One or more installments were not found for this student");
    }

    let remaining = requestedAmount;
    const allocations = [];
    for (const installment of eligible) {
      if (remaining <= 0) break;
      const outstanding = installmentOutstanding(installment, paymentDate);
      if (outstanding <= 0) continue;
      const applied = Math.min(remaining, outstanding);
      const baseOutstanding = Math.max(
        0,
        Number(installment.amountPaise || 0) -
          Number(installment.concessionPaise || 0) -
          Number(installment.discountPaise || 0) -
          Number(installment.paidPaise || 0),
      );
      const baseApplied = Math.min(applied, baseOutstanding);
      const lateApplied = applied - baseApplied;
      const updated = await FeeProInstallment.findOneAndUpdate(
        {
          _id: installment._id,
          schoolId,
          paidPaise: installment.paidPaise,
          lateFeePaidPaise: installment.lateFeePaidPaise,
        },
        {
          $inc: { paidPaise: baseApplied, lateFeePaidPaise: lateApplied },
        },
        { new: true, session },
      );
      if (!updated) throw conflict("Installment balance changed; refresh and retry");
      updated.status = statusFor(updated, paymentDate);
      await updated.save({ session });
      allocations.push({
        installmentId: installment._id,
        baseAmount: baseApplied,
        lateAmount: lateApplied,
        amountPaise: applied,
        outstandingAfter: installmentOutstanding(updated, paymentDate),
      });
      remaining -= applied;
    }

    const allocatedPaise = requestedAmount - remaining;
    if (allocatedPaise <= 0) throw badRequest("No outstanding installment to allocate this payment");
    const advancePaise = remaining;

    const seq = await FeeProCounter.nextReceipt(schoolId, session);
    const receiptNo = `FP-${String(seq).padStart(6, "0")}`;
    const transaction = new FeeProTransaction({
      schoolId,
      academicYear: year,
      studentId,
      receiptNo,
      amountPaise: requestedAmount,
      discountPaise: ruleDiscountPaise,
      discountNote: ruleQuote
        ? [...new Set(ruleQuote.lines.map((line) => line.ruleName))].join(", ")
        : "",
      advancePaise,
      mode,
      referenceNo,
      utr: optionalString(body.utr, 60),
      chequeNo: optionalString(body.chequeNo, 60),
      bankName: optionalString(body.bankName, 80),
      paymentDate,
      idempotencyKey,
      remarks,
      collectedBy: actorFromReq(req),
    });
    await transaction.save({ session });

    for (const allocation of allocations) {
      await FeeProAllocation.create(
        [
          {
            schoolId,
            transactionId: transaction._id,
            installmentId: allocation.installmentId,
            studentId,
            amountPaise: allocation.amountPaise,
            basePaise: allocation.baseAmount,
            lateFeePaise: allocation.lateAmount,
          },
        ],
        { session },
      );
      if (allocation.lateAmount > 0) {
        await FeeProLateFeeAssessment.updateOne(
          { schoolId, academicYear: year, installmentId: allocation.installmentId },
          { $inc: { collectedPaise: allocation.lateAmount } },
          { session },
        );
      }
    }

    const ledgerRows = [
      {
        schoolId,
        academicYear: year,
        studentId,
        entryDate: paymentDate,
        kind: "payment",
        refType: "transaction",
        refId: transaction._id,
        creditPaise: allocatedPaise,
        note: `Receipt ${receiptNo} (${mode})`,
      },
    ];
    if (advancePaise > 0) {
      ledgerRows.push({
        schoolId,
        academicYear: year,
        studentId,
        entryDate: paymentDate,
        kind: "advance",
        refType: "transaction",
        refId: transaction._id,
        creditPaise: advancePaise,
        note: `Advance kept on receipt ${receiptNo}`,
      });
    }
    await addLedger(ledgerRows, session);
    await audit(req, "fee_collected", "FeeProTransaction", transaction._id, `${receiptNo}: ${requestedAmount} paise`, session);

    return {
      transaction: transaction.toObject(),
      allocations,
      allocatedPaise,
      advancePaise,
    };
  });
}

/* ── Receipts / ledger ──────────────────────────────────────────────── */
export async function listTransactions(req, query = {}) {
  const schoolId = schoolIdFromReq(req);
  const year = String(query.academicYear || academicYearFromReq(req)).trim();
  const filter = { schoolId, academicYear: year };
  if (query.studentId) filter.studentId = objectId(query.studentId, "studentId");
  if (query.mode) filter.mode = query.mode;
  if (query.status) filter.status = query.status;
  if (query.from || query.to) {
    filter.paymentDate = {};
    if (query.from) filter.paymentDate.$gte = new Date(query.from);
    if (query.to) {
      const end = new Date(query.to);
      end.setHours(23, 59, 59, 999);
      filter.paymentDate.$lte = end;
    }
  }
  return FeeProTransaction.find(filter).sort({ paymentDate: -1 }).limit(500).lean();
}

export async function getReceipt(req, id) {
  const schoolId = schoolIdFromReq(req);
  const transaction = await FeeProTransaction.findOne({
    _id: objectId(id, "receiptId"),
    schoolId,
  }).lean();
  if (!transaction) throw notFound("Receipt not found");
  const [student, allocations, discountApplications] = await Promise.all([
    Student.findOne({ _id: transaction.studentId, schoolId })
      .select("firstName lastName studentId classId sectionId")
      .populate("classId", "name")
      .populate("sectionId", "name")
      .lean(),
    FeeProAllocation.find({ schoolId, transactionId: transaction._id })
      .populate("installmentId", "headName label dueDate amountPaise concessionPaise paidPaise")
      .lean(),
    FeeProDiscountApplication.find({ schoolId, transactionId: transaction._id })
      .populate("ruleId", "name")
      .lean(),
  ]);
  return { transaction, student, allocations, discountApplications };
}

export async function getLedger(req, query = {}) {
  const schoolId = schoolIdFromReq(req);
  const year = String(query.academicYear || academicYearFromReq(req)).trim();
  const filter = { schoolId, academicYear: year };
  if (query.studentId) filter.studentId = objectId(query.studentId, "studentId");
  if (query.from || query.to) {
    filter.entryDate = {};
    if (query.from) filter.entryDate.$gte = new Date(query.from);
    if (query.to) filter.entryDate.$lte = new Date(query.to);
  }
  const rows = await FeeProLedger.find(filter).sort({ entryDate: 1, _id: 1 }).lean();
  let balance = 0;
  return rows.map((row) => {
    balance += Number(row.debitPaise || 0) - Number(row.creditPaise || 0);
    return { ...row, runningBalancePaise: balance };
  });
}

/* ── Concessions ───────────────────────────────────────────────────── */
export async function createConcession(req, body = {}) {
  const schoolId = schoolIdFromReq(req);
  const year = academicYearFromReq(req);
  const studentId = objectId(body.studentId, "studentId");
  if (!(await Student.findOne({ _id: studentId, schoolId }, "_id").lean())) {
    throw notFound("Student not found");
  }
  const type = allowed(body.type, ["fixed", "percent"], "concession type", "fixed");
  const value = money(body.value, "value");
  if (value <= 0) throw badRequest("Concession value must be greater than zero");
  const headId = optionalObjectId(body.headId, "headId");
  const installments = await FeeProInstallment.find({
    schoolId,
    academicYear: year,
    studentId,
    ...(headId ? { headId } : {}),
    status: { $ne: "cancelled" },
  }).sort({ dueDate: 1 });
  if (!installments.length) throw badRequest("No installments found for this concession");
  const base = installments.reduce(
    (sum, row) => sum + Math.max(0, Number(row.amountPaise || 0) - Number(row.concessionPaise || 0) - Number(row.paidPaise || 0)),
    0,
  );
  const amountPaise = type === "percent" ? Math.round((base * value) / 100) : value;
  if (amountPaise <= 0) throw badRequest("Concession amount is zero");
  const doc = await FeeProConcession.create({
    schoolId,
    academicYear: year,
    studentId,
    headId,
    type,
    value,
    amountPaise,
    reason: requiredString(body.reason, "reason", 300),
    status: "pending",
    requestedBy: actorFromReq(req),
  });
  await audit(req, "concession_requested", "FeeProConcession", doc._id, doc.reason);
  return doc;
}

export async function reviewConcession(req, id, body = {}) {
  const schoolId = schoolIdFromReq(req);
  const action = allowed(body.action, ["approve", "reject"], "action", "approve");
  const doc = await FeeProConcession.findOne({ _id: objectId(id, "concessionId"), schoolId });
  if (!doc) throw notFound("Concession not found");
  if (doc.status !== "pending") throw conflict("Concession is already reviewed");
  if (action === "reject") {
    doc.status = "rejected";
    await doc.save();
    await audit(req, "concession_rejected", "FeeProConcession", doc._id, doc.reason);
    return doc;
  }
  doc.status = "approved";
  doc.approvedBy = actorFromReq(req);
  doc.approvedAt = new Date();
  await doc.save();

  let remaining = Number(doc.amountPaise);
  const installments = await FeeProInstallment.find({
    schoolId,
    academicYear: doc.academicYear,
    studentId: doc.studentId,
    ...(doc.headId ? { headId: doc.headId } : {}),
    status: { $ne: "cancelled" },
  }).sort({ dueDate: 1 });
  for (const installment of installments) {
    if (remaining <= 0) break;
    const baseOutstanding = Math.max(
      0,
      Number(installment.amountPaise || 0) - Number(installment.concessionPaise || 0) - Number(installment.paidPaise || 0),
    );
    const applied = Math.min(remaining, baseOutstanding);
    if (applied <= 0) continue;
    installment.concessionPaise = Number(installment.concessionPaise || 0) + applied;
    installment.status = statusFor(installment);
    await installment.save();
    remaining -= applied;
  }
  await addLedger([
    {
      schoolId,
      academicYear: doc.academicYear,
      studentId: doc.studentId,
      entryDate: new Date(),
      kind: "concession",
      refType: "concession",
      refId: doc._id,
      creditPaise: Number(doc.amountPaise) - remaining,
      note: doc.reason,
    },
  ]);
  await audit(req, "concession_approved", "FeeProConcession", doc._id, doc.reason);
  return doc;
}

export async function listConcessions(req, query = {}) {
  const schoolId = schoolIdFromReq(req);
  const filter = { schoolId };
  if (query.studentId) filter.studentId = objectId(query.studentId, "studentId");
  if (query.status) filter.status = query.status;
  return FeeProConcession.find(filter).sort({ createdAt: -1 }).limit(200).lean();
}

/* ── Refunds / reversals ───────────────────────────────────────────── */
export async function createRefund(req, body = {}) {
  const schoolId = schoolIdFromReq(req);
  const year = academicYearFromReq(req);
  const transactionId = objectId(body.transactionId, "transactionId");
  const transaction = await FeeProTransaction.findOne({ _id: transactionId, schoolId }).lean();
  if (!transaction) throw notFound("Receipt not found");
  if (transaction.status !== "settled") throw conflict("Only settled receipts can be refunded");
  const type = allowed(body.type, ["refund", "reversal"], "type", "refund");
  const amountPaise = money(body.amountPaise, "amountPaise");
  if (amountPaise <= 0) throw badRequest("Refund amount must be greater than zero");
  if (amountPaise > Number(transaction.amountPaise)) {
    throw badRequest("Refund cannot exceed the receipt amount");
  }
  const idempotencyKey = requiredString(body.idempotencyKey, "idempotencyKey", 180);
  if (await FeeProRefund.findOne({ schoolId, idempotencyKey })) {
    throw conflict("This refund was already submitted");
  }
  const doc = await FeeProRefund.create({
    schoolId,
    academicYear: year,
    transactionId,
    studentId: transaction.studentId,
    amountPaise,
    type,
    reason: requiredString(body.reason, "reason", 300),
    referenceNo: optionalString(body.referenceNo, 120),
    idempotencyKey,
    status: "pending",
    requestedBy: actorFromReq(req),
  });
  await audit(req, "refund_requested", "FeeProRefund", doc._id, doc.reason);
  return doc;
}

export async function reviewRefund(req, id, body = {}) {
  const schoolId = schoolIdFromReq(req);
  const action = allowed(body.action, ["approve", "reject"], "action", "approve");
  return withTransaction(async (session) => {
    const doc = await FeeProRefund.findOne({
      _id: objectId(id, "refundId"),
      schoolId,
      status: "pending",
    }).session(session);
    if (!doc) throw notFound("Pending refund not found");
    if (action === "reject") {
      doc.status = "rejected";
      doc.approvedBy = actorFromReq(req);
      doc.approvedAt = new Date();
      await doc.save({ session });
      await audit(req, "refund_rejected", "FeeProRefund", doc._id, doc.reason, session);
      return doc;
    }
    const transaction = await FeeProTransaction.findOne({
      _id: doc.transactionId,
      schoolId,
      status: "settled",
    }).session(session);
    if (!transaction) throw conflict("Receipt is no longer settled");
    const alreadyRefunded = await FeeProRefund.aggregate([
      { $match: { schoolId, transactionId: transaction._id, status: "approved" } },
      { $group: { _id: null, total: { $sum: "$amountPaise" } } },
    ]).session(session);
    const refunded = Number(alreadyRefunded[0]?.total || 0);
    if (refunded + Number(doc.amountPaise) > Number(transaction.amountPaise)) {
      throw conflict("Refund total would exceed the receipt amount");
    }

    const allocations = await FeeProAllocation.find({
      transactionId: transaction._id,
      schoolId,
      status: "active",
    }).session(session);
    let remaining = Number(doc.amountPaise);
    for (const allocation of allocations) {
      if (remaining <= 0) break;
      const applied = Math.min(remaining, Number(allocation.amountPaise));
      const installment = await FeeProInstallment.findOne({ _id: allocation.installmentId, schoolId }).session(session);
      if (!installment) continue;
      await FeeProInstallment.updateOne(
        { _id: installment._id, schoolId },
        { $inc: { paidPaise: -applied, refundedPaise: applied } },
        { session },
      );
      const fresh = await FeeProInstallment.findOne({ _id: installment._id, schoolId }).session(session);
      fresh.status = statusFor(fresh);
      await fresh.save({ session });
      await FeeProAllocation.updateOne(
        { _id: allocation._id, schoolId },
        { $inc: { amountPaise: -applied }, $set: { status: applied >= Number(allocation.amountPaise) ? "reversed" : "active" } },
        { session },
      );
      remaining -= applied;
    }
    if (remaining > 0) throw conflict("Refund could not be allocated to this receipt");

    await addLedger([
      {
        schoolId,
        academicYear: doc.academicYear,
        studentId: doc.studentId,
        entryDate: new Date(),
        kind: "refund",
        refType: "refund",
        refId: doc._id,
        debitPaise: Number(doc.amountPaise),
        note: doc.reason,
      },
    ], session);

    doc.status = "approved";
    doc.approvedBy = actorFromReq(req);
    doc.approvedAt = new Date();
    await doc.save({ session });
    await audit(req, "refund_approved", "FeeProRefund", doc._id, doc.reason, session);
    return doc;
  });
}

export async function listRefunds(req, query = {}) {
  const schoolId = schoolIdFromReq(req);
  const filter = { schoolId };
  if (query.status) filter.status = query.status;
  if (query.studentId) filter.studentId = objectId(query.studentId, "studentId");
  return FeeProRefund.find(filter).sort({ createdAt: -1 }).limit(200).lean();
}

/* ── Reports ───────────────────────────────────────────────────────── */
const inRange = (date, from, to) => {
  const time = new Date(date).getTime();
  if (from && time < new Date(from).getTime()) return false;
  if (to && time > new Date(to).setHours(23, 59, 59, 999)) return false;
  return true;
};

export async function getReport(req, query = {}) {
  const schoolId = schoolIdFromReq(req);
  const year = String(query.academicYear || academicYearFromReq(req)).trim();
  const type = String(query.type || "daily");
  const from = query.from || "";
  const to = query.to || "";
  const classId = query.classId ? objectId(query.classId, "classId") : null;
  const studentId = query.studentId ? objectId(query.studentId, "studentId") : null;

  if (["daily", "monthly", "datewise", "mode", "cashier"].includes(type)) {
    const transactions = await FeeProTransaction.find({
      schoolId,
      academicYear: year,
      status: "settled",
      ...(studentId ? { studentId } : {}),
      ...(query.mode ? { mode: query.mode } : {}),
    }).lean();
    const rows = transactions
      .filter((row) => inRange(row.paymentDate, from, to))
      .map((row) => ({
        receiptNo: row.receiptNo,
        paymentDate: row.paymentDate,
        studentId: row.studentId,
        amountPaise: row.amountPaise,
        advancePaise: row.advancePaise || 0,
        mode: row.mode,
        referenceNo: row.referenceNo,
      }));
    if (type === "mode" || type === "cashier") {
      const grouped = new Map();
      for (const row of rows) {
        const key = row.mode;
        const current = grouped.get(key) || { mode: key, count: 0, amountPaise: 0 };
        current.count += 1;
        current.amountPaise += Number(row.amountPaise || 0);
        grouped.set(key, current);
      }
      return { type, rows: [...grouped.values()], totalPaise: rows.reduce((sum, row) => sum + Number(row.amountPaise || 0), 0) };
    }
    if (type === "monthly") {
      const grouped = new Map();
      for (const row of rows) {
        const key = String(row.paymentDate).slice(0, 7);
        const current = grouped.get(key) || { month: key, count: 0, amountPaise: 0 };
        current.count += 1;
        current.amountPaise += Number(row.amountPaise || 0);
        grouped.set(key, current);
      }
      return { type, rows: [...grouped.values()].sort((a, b) => a.month.localeCompare(b.month)), totalPaise: rows.reduce((sum, row) => sum + Number(row.amountPaise || 0), 0) };
    }
    return { type, rows, totalPaise: rows.reduce((sum, row) => sum + Number(row.amountPaise || 0), 0) };
  }

  if (type === "class") {
    const installments = await FeeProInstallment.find({ schoolId, academicYear: year, status: { $ne: "cancelled" }, ...(classId ? { classId } : {}) }).lean();
    const classes = await Class.find({ schoolId, _id: { $in: [...new Set(installments.map((row) => String(row.classId)))] } }, "name").lean();
    const nameById = new Map(classes.map((row) => [String(row._id), row.name]));
    const grouped = new Map();
    for (const row of installments) {
      const key = String(row.classId);
      const current = grouped.get(key) || { classId: key, className: nameById.get(key) || "", expectedPaise: 0, paidPaise: 0, outstandingPaise: 0 };
      current.expectedPaise += Number(row.amountPaise || 0) - Number(row.concessionPaise || 0);
      current.paidPaise += Number(row.paidPaise || 0);
      current.outstandingPaise += installmentOutstanding(row);
      grouped.set(key, current);
    }
    return { type, rows: [...grouped.values()] };
  }

  if (type === "head") {
    const allocations = await FeeProAllocation.find({ schoolId }).populate("installmentId", "headName academicYear").lean();
    const grouped = new Map();
    for (const row of allocations) {
      if (String(row.installmentId?.academicYear || "") !== year) continue;
      const key = String(row.installmentId?.headName || "Unknown");
      const current = grouped.get(key) || { headName: key, amountPaise: 0, count: 0 };
      current.amountPaise += Number(row.amountPaise || 0);
      current.count += 1;
      grouped.set(key, current);
    }
    return { type, rows: [...grouped.values()] };
  }

  if (type === "outstanding" || type === "overdue") {
    const installments = await FeeProInstallment.find({ schoolId, academicYear: year, ...(classId ? { classId } : {}), ...(studentId ? { studentId } : {}) }).lean();
    const now = new Date();
    const rows = installments
      .map((row) => serializeInstallment(row))
      .filter((row) => row.outstandingPaise > 0)
      .filter((row) => type !== "overdue" || new Date(row.dueDate) < now);
    return { type, rows, totalPaise: rows.reduce((sum, row) => sum + row.outstandingPaise, 0) };
  }

  if (type === "ledger") {
    if (!studentId) throw badRequest("Select a student for the ledger report");
    const rows = await getLedger(req, { academicYear: year, studentId, from, to });
    return { type, rows, totalPaise: rows.at(-1)?.runningBalancePaise || 0 };
  }

  if (type === "concession") {
    const rows = await FeeProConcession.find({ schoolId, academicYear: year }).lean();
    return { type, rows, totalPaise: rows.reduce((sum, row) => sum + (row.status === "approved" ? Number(row.amountPaise || 0) : 0), 0) };
  }

  if (type === "refund") {
    const rows = await FeeProRefund.find({ schoolId, academicYear: year }).lean();
    return { type, rows, totalPaise: rows.reduce((sum, row) => sum + (row.status === "approved" ? Number(row.amountPaise || 0) : 0), 0) };
  }

  if (type === "advance") {
    const rows = await FeeProTransaction.find({ schoolId, academicYear: year, advancePaise: { $gt: 0 } }).lean();
    return { type, rows, totalPaise: rows.reduce((sum, row) => sum + Number(row.advancePaise || 0), 0) };
  }

  if (type === "discount") {
    const applications = await FeeProDiscountApplication.find({ schoolId, academicYear: year }).lean();
    const rules = await FeeProDiscountRule.find({
      schoolId,
      _id: { $in: applications.map((row) => row.ruleId) },
    })
      .select("name")
      .lean();
    const ruleName = new Map(rules.map((rule) => [String(rule._id), rule.name]));
    const grouped = new Map();
    for (const application of applications) {
      const key = `${String(application.ruleId)}|${application.status}`;
      const current = grouped.get(key) || {
        ruleName: ruleName.get(String(application.ruleId)) || "Discount",
        applicationType: application.applicationType,
        status: application.status,
        count: 0,
        discountPaise: 0,
      };
      current.count += 1;
      current.discountPaise += Number(application.discountPaise || 0);
      grouped.set(key, current);
    }
    return {
      type,
      rows: [...grouped.values()],
      totalPaise: applications.reduce(
        (sum, application) => sum + Number(application.discountPaise || 0),
        0,
      ),
    };
  }

  throw badRequest("Unknown report type");
}

/* ── Advance application ──────────────────────────────────────────── */
export async function applyAdvance(req, body = {}) {
  const schoolId = schoolIdFromReq(req);
  const year = academicYearFromReq(req);
  const studentId = objectId(body.studentId, "studentId");
  const transactions = await FeeProTransaction.find({
    schoolId,
    academicYear: year,
    studentId,
    status: "settled",
    advancePaise: { $gt: 0 },
  });
  const available = transactions.reduce((sum, row) => sum + Number(row.advancePaise || 0), 0);
  if (available <= 0) throw badRequest("No advance balance available for this student");
  const installments = await FeeProInstallment.find({
    schoolId,
    academicYear: year,
    studentId,
    status: { $ne: "cancelled" },
  }).sort({ dueDate: 1 });
  let remaining = available;
  let applied = 0;
  for (const installment of installments) {
    if (remaining <= 0) break;
    const outstanding = installmentOutstanding(installment);
    if (outstanding <= 0) continue;
    const amount = Math.min(remaining, outstanding);
    installment.paidPaise = Number(installment.paidPaise || 0) + amount;
    installment.status = statusFor(installment);
    await installment.save();
    remaining -= amount;
    applied += amount;
  }
  if (applied <= 0) throw badRequest("No outstanding installment for the available advance");
  let toConsume = applied;
  for (const transaction of transactions) {
    if (toConsume <= 0) break;
    const consume = Math.min(toConsume, Number(transaction.advancePaise || 0));
    transaction.advancePaise = Number(transaction.advancePaise || 0) - consume;
    await transaction.save();
    toConsume -= consume;
  }
  await addLedger([
    {
      schoolId,
      academicYear: year,
      studentId,
      entryDate: new Date(),
      kind: "adjustment",
      refType: "advance",
      creditPaise: applied,
      note: "Advance adjusted against outstanding installments",
    },
  ]);
  await audit(req, "advance_applied", "FeeProTransaction", null, `${applied} paise advance applied`);
  return { appliedPaise: applied, remainingAdvancePaise: available - applied };
}

/* ── Admission fee source ─────────────────────────────────────────── */
export async function getAdmissionFeeSetting(req) {
  const schoolId = schoolIdFromReq(req);
  const school = await School.findById(schoolId)
    .select("feeSettings.useModifiedFeeForAdmission")
    .lean();
  return {
    useModifiedFeeForAdmission: Boolean(
      school?.feeSettings?.useModifiedFeeForAdmission,
    ),
  };
}

export async function setAdmissionFeeSetting(req, body = {}) {
  if (req?.user?.role !== "school_admin") {
    throw forbidden("Only the school admin can change the admission fee source");
  }
  const schoolId = schoolIdFromReq(req);
  const value = Boolean(body.useModifiedFeeForAdmission);
  await School.updateOne(
    { _id: schoolId },
    { $set: { "feeSettings.useModifiedFeeForAdmission": value } },
  );
  await audit(
    req,
    "fee_admission_source_updated",
    "School",
    schoolId,
    value ? "Modified Fee Management" : "Fee Management (New)",
  );
  return { useModifiedFeeForAdmission: value };
}

/** Applicable published structure for a class/section/student context. */
export async function getStructureForClass(req, query = {}) {
  const schoolId = schoolIdFromReq(req);
  const year = academicYearFromReq(req);
  const classId = optionalObjectId(query.classId, "classId");
  const sectionId = optionalObjectId(query.sectionId, "sectionId");
  const studentId = optionalObjectId(query.studentId, "studentId");
  const base = { schoolId, academicYear: year, status: "Published" };

  let structure = null;
  if (studentId) {
    structure = await FeeProStructure.findOne({
      ...base,
      targetType: "student",
      studentId,
    })
      .sort({ version: -1 })
      .lean();
  }
  if (!structure && sectionId && classId) {
    structure = await FeeProStructure.findOne({
      ...base,
      targetType: "section",
      classId,
      sectionId,
    })
      .sort({ version: -1 })
      .lean();
  }
  if (!structure && classId) {
    structure = await FeeProStructure.findOne({
      ...base,
      targetType: "class",
      $or: [{ classIds: classId }, { classId }],
    })
      .sort({ version: -1 })
      .lean();
  }
  if (!structure) {
    return { structure: null, fees: [], totalPaise: 0 };
  }
  return {
    structure: {
      id: structure._id,
      name: structure.name,
      academicYear: structure.academicYear,
      targetType: structure.targetType,
    },
    fees: structure.lines.map((line) => ({
      headId: line.headId,
      name: line.headName,
      amount: Number(line.amountPaise || 0) / 100,
      amountPaise: Number(line.amountPaise || 0),
      frequency: line.frequency,
      serviceType: line.serviceType,
      isOptional: false,
    })),
    totalPaise: structure.totalPaise,
  };
}

/* ── Late fee policy & assessments ─────────────────────────────── */
const LATE_FEE_DEFAULTS = {
  enabled: false,
  effectiveFrom: null,
  headIds: [],
  graceDays: 0,
  method: "FIXED_ONCE",
  fixedPaise: 0,
  perDayPaise: 0,
  percentageBasisPoints: 0,
  maxPaise: 0,
  minPaise: 0,
  repeatFrequency: "none",
  partialEligible: true,
  transportEligible: false,
  hostelEligible: false,
  otherEligible: true,
};

export async function getLateFeePolicy(req) {
  const schoolId = schoolIdFromReq(req);
  const year = academicYearFromReq(req);
  const doc = await FeeProLateFeePolicy.findOne({
    schoolId,
    academicYear: year,
  }).lean();
  return doc || { ...LATE_FEE_DEFAULTS, academicYear: year };
}

export async function setLateFeePolicy(req, body = {}) {
  if (!["school_admin", "staff_admin"].includes(req?.user?.role)) {
    throw forbidden("You cannot change the late fee policy");
  }
  const schoolId = schoolIdFromReq(req);
  const year = academicYearFromReq(req);
  const method = allowed(
    body.method,
    ["FIXED_ONCE", "PER_DAY", "PERCENTAGE"],
    "late fee method",
    "FIXED_ONCE",
  );
  const fixedPaise = money(body.fixedPaise ?? 0, "fixed late fee");
  const perDayPaise = money(body.perDayPaise ?? 0, "per-day late fee");
  const maxPaise = money(body.maxPaise ?? 0, "maximum late fee");
  const minPaise = money(body.minPaise ?? 0, "minimum late fee");
  const percentageBasisPoints = Math.max(
    0,
    Math.min(10000, Math.round(Number(body.percentageBasisPoints) || 0)),
  );
  if (maxPaise > 0 && minPaise > maxPaise) {
    throw badRequest("Minimum late fee cannot exceed the maximum");
  }
  if (method === "FIXED_ONCE" && fixedPaise <= 0) {
    throw badRequest("Enter a fixed late fee amount");
  }
  if (method === "PER_DAY" && perDayPaise <= 0) {
    throw badRequest("Enter a per-day late fee amount");
  }
  if (method === "PERCENTAGE" && percentageBasisPoints <= 0) {
    throw badRequest("Enter a percentage rate for the late fee");
  }
  const headIds = [...new Set((Array.isArray(body.headIds) ? body.headIds : [])
    .filter(Boolean)
    .map((value) => String(objectId(value, "fee head"))))].map((id) => new mongoose.Types.ObjectId(id));
  if (headIds.length) {
    const owned = await FeeProHead.countDocuments({ schoolId, _id: { $in: headIds } });
    if (owned !== headIds.length) throw badRequest("Invalid fee head in late fee policy");
  }
  const effectiveFrom = body.effectiveFrom ? new Date(body.effectiveFrom) : new Date();
  if (Number.isNaN(effectiveFrom.getTime())) throw badRequest("Invalid effective date");

  const doc = await FeeProLateFeePolicy.findOneAndUpdate(
    { schoolId, academicYear: year },
    {
      $set: {
        enabled: Boolean(body.enabled),
        effectiveFrom,
        headIds,
        graceDays: Math.max(0, Math.min(365, Number(body.graceDays) || 0)),
        method,
        fixedPaise,
        perDayPaise,
        percentageBasisPoints,
        maxPaise,
        minPaise,
        repeatFrequency: allowed(
          body.repeatFrequency,
          ["none", "daily", "weekly", "monthly"],
          "repeat frequency",
          "none",
        ),
        partialEligible: body.partialEligible !== false,
        transportEligible: Boolean(body.transportEligible),
        hostelEligible: Boolean(body.hostelEligible),
        otherEligible: body.otherEligible !== false,
        updatedBy: actorFromReq(req),
      },
    },
    { new: true, upsert: true, setDefaultsOnInsert: true },
  );
  await audit(req, "late_fee_policy_updated", "FeeProLateFeePolicy", doc._id, `${doc.enabled ? "Enabled" : "Disabled"} · ${doc.method} · grace ${doc.graceDays}`);
  return doc;
}

export async function assessLateFees(req, body = {}) {
  const schoolId = schoolIdFromReq(req);
  const year = academicYearFromReq(req);
  const policy = await FeeProLateFeePolicy.findOne({ schoolId, academicYear: year });
  if (!policy || !policy.enabled) throw badRequest("Enable the late fee policy first");
  const now = body.asOf ? new Date(body.asOf) : new Date();
  if (Number.isNaN(now.getTime())) throw badRequest("Invalid assessment date");

  const filter = { schoolId, academicYear: year, status: { $ne: "cancelled" } };
  if (body.studentId) filter.studentId = objectId(body.studentId, "studentId");
  if (body.assignmentId) filter.assignmentId = objectId(body.assignmentId, "assignmentId");
  const installments = await FeeProInstallment.find(filter);
  const heads = await FeeProHead.find({
    schoolId,
    _id: { $in: installments.map((row) => row.headId) },
  })
    .select("serviceType")
    .lean();
  const headType = new Map(heads.map((head) => [String(head._id), head.serviceType || "none"]));
  const policyHeadIds = new Set((policy.headIds || []).map(String));

  let assessed = 0;
  let increased = 0;
  let skipped = 0;
  let totalAssessedPaise = 0;

  for (const installment of installments) {
    if (installment.status === "paid") continue;
    // Additional Fee demands use their own late fee settings, not the policy.
    if (installment.additionalFeeId) { skipped += 1; continue; }
    const headId = String(installment.headId);
    if (policyHeadIds.size && !policyHeadIds.has(headId)) { skipped += 1; continue; }
    const serviceType = headType.get(headId) || "none";
    if (serviceType === "transport" && !policy.transportEligible) { skipped += 1; continue; }
    if (serviceType === "hostel" && !policy.hostelEligible) { skipped += 1; continue; }
    if (!["transport", "hostel"].includes(serviceType) && !policy.otherEligible) { skipped += 1; continue; }
    const paid = Number(installment.paidPaise || 0);
    if (paid > 0 && !policy.partialEligible) { skipped += 1; continue; }
    const principal = Math.max(
      0,
      Number(installment.amountPaise || 0) -
        Number(installment.concessionPaise || 0) -
        paid +
        Number(installment.refundedPaise || 0),
    );
    if (principal <= 0) continue;
    const dueDate = new Date(installment.dueDate);
    if (policy.effectiveFrom && dueDate < new Date(policy.effectiveFrom)) continue;
    const overdueDays =
      Math.floor((now.getTime() - dueDate.getTime()) / DAY_MS) -
      Number(policy.graceDays || 0);
    if (!Number.isFinite(overdueDays) || overdueDays <= 0) continue;

    const multiplier =
      policy.repeatFrequency === "daily"
        ? overdueDays
        : policy.repeatFrequency === "weekly"
          ? Math.ceil(overdueDays / 7)
          : policy.repeatFrequency === "monthly"
            ? Math.ceil(overdueDays / 30)
            : 1;
    let amount = 0;
    if (policy.method === "PER_DAY") {
      amount = overdueDays * Number(policy.perDayPaise || 0);
    } else if (policy.method === "PERCENTAGE") {
      amount =
        Math.round((principal * Number(policy.percentageBasisPoints || 0)) / 10000) *
        multiplier;
    } else {
      amount = Number(policy.fixedPaise || 0) * multiplier;
    }
    if (Number(policy.maxPaise) > 0) amount = Math.min(amount, Number(policy.maxPaise));
    if (Number(policy.minPaise) > 0) amount = Math.max(amount, Number(policy.minPaise));
    if (amount <= 0) continue;

    const existing = await FeeProLateFeeAssessment.findOne({
      schoolId,
      academicYear: year,
      installmentId: installment._id,
      policyId: policy._id,
    }).lean();
    const previous = Number(existing?.amountPaise || 0);
    if (amount <= previous) { skipped += 1; continue; }

    await FeeProLateFeeAssessment.findOneAndUpdate(
      { schoolId, academicYear: year, installmentId: installment._id, policyId: policy._id },
      {
        $set: { studentId: installment.studentId, amountPaise: amount, lastComputedAt: now },
        $setOnInsert: { assessedAt: now },
      },
      { upsert: true, new: true },
    );
    if (amount > Number(installment.lateFeeAssessedPaise || 0)) {
      await FeeProInstallment.updateOne(
        { _id: installment._id, schoolId },
        { $set: { lateFeeAssessedPaise: amount } },
      );
    }
    assessed += 1;
    increased += amount - previous;
    totalAssessedPaise += amount - previous;
  }

  await audit(req, "late_fees_assessed", "FeeProLateFeeAssessment", policy._id, `${assessed} installment(s), ${totalAssessedPaise} paise assessed`);
  return { assessed, increased, skipped, totalAssessedPaise, policyId: policy._id };
}

export async function listLateFeeAssessments(req, query = {}) {
  const schoolId = schoolIdFromReq(req);
  const filter = { schoolId };
  if (query.studentId) filter.studentId = objectId(query.studentId, "studentId");
  if (query.status) filter.status = query.status;
  const rows = await FeeProLateFeeAssessment.find(filter)
    .sort({ createdAt: -1 })
    .limit(200)
    .lean();
  const installments = await FeeProInstallment.find({
    schoolId,
    _id: { $in: rows.map((row) => row.installmentId) },
  })
    .select("headName label dueDate amountPaise paidPaise lateFeeAssessedPaise lateFeeWaivedPaise lateFeePaidPaise status")
    .lean();
  const byId = new Map(installments.map((row) => [String(row._id), row]));
  return rows.map((row) => ({
    ...row,
    installment: byId.get(String(row.installmentId)) || null,
  }));
}

export async function waiveLateFee(req, id, body = {}) {
  // Only the school admin can waive; accountants keep collection rights only.
  if (req?.user?.role !== "school_admin") {
    throw forbidden("Only the school admin can approve a late fee waiver");
  }
  const schoolId = schoolIdFromReq(req);
  const reason = requiredString(body.reason, "waiver reason", 300);
  const assessment = await FeeProLateFeeAssessment.findOne({
    _id: objectId(id, "assessmentId"),
    schoolId,
  });
  if (!assessment) throw notFound("Late fee assessment not found");
  const remaining = Math.max(
    0,
    Number(assessment.amountPaise || 0) -
      Number(assessment.waivedPaise || 0) -
      Number(assessment.collectedPaise || 0),
  );
  if (remaining <= 0) throw badRequest("There is no late fee left to waive");
  const requested = body.amountPaise !== undefined ? money(body.amountPaise, "waiver amount") : remaining;
  if (requested <= 0 || requested > remaining) {
    throw badRequest("Waiver amount must be between 1 and the remaining late fee");
  }
  assessment.waivedPaise = Number(assessment.waivedPaise || 0) + requested;
  assessment.status =
    Number(assessment.waivedPaise) + Number(assessment.collectedPaise || 0) >= Number(assessment.amountPaise)
      ? "waived"
      : "partially_waived";
  assessment.waivedBy = actorFromReq(req);
  assessment.waiverReason = reason;
  await assessment.save();
  await FeeProInstallment.updateOne(
    { _id: assessment.installmentId, schoolId },
    { $inc: { lateFeeWaivedPaise: requested } },
  );
  await audit(req, "late_fee_waived", "FeeProLateFeeAssessment", assessment._id, `${requested} paise: ${reason}`);
  return assessment;
}

/* ── Discount Master ───────────────────────────────────────────── */
const discountHeadIds = async (schoolId, values) => {
  const ids = [...new Set((values || []).filter(Boolean).map((value) => String(objectId(value, "fee head"))))].map(
    (id) => new mongoose.Types.ObjectId(id),
  );
  if (ids.length) {
    const owned = await FeeProHead.countDocuments({ schoolId, _id: { $in: ids } });
    if (owned !== ids.length) throw badRequest("Invalid fee head in discount");
  }
  return ids;
};

const discountObjectIds = (values, label) =>
  [...new Set((values || []).filter(Boolean).map((value) => String(objectId(value, label))))].map(
    (id) => new mongoose.Types.ObjectId(id),
  );

const discountRuleFields = async (schoolId, body) => {
  const discountType = allowed(body.discountType, ["percentage", "fixed"], "discount type", "percentage");
  const percentageBasisPoints = Math.max(0, Math.min(10000, Math.round(Number(body.percentageBasisPoints) || 0)));
  const fixedPaise = money(body.fixedPaise ?? 0, "fixed discount");
  if (discountType === "percentage" && percentageBasisPoints <= 0) throw badRequest("Enter a percentage value");
  if (discountType === "fixed" && fixedPaise <= 0) throw badRequest("Enter a fixed discount amount");
  const validFrom = body.validFrom ? new Date(body.validFrom) : null;
  const validUntil = body.validUntil ? new Date(body.validUntil) : null;
  if (validFrom && Number.isNaN(validFrom.getTime())) throw badRequest("Invalid valid-from date");
  if (validUntil && Number.isNaN(validUntil.getTime())) throw badRequest("Invalid valid-until date");
  if (validFrom && validUntil && validUntil < validFrom) throw badRequest("Valid until cannot be before valid from");
  return {
    name: requiredString(body.name, "Discount name", 120),
    code: requiredString(body.code, "Discount code", 40).toUpperCase(),
    description: optionalString(body.description, 300),
    internalNotes: optionalString(body.internalNotes, 500),
    active: body.active !== false,
    discountType,
    percentageBasisPoints,
    fixedPaise,
    applicationLocation: allowed(body.applicationLocation, ["admission", "payment", "both"], "application location", "both"),
    headIds: await discountHeadIds(schoolId, body.headIds),
    academicYear: optionalString(body.academicYear, 20),
    classIds: discountObjectIds(body.classIds, "classId"),
    sectionIds: discountObjectIds(body.sectionIds, "sectionId"),
    studentIds: discountObjectIds(body.studentIds, "studentId"),
    frequency: allowed(body.frequency, ["one_time", "every_installment", "every_session"], "frequency", "one_time"),
    validFrom,
    validUntil,
    maxUses: Math.max(0, Number(body.maxUses) || 0),
    maxDiscountPaise: money(body.maxDiscountPaise ?? 0, "maximum discount"),
    minFeePaise: money(body.minFeePaise ?? 0, "minimum fee"),
    stackable: Boolean(body.stackable),
    priority: Number(body.priority) || 0,
    requiresApproval: Boolean(body.requiresApproval),
    transportEligible: Boolean(body.transportEligible),
    hostelEligible: Boolean(body.hostelEligible),
    lateFeeEligible: Boolean(body.lateFeeEligible),
    additionalEligible: Boolean(body.additionalEligible),
  };
};

export async function listDiscountRules(req, query = {}) {
  const schoolId = schoolIdFromReq(req);
  const filter = { schoolId };
  if (query.active !== undefined) filter.active = String(query.active) === "true";
  return FeeProDiscountRule.find(filter).sort({ priority: 1, name: 1 }).lean();
}

export async function createDiscountRule(req, body = {}) {
  const schoolId = schoolIdFromReq(req);
  const fields = await discountRuleFields(schoolId, body);
  if (await FeeProDiscountRule.findOne({ schoolId, code: fields.code }).lean()) {
    throw conflict("A discount with this code already exists");
  }
  const doc = await FeeProDiscountRule.create({
    schoolId,
    ...fields,
    createdBy: actorFromReq(req),
    updatedBy: actorFromReq(req),
  });
  await audit(req, "discount_rule_created", "FeeProDiscountRule", doc._id, doc.name);
  return doc;
}

export async function updateDiscountRule(req, id, body = {}) {
  const schoolId = schoolIdFromReq(req);
  const doc = await FeeProDiscountRule.findOne({ _id: objectId(id, "discountId"), schoolId });
  if (!doc) throw notFound("Discount rule not found");
  const fields = await discountRuleFields(schoolId, { ...doc.toObject(), ...body });
  if (fields.code !== doc.code) {
    const clash = await FeeProDiscountRule.findOne({ schoolId, code: fields.code, _id: { $ne: doc._id } }).lean();
    if (clash) throw conflict("A discount with this code already exists");
  }
  Object.assign(doc, fields);
  doc.updatedBy = actorFromReq(req);
  await doc.save();
  await audit(req, "discount_rule_updated", "FeeProDiscountRule", doc._id, doc.name);
  return doc;
}

export async function quoteDiscounts(req, body = {}) {
  const schoolId = schoolIdFromReq(req);
  const year = academicYearFromReq(req);
  const studentId = objectId(body.studentId, "studentId");
  const student = await Student.findOne({ _id: studentId, schoolId })
    .select("_id classId sectionId")
    .lean();
  if (!student) throw notFound("Student not found");
  const applicationType = allowed(body.applicationType, ["admission", "payment"], "application type", "payment");
  const ruleIds = (Array.isArray(body.ruleIds) ? body.ruleIds : []).map((id) => objectId(id, "discount rule"));
  if (!ruleIds.length) return { lines: [], totalEligiblePaise: 0, totalDiscountPaise: 0, totalFinalPaise: 0 };
  const rules = await FeeProDiscountRule.find({ schoolId, _id: { $in: ruleIds }, active: true }).sort({ priority: 1, createdAt: 1 });
  if (rules.length !== ruleIds.length) throw badRequest("One or more discount rules are invalid or inactive");

  const installmentFilter = { schoolId, academicYear: year, studentId, status: { $ne: "cancelled" } };
  if (Array.isArray(body.installmentIds) && body.installmentIds.length) {
    installmentFilter._id = { $in: body.installmentIds.map((id) => objectId(id, "installmentId")) };
  }
  const installments = await FeeProInstallment.find(installmentFilter).sort({ dueDate: 1 });
  const heads = await FeeProHead.find({ schoolId, _id: { $in: installments.map((row) => row.headId) } })
    .select("name serviceType")
    .lean();
  const headById = new Map(heads.map((head) => [String(head._id), head]));
  const discountSetting = await FeeProSetting.findOne({ schoolId }).lean();
  const now = new Date();
  const lines = [];
  let totalEligiblePaise = 0;
  let totalDiscountPaise = 0;
  let totalFinalPaise = 0;

  for (const installment of installments) {
    const head = headById.get(String(installment.headId)) || {
      name: installment.headName,
      serviceType: "none",
    };
    let base = Math.max(
      0,
      Number(installment.amountPaise || 0) -
        Number(installment.concessionPaise || 0) -
        Number(installment.discountPaise || 0) -
        Number(installment.paidPaise || 0) +
        Number(installment.refundedPaise || 0),
    );
    if (base <= 0) continue;
    const original = base;
    let applied = 0;
    let lateRemaining = lateFeeFor(installment, now);
    const fixedCap = Number(discountSetting?.maxCombinedDiscountPaise || 0);
    const percentCap =
      Number(discountSetting?.maxCombinedDiscountBasisPoints || 0) > 0
        ? Math.round(
            (original * Number(discountSetting.maxCombinedDiscountBasisPoints)) /
              10000,
          )
        : 0;
    const caps = [fixedCap, percentCap].filter((value) => value > 0);
    const maxForInstallment = caps.length ? Math.min(...caps) : 0;
    for (const rule of rules) {
      if (base <= 0 && lateRemaining <= 0) break;
      if (rule.applicationLocation !== "both" && rule.applicationLocation !== applicationType) continue;
      if (rule.academicYear && rule.academicYear !== year) continue;
      if (rule.validFrom && now < new Date(rule.validFrom)) continue;
      if (rule.validUntil && now > new Date(rule.validUntil)) continue;
      if (installment.additionalFeeId && !rule.additionalEligible) continue;
      if ((rule.headIds || []).length && !rule.headIds.some((id) => String(id) === String(installment.headId))) continue;
      if ((rule.classIds || []).length && !rule.classIds.some((id) => String(id) === String(student.classId))) continue;
      if ((rule.sectionIds || []).length && !rule.sectionIds.some((id) => String(id) === String(student.sectionId))) continue;
      if ((rule.studentIds || []).length && !rule.studentIds.some((id) => String(id) === String(student._id))) continue;
      if (head.serviceType === "transport" && !rule.transportEligible) continue;
      if (head.serviceType === "hostel" && !rule.hostelEligible) continue;
      const lateEligible = rule.lateFeeEligible ? lateRemaining : 0;
      const eligibleBase = base + lateEligible;
      if (Number(rule.minFeePaise) > 0 && eligibleBase < Number(rule.minFeePaise)) continue;

      const usedQuery = {
        schoolId,
        ruleId: rule._id,
        studentId,
        status: { $in: ["pending", "approved", "applied"] },
      };
      const used = await FeeProDiscountApplication.countDocuments(usedQuery);
      if (Number(rule.maxUses) > 0 && used >= Number(rule.maxUses)) continue;
      if (rule.frequency === "one_time" && used > 0) continue;
      if (rule.frequency === "every_session" && (await FeeProDiscountApplication.countDocuments({ ...usedQuery, academicYear: year })) > 0) continue;
      if (rule.frequency === "every_installment" && (await FeeProDiscountApplication.findOne({ ...usedQuery, installmentId: installment._id }))) continue;

      if (applied > 0) {
        const previous = lines.filter((line) => String(line.installmentId) === String(installment._id));
        if (!rule.stackable || previous.some((line) => !line.stackable)) continue;
      }

      let amount =
        rule.discountType === "percentage"
          ? Math.round((eligibleBase * Number(rule.percentageBasisPoints || 0)) / 10000)
          : Number(rule.fixedPaise || 0);
      if (Number(rule.maxDiscountPaise) > 0) amount = Math.min(amount, Number(rule.maxDiscountPaise));
      if (maxForInstallment > 0) {
        amount = Math.min(amount, Math.max(0, maxForInstallment - applied));
      }
      amount = Math.min(amount, eligibleBase);
      if (amount <= 0) continue;

      const principalDiscountPaise = Math.min(amount, base);
      const lateFeeDiscountPaise = Math.min(
        amount - principalDiscountPaise,
        lateRemaining,
      );

      lines.push({
        installmentId: installment._id,
        headId: installment.headId,
        headName: head.name || installment.headName,
        ruleId: rule._id,
        ruleName: rule.name,
        stackable: rule.stackable,
        requiresApproval: rule.requiresApproval,
        basePaise: eligibleBase,
        principalDiscountPaise,
        lateFeeDiscountPaise,
        discountPaise: principalDiscountPaise + lateFeeDiscountPaise,
        finalPaise: Math.max(0, eligibleBase - amount),
      });
      base -= principalDiscountPaise;
      lateRemaining -= lateFeeDiscountPaise;
      applied += principalDiscountPaise + lateFeeDiscountPaise;
      totalDiscountPaise += principalDiscountPaise + lateFeeDiscountPaise;
    }
    totalEligiblePaise += original;
    totalFinalPaise += Math.max(0, base);
  }

  return { lines, totalEligiblePaise, totalDiscountPaise, totalFinalPaise };
}

export async function requestDiscountApplication(req, body = {}) {
  const schoolId = schoolIdFromReq(req);
  const year = academicYearFromReq(req);
  const ruleId = objectId(body.ruleId, "ruleId");
  const reason = optionalString(body.reason, 300);
  const quote = await quoteDiscounts(req, {
    studentId: body.studentId,
    applicationType: body.applicationType,
    ruleIds: [ruleId],
    installmentIds: body.installmentIds,
  });
  const line = quote.lines[0];
  if (!line) throw badRequest("This discount is not applicable to the selected fees");
  const doc = await FeeProDiscountApplication.create({
    schoolId,
    academicYear: year,
    ruleId,
    studentId: objectId(body.studentId, "studentId"),
    applicationType: line.applicationType || (body.applicationType === "admission" ? "admission" : "payment"),
    installmentId: line.installmentId,
    headId: line.headId,
    headName: line.headName,
    originalPaise: line.basePaise,
    eligiblePaise: line.basePaise,
    discountPaise: line.discountPaise,
    finalPaise: line.finalPaise,
    status: line.requiresApproval ? "pending" : "approved",
    reason,
    appliedBy: actorFromReq(req),
    approvedBy: line.requiresApproval ? null : actorFromReq(req),
    approvedAt: line.requiresApproval ? null : new Date(),
  });
  await audit(req, "discount_requested", "FeeProDiscountApplication", doc._id, `${line.ruleName}: ${line.discountPaise} paise`);
  return doc;
}

export async function listDiscountApplications(req, query = {}) {
  const schoolId = schoolIdFromReq(req);
  const filter = { schoolId };
  if (query.studentId) filter.studentId = objectId(query.studentId, "studentId");
  if (query.status) filter.status = query.status;
  if (query.applicationType) filter.applicationType = query.applicationType;
  return FeeProDiscountApplication.find(filter).sort({ createdAt: -1 }).limit(200).lean();
}

export async function reviewDiscountApplication(req, id, body = {}) {
  if (req?.user?.role !== "school_admin") {
    throw forbidden("Only the school admin can approve discount applications");
  }
  const schoolId = schoolIdFromReq(req);
  const action = body.action === "reject" ? "reject" : "approve";
  const doc = await FeeProDiscountApplication.findOne({ _id: objectId(id, "applicationId"), schoolId });
  if (!doc) throw notFound("Discount application not found");
  if (doc.status !== "pending") throw conflict("This discount application is already reviewed");
  if (action === "reject") {
    doc.status = "rejected";
    doc.reason = optionalString(body.reason, 300) || doc.reason;
    await doc.save();
    await audit(req, "discount_rejected", "FeeProDiscountApplication", doc._id, doc.reason);
    return doc;
  }

  return withTransaction(async (session) => {
    const application = await FeeProDiscountApplication.findOneAndUpdate(
      { _id: doc._id, schoolId, status: "pending" },
      {
        $set: {
          status: "approved",
          approvedBy: actorFromReq(req),
          approvedAt: new Date(),
        },
      },
      { new: true, session },
    );
    if (!application) throw conflict("This discount application is already reviewed");

    let appliedPaise = 0;
    if (application.installmentId) {
      const installment = await FeeProInstallment.findOne({
        _id: application.installmentId,
        schoolId,
      }).session(session);
      const principalLeft = installment
        ? Math.max(
            0,
            Number(installment.amountPaise || 0) -
              Number(installment.concessionPaise || 0) -
              Number(installment.discountPaise || 0) -
              Number(installment.paidPaise || 0) +
              Number(installment.refundedPaise || 0),
          )
        : 0;
      const lateLeft = installment ? lateFeeFor(installment) : 0;
      const capacity = principalLeft + lateLeft;
      if (installment && capacity > 0) {
        const amount = Math.min(Number(application.discountPaise || 0), capacity);
        const principalPart = Math.min(amount, principalLeft);
        const latePart = amount - principalPart;
        const updated = await FeeProInstallment.findOneAndUpdate(
          {
            _id: installment._id,
            schoolId,
            discountPaise: installment.discountPaise,
            lateFeeWaivedPaise: installment.lateFeeWaivedPaise,
          },
          {
            $inc: {
              discountPaise: principalPart,
              lateFeeWaivedPaise: latePart,
            },
          },
          { new: true, session },
        );
        if (!updated) throw conflict("Installment changed; refresh and retry");
        updated.status = statusFor(updated);
        await updated.save({ session });
        application.status = "applied";
        application.discountPaise = amount;
        application.lateFeeDiscountPaise = latePart;
        appliedPaise = amount;
        await FeeProLedger.create(
          [
            {
              schoolId,
              academicYear: application.academicYear,
              studentId: application.studentId,
              entryDate: new Date(),
              kind: "concession",
              refType: "discount",
              refId: application.ruleId,
              creditPaise: amount,
              note: `Approved discount${application.reason ? `: ${application.reason}` : ""}`,
            },
          ],
          { session },
        );
        if (application.assignmentId) {
          const assignment = await FeeProAssignment.findById(
            application.assignmentId,
          ).session(session);
          if (assignment) {
            assignment.discountPaise =
              Number(assignment.discountPaise || 0) + principalPart;
            assignment.payablePaise = Math.max(
              0,
              Number(assignment.totalPaise || 0) -
                Number(assignment.concessionPaise || 0) -
                Number(assignment.discountPaise || 0),
            );
            await assignment.save({ session });
          }
        }
      }
    }
    await application.save({ session });
    await audit(
      req,
      "discount_approved",
      "FeeProDiscountApplication",
      application._id,
      `${appliedPaise} paise applied`,
    );
    return application;
  });
}

/* ── Discount application & settings ───────────────────────────── */
export async function getDiscountSettings(req) {
  const schoolId = schoolIdFromReq(req);
  const doc = await FeeProSetting.findOne({ schoolId }).lean();
  return {
    maxCombinedDiscountPaise: Number(doc?.maxCombinedDiscountPaise || 0),
    maxCombinedDiscountBasisPoints: Number(
      doc?.maxCombinedDiscountBasisPoints || 0,
    ),
  };
}

export async function setDiscountSettings(req, body = {}) {
  if (req?.user?.role !== "school_admin") {
    throw forbidden("Only the school admin can change discount limits");
  }
  const schoolId = schoolIdFromReq(req);
  const maxCombinedDiscountPaise = money(
    body.maxCombinedDiscountPaise ?? 0,
    "maximum combined discount",
  );
  const maxCombinedDiscountBasisPoints = Math.max(
    0,
    Math.min(10000, Math.round(Number(body.maxCombinedDiscountBasisPoints) || 0)),
  );
  const doc = await FeeProSetting.findOneAndUpdate(
    { schoolId },
    {
      $set: {
        maxCombinedDiscountPaise,
        maxCombinedDiscountBasisPoints,
        updatedBy: actorFromReq(req),
      },
    },
    { new: true, upsert: true, setDefaultsOnInsert: true },
  );
  await audit(req, "discount_settings_updated", "FeeProSetting", doc._id, `${maxCombinedDiscountPaise} paise / ${maxCombinedDiscountBasisPoints} bp`);
  return doc;
}

/**
 * Persist a quote: apply auto-approved lines to the installments and record
 * every line as an application (applied or pending approval).
 */
async function applyDiscountLines(req, quote, context = {}) {
  const schoolId = schoolIdFromReq(req);
  const lines = (quote?.lines || []).filter((line) => !line.requiresApproval);
  const pending = (quote?.lines || []).filter((line) => line.requiresApproval);
  const actor = actorFromReq(req);
  const sessionOpts = context.session ? { session: context.session } : undefined;
  let appliedPaise = 0;
  const ledgerRows = [];

  for (const line of lines) {
    const current = await FeeProInstallment.findOne({
      _id: line.installmentId,
      schoolId,
    });
    if (!current) continue;
    const updated = await FeeProInstallment.findOneAndUpdate(
      { _id: current._id, schoolId, discountPaise: current.discountPaise, lateFeeWaivedPaise: current.lateFeeWaivedPaise },
      {
        $inc: {
          discountPaise: line.principalDiscountPaise ?? line.discountPaise,
          lateFeeWaivedPaise: line.lateFeeDiscountPaise || 0,
        },
      },
      { new: true, ...(context.session ? { session: context.session } : {}) },
    );
    if (!updated) throw conflict("Installment discount changed; refresh and retry");
    updated.status = statusFor(updated);
    await updated.save(sessionOpts);
    appliedPaise += line.discountPaise;
    ledgerRows.push({
      schoolId,
      academicYear: updated.academicYear,
      studentId: updated.studentId,
      entryDate: new Date(),
      kind: "concession",
      refType: "discount",
      refId: line.ruleId,
      creditPaise: line.discountPaise,
      note: `Discount: ${line.ruleName}`,
    });
    await FeeProDiscountApplication.create(
      [
        {
          schoolId,
          academicYear: updated.academicYear,
          ruleId: line.ruleId,
          studentId: updated.studentId,
          applicationType: context.applicationType,
          installmentId: updated._id,
          assignmentId: context.assignmentId || null,
          transactionId: context.transactionId || null,
          headId: line.headId,
          headName: line.headName,
          originalPaise: line.basePaise,
          eligiblePaise: line.basePaise,
          discountPaise: line.discountPaise,
          lateFeeDiscountPaise: line.lateFeeDiscountPaise || 0,
          finalPaise: line.finalPaise,
          status: "applied",
          reason: "Discount applied",
          appliedBy: actor,
          approvedBy: actor,
          approvedAt: new Date(),
        },
      ],
      sessionOpts,
    );
  }

  for (const line of pending) {
    await FeeProDiscountApplication.create(
      [
        {
          schoolId,
          academicYear: academicYearFromReq(req),
          ruleId: line.ruleId,
          studentId: line.installmentStudentId || context.studentId,
          applicationType: context.applicationType,
          installmentId: line.installmentId,
          assignmentId: context.assignmentId || null,
          headId: line.headId,
          headName: line.headName,
          originalPaise: line.basePaise,
          eligiblePaise: line.basePaise,
          discountPaise: line.discountPaise,
          lateFeeDiscountPaise: line.lateFeeDiscountPaise || 0,
          finalPaise: line.finalPaise,
          status: "pending",
          reason: "Requires admin approval",
          appliedBy: actor,
        },
      ],
      sessionOpts,
    );
  }

  await addLedger(ledgerRows, context.session || null);
  return {
    appliedPaise,
    appliedCount: lines.length,
    pendingCount: pending.length,
  };
}

export async function applyAdmissionDiscounts(req, assignmentId, ruleIds = []) {
  if (!Array.isArray(ruleIds) || !ruleIds.length) return null;
  const assignment = await FeeProAssignment.findOne({ _id: objectId(assignmentId, "assignmentId"), schoolId: schoolIdFromReq(req) }).lean();
  if (!assignment) throw notFound("Fee assignment not found");
  const installmentIds = (await FeeProInstallment.find({ assignmentId: assignment._id }).select("_id").lean()).map((row) => row._id);
  const quote = await quoteDiscounts(req, {
    studentId: assignment.studentId,
    applicationType: "admission",
    ruleIds,
    installmentIds,
  });
  const result = await withTransaction((session) =>
    applyDiscountLines(req, quote, {
      applicationType: "admission",
      assignmentId: assignment._id,
      studentId: assignment.studentId,
      session,
    }),
  );
  if (result.appliedPaise > 0) {
    const fresh = await FeeProAssignment.findById(assignment._id);
    fresh.discountPaise = Number(fresh.discountPaise || 0) + result.appliedPaise;
    fresh.payablePaise = Math.max(
      0,
      Number(fresh.totalPaise || 0) -
        Number(fresh.concessionPaise || 0) -
        Number(fresh.discountPaise || 0),
    );
    await fresh.save();
  }
  return result;
}

/* ── Parent (read-only) ───────────────────────────────────────── */
export async function getParentFeeProSummary(req) {
  if (req?.user?.loginAs !== "parent") throw forbidden("Parent access only");
  const schoolId = schoolIdFromReq(req);
  const studentId = req.user?.student_id;
  if (!studentId) throw badRequest("Parent student context is missing");
  const student = await Student.findOne({ _id: studentId, schoolId })
    .select("firstName lastName studentId classId sectionId")
    .populate("classId", "name")
    .populate("sectionId", "name")
    .lean();
  if (!student) throw notFound("Student not found");

  const [installments, transactions, applications] = await Promise.all([
    FeeProInstallment.find({ schoolId, studentId }).sort({ dueDate: 1 }).lean(),
    FeeProTransaction.find({ schoolId, studentId, status: "settled" })
      .sort({ paymentDate: -1 })
      .limit(50)
      .lean(),
    FeeProDiscountApplication.find({ schoolId, studentId })
      .sort({ createdAt: -1 })
      .limit(50)
      .lean(),
  ]);

  const rows = installments
    .map((row) => serializeInstallment(row))
    .filter((row) => row.status !== "cancelled");
  const now = new Date();
  const outstandingRows = rows.filter((row) => Number(row.outstandingPaise) > 0);
  const rules = await FeeProDiscountRule.find({
    schoolId,
    _id: { $in: applications.map((application) => application.ruleId) },
  })
    .select("name")
    .lean();
  const ruleName = new Map(rules.map((rule) => [String(rule._id), rule.name]));
  const shape = (row) => ({
    id: row._id,
    headName: row.headName,
    label: row.label,
    dueDate: row.dueDate,
    amountPaise: Number(row.amountPaise || 0),
    outstandingPaise: Number(row.outstandingPaise || 0),
    lateFeePaise: Number(row.lateFeePaise || 0),
    status: row.status,
  });

  return {
    student: {
      id: student._id,
      name: `${student.firstName || ""} ${student.lastName || ""}`.trim(),
      admissionNumber: student.studentId || "",
      className: student.classId?.name || "",
      sectionName: student.sectionId?.name || "",
    },
    summary: {
      totalPayablePaise: rows.reduce(
        (sum, row) =>
          sum +
          Number(row.amountPaise || 0) -
          Number(row.concessionPaise || 0) -
          Number(row.discountPaise || 0),
        0,
      ),
      totalPaidPaise: rows.reduce(
        (sum, row) =>
          sum + Number(row.paidPaise || 0) + Number(row.lateFeePaidPaise || 0),
        0,
      ),
      outstandingPaise: rows.reduce(
        (sum, row) => sum + Number(row.outstandingPaise || 0),
        0,
      ),
      lateFeePaise: rows.reduce(
        (sum, row) => sum + Number(row.lateFeePaise || 0),
        0,
      ),
      discountPaise: rows.reduce(
        (sum, row) => sum + Number(row.discountPaise || 0),
        0,
      ),
      overdueCount: outstandingRows.filter((row) => new Date(row.dueDate) < now).length,
      upcomingCount: outstandingRows.filter((row) => new Date(row.dueDate) >= now).length,
    },
    overdue: outstandingRows
      .filter((row) => new Date(row.dueDate) < now)
      .slice(0, 10)
      .map(shape),
    upcoming: outstandingRows
      .filter((row) => new Date(row.dueDate) >= now)
      .slice(0, 10)
      .map(shape),
    receipts: transactions.map((row) => ({
      id: row._id,
      receiptNo: row.receiptNo,
      paymentDate: row.paymentDate,
      amountPaise: Number(row.amountPaise || 0),
      discountPaise: Number(row.discountPaise || 0),
      mode: row.mode,
    })),
    discounts: applications.map((row) => ({
      id: row._id,
      ruleName: ruleName.get(String(row.ruleId)) || "Discount",
      discountPaise: Number(row.discountPaise || 0),
      status: row.status,
      applicationType: row.applicationType,
      createdAt: row.createdAt,
    })),
  };
}
