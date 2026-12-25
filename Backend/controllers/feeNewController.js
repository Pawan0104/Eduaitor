/**
 * Thin HTTP layer for the isolated fee-new module. Heavy logic lives in
 * Backend/services/feeNewService.js and feeNewReportService.js.
 */
import Class from "../models/class.js";
import FeeNewAssignment from "../models/feeNewAssignment.js";
import FeeNewCategory from "../models/feeNewCategory.js";
import FeeNewConcession from "../models/feeNewConcession.js";
import FeeNewDiscountApproval from "../models/feeNewDiscountApproval.js";
import FeeNewDiscountRule from "../models/feeNewDiscountRule.js";
import FeeNewDue from "../models/feeNewDue.js";
import FeeNewGroup from "../models/feeNewGroup.js";
import FeeNewHead from "../models/feeNewHead.js";
import FeeNewLateFeePolicy from "../models/feeNewLateFeePolicy.js";
import FeeNewInstallmentPlan from "../models/feeNewInstallmentPlan.js";
import FeeNewPayment from "../models/feeNewPayment.js";
import FeeNewPaymentAllocation from "../models/feeNewPaymentAllocation.js";
import FeeNewRefund from "../models/feeNewRefund.js";
import FeeNewServiceEnrollment from "../models/feeNewServiceEnrollment.js";
import FeeNewStructureVersion from "../models/feeNewStructureVersion.js";
import School from "../models/school.js";
import Staff from "../models/staff.js";
import Student from "../models/student.js";
import StudentGroup from "../models/studentGroup.js";

import {
  approveAssignment,
  approveDiscountApproval,
  approveRefund,
  bulkAssignStructure,
  cancelConcession,
  cancelReceipt,
  closeAssignmentsForUnpublishedStructure,
  collectFee,
  createAssignment,
  createConcession,
  createDiscountApproval,
  createRefund,
  generateDues,
  getDiscountApproval,
  listDiscountApprovals,
  publishStructure,
  rejectDiscountApproval,
  rejectRefund,
  serializeDue,
  updateAssignment,
  updateConcession,
  verifyDiscountApproval,
  writeFeeNewAudit,
} from "../services/feeNewService.js";
import { buildFeeNewReport } from "../services/feeNewReportService.js";
import { seedMergedDemoData } from "../services/feeNewDemoSeedService.js";
import {
  applyPublishedFeeMapping,
  assignStudentToGroup,
  assignStudentsBulk,
  findApplicablePublishedStructure,
  generateStudentGroups,
  listStudentGroupStudents,
  listStudentGroups,
  reconcileStudentGroups,
  readStudentGroupSettings,
  updateStudentGroupSettings,
  updateStudentPreferences,
} from "../services/studentGroupService.js";
import { STUDENT_GROUP_TYPES } from "../constants/studentGroups.js";
import { requirePaise, splitPaise, toPaise } from "../utils/feeNewMoney.js";
import {
  normalizeFeePaymentModes,
  readFeePaymentModes,
} from "../utils/feePaymentModes.js";

/**
 * Money helpers throw plain Errors by design. At the HTTP boundary those must
 * become 400 domain errors, never opaque 500s.
 */
const parsePaiseInput = (value, field, options = {}) => {
  try {
    return requirePaise(value, { ...options, field });
  } catch (error) {
    throw badRequest(error?.message || `Invalid ${field}`);
  }
};

const parseRupeeInput = (value, field) => {
  try {
    return toPaise(value, { field });
  } catch (error) {
    throw badRequest(error?.message || `Invalid ${field}`);
  }
};

const parseSplit = (totalPaise, count) => {
  try {
    return splitPaise(totalPaise, count);
  } catch (error) {
    throw badRequest(error?.message || "Invalid amount split");
  }
};
import {
  FEE_FREQUENCIES,
  feeDueDateForPeriod,
  feeFrequencyMeta,
} from "../utils/feeInstallments.js";
import {
  academicYearFromReq,
  actorFromReq,
  badRequest,
  conflict,
  dateRangeFilter,
  feeNewAsyncHandler,
  feeNewMessage,
  feeNewPaginated,
  feeNewSuccess,
  forbidden,
  notFound,
  optionalDate,
  optionalObjectId,
  optionalString,
  parseFeeNewPagination,
  requireObjectId,
  requireString,
  schoolIdFromReq,
  uniqueIds,
} from "../utils/feeNewUtils.js";

const ownedOr404 = async (Model, id, schoolId, label) => {
  const doc = await Model.findOne({
    _id: requireObjectId(id, label),
    schoolId,
  });
  if (!doc) throw notFound(`${label} not found`);
  return doc;
};

const audit = (req, action, entityType, entityId, summary) =>
  writeFeeNewAudit(req, { action, entityType, entityId, summary });

const validateEnum = (value, allowed, label, fallback) => {
  if (value === undefined || value === null || value === "") return fallback;
  const normalized = String(value).trim();
  if (!allowed.includes(normalized)) throw badRequest(`Invalid ${label}`);
  return normalized;
};

/**
 * Schools get Transport and Hostel by default. The old misspelled "Tution"
 * category is never recreated; existing records are cleaned up below.
 * Categories are school-scoped (not academic-year scoped), so adding one from
 * any fee screen makes it available across the whole school.
 */
const DEFAULT_CATEGORY_NAMES = ["Transport", "Hostel"];

async function ensureDefaultCategories(schoolId) {
  for (const name of DEFAULT_CATEGORY_NAMES) {
    try {
      await FeeNewCategory.updateOne(
        { schoolId, name },
        {
          $setOnInsert: {
            schoolId,
            name,
            description: "Default fee category",
            active: true,
          },
        },
        { upsert: true },
      );
    } catch (error) {
      // A concurrent first request may have created the same school/category.
      if (error?.code !== 11000) throw error;
    }
  }

  // Remove the legacy misspelled default. If it is unused, delete it; if heads
  // or rules reference it, merge those references into a correctly spelled
  // "Tuition" category so no fee history is lost.
  const legacy = await FeeNewCategory.findOne({
    schoolId,
    name: /^tution$/i,
  }).lean();
  if (!legacy) return;

  const correct = await FeeNewCategory.findOne({
    schoolId,
    name: "Tuition",
  }).lean();

  if (correct && String(correct._id) !== String(legacy._id)) {
    await Promise.all([
      FeeNewHead.updateMany(
        { schoolId, categoryId: legacy._id },
        { $set: { categoryId: correct._id } },
      ),
      FeeNewDiscountRule.updateMany(
        { schoolId, categoryId: legacy._id },
        { $set: { categoryId: correct._id } },
      ),
    ]);
    await FeeNewCategory.deleteOne({ _id: legacy._id, schoolId });
    return;
  }

  const referenced = await Promise.all([
    FeeNewHead.countDocuments({ schoolId, categoryId: legacy._id }),
    FeeNewDiscountRule.countDocuments({ schoolId, categoryId: legacy._id }),
  ]);
  if (referenced.some((count) => count > 0)) {
    await FeeNewCategory.updateOne(
      { _id: legacy._id, schoolId },
      { $set: { name: "Tuition" } },
    );
  } else {
    await FeeNewCategory.deleteOne({ _id: legacy._id, schoolId });
  }
}

/** Transport/Hostel service linkage now follows the selected fee category. */
async function serviceTypeForCategory(schoolId, categoryId) {
  if (!categoryId) return "none";
  const category = await FeeNewCategory.findOne(
    { _id: categoryId, schoolId },
    "name",
  ).lean();
  if (!category) throw badRequest("Invalid category");
  const name = String(category.name || "")
    .trim()
    .toLowerCase();
  if (name === "transport") return "transport";
  if (name === "hostel") return "hostel";
  return "none";
}

const validateHeadIds = async (schoolId, values, label) => {
  const ids = uniqueIds(values, label);
  if (!ids.length) return [];
  const count = await FeeNewHead.countDocuments({
    _id: { $in: ids },
    schoolId,
  });
  if (count !== ids.length) throw badRequest(`Invalid ${label}`);
  return ids;
};

/** Keep canonical paise/basis-point storage while exposing form-friendly fields. */
const serializeDiscountRule = (rule) => {
  const plain = rule && typeof rule.toObject === "function" ? rule.toObject() : rule;
  const isFlat = plain?.type === "flat";
  return {
    ...plain,
    value: isFlat
      ? Number(plain?.valuePaise || 0) / 100
      : Number(plain?.rateBasisPoints || 0) / 100,
    headId: plain?.headId || plain?.appliesToHeadIds?.[0] || null,
  };
};

const parsePlanLines = async (schoolId, mode, lines) => {
  if (!Array.isArray(lines) || !lines.length) {
    throw badRequest("Installment plan needs at least one line");
  }
  return Promise.all(
    lines.map(async (line) => {
      const headId =
        mode === "head-wise"
          ? requireObjectId(line?.headId, "plan line headId")
          : optionalObjectId(line?.headId, "plan line headId");
      const label = requireString(line?.label, "Plan line label", { max: 120 });
      const dueDate = optionalDate(line?.dueDate, "plan line dueDate");
      if (!dueDate) throw badRequest("plan line dueDate is required");
      const rawInstallmentNo = line?.installmentNo;
      const installmentNo =
        rawInstallmentNo === undefined ||
        rawInstallmentNo === null ||
        rawInstallmentNo === ""
          ? null
          : Number(rawInstallmentNo);
      if (
        installmentNo !== null &&
        (!Number.isSafeInteger(installmentNo) || installmentNo < 1)
      ) {
        throw badRequest("installmentNo must be a positive whole number");
      }
      const amountPaise =
        line?.amountPaise === undefined ||
        line?.amountPaise === null ||
        line?.amountPaise === ""
          ? null
          : parsePaiseInput(line.amountPaise, "plan line amountPaise");
      const serviceStart = optionalDate(line?.serviceStart, "serviceStart");
      const serviceEnd = optionalDate(line?.serviceEnd, "serviceEnd");
      if (
        serviceStart &&
        serviceEnd &&
        new Date(serviceEnd) < new Date(serviceStart)
      ) {
        throw badRequest("serviceEnd cannot be before serviceStart");
      }
      return {
        headId,
        label,
        installmentNo,
        dueDate,
        amountPaise,
        serviceStart,
        serviceEnd,
        prorate: Boolean(line?.prorate),
      };
    }),
  ).then(async (parsed) => {
    const ids = parsed
      .map((line) => line.headId)
      .filter((id) => Boolean(id))
      .map(String);
    await validateHeadIds(schoolId, ids, "plan line heads");
    return parsed;
  });
};

/** GET /meta — school-scoped dropdown payload, no credentials/secrets. */
export const getMeta = feeNewAsyncHandler(async (req, res) => {
  const schoolId = schoolIdFromReq(req);
  await ensureDefaultCategories(schoolId);

  const [categories, groups, studentGroups, heads, structures, plans, discountRules, students, classes, enrollments, employees, school, studentGroupSettings] =
    await Promise.all([
      FeeNewCategory.find({ schoolId, active: true })
        .sort({ name: 1 })
        .select("name code categoryId active")
        .lean(),
      FeeNewGroup.find({ schoolId, active: true })
        .sort({ name: 1 })
        .select("name classIds active")
        .lean(),
      StudentGroup.find({ schoolId, status: { $ne: "Archived" } })
        .sort({ academicYear: -1, classId: 1, groupType: 1 })
        .select("name academicYear classId groupType status")
        .populate("classId", "name")
        .lean(),
      FeeNewHead.find({ schoolId, active: true })
        .sort({ name: 1 })
        .select("name code categoryId serviceType collectionType appliesTo isRefundable active")
        .lean(),
      FeeNewStructureVersion.find({ schoolId, status: "Published" })
        .sort({ version: -1 })
        .select("name academicYear targetType classId groupId studentGroupId version status lines")
        .lean(),
      FeeNewInstallmentPlan.find({ schoolId, active: true })
        .sort({ name: 1 })
        .select("name mode lines active")
        .lean(),
      FeeNewDiscountRule.find({ schoolId, active: true })
        .sort({ name: 1 })
        .select(
          "name description academicYear type valuePaise rateBasisPoints appliesToHeadIds categoryId requiresApproval studentCategory fromDate toDate active",
        )
        .lean(),
      Student.find({ schoolId })
        .sort({ firstName: 1 })
        .select(
          "firstName lastName studentId classId sectionId rollNo category fatherName fatherMobile motherName motherMobile guardianMobile parentCredentials.username hostelOpted dayBoardingOpted transportOpted groupPreferencesConfirmed studentGroupId studentGroupType studentGroupName groupAssignmentStatus",
        )
        .populate("classId", "name")
        .populate("sectionId", "name")
        .lean(),
      Class.find({ schoolId })
        .sort({ name: 1 })
        .select("name sections")
        .lean(),
      FeeNewServiceEnrollment.find({ schoolId, active: true })
        .sort({ startDate: -1 })
        .select("studentId type route bus pickupPoint hostel roomType messPlan startDate endDate active")
        .lean(),
      Staff.find({ schoolId, status: "Active" })
        .sort({ fullName: 1 })
        .select("fullName email staffRole staffRoleCustom isAdminGroup staffId")
        .lean(),
      School.findById(schoolId).select("school_name address contact_email contact_phone school_logo feeSettings.paymentModes").lean(),
      readStudentGroupSettings(schoolId),
    ]);

  feeNewSuccess(res, {
    categories,
    groups,
    studentGroups,
    studentGroupTypes: STUDENT_GROUP_TYPES,
    studentGroupSettings,
    heads,
    structures,
    plans,
    discountRules: discountRules.map(serializeDiscountRule),
    students,
    classes,
    enrollments,
    employees,
    paymentModes: readFeePaymentModes(school),
    school: {
      name: school?.school_name || "",
      address: school?.address || "",
      email: school?.contact_email || "",
      phone: school?.contact_phone || "",
      logo: school?.school_logo || "",
    },
  });
});

/** PUT /settings/payment-modes — school-owned list used by collection forms. */
export const updatePaymentModes = feeNewAsyncHandler(async (req, res) => {
  const schoolId = schoolIdFromReq(req);
  const modes = normalizeFeePaymentModes(req.body?.paymentModes);
  if (!modes) throw badRequest("Select at least one valid payment mode.");

  await School.updateOne(
    { _id: schoolId },
    { $set: { "feeSettings.paymentModes": modes } },
    { runValidators: true },
  );
  await audit(
    req,
    "payment_modes_updated",
    "School",
    schoolId,
    `Enabled payment modes: ${modes.join(", ")}`,
  );

  feeNewMessage(res, "Payment modes updated.", { paymentModes: modes });
});

/* ─── Late fee policy ────────────────────────────────────────── */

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

const nonNegativePaise = (value, label) => {
  if (value === undefined || value === null || value === "") return 0;
  const amount = Number(value);
  if (!Number.isSafeInteger(amount) || amount < 0) {
    throw badRequest(`${label} must be a non-negative integer in paise`);
  }
  return amount;
};

export const getLateFeePolicy = feeNewAsyncHandler(async (req, res) => {
  const schoolId = schoolIdFromReq(req);
  const year = academicYearFromReq(req);
  const doc = await FeeNewLateFeePolicy.findOne({
    schoolId,
    academicYear: year,
  }).lean();
  feeNewSuccess(
    res,
    doc ? { ...doc } : { ...LATE_FEE_DEFAULTS, academicYear: year },
  );
});

export const updateLateFeePolicy = feeNewAsyncHandler(async (req, res) => {
  const schoolId = schoolIdFromReq(req);
  const year = academicYearFromReq(req);
  const body = req.body || {};

  const method = validateEnum(
    body.method,
    ["FIXED_ONCE", "PER_DAY", "PERCENTAGE"],
    "late fee method",
    "FIXED_ONCE",
  );
  const graceDays = Math.max(0, Math.min(365, Number(body.graceDays) || 0));
  const fixedPaise = nonNegativePaise(body.fixedPaise, "fixed late fee");
  const perDayPaise = nonNegativePaise(body.perDayPaise, "per-day late fee");
  const maxPaise = nonNegativePaise(body.maxPaise, "maximum late fee");
  const minPaise = nonNegativePaise(body.minPaise, "minimum late fee");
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

  const headIds = [
    ...new Set(
      (Array.isArray(body.headIds) ? body.headIds : [])
        .filter(Boolean)
        .map(String),
    ),
  ].map((id) => requireObjectId(id, "fee head"));
  if (headIds.length) {
    const owned = await FeeNewHead.countDocuments({
      schoolId,
      _id: { $in: headIds },
    });
    if (owned !== headIds.length) throw badRequest("Invalid fee head in late fee policy");
  }

  const doc = await FeeNewLateFeePolicy.findOneAndUpdate(
    { schoolId, academicYear: year },
    {
      $set: {
        enabled: Boolean(body.enabled),
        effectiveFrom: optionalDate(body.effectiveFrom, "effectiveFrom"),
        headIds,
        graceDays,
        method,
        fixedPaise,
        perDayPaise,
        percentageBasisPoints,
        maxPaise,
        minPaise,
        repeatFrequency: validateEnum(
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

  await audit(
    req,
    "late_fee_policy_updated",
    "FeeNewLateFeePolicy",
    doc._id,
    `${doc.enabled ? "Enabled" : "Disabled"} · ${doc.method} · grace ${doc.graceDays} day(s)`,
  );
  feeNewMessage(res, "Late fee policy saved", doc);
});

/* ─── Categories ──────────────────────────────────────────────── */

export const listCategories = feeNewAsyncHandler(async (req, res) => {
  const schoolId = schoolIdFromReq(req);
  await ensureDefaultCategories(schoolId);
  const paging = parseFeeNewPagination(req.query);
  const filter = { schoolId };
  if (req.query.active !== undefined) {
    filter.active = String(req.query.active) === "true";
  }
  if (req.query.search) {
    filter.name = { $regex: String(req.query.search).trim(), $options: "i" };
  }
  const [data, total] = await Promise.all([
    FeeNewCategory.find(filter)
      .sort({ name: 1 })
      .skip(paging.skip)
      .limit(paging.limit)
      .lean(),
    FeeNewCategory.countDocuments(filter),
  ]);
  feeNewPaginated(res, { data, total, ...paging });
});

export const createCategory = feeNewAsyncHandler(async (req, res) => {
  const schoolId = schoolIdFromReq(req);
  const name = requireString(req.body?.name, "name", { max: 120 });
  const code = optionalString(req.body?.code, { max: 60 }) || undefined;
  const doc = new FeeNewCategory({
    schoolId,
    name,
    code,
    description: optionalString(req.body?.description),
    active: req.body?.active !== false,
  });
  await doc.save();
  await audit(req, "category_created", "FeeNewCategory", doc._id, name);
  feeNewMessage(res, "Category created", doc, 201);
});

export const updateCategory = feeNewAsyncHandler(async (req, res) => {
  const schoolId = schoolIdFromReq(req);
  const doc = await ownedOr404(FeeNewCategory, req.params.id, schoolId, "Category");
  if (req.body?.name !== undefined) {
    doc.name = requireString(req.body.name, "name", { max: 120 });
  }
  if (req.body?.code !== undefined) {
    doc.code = optionalString(req.body.code, { max: 60 }) || undefined;
  }
  if (req.body?.description !== undefined) {
    doc.description = optionalString(req.body.description);
  }
  if (req.body?.active !== undefined) doc.active = Boolean(req.body.active);
  await doc.save();
  await audit(req, "category_updated", "FeeNewCategory", doc._id, doc.name);
  feeNewMessage(res, "Category updated", doc);
});

export const deleteCategory = feeNewAsyncHandler(async (req, res) => {
  const schoolId = schoolIdFromReq(req);
  const doc = await ownedOr404(FeeNewCategory, req.params.id, schoolId, "Category");
  await doc.deleteOne();
  await audit(req, "category_deleted", "FeeNewCategory", doc._id, doc.name);
  feeNewMessage(res, "Category deleted");
});

/* ─── Fee groups ──────────────────────────────────────────────── */

/** Fee groups are school-wide and may contain one or more Classes. */
async function validateGroupClassIds(schoolId, values) {
  const classIds = (values || [])
    .map((value) => optionalObjectId(value, "group classId"))
    .filter(Boolean);
  const unique = [...new Set(classIds.map(String))];
  if (!unique.length) return [];
  const count = await Class.countDocuments({ schoolId, _id: { $in: unique } });
  if (count !== unique.length) throw badRequest("Invalid class in fee group");
  return unique;
}

export const listGroups = feeNewAsyncHandler(async (req, res) => {
  const schoolId = schoolIdFromReq(req);
  const paging = parseFeeNewPagination(req.query);
  const filter = { schoolId };
  if (req.query.active !== undefined) {
    filter.active = String(req.query.active) === "true";
  }
  if (req.query.search) {
    filter.name = { $regex: String(req.query.search).trim(), $options: "i" };
  }
  const [data, total] = await Promise.all([
    FeeNewGroup.find(filter)
      .sort({ name: 1 })
      .skip(paging.skip)
      .limit(paging.limit)
      .lean(),
    FeeNewGroup.countDocuments(filter),
  ]);
  feeNewPaginated(res, { data, total, ...paging });
});

export const createGroup = feeNewAsyncHandler(async (req, res) => {
  const schoolId = schoolIdFromReq(req);
  const name = requireString(req.body?.name, "name", { max: 120 });
  const classIds = await validateGroupClassIds(schoolId, req.body?.classIds);
  const doc = new FeeNewGroup({
    schoolId,
    name,
    description: optionalString(req.body?.description),
    classIds,
    active: req.body?.active !== false,
  });
  await doc.save();
  await audit(req, "group_created", "FeeNewGroup", doc._id, doc.name);
  feeNewMessage(res, "Fee group created", doc, 201);
});

export const updateGroup = feeNewAsyncHandler(async (req, res) => {
  const schoolId = schoolIdFromReq(req);
  const doc = await ownedOr404(FeeNewGroup, req.params.id, schoolId, "Fee group");
  if (req.body?.name !== undefined) {
    doc.name = requireString(req.body.name, "name", { max: 120 });
  }
  if (req.body?.description !== undefined) {
    doc.description = optionalString(req.body.description);
  }
  if (req.body?.classIds !== undefined) {
    doc.classIds = await validateGroupClassIds(schoolId, req.body.classIds);
  }
  if (req.body?.active !== undefined) doc.active = Boolean(req.body.active);
  await doc.save();
  await audit(req, "group_updated", "FeeNewGroup", doc._id, doc.name);
  feeNewMessage(res, "Fee group updated", doc);
});

export const deleteGroup = feeNewAsyncHandler(async (req, res) => {
  const schoolId = schoolIdFromReq(req);
  const doc = await ownedOr404(FeeNewGroup, req.params.id, schoolId, "Fee group");
  await doc.deleteOne();
  await audit(req, "group_deleted", "FeeNewGroup", doc._id, doc.name);
  feeNewMessage(res, "Fee group deleted");
});

/* ─── Student groups (class-wise) ─────────────────────────────── */

export const listFeeStudentGroups = feeNewAsyncHandler(async (req, res) => {
  const schoolId = schoolIdFromReq(req);
  const data = await listStudentGroups(schoolId, {
    academicYear: req.query.academicYear,
    classId: req.query.classId,
  });
  feeNewSuccess(res, data);
});

export const generateFeeStudentGroups = feeNewAsyncHandler(async (req, res) => {
  const result = await generateStudentGroups(req, req.body || {});
  await audit(
    req,
    "student_groups_generated",
    "StudentGroup",
    result.academicYear,
    `${result.created} created, ${result.updated} existing`,
  );
  feeNewMessage(
    res,
    `Student groups ready for ${result.groupTypeCount} categor${result.groupTypeCount === 1 ? "y" : "ies"} across ${result.classCount} class(es): ${result.created} created, ${result.updated} existing`,
    result,
  );
});

export const getFeeStudentGroupSettings = feeNewAsyncHandler(async (req, res) => {
  const schoolId = schoolIdFromReq(req);
  feeNewSuccess(res, await readStudentGroupSettings(schoolId));
});

export const updateFeeStudentGroupSettings = feeNewAsyncHandler(
  async (req, res) => {
    const doc = await updateStudentGroupSettings(req, req.body || {});
    feeNewMessage(res, "Student group settings updated", doc);
  },
);

export const listFeeStudentGroupStudents = feeNewAsyncHandler(
  async (req, res) => {
    const schoolId = schoolIdFromReq(req);
    const result = await listStudentGroupStudents(schoolId, req.query);
    feeNewPaginated(res, result);
  },
);

export const assignFeeStudentToGroup = feeNewAsyncHandler(async (req, res) => {
  const result = await assignStudentToGroup(
    req,
    req.params.studentId,
    req.body || {},
  );
  feeNewMessage(
    res,
    result.status === "assigned"
      ? "Student assigned to group"
      : result.reason || "Student needs review",
    result,
  );
});

export const updateFeeStudentPreferences = feeNewAsyncHandler(
  async (req, res) => {
    const result = await updateStudentPreferences(
      req,
      req.params.studentId,
      req.body || {},
    );
    feeNewMessage(res, "Student preferences updated", result);
  },
);

export const assignFeeStudentGroupsBulk = feeNewAsyncHandler(async (req, res) => {
  const result = await assignStudentsBulk(req, req.body || {});
  feeNewMessage(
    res,
    `Assigned ${result.assigned} student(s); ${result.needsReview} need review`,
    result,
  );
});

export const reconcileFeeStudentGroups = feeNewAsyncHandler(async (req, res) => {
  const result = await reconcileStudentGroups(req, req.body || {});
  feeNewMessage(
    res,
    result.preview
      ? `${result.mismatchCount} mismatch(es) found`
      : `Reconciled ${result.assigned} student(s)`,
    result,
  );
});

/* ─── Heads ───────────────────────────────────────────────────── */

export const listHeads = feeNewAsyncHandler(async (req, res) => {
  const schoolId = schoolIdFromReq(req);
  const paging = parseFeeNewPagination(req.query);
  const filter = { schoolId };
  if (req.query.active !== undefined) {
    filter.active = String(req.query.active) === "true";
  }
  if (req.query.serviceType) {
    filter.serviceType = validateEnum(
      req.query.serviceType,
      ["none", "transport", "hostel"],
      "serviceType",
    );
  }
  if (req.query.search) {
    filter.name = { $regex: String(req.query.search).trim(), $options: "i" };
  }
  const [data, total, categories] = await Promise.all([
    FeeNewHead.find(filter)
      .sort({ name: 1 })
      .skip(paging.skip)
      .limit(paging.limit)
      .lean(),
    FeeNewHead.countDocuments(filter),
    // Include inactive categories too: old heads can still reference a
    // category that was later disabled, and the table must show its name.
    FeeNewCategory.find({ schoolId }).select("name").lean(),
  ]);
  const categoryNames = new Map(
    categories.map((category) => [String(category._id), category.name]),
  );
  feeNewPaginated(res, {
    data: data.map((head) => ({
      ...head,
      categoryName: categoryNames.get(String(head.categoryId)) || "",
    })),
    total,
    ...paging,
  });
});

export const createHead = feeNewAsyncHandler(async (req, res) => {
  const schoolId = schoolIdFromReq(req);
  const categoryId = optionalObjectId(req.body?.categoryId, "categoryId");
  if (categoryId) {
    await ownedOr404(FeeNewCategory, categoryId, schoolId, "Category");
  }
  const serviceType = await serviceTypeForCategory(schoolId, categoryId);
  const doc = new FeeNewHead({
    schoolId,
    name: requireString(req.body?.name, "name", { max: 120 }),
    code: optionalString(req.body?.code, { max: 60 }) || undefined,
    description: optionalString(req.body?.description),
    categoryId,
    serviceType,
    collectionType: validateEnum(
      req.body?.collectionType,
      ["Recurring", "One Time"],
      "collectionType",
      "Recurring",
    ),
    appliesTo: validateEnum(
      req.body?.appliesTo,
      ["All", "New", "Old"],
      "appliesTo",
      "All",
    ),
    isRefundable: Boolean(req.body?.isRefundable),
    active: req.body?.active !== false,
  });
  await doc.save();
  await audit(req, "head_created", "FeeNewHead", doc._id, doc.name);
  feeNewMessage(res, "Fee head created", doc, 201);
});

export const updateHead = feeNewAsyncHandler(async (req, res) => {
  const schoolId = schoolIdFromReq(req);
  const doc = await ownedOr404(FeeNewHead, req.params.id, schoolId, "Fee head");
  if (req.body?.name !== undefined) {
    doc.name = requireString(req.body.name, "name", { max: 120 });
  }
  if (req.body?.code !== undefined) {
    doc.code = optionalString(req.body.code, { max: 60 }) || undefined;
  }
  if (req.body?.description !== undefined) {
    doc.description = optionalString(req.body.description);
  }
  if (req.body?.categoryId !== undefined) {
    const categoryId = optionalObjectId(req.body.categoryId, "categoryId");
    if (categoryId) {
      await ownedOr404(FeeNewCategory, categoryId, schoolId, "Category");
    }
    doc.categoryId = categoryId;
    doc.serviceType = await serviceTypeForCategory(schoolId, categoryId);
  }
  if (req.body?.collectionType !== undefined) {
    doc.collectionType = validateEnum(
      req.body.collectionType,
      ["Recurring", "One Time"],
      "collectionType",
    );
  }
  if (req.body?.appliesTo !== undefined) {
    doc.appliesTo = validateEnum(
      req.body.appliesTo,
      ["All", "New", "Old"],
      "appliesTo",
    );
  }
  if (req.body?.isRefundable !== undefined) {
    doc.isRefundable = Boolean(req.body.isRefundable);
  }
  if (req.body?.active !== undefined) doc.active = Boolean(req.body.active);
  await doc.save();
  await audit(req, "head_updated", "FeeNewHead", doc._id, doc.name);
  feeNewMessage(res, "Fee head updated", doc);
});

export const deleteHead = feeNewAsyncHandler(async (req, res) => {
  const schoolId = schoolIdFromReq(req);
  const doc = await ownedOr404(FeeNewHead, req.params.id, schoolId, "Fee head");
  // A head referenced by any fee record must not be deleted; deactivate it.
  const [structures, assignments, dues, concessions, discountRules] =
    await Promise.all([
      FeeNewStructureVersion.countDocuments({
        schoolId,
        "lines.headId": doc._id,
      }).setOptions({ skipSession: true }),
      FeeNewAssignment.countDocuments({
        schoolId,
        "snapshot.lines.headId": doc._id,
      }).setOptions({ skipSession: true }),
      FeeNewDue.countDocuments({ schoolId, headId: doc._id }).setOptions({
        skipSession: true,
      }),
      FeeNewConcession.countDocuments({ schoolId, headId: doc._id }).setOptions({
        skipSession: true,
      }),
      FeeNewDiscountRule.countDocuments({
        schoolId,
        appliesToHeadIds: doc._id,
      }).setOptions({ skipSession: true }),
    ]);
  if (structures + assignments + dues + concessions + discountRules > 0) {
    throw conflict(
      "This fee head is used in fee records. Deactivate it instead of deleting.",
    );
  }
  await doc.deleteOne();
  await audit(req, "head_deleted", "FeeNewHead", doc._id, doc.name);
  feeNewMessage(res, "Fee head deleted");
});

/* ─── Structure versions ──────────────────────────────────────── */

export const listStructures = feeNewAsyncHandler(async (req, res) => {
  const schoolId = schoolIdFromReq(req);
  const paging = parseFeeNewPagination(req.query);
  const filter = { schoolId };
  if (req.query.status) {
    filter.status = validateEnum(
      req.query.status,
      ["Draft", "Published", "Archived"],
      "status",
    );
  }
  if (req.query.targetType) {
    filter.targetType = validateEnum(
      req.query.targetType,
      ["class", "group", "studentGroup"],
      "targetType",
    );
  }
  if (req.query.classId) {
    filter.classId = requireObjectId(req.query.classId, "classId");
  }
  if (req.query.groupId) {
    filter.groupId = requireObjectId(req.query.groupId, "groupId");
  }
  if (req.query.studentGroupId) {
    filter.studentGroupId = requireObjectId(
      req.query.studentGroupId,
      "studentGroupId",
    );
  }
  const [data, total] = await Promise.all([
    FeeNewStructureVersion.find(filter)
      .sort({ createdAt: -1 })
      .skip(paging.skip)
      .limit(paging.limit)
      .lean(),
    FeeNewStructureVersion.countDocuments(filter),
  ]);
  feeNewPaginated(res, { data, total, ...paging });
});

export const getStructure = feeNewAsyncHandler(async (req, res) => {
  const schoolId = schoolIdFromReq(req);
  const doc = await ownedOr404(
    FeeNewStructureVersion,
    req.params.id,
    schoolId,
    "Fee structure version",
  );
  feeNewSuccess(res, doc);
});

async function parseStructureTarget(schoolId, body, academicYear = "") {
  const targetType = validateEnum(
    body?.targetType ||
      (body?.studentGroupId
        ? "studentGroup"
        : body?.groupId
          ? "group"
          : "class"),
    ["class", "group", "studentGroup"],
    "targetType",
    "class",
  );
  if (targetType === "studentGroup") {
    const studentGroupId = requireObjectId(body.studentGroupId, "studentGroupId");
    const group = await StudentGroup.findOne({
      _id: studentGroupId,
      schoolId,
    }).lean();
    if (!group) throw badRequest("Student group was not found");
    if (
      academicYear &&
      group.academicYear &&
      String(group.academicYear) !== String(academicYear)
    ) {
      throw badRequest(
        `Student group belongs to academic year ${group.academicYear}, not ${academicYear}`,
      );
    }
    return { targetType, studentGroupId, classId: null, groupId: null };
  }
  if (targetType === "group") {
    const groupId = requireObjectId(body.groupId, "groupId");
    await ownedOr404(FeeNewGroup, groupId, schoolId, "Fee group");
    return { targetType, groupId, classId: null, studentGroupId: null };
  }
  const classId = requireObjectId(body.classId, "classId");
  await ownedOr404(Class, classId, schoolId, "Class");
  return { targetType, classId, groupId: null, studentGroupId: null };
}

async function parseStructureLines(schoolId, lines, academicYear = "") {
  if (!Array.isArray(lines) || !lines.length) {
    throw badRequest("lines must be a non-empty array");
  }
  const headIds = await validateHeadIds(
    schoolId,
    lines.map((line) => line?.headId),
    "fee heads",
  );
  const headMap = new Map(
    (
      await FeeNewHead.find({ schoolId, _id: { $in: headIds } })
        .select("name serviceType collectionType")
        .lean()
    ).map((head) => [String(head._id), head]),
  );

  return lines.map((line) => {
    const head = headMap.get(String(line.headId));
    const rawAmount =
      line.amountPaise !== undefined && line.amountPaise !== null
        ? line.amountPaise
        : line.amountRupees !== undefined
          ? line.amountRupees
          : line.amount;
    const amountPaise =
      line.amountPaise !== undefined && line.amountPaise !== null
        ? parsePaiseInput(rawAmount, "line amountPaise")
        : parseRupeeInput(rawAmount, "line amount");
    if (amountPaise <= 0) throw badRequest("Each structure line needs a positive total amount");

    const oneTime = head.collectionType === "One Time";
    const frequency = oneTime
      ? null
      : validateEnum(line.frequency, FEE_FREQUENCIES, "frequency", "annually");
    const count = oneTime ? 1 : feeFrequencyMeta(frequency).count;
    const installmentAmountPaise = parseSplit(amountPaise, count)[0];

    const rawDueDay = Number(line.dueDay);
    const dueDay =
      Number.isInteger(rawDueDay) && rawDueDay >= 1 && rawDueDay <= 31
        ? rawDueDay
        : null;
    const dueDate =
      dueDay &&
      feeDueDateForPeriod({
        academicYear,
        dueDay,
        frequency: oneTime ? "annually" : frequency,
        index: 0,
      });
    const legacyDueDate = dueDate ? null : optionalDate(line.dueDate, "line dueDate");
    if (!dueDate && !legacyDueDate) {
      throw badRequest("Each structure line needs a due day between 1 and 31");
    }

    const lateEnabled = Boolean(line.lateFee?.enabled);
    const lateAmountPaise = lateEnabled
      ? parsePaiseInput(line.lateFee?.amountPaise, "late fee amountPaise")
      : 0;
    if (lateEnabled && lateAmountPaise <= 0) {
      throw badRequest("Late fee amount must be greater than zero when enabled");
    }
    const lateFee = {
      enabled: lateEnabled,
      amountPaise: lateAmountPaise,
      frequency: validateEnum(
        line.lateFee?.frequency,
        ["daily", "weekly", "monthly"],
        "late fee frequency",
        "monthly",
      ),
    };

    return {
      headId: head._id,
      headName: head.name,
      serviceType: head.serviceType,
      collectionType: head.collectionType || "Recurring",
      amountPaise,
      frequency,
      installmentAmountPaise,
      dueDay,
      dueDate: dueDate || legacyDueDate,
      lateFee,
      appliesTo: head.appliesTo || "All",
    };
  });
}

const escapeRegex = (value) =>
  String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

async function structureNameExists(schoolId, name, excludeId = null) {
  return FeeNewStructureVersion.exists({
    schoolId,
    name: { $regex: `^${escapeRegex(name)}$`, $options: "i" },
    ...(excludeId
      ? { _id: { $ne: requireObjectId(excludeId, "structure id") } }
      : {}),
  });
}

async function assertStructureNameAvailable(schoolId, name, excludeId = null) {
  const trimmed = requireString(name, "name", { max: 120 }).trim();
  if (await structureNameExists(schoolId, trimmed, excludeId)) {
    throw conflict("A fee structure with this name already exists");
  }
  return trimmed;
}

async function nextRevisionName(schoolId, name) {
  const base = String(name || "Fee Structure").trim() || "Fee Structure";
  for (let revision = 2; revision < 1000; revision += 1) {
    const suffix = ` (Rev ${revision})`;
    const candidate = `${base.slice(0, 120 - suffix.length)}${suffix}`;
    if (!(await structureNameExists(schoolId, candidate))) return candidate;
  }
  throw conflict("Could not generate a unique revision name");
}

export const createStructure = feeNewAsyncHandler(async (req, res) => {
  const schoolId = schoolIdFromReq(req);
  const year = academicYearFromReq(req);
  const target = await parseStructureTarget(schoolId, req.body, year);
  const lines = await parseStructureLines(schoolId, req.body?.lines, year);

  const doc = new FeeNewStructureVersion({
    schoolId,
    academicYear: year,
    ...target,
    name: await assertStructureNameAvailable(schoolId, req.body?.name),
    description: optionalString(req.body?.description),
    status: "Draft",
    version: 0,
    lines,
  });
  await doc.save();
  await audit(req, "structure_created", "FeeNewStructureVersion", doc._id, doc.name);
  feeNewMessage(res, "Draft fee structure created", doc, 201);
});

export const updateStructure = feeNewAsyncHandler(async (req, res) => {
  const schoolId = schoolIdFromReq(req);
  const year = academicYearFromReq(req);
  const doc = await ownedOr404(
    FeeNewStructureVersion,
    req.params.id,
    schoolId,
    "Fee structure version",
  );
  if (String(doc.status).toLowerCase() !== "draft") {
    throw conflict("Only draft fee structure versions can be edited");
  }

  const target = await parseStructureTarget(schoolId, req.body, year);
  const lines = await parseStructureLines(schoolId, req.body?.lines, year);
  doc.academicYear = year;
  doc.targetType = target.targetType;
  doc.classId = target.classId;
  doc.groupId = target.groupId;
  doc.studentGroupId = target.studentGroupId;
  doc.name = await assertStructureNameAvailable(
    schoolId,
    req.body?.name,
    req.params.id,
  );
  if (req.body?.description !== undefined) {
    doc.description = optionalString(req.body.description);
  }
  doc.lines = lines;
  await doc.save();

  await audit(req, "structure_updated", "FeeNewStructureVersion", doc._id, doc.name);
  feeNewMessage(res, "Draft fee structure updated", doc);
});

/** Clone a published structure into an editable draft; published rows stay frozen. */
export const reviseStructure = feeNewAsyncHandler(async (req, res) => {
  const schoolId = schoolIdFromReq(req);
  const year = academicYearFromReq(req);
  const source = await ownedOr404(
    FeeNewStructureVersion,
    req.params.id,
    schoolId,
    "Fee structure version",
  );

  const draft = new FeeNewStructureVersion({
    schoolId,
    academicYear: year,
    targetType: source.targetType,
    classId: source.classId,
    groupId: source.groupId,
    studentGroupId: source.studentGroupId,
    name: await nextRevisionName(schoolId, source.name),
    description: source.description,
    status: "Draft",
    version: 0,
    lines: source.lines.map((line) => ({
      headId: line.headId,
      headName: line.headName,
      serviceType: line.serviceType,
      collectionType: line.collectionType,
      amountPaise: line.amountPaise,
      frequency: line.frequency,
      installmentAmountPaise: line.installmentAmountPaise,
      dueDay: line.dueDay,
      dueDate: line.dueDate,
      lateFee: {
        enabled: Boolean(line.lateFee?.enabled),
        amountPaise: Number(line.lateFee?.amountPaise || 0),
        frequency: line.lateFee?.frequency || "monthly",
      },
      appliesTo: line.appliesTo || "All",
    })),
  });
  await draft.save();

  await audit(
    req,
    "structure_revised",
    "FeeNewStructureVersion",
    draft._id,
    `Draft revision of ${source.name}`,
  );
  feeNewMessage(res, "Draft revision created", draft, 201);
});

export const publishFeeStructure = feeNewAsyncHandler(async (req, res) => {
  const doc = await publishStructure(req, req.params.id);
  feeNewMessage(res, "Fee structure published", doc);
});

/** Make a structure inactive without breaking assignments that still reference it. */
export const archiveFeeStructure = feeNewAsyncHandler(async (req, res) => {
  const schoolId = schoolIdFromReq(req);
  const doc = await ownedOr404(
    FeeNewStructureVersion,
    req.params.id,
    schoolId,
    "Fee structure version",
  );
  if (String(doc.status) === "Archived") {
    feeNewMessage(res, "Fee structure is already archived", doc);
    return;
  }
  await FeeNewStructureVersion.updateOne(
    { _id: doc._id, schoolId },
    { $set: { status: "Archived" } },
  );
  // Unpublishing a structure must remove it from student fees: close its
  // assignments, cancel fully unpaid dues and re-apply the current published
  // structure where one exists.
  const cleanup = await closeAssignmentsForUnpublishedStructure(
    req,
    doc._id,
    "Fee structure unpublished",
  );
  const year = academicYearFromReq(req);
  for (const studentId of cleanup.studentIds) {
    try {
      const student = await Student.findOne({ _id: studentId, schoolId })
        .setOptions({ skipSession: true })
        .populate("classId", "name")
        .lean();
      if (!student) continue;
      const structure = await findApplicablePublishedStructure({
        schoolId,
        academicYear: year,
        student,
      });
      if (!structure) continue;
      await applyPublishedFeeMapping(req, student);
    } catch (error) {
      console.error("[fee-new] re-apply after unpublish failed:", {
        studentId,
        message: error?.message,
      });
    }
  }
  await audit(req, "structure_archived", "FeeNewStructureVersion", doc._id, doc.name);
  feeNewMessage(res, "Fee structure archived", { ...doc.toObject(), status: "Archived" });
});

/** Archived versions return as editable drafts; published versions stay frozen. */
export const restoreFeeStructure = feeNewAsyncHandler(async (req, res) => {
  const schoolId = schoolIdFromReq(req);
  const doc = await ownedOr404(
    FeeNewStructureVersion,
    req.params.id,
    schoolId,
    "Fee structure version",
  );
  if (String(doc.status) !== "Archived") {
    throw badRequest("Only archived fee structures can be restored");
  }
  await FeeNewStructureVersion.updateOne(
    { _id: doc._id, schoolId },
    { $set: { status: "Draft" } },
  );
  await audit(req, "structure_restored", "FeeNewStructureVersion", doc._id, doc.name);
  feeNewMessage(res, "Fee structure restored as draft", { ...doc.toObject(), status: "Draft" });
});

/** Hard-delete is only safe for unused drafts and archived versions. */
export const deleteFeeStructure = feeNewAsyncHandler(async (req, res) => {
  const schoolId = schoolIdFromReq(req);
  const doc = await ownedOr404(
    FeeNewStructureVersion,
    req.params.id,
    schoolId,
    "Fee structure version",
  );
  if (String(doc.status) === "Published") {
    throw badRequest("Published fee structures cannot be deleted. Archive it instead.");
  }
  const assignmentCount = await FeeNewAssignment.countDocuments({
    schoolId,
    structureVersionId: doc._id,
  });
  if (assignmentCount > 0) {
    throw conflict("This fee structure has student assignments. Archive it instead.");
  }
  await FeeNewStructureVersion.deleteOne({ _id: doc._id, schoolId });
  await audit(req, "structure_deleted", "FeeNewStructureVersion", doc._id, doc.name);
  feeNewMessage(res, "Fee structure deleted");
});

/* ─── Installment plans ───────────────────────────────────────── */

export const listPlans = feeNewAsyncHandler(async (req, res) => {
  const schoolId = schoolIdFromReq(req);
  const paging = parseFeeNewPagination(req.query);
  const filter = { schoolId };
  if (req.query.active !== undefined) {
    filter.active = String(req.query.active) === "true";
  }
  if (req.query.mode) {
    filter.mode = validateEnum(req.query.mode, ["overall", "head-wise"], "mode");
  }
  const [data, total] = await Promise.all([
    FeeNewInstallmentPlan.find(filter)
      .sort({ createdAt: -1 })
      .skip(paging.skip)
      .limit(paging.limit)
      .lean(),
    FeeNewInstallmentPlan.countDocuments(filter),
  ]);
  feeNewPaginated(res, { data, total, ...paging });
});

export const createPlan = feeNewAsyncHandler(async (req, res) => {
  const schoolId = schoolIdFromReq(req);
  const year = academicYearFromReq(req);
  const mode = validateEnum(
    req.body?.mode,
    ["overall", "head-wise"],
    "mode",
  );
  if (!mode) throw badRequest("mode is required");
  const lines = await parsePlanLines(schoolId, mode, req.body?.lines);
  const doc = new FeeNewInstallmentPlan({
    schoolId,
    academicYear: year,
    name: requireString(req.body?.name, "name", { max: 120 }),
    description: optionalString(req.body?.description),
    mode,
    lines,
    active: req.body?.active !== false,
  });
  await doc.save();
  await audit(req, "plan_created", "FeeNewInstallmentPlan", doc._id, doc.name);
  feeNewMessage(res, "Installment plan created", doc, 201);
});

export const updatePlan = feeNewAsyncHandler(async (req, res) => {
  const schoolId = schoolIdFromReq(req);
  const doc = await ownedOr404(
    FeeNewInstallmentPlan,
    req.params.id,
    schoolId,
    "Installment plan",
  );
  const mode = req.body?.mode
    ? validateEnum(req.body.mode, ["overall", "head-wise"], "mode")
    : doc.mode;
  if (req.body?.name !== undefined) {
    doc.name = requireString(req.body.name, "name", { max: 120 });
  }
  if (req.body?.description !== undefined) {
    doc.description = optionalString(req.body.description);
  }
  doc.mode = mode;
  if (req.body?.lines !== undefined) {
    doc.lines = await parsePlanLines(schoolId, mode, req.body.lines);
  }
  if (req.body?.active !== undefined) doc.active = Boolean(req.body.active);
  await doc.save();
  await audit(req, "plan_updated", "FeeNewInstallmentPlan", doc._id, doc.name);
  feeNewMessage(res, "Installment plan updated", doc);
});

export const deletePlan = feeNewAsyncHandler(async (req, res) => {
  const schoolId = schoolIdFromReq(req);
  const doc = await ownedOr404(
    FeeNewInstallmentPlan,
    req.params.id,
    schoolId,
    "Installment plan",
  );
  await doc.deleteOne();
  await audit(req, "plan_deleted", "FeeNewInstallmentPlan", doc._id, doc.name);
  feeNewMessage(res, "Installment plan deleted");
});

/* ─── Discount rules ──────────────────────────────────────────── */

export const listDiscountRules = feeNewAsyncHandler(async (req, res) => {
  const schoolId = schoolIdFromReq(req);
  const paging = parseFeeNewPagination(req.query);
  const filter = { schoolId };
  if (req.query.active !== undefined) {
    filter.active = String(req.query.active) === "true";
  }
  const [data, total] = await Promise.all([
    FeeNewDiscountRule.find(filter)
      .sort({ createdAt: -1 })
      .skip(paging.skip)
      .limit(paging.limit)
      .lean(),
    FeeNewDiscountRule.countDocuments(filter),
  ]);
  feeNewPaginated(res, {
    data: data.map(serializeDiscountRule),
    total,
    ...paging,
  });
});

const normalizeDiscountType = (value) => {
  const type = String(value ?? "").trim().toLowerCase();
  if (["percent", "percentage", "%"].includes(type)) return "percent";
  if (["flat", "fixed", "rupees", "rupee"].includes(type)) return "flat";
  throw badRequest("Invalid discount type");
};

const parseDiscountRule = async (schoolId, body, existing = null) => {
  const type = normalizeDiscountType(body?.type ?? existing?.type);

  const valuePaise =
    type === "flat"
      ? body?.valuePaise !== undefined && body?.valuePaise !== null
        ? parsePaiseInput(body.valuePaise, "discount valuePaise")
        : body?.value !== undefined && body?.value !== null && body?.value !== ""
          ? parseRupeeInput(body.value, "discount value")
          : existing?.valuePaise ?? 0
      : null;

  const rateBasisPoints =
    type === "percent"
      ? body?.rateBasisPoints !== undefined &&
        body?.rateBasisPoints !== null &&
        body?.rateBasisPoints !== ""
        ? Number(body.rateBasisPoints)
        : body?.value !== undefined && body?.value !== null && body?.value !== ""
          ? Number(body.value) * 100
          : existing?.rateBasisPoints ?? 0
      : null;

  if (
    type === "percent" &&
    (!Number.isInteger(rateBasisPoints) ||
      rateBasisPoints < 0 ||
      rateBasisPoints > 10000)
  ) {
    throw badRequest("rateBasisPoints must be an integer between 0 and 10000");
  }

  const headValues =
    body?.appliesToHeadIds !== undefined
      ? body.appliesToHeadIds
      : body?.headId !== undefined
        ? body.headId
          ? [body.headId]
          : []
        : undefined;
  const appliesToHeadIds =
    headValues !== undefined
      ? await validateHeadIds(schoolId, headValues, "discount heads")
      : existing?.appliesToHeadIds || [];

  const categoryId =
    body?.categoryId !== undefined
      ? optionalObjectId(body.categoryId, "categoryId")
      : existing?.categoryId || null;
  if (categoryId) {
    await ownedOr404(FeeNewCategory, categoryId, schoolId, "Category");
  }

  const fromDate =
    body?.fromDate !== undefined
      ? optionalDate(body.fromDate, "fromDate")
      : existing?.fromDate || null;
  const toDate =
    body?.toDate !== undefined
      ? optionalDate(body.toDate, "toDate")
      : existing?.toDate || null;
  if (fromDate && toDate && new Date(toDate) < new Date(fromDate)) {
    throw badRequest("toDate cannot be before fromDate");
  }

  return {
    name: body?.name !== undefined
      ? requireString(body.name, "name", { max: 120 })
      : existing?.name,
    description:
      body?.description !== undefined
        ? optionalString(body.description)
        : existing?.description || "",
    type,
    valuePaise,
    rateBasisPoints,
    appliesToHeadIds,
    categoryId,
    requiresApproval:
      body?.requiresApproval !== undefined
        ? Boolean(body.requiresApproval)
        : existing?.requiresApproval ?? false,
    studentCategory:
      body?.studentCategory !== undefined
        ? optionalString(body.studentCategory, { max: 80 })
        : existing?.studentCategory || "",
    fromDate,
    toDate,
    active: body?.active !== undefined ? Boolean(body.active) : existing?.active ?? true,
  };
};

export const createDiscountRule = feeNewAsyncHandler(async (req, res) => {
  const schoolId = schoolIdFromReq(req);
  const year = academicYearFromReq(req);
  const fields = await parseDiscountRule(schoolId, req.body || {});
  if (!fields.name) throw badRequest("name is required");
  const doc = new FeeNewDiscountRule({ schoolId, academicYear: year, ...fields });
  await doc.save();
  await audit(req, "discount_rule_created", "FeeNewDiscountRule", doc._id, doc.name);
  feeNewMessage(res, "Discount rule created", doc, 201);
});

export const updateDiscountRule = feeNewAsyncHandler(async (req, res) => {
  const schoolId = schoolIdFromReq(req);
  const doc = await ownedOr404(
    FeeNewDiscountRule,
    req.params.id,
    schoolId,
    "Discount rule",
  );
  const fields = await parseDiscountRule(schoolId, req.body || {}, doc);
  Object.assign(doc, fields);
  await doc.save();
  await audit(req, "discount_rule_updated", "FeeNewDiscountRule", doc._id, doc.name);
  feeNewMessage(res, "Discount rule updated", doc);
});

export const deleteDiscountRule = feeNewAsyncHandler(async (req, res) => {
  const schoolId = schoolIdFromReq(req);
  const doc = await ownedOr404(
    FeeNewDiscountRule,
    req.params.id,
    schoolId,
    "Discount rule",
  );
  await doc.deleteOne();
  await audit(req, "discount_rule_deleted", "FeeNewDiscountRule", doc._id, doc.name);
  feeNewMessage(res, "Discount rule deleted");
});

/* ─── Discount approval / verification ─────────────────────────── */

export const createFeeNewDiscountApproval = feeNewAsyncHandler(async (req, res) => {
  const doc = await createDiscountApproval(req, req.body || {});
  feeNewMessage(res, "Discount approval request created", doc, 201);
});

export const getFeeNewDiscountApproval = feeNewAsyncHandler(async (req, res) => {
  const doc = await getDiscountApproval(req, req.params.id);
  feeNewSuccess(res, doc);
});

export const listFeeNewDiscountApprovals = feeNewAsyncHandler(async (req, res) => {
  const data = await listDiscountApprovals(req, req.query || {});
  feeNewPaginated(res, { data, total: data.length, page: 1, limit: 100 });
});

export const approveFeeNewDiscountApproval = feeNewAsyncHandler(async (req, res) => {
  const doc = await approveDiscountApproval(req, req.params.id, req.body || {});
  feeNewMessage(res, "Discount approved; verification pending", doc);
});

export const verifyFeeNewDiscountApproval = feeNewAsyncHandler(async (req, res) => {
  const doc = await verifyDiscountApproval(req, req.params.id, req.body || {});
  feeNewMessage(res, "Discount verified", doc);
});

export const rejectFeeNewDiscountApproval = feeNewAsyncHandler(async (req, res) => {
  const doc = await rejectDiscountApproval(req, req.params.id, req.body || {});
  feeNewMessage(res, "Discount request rejected", doc);
});

/* ─── Student concessions ─────────────────────────────────────── */

export const listConcessions = feeNewAsyncHandler(async (req, res) => {
  const schoolId = schoolIdFromReq(req);
  const paging = parseFeeNewPagination(req.query);
  const filter = {
    schoolId,
    ...dateRangeFilter(req.query, "createdAt"),
  };
  if (req.query.studentId) {
    filter.studentId = requireObjectId(req.query.studentId, "studentId");
  }
  if (req.query.classId) {
    filter.classId = requireObjectId(req.query.classId, "classId");
  }
  if (req.query.headId) {
    filter.headId = requireObjectId(req.query.headId, "headId");
  }
  if (req.query.status) {
    filter.status = validateEnum(req.query.status, ["active", "cancelled"], "status");
  }
  const [data, total] = await Promise.all([
    FeeNewConcession.find(filter)
      .sort({ createdAt: -1 })
      .skip(paging.skip)
      .limit(paging.limit)
      .lean(),
    FeeNewConcession.countDocuments(filter),
  ]);
  feeNewPaginated(res, { data, total, ...paging });
});

export const createFeeNewConcession = feeNewAsyncHandler(async (req, res) => {
  const doc = await createConcession(req, req.body || {});
  feeNewMessage(res, "Concession applied to student dues", doc, 201);
});

export const updateFeeNewConcession = feeNewAsyncHandler(async (req, res) => {
  const doc = await updateConcession(req, req.params.id, req.body || {});
  feeNewMessage(res, "Concession updated", doc);
});

export const cancelFeeNewConcession = feeNewAsyncHandler(async (req, res) => {
  const doc = await cancelConcession(req, req.params.id, req.body || {});
  feeNewMessage(res, "Concession cancelled; dues restored", doc);
});

/* ─── Service enrollments ─────────────────────────────────────── */

const validateEnrollmentDates = (startDate, endDate) => {
  if (!startDate) throw badRequest("startDate is required");
  if (endDate && new Date(endDate) < new Date(startDate)) {
    throw badRequest("endDate cannot be before startDate");
  }
};

export const listEnrollments = feeNewAsyncHandler(async (req, res) => {
  const schoolId = schoolIdFromReq(req);
  const paging = parseFeeNewPagination(req.query);
  const filter = { schoolId };
  if (req.query.studentId) {
    filter.studentId = requireObjectId(req.query.studentId, "studentId");
  }
  if (req.query.type) {
    filter.type = validateEnum(req.query.type, ["transport", "hostel"], "type");
  }
  if (req.query.active !== undefined) {
    filter.active = String(req.query.active) === "true";
  }
  const [data, total] = await Promise.all([
    FeeNewServiceEnrollment.find(filter)
      .sort({ startDate: -1 })
      .skip(paging.skip)
      .limit(paging.limit)
      .lean(),
    FeeNewServiceEnrollment.countDocuments(filter),
  ]);
  feeNewPaginated(res, { data, total, ...paging });
});

export const createEnrollment = feeNewAsyncHandler(async (req, res) => {
  const schoolId = schoolIdFromReq(req);
  const year = academicYearFromReq(req);
  const studentId = requireObjectId(req.body?.studentId, "studentId");
  await ownedOr404(Student, studentId, schoolId, "Student");
  const startDate = optionalDate(req.body?.startDate, "startDate");
  const endDate = optionalDate(req.body?.endDate, "endDate");
  validateEnrollmentDates(startDate, endDate);

  const doc = new FeeNewServiceEnrollment({
    schoolId,
    academicYear: year,
    studentId,
    type: validateEnum(req.body?.type, ["transport", "hostel"], "type"),
    route: optionalString(req.body?.route, { max: 120 }),
    bus: optionalString(req.body?.bus, { max: 120 }),
    pickupPoint: optionalString(req.body?.pickupPoint, { max: 120 }),
    hostel: optionalString(req.body?.hostel, { max: 120 }),
    roomType: optionalString(req.body?.roomType, { max: 120 }),
    messPlan: optionalString(req.body?.messPlan, { max: 120 }),
    startDate,
    endDate,
    active: req.body?.active !== false,
    referenceNo: optionalString(req.body?.referenceNo, { max: 120 }),
  });
  await doc.save();
  await audit(req, "enrollment_created", "FeeNewServiceEnrollment", doc._id, doc.type);
  feeNewMessage(res, "Service enrollment created", doc, 201);
});

export const updateEnrollment = feeNewAsyncHandler(async (req, res) => {
  const schoolId = schoolIdFromReq(req);
  const doc = await ownedOr404(
    FeeNewServiceEnrollment,
    req.params.id,
    schoolId,
    "Service enrollment",
  );
  if (req.body?.type !== undefined) {
    doc.type = validateEnum(req.body.type, ["transport", "hostel"], "type");
  }
  if (req.body?.startDate !== undefined) {
    doc.startDate = optionalDate(req.body.startDate, "startDate");
  }
  if (req.body?.endDate !== undefined) {
    doc.endDate = optionalDate(req.body.endDate, "endDate");
  }
  validateEnrollmentDates(doc.startDate, doc.endDate);
  for (const key of ["route", "bus", "pickupPoint", "hostel", "roomType", "messPlan", "referenceNo"]) {
    if (req.body?.[key] !== undefined) {
      doc[key] = optionalString(req.body[key], { max: 120 });
    }
  }
  if (req.body?.active !== undefined) doc.active = Boolean(req.body.active);
  await doc.save();
  await audit(req, "enrollment_updated", "FeeNewServiceEnrollment", doc._id, doc.type);
  feeNewMessage(res, "Service enrollment updated", doc);
});

export const deleteEnrollment = feeNewAsyncHandler(async (req, res) => {
  const schoolId = schoolIdFromReq(req);
  const doc = await ownedOr404(
    FeeNewServiceEnrollment,
    req.params.id,
    schoolId,
    "Service enrollment",
  );
  await doc.deleteOne();
  await audit(req, "enrollment_deleted", "FeeNewServiceEnrollment", doc._id, doc.type);
  feeNewMessage(res, "Service enrollment deleted");
});

/* ─── Assignments ─────────────────────────────────────────────── */

export const listAssignments = feeNewAsyncHandler(async (req, res) => {
  const schoolId = schoolIdFromReq(req);
  const paging = parseFeeNewPagination(req.query);
  const filter = { schoolId };
  if (req.query.studentId) {
    filter.studentId = requireObjectId(req.query.studentId, "studentId");
  }
  if (req.query.classId) {
    filter.classId = requireObjectId(req.query.classId, "classId");
  }
  if (req.query.status) {
    filter["approval.status"] = validateEnum(
      req.query.status,
      ["draft", "pending", "approved", "rejected"],
      "status",
    );
  }
  const [data, total] = await Promise.all([
    FeeNewAssignment.find(filter)
      .sort({ createdAt: -1 })
      .skip(paging.skip)
      .limit(paging.limit)
      .lean(),
    FeeNewAssignment.countDocuments(filter),
  ]);
  feeNewPaginated(res, { data, total, ...paging });
});

export const getAssignment = feeNewAsyncHandler(async (req, res) => {
  const schoolId = schoolIdFromReq(req);
  const doc = await ownedOr404(FeeNewAssignment, req.params.id, schoolId, "Assignment");
  feeNewSuccess(res, doc);
});

export const createFeeNewAssignment = feeNewAsyncHandler(async (req, res) => {
  const doc = await createAssignment(req, req.body || {});
  feeNewMessage(res, "Assignment created as draft", doc, 201);
});

export const updateFeeNewAssignment = feeNewAsyncHandler(async (req, res) => {
  const doc = await updateAssignment(req, req.params.id, req.body || {});
  feeNewMessage(res, "Assignment updated", doc);
});

export const approveFeeNewAssignment = feeNewAsyncHandler(async (req, res) => {
  const doc = await approveAssignment(req, req.params.id);
  const assignment = typeof doc.toObject === "function" ? doc.toObject() : doc;

  let message = "Assignment approved and dues generated";
  try {
    const generated = await generateDues(req, {
      assignmentId: String(doc._id),
    });
    assignment.duesGenerated = generated.generated;
    assignment.duesSkipped = generated.skipped;
    if (generated.generated === 0) {
      message =
        "Assignment approved, but no dues were generated. Check the structure due dates and service enrollments.";
    }
  } catch (error) {
    assignment.duesGenerated = 0;
    assignment.dueGenerationError =
      error?.message || "Due generation failed after approval";
    message = `Assignment approved, but dues could not be generated: ${assignment.dueGenerationError}`;
  }

  feeNewMessage(res, message, assignment);
});

export const bulkAssignFeeNewAssignments = feeNewAsyncHandler(
  async (req, res) => {
    const result = await bulkAssignStructure(req, req.body || {});
    const message = result.failed
      ? `Bulk assignment completed for ${result.total} student(s) with ${result.failed} failure(s)`
      : `Bulk assignment completed: ${result.total} student(s), ${result.duesGenerated} dues generated`;
    feeNewMessage(res, message, result);
  },
);

/* ─── Dues ────────────────────────────────────────────────────── */

export const generateFeeNewDues = feeNewAsyncHandler(async (req, res) => {
  const result = await generateDues(req, req.body || {});
  feeNewMessage(res, "Dues generated", result);
});

export const listDues = feeNewAsyncHandler(async (req, res) => {
  const schoolId = schoolIdFromReq(req);
  const paging = parseFeeNewPagination(req.query);
  const filter = { schoolId };
  // Serialise balances as of the payment date so the fee desk shows exactly
  // what collectFee will validate against on submit.
  const asOf = optionalDate(req.query.paymentDate || req.query.asOf, "paymentDate") || new Date();
  if (req.query.studentId) {
    filter.studentId = requireObjectId(req.query.studentId, "studentId");
  }
  if (req.query.assignmentId) {
    filter.assignmentId = requireObjectId(req.query.assignmentId, "assignmentId");
  }
  if (req.query.status) {
    filter.status = validateEnum(
      req.query.status,
      ["pending", "partial", "paid", "overdue", "cancelled"],
      "status",
    );
  }
  const [data, total] = await Promise.all([
    FeeNewDue.find(filter)
      .sort({ dueDate: 1 })
      .skip(paging.skip)
      .limit(paging.limit)
      .lean(),
    FeeNewDue.countDocuments(filter),
  ]);
  feeNewPaginated(res, {
    data: data.map((due) => serializeDue(due, asOf)),
    total,
    ...paging,
  });
});

/* ─── Ledger ──────────────────────────────────────────────────── */

export const getLedger = feeNewAsyncHandler(async (req, res) => {
  const result = await buildFeeNewReport(req, {
    ...req.query,
    type: "ledger",
    studentId: req.params.studentId,
  });
  feeNewPaginated(res, result);
});

/* ─── Collections / receipts / refunds ────────────────────────── */

export const createCollection = feeNewAsyncHandler(async (req, res) => {
  const payment = await collectFee(req, req.body || {});
  feeNewMessage(res, "Fee collected", payment, 201);
});

export const listCollections = feeNewAsyncHandler(async (req, res) => {
  const schoolId = schoolIdFromReq(req);
  const paging = parseFeeNewPagination(req.query);
  const filter = {
    schoolId,
    ...dateRangeFilter(req.query, "paymentDate"),
  };
  if (req.query.studentId) {
    filter.studentId = requireObjectId(req.query.studentId, "studentId");
  }
  if (req.query.status) {
    filter.status = validateEnum(req.query.status, ["settled", "cancelled"], "status");
  }
  const [data, total] = await Promise.all([
    FeeNewPayment.find(filter)
      .sort({ paymentDate: -1 })
      .skip(paging.skip)
      .limit(paging.limit)
      .lean(),
    FeeNewPayment.countDocuments(filter),
  ]);
  feeNewPaginated(res, { data, total, ...paging });
});

export const getReceipt = feeNewAsyncHandler(async (req, res) => {
  const schoolId = schoolIdFromReq(req);
  const doc = await ownedOr404(FeeNewPayment, req.params.id, schoolId, "Receipt");
  const paymentId = doc._id;

  const [allocations, refunds] = await Promise.all([
    FeeNewPaymentAllocation.find({ schoolId, paymentId })
      .sort({ createdAt: 1 })
      .lean(),
    FeeNewRefund.find({ schoolId, paymentId })
      .sort({ createdAt: -1 })
      .lean(),
  ]);

  const dueIds = [
    ...new Set(
      allocations.map((item) => String(item.dueId || "")).filter(Boolean),
    ),
  ];
  const dues = dueIds.length
    ? await FeeNewDue.find({ schoolId, _id: { $in: dueIds } }).lean()
    : [];
  const dueMap = new Map(dues.map((due) => [String(due._id), due]));

  const headIds = [
    ...new Set(
      [
        ...dues.map((due) => String(due.headId || "")),
        ...allocations.map((item) => String(item.headId || "")),
      ].filter(Boolean),
    ),
  ];
  const heads = headIds.length
    ? await FeeNewHead.find({ schoolId, _id: { $in: headIds } }).lean()
    : [];
  const headMap = new Map(heads.map((head) => [String(head._id), head]));

  const detailAllocations = allocations.map((allocation) => {
    const due = dueMap.get(String(allocation.dueId || ""));
    const head = headMap.get(
      String(allocation.headId || due?.headId || ""),
    );
    return {
      ...allocation,
      headName: String(due?.headName || head?.name || ""),
      dueLabel: due?.label || "",
      dueDate: due?.dueDate || null,
    };
  });

  feeNewSuccess(res, {
    ...(doc.toObject ? doc.toObject() : doc),
    allocations: detailAllocations,
    refunds,
  });
});

/** Read-only fee summary for the logged-in parent's selected child. */
export const getParentFeeSummary = feeNewAsyncHandler(async (req, res) => {
  if (req.user?.loginAs !== "parent") {
    throw forbidden("Parent access only");
  }
  const schoolId = schoolIdFromReq(req);
  const studentId = req.user?.student_id;
  if (!studentId) throw badRequest("Parent student context is missing");

  const student = await Student.findOne({ _id: studentId, schoolId })
    .select("firstName lastName studentId classId sectionId")
    .populate("classId", "name")
    .populate("sectionId", "name")
    .lean();
  if (!student) throw notFound("Student not found");

  const [dues, payments] = await Promise.all([
    FeeNewDue.find({ schoolId, studentId }).sort({ dueDate: 1 }).lean(),
    FeeNewPayment.find({ schoolId, studentId, status: "settled" })
      .sort({ paymentDate: -1 })
      .limit(50)
      .lean(),
  ]);

  const today = new Date();
  const rows = dues
    .map((due) => serializeDue(due))
    .filter((due) => due.status !== "cancelled");
  const outstandingRows = rows.filter((due) => Number(due.outstandingPaise) > 0);
  const overdue = outstandingRows.filter(
    (due) => due.dueDate && new Date(due.dueDate) < today,
  );
  const upcoming = outstandingRows.filter(
    (due) => !due.dueDate || new Date(due.dueDate) >= today,
  );

  const chargedPaise = rows.reduce(
    (sum, due) =>
      sum + Number(due.netPaise || 0) - Number(due.concessionPaise || 0),
    0,
  );
  const paidPaise = rows.reduce(
    (sum, due) =>
      sum +
      Number(due.paidPaise || 0) +
      Number(due.lateFeePaidPaise || 0) -
      Number(due.refundedPaise || 0) -
      Number(due.lateFeeRefundedPaise || 0),
    0,
  );
  const outstandingPaise = outstandingRows.reduce(
    (sum, due) => sum + Number(due.outstandingPaise || 0),
    0,
  );

  const shapeDue = (due) => ({
    id: due._id,
    headName: due.headName,
    label: due.label,
    dueDate: due.dueDate,
    outstandingPaise: Number(due.outstandingPaise || 0),
    status: due.status,
  });

  feeNewSuccess(res, {
    student: {
      id: student._id,
      name: `${student.firstName || ""} ${student.lastName || ""}`.trim(),
      admissionNumber: student.studentId || "",
      className: student.classId?.name || "",
      sectionName: student.sectionId?.name || "",
    },
    summary: {
      chargedPaise,
      paidPaise,
      outstandingPaise,
      overdueCount: overdue.length,
      upcomingCount: upcoming.length,
    },
    upcoming: upcoming.slice(0, 10).map(shapeDue),
    overdue: overdue.slice(0, 10).map(shapeDue),
    receipts: payments.map((payment) => ({
      id: payment._id,
      receiptNo: payment.receiptNo,
      paymentDate: payment.paymentDate,
      amountPaise: Number(payment.amountPaise || 0),
      paymentMode: payment.paymentMode,
      referenceNo: payment.referenceNo || payment.utr || "",
      refundedPaise: Number(payment.refundedPaise || 0),
    })),
  });
});

export const cancelFeeNewReceipt = feeNewAsyncHandler(async (req, res) => {
  const doc = await cancelReceipt(req, req.params.id, req.body || {});
  feeNewMessage(res, "Receipt cancelled", doc);
});

export const createFeeNewRefund = feeNewAsyncHandler(async (req, res) => {
  const doc = await createRefund(req, req.body || {});
  feeNewMessage(res, "Approval request sent", doc, 201);
});

export const approveFeeNewRefund = feeNewAsyncHandler(async (req, res) => {
  const doc = await approveRefund(req, req.params.id, req.body || {});
  feeNewMessage(res, "Refund approved and processed", doc);
});

export const rejectFeeNewRefund = feeNewAsyncHandler(async (req, res) => {
  const doc = await rejectRefund(req, req.params.id, req.body || {});
  feeNewMessage(res, "Refund request rejected", doc);
});

export const listRefunds = feeNewAsyncHandler(async (req, res) => {
  const schoolId = schoolIdFromReq(req);
  const paging = parseFeeNewPagination(req.query);
  const filter = { schoolId, ...dateRangeFilter(req.query, "createdAt") };
  const [data, total] = await Promise.all([
    FeeNewRefund.find(filter)
      .sort({ createdAt: -1 })
      .skip(paging.skip)
      .limit(paging.limit)
      .lean(),
    FeeNewRefund.countDocuments(filter),
  ]);
  feeNewPaginated(res, { data, total, ...paging });
});

/* ─── Reports / audit ─────────────────────────────────────────── */

export const getReports = feeNewAsyncHandler(async (req, res) => {
  const result = await buildFeeNewReport(req, req.query || {});
  feeNewPaginated(res, result);
});

export const getAudit = feeNewAsyncHandler(async (req, res) => {
  const result = await buildFeeNewReport(req, {
    ...req.query,
    type: "audit",
  });
  feeNewPaginated(res, result);
});

/** POST /demo/seed — idempotent sample data for the merged fee workspace. */
export const seedFeeNewDemoData = feeNewAsyncHandler(async (req, res) => {
  const result = await seedMergedDemoData(req);
  feeNewSuccess(res, result);
});

/** Exported for reuse by tests / future services. */
export const feeNewControllerActor = actorFromReq;
