/**
 * Centralised student-group assignment + fee automation.
 *
 * Groups are class-wise and academic-year-wise. A student's Hostel / Day
 * Boarding / Transport choices map to one of five canonical group types. When
 * a group changes, the service records effective-dated history and applies the
 * published fee mapping (student-group first, then class, then class-set fee
 * group) so the student's dues appear without a manual assignment step.
 */
import mongoose from "mongoose";

import Class from "../models/class.js";
import FeeNewAssignment from "../models/feeNewAssignment.js";
import FeeNewDue from "../models/feeNewDue.js";
import FeeNewGroup from "../models/feeNewGroup.js";
import FeeNewServiceEnrollment from "../models/feeNewServiceEnrollment.js";
import FeeNewStructureVersion from "../models/feeNewStructureVersion.js";
import Student from "../models/student.js";
import StudentGroup from "../models/studentGroup.js";
import StudentGroupMembership from "../models/studentGroupMembership.js";
import StudentGroupSetting from "../models/studentGroupSetting.js";
import { Bus, TransportRoute } from "../models/transport.js";

import {
  DEFAULT_ENABLED_GROUP_TYPES,
  STUDENT_GROUP_SOURCES,
  STUDENT_GROUP_TYPES,
  STUDENT_GROUP_TYPE_BY_CODE,
  STUDENT_GROUP_TYPE_CODES,
  STUDENT_GROUP_TYPE_LABEL,
  resolveStudentGroupType,
  studentGroupName,
} from "../constants/studentGroups.js";
import {
  academicYearFromReq,
  actorFromReq,
  badRequest,
  notFound,
  optionalDate,
  optionalObjectId,
  optionalString,
  requireObjectId,
  requireString,
  schoolIdFromReq,
} from "../utils/feeNewUtils.js";
import {
  approveAssignment,
  createAssignment,
  generateDues,
  writeFeeNewAudit,
} from "./feeNewService.js";

const ACTIVE_STUDENT_FILTER = {
  $or: [{ isActive: true }, { isActive: { $exists: false } }],
};

const escapeRegex = (value) =>
  String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const asBoolean = (value, fallback = false) => {
  if (value === undefined || value === null || value === "") return fallback;
  if (typeof value === "boolean") return value;
  const text = String(value).trim().toLowerCase();
  if (["true", "1", "yes", "y", "opted", "enabled"].includes(text)) return true;
  if (["false", "0", "no", "n", "not opted", "disabled"].includes(text)) {
    return false;
  }
  return fallback;
};

const normalizeGroupTypes = (values, fallback = DEFAULT_ENABLED_GROUP_TYPES) => {
  if (!Array.isArray(values) || values.length === 0) return [...fallback];
  const allowed = new Set(STUDENT_GROUP_TYPE_CODES);
  const invalid = values.filter((value) => !allowed.has(String(value)));
  if (invalid.length) throw badRequest("Invalid student group category");
  return [...new Set(values.map(String))];
};

export function studentGroupPreferences(student = {}) {
  return {
    hostelOpted: asBoolean(student.hostelOpted, false),
    dayBoardingOpted: asBoolean(student.dayBoardingOpted, false),
    transportOpted: asBoolean(
      student.transportOpted,
      Boolean(student.transport),
    ),
    confirmed: Boolean(student.groupPreferencesConfirmed),
  };
}

export function groupTypeForStudent(student = {}) {
  const prefs = studentGroupPreferences(student);
  const resolved = resolveStudentGroupType(prefs);
  return { ...prefs, ...resolved };
}

export async function readStudentGroupSettings(schoolId) {
  const doc = await StudentGroupSetting.findOne({ schoolId }).lean();
  return {
    enabledGroupTypes:
      doc?.enabledGroupTypes?.length
        ? doc.enabledGroupTypes
        : [...DEFAULT_ENABLED_GROUP_TYPES],
    autoAssign: doc?.autoAssign !== false,
    autoApplyFeeMapping: doc?.autoApplyFeeMapping !== false,
  };
}

export async function updateStudentGroupSettings(req, body = {}) {
  const schoolId = schoolIdFromReq(req);
  const current = await readStudentGroupSettings(schoolId);
  const enabledGroupTypes =
    body.enabledGroupTypes === undefined
      ? current.enabledGroupTypes
      : normalizeGroupTypes(body.enabledGroupTypes);

  const doc = await StudentGroupSetting.findOneAndUpdate(
    { schoolId },
    {
      $set: {
        enabledGroupTypes,
        autoAssign:
          body.autoAssign === undefined
            ? current.autoAssign
            : asBoolean(body.autoAssign, true),
        autoApplyFeeMapping:
          body.autoApplyFeeMapping === undefined
            ? current.autoApplyFeeMapping
            : asBoolean(body.autoApplyFeeMapping, true),
        updatedBy: actorFromReq(req),
      },
    },
    { new: true, upsert: true, setDefaultsOnInsert: true },
  ).lean();

  await writeFeeNewAudit(req, {
    action: "student_group_settings_updated",
    entityType: "StudentGroupSetting",
    entityId: doc._id,
    summary: `Enabled categories: ${enabledGroupTypes.join(", ")}`,
  });
  return doc;
}

async function getClassDoc(schoolId, classId) {
  const klass = await Class.findOne({ _id: classId, schoolId }, "name").lean();
  if (!klass) throw badRequest("Class not found for this school");
  return klass;
}

/** Idempotent get-or-create for one class/year/category. */
export async function ensureStudentGroup(
  req,
  { schoolId, academicYear, classId, groupType },
) {
  if (!STUDENT_GROUP_TYPE_BY_CODE.has(groupType)) {
    throw badRequest("Invalid student group category");
  }
  const klass = await getClassDoc(schoolId, classId);
  const name = studentGroupName({
    className: klass.name,
    groupType,
    academicYear,
  });
  try {
    return await StudentGroup.findOneAndUpdate(
      { schoolId, academicYear, classId, groupType },
      {
        $setOnInsert: {
          schoolId,
          academicYear,
          classId,
          groupType,
          name,
          status: "Active",
          createdBy: actorFromReq(req),
        },
        $set: { updatedBy: actorFromReq(req) },
      },
      { new: true, upsert: true, setDefaultsOnInsert: true },
    ).lean();
  } catch (error) {
    if (error?.code === 11000) {
      return StudentGroup.findOne({
        schoolId,
        academicYear,
        classId,
        groupType,
      }).lean();
    }
    throw error;
  }
}

export async function generateStudentGroups(req, body = {}) {
  const schoolId = schoolIdFromReq(req);
  const year = String(body.academicYear || academicYearFromReq(req)).trim();
  const settings = await readStudentGroupSettings(schoolId);
  // An explicit category list from the screen is authoritative: generate only
  // those categories, never fall back to the saved configuration when empty.
  const requestedTypes =
    body.groupTypes !== undefined ? body.groupTypes : body.categories;
  let groupTypes;
  if (requestedTypes !== undefined) {
    if (!Array.isArray(requestedTypes) || requestedTypes.length === 0) {
      throw badRequest("Select at least one student group category");
    }
    groupTypes = normalizeGroupTypes(requestedTypes);
  } else {
    groupTypes = normalizeGroupTypes(undefined, settings.enabledGroupTypes);
  }

  let classes = [];
  if (Array.isArray(body.classIds) && body.classIds.length) {
    const classIds = body.classIds.map((id) => requireObjectId(id, "classId"));
    classes = await Class.find(
      { _id: { $in: classIds }, schoolId },
      "name",
    ).lean();
    if (classes.length !== classIds.length) {
      throw badRequest("One or more selected classes are invalid");
    }
  } else {
    classes = await Class.find({ schoolId, status: "Active" }, "name").lean();
  }
  if (!classes.length) throw badRequest("Create a class before generating student groups");

  let created = 0;
  let updated = 0;
  const groups = [];
  for (const klass of classes) {
    for (const groupType of groupTypes) {
      const existing = await StudentGroup.findOne({
        schoolId,
        academicYear: year,
        classId: klass._id,
        groupType,
      }).lean();
      const group = await ensureStudentGroup(req, {
        schoolId,
        academicYear: year,
        classId: klass._id,
        groupType,
      });
      if (existing) updated += 1;
      else created += 1;
      groups.push(group);
    }
  }

  await writeFeeNewAudit(req, {
    action: "student_groups_generated",
    entityType: "StudentGroup",
    entityId: year,
    summary: `Generated ${groups.length} group(s) for ${classes.length} class(es); ${created} new`,
  });

  return {
    academicYear: year,
    created,
    updated,
    groups,
    classCount: classes.length,
    groupTypeCount: groupTypes.length,
  };
}

export async function listStudentGroups(schoolId, filters = {}) {
  const year = String(filters.academicYear || "").trim();
  const query = { schoolId, status: { $ne: "Archived" } };
  if (year) query.academicYear = year;
  if (filters.classId) {
    query.classId = requireObjectId(filters.classId, "classId");
  }

  const groups = await StudentGroup.find(query)
    .sort({ academicYear: -1, classId: 1, groupType: 1 })
    .lean();
  if (!groups.length) return [];

  const [classes, counts, membershipCounts] = await Promise.all([
    Class.find(
      { _id: { $in: groups.map((group) => group.classId) }, schoolId },
      "name",
    ).lean(),
    Student.aggregate([
      {
        $match: {
          schoolId: new mongoose.Types.ObjectId(String(schoolId)),
          studentGroupId: { $in: groups.map((group) => group._id) },
        },
      },
      { $group: { _id: "$studentGroupId", count: { $sum: 1 } } },
    ]),
    StudentGroupMembership.aggregate([
      {
        $match: {
          schoolId: new mongoose.Types.ObjectId(String(schoolId)),
          groupId: { $in: groups.map((group) => group._id) },
          status: "Active",
        },
      },
      { $group: { _id: "$groupId", count: { $sum: 1 } } },
    ]),
  ]);

  const classNameById = new Map(
    classes.map((klass) => [String(klass._id), klass.name]),
  );
  const studentCountByGroup = new Map(
    counts.map((row) => [String(row._id), row.count]),
  );
  const membershipCountByGroup = new Map(
    membershipCounts.map((row) => [String(row._id), row.count]),
  );

  return groups.map((group) => ({
    ...group,
    className:
      classNameById.get(String(group.classId)) || group.name || "Unknown class",
    groupTypeLabel: STUDENT_GROUP_TYPE_LABEL(group.groupType),
    studentCount: studentCountByGroup.get(String(group._id)) || 0,
    membershipCount: membershipCountByGroup.get(String(group._id)) || 0,
  }));
}

function studentYearFilter(year) {
  if (!year) return {};
  return {
    $or: [
      { academicYear: year },
      { academicYear: "" },
      { academicYear: null },
      { academicYear: { $exists: false } },
    ],
  };
}

export async function listStudentGroupStudents(schoolId, filters = {}) {
  const page = Math.max(1, Number(filters.page) || 1);
  const limit = Math.min(200, Math.max(1, Number(filters.limit) || 50));
  const year = String(filters.academicYear || "").trim();

  // Keep active-student, academic-year and caller conditions in `$and`.
  // Using a single `$or` would overwrite the active-student filter when a
  // session is selected, and Mongo cannot hold two `$or` keys on one object.
  const andFilters = [
    { $or: [...ACTIVE_STUDENT_FILTER.$or] },
  ];
  const query = { schoolId, $and: andFilters };
  if (filters.classId) query.classId = requireObjectId(filters.classId, "classId");
  if (year) andFilters.push(studentYearFilter(year));
  if (filters.groupId) {
    query.studentGroupId = requireObjectId(filters.groupId, "groupId");
  }
  const assignmentStatus = String(filters.assignmentStatus || "").trim();
  if (assignmentStatus === "unassigned") {
    // Older students predate `groupAssignmentStatus`. They are displayed as
    // Unassigned in the UI and must match this filter too; missing/null/""
    // must not fall through to an exact-match query.
    andFilters.push({
      $or: [
        { groupAssignmentStatus: "unassigned" },
        { groupAssignmentStatus: null },
        { groupAssignmentStatus: { $exists: false } },
        { groupAssignmentStatus: "" },
      ],
    });
  } else if (assignmentStatus) {
    query.groupAssignmentStatus = assignmentStatus;
  }
  if (filters.search) {
    const rx = new RegExp(escapeRegex(String(filters.search).trim()), "i");
    andFilters.push({
      $or: [
        { firstName: rx },
        { lastName: rx },
        { studentId: rx },
        { fatherName: rx },
        { motherName: rx },
      ],
    });
  }

  const [students, total] = await Promise.all([
    Student.find(query)
      .setOptions({ skipSession: true })
      .sort({ firstName: 1, lastName: 1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate("classId", "name")
      .lean(),
    Student.countDocuments(query).setOptions({ skipSession: true }),
  ]);

  const studentIds = students.map((student) => student._id);
  const [dueTotals, structures] = await Promise.all([
    studentIds.length
      ? FeeNewDue.aggregate([
          {
            $match: {
              schoolId: new mongoose.Types.ObjectId(String(schoolId)),
              studentId: { $in: studentIds },
              status: { $in: ["pending", "overdue", "late"] },
            },
          },
          {
            $group: {
              _id: "$studentId",
              duePaise: { $sum: "$outstandingPaise" },
              count: { $sum: 1 },
            },
          },
        ])
      : [],
    FeeNewStructureVersion.find({
      _id: {
        $in: students
          .map((student) => student.groupFeeStructureId)
          .filter(Boolean),
      },
    })
      .select("name version academicYear targetType")
      .lean(),
  ]);
  const dueByStudent = new Map(
    dueTotals.map((row) => [String(row._id), row]),
  );
  const structureById = new Map(
    structures.map((structure) => [String(structure._id), structure]),
  );

  const data = students.map((student) => {
    const prefs = groupTypeForStudent(student);
    const fee = dueByStudent.get(String(student._id));
    return {
      ...student,
      className: student.classId?.name || "",
      classId: student.classId?._id || student.classId,
      groupTypeLabel: student.studentGroupType
        ? STUDENT_GROUP_TYPE_LABEL(student.studentGroupType)
        : "",
      expectedGroupType: prefs.code,
      expectedGroupTypeLabel: STUDENT_GROUP_TYPE_LABEL(prefs.code),
      preferenceError: prefs.error,
      transportLabel: student.transport ? "Transport route assigned" : "",
      duePaise: fee?.duePaise || 0,
      dueCount: fee?.count || 0,
      feeStructure: student.groupFeeStructureId
        ? structureById.get(String(student.groupFeeStructureId)) || null
        : null,
    };
  });

  return { data, total, page, limit };
}

function parsePreferences(body = {}, existing = {}) {
  return {
    hostelOpted:
      body.hostelOpted === undefined
        ? asBoolean(existing.hostelOpted, false)
        : asBoolean(body.hostelOpted, false),
    dayBoardingOpted:
      body.dayBoardingOpted === undefined
        ? asBoolean(existing.dayBoardingOpted, false)
        : asBoolean(body.dayBoardingOpted, false),
    transportOpted:
      body.transportOpted === undefined
        ? asBoolean(existing.transportOpted, Boolean(existing.transport))
        : asBoolean(body.transportOpted, false),
  };
}

async function closeActiveMemberships({
  schoolId,
  studentId,
  academicYear,
  effectiveFrom,
}) {
  await StudentGroupMembership.updateMany(
    {
      schoolId,
      studentId,
      academicYear,
      status: "Active",
    },
    {
      $set: {
        status: "Closed",
        effectiveTo: effectiveFrom,
      },
    },
  );
}

async function recordAssignment({
  req,
  schoolId,
  academicYear,
  student,
  group,
  effectiveFrom,
  source,
  overrideFlag,
  reason,
}) {
  await closeActiveMemberships({
    schoolId,
    studentId: student._id,
    academicYear,
    effectiveFrom,
  });

  const membership = await StudentGroupMembership.create({
    schoolId,
    academicYear,
    studentId: student._id,
    groupId: group._id,
    groupType: group.groupType,
    classId: group.classId,
    effectiveFrom,
    status: "Active",
    source,
    overrideFlag,
    reason,
    assignedBy: actorFromReq(req),
    assignedAt: new Date(),
  });

  const updated = await Student.findOneAndUpdate(
    { _id: student._id, schoolId },
    {
      $set: {
        studentGroupId: group._id,
        studentGroupType: group.groupType,
        studentGroupName: group.name,
        groupAssignmentStatus: "assigned",
        groupAssignmentSource: source,
        groupAssignedAt: new Date(),
        groupEffectiveFrom: effectiveFrom,
        groupFeeError: "",
      },
    },
    { new: true },
  )
    .setOptions({ skipSession: true })
    .populate("classId", "name")
    .lean();

  return { membership, student: updated };
}

/**
 * Find the published mapping that applies to this student:
 * student-group mapping > class mapping > class-set fee group mapping.
 */
export async function findApplicablePublishedStructure({
  schoolId,
  academicYear,
  student,
}) {
  const base = {
    schoolId,
    academicYear,
    status: "Published",
  };

  // `student` may come from a populated query (classId/studentGroupId are
  // documents) or a plain one (ObjectIds). Always compare by id.
  const studentGroupId = student.studentGroupId?._id || student.studentGroupId;
  const classId = student.classId?._id || student.classId;

  if (studentGroupId) {
    const groupStructure = await FeeNewStructureVersion.findOne({
      ...base,
      targetType: "studentGroup",
      studentGroupId,
    })
      .sort({ version: -1 })
      .lean();
    if (groupStructure) return groupStructure;
  }

  if (classId) {
    const classStructure = await FeeNewStructureVersion.findOne({
      ...base,
      classId,
      // `targetType` was added after the first structures were written. Older
      // rows rely on the schema default ("class"), but MongoDB does not apply
      // schema defaults to query filters, so match an explicit class value or
      // a missing/null field for legacy rows.
      $or: [
        { targetType: "class" },
        { targetType: null },
        { targetType: { $exists: false } },
      ],
    })
      .sort({ version: -1 })
      .lean();
    if (classStructure) return classStructure;

    const feeGroups = await FeeNewGroup.find(
      { schoolId, active: true, classIds: classId },
      "_id",
    ).lean();
    if (feeGroups.length) {
      const groupStructure = await FeeNewStructureVersion.findOne({
        ...base,
        targetType: "group",
        groupId: { $in: feeGroups.map((group) => group._id) },
      })
        .sort({ version: -1 })
        .lean();
      if (groupStructure) return groupStructure;
    }
  }

  return null;
}

/**
 * Create/approve an assignment for the published mapping and generate dues.
 * Re-running is safe: due generation upserts by assignment/head/plan-line.
 */
export async function applyPublishedFeeMapping(
  req,
  student,
  { customAdjustments = [] } = {},
) {
  const schoolId = schoolIdFromReq(req);
  const year = academicYearFromReq(req);
  const structure = await findApplicablePublishedStructure({
    schoolId,
    academicYear: year,
    student,
  });

  if (!structure) {
    await Student.updateOne(
      { _id: student._id, schoolId },
      {
        $set: {
          groupFeeStatus: "needs_mapping",
          groupFeeStructureId: null,
          groupFeeError: "",
        },
      },
    ).setOptions({ skipSession: true });
    return { status: "needs_mapping", structure: null, assignment: null };
  }

  let assignment = await FeeNewAssignment.findOne({
    schoolId,
    studentId: student._id,
    structureVersionId: structure._id,
  });

  if (!assignment) {
    assignment = await createAssignment(req, {
      studentId: student._id,
      classId: student.classId?._id || student.classId,
      structureVersionId: structure._id,
      optionalHeadIds: [],
      discounts: [],
      customAdjustments,
    });
  }
  if (assignment.approval?.status !== "approved") {
    assignment = await approveAssignment(req, assignment._id);
  }

  const generated = await generateDues(req, {
    assignmentId: String(assignment._id),
  });

  await Student.updateOne(
    { _id: student._id, schoolId },
    {
      $set: {
        groupFeeStatus: "generated",
        groupFeeStructureId: structure._id,
        groupFeeError: "",
      },
    },
  ).setOptions({ skipSession: true });

  return {
    status: "generated",
    structure,
    assignment,
    generated,
  };
}

export async function assignStudentToGroup(req, studentId, body = {}) {
  const schoolId = schoolIdFromReq(req);
  const year = academicYearFromReq(req);
  const student = await Student.findOne({
    _id: requireObjectId(studentId, "studentId"),
    schoolId,
  })
    .setOptions({ skipSession: true })
    .populate("classId", "name")
    .lean();
  if (!student) throw notFound("Student not found");

  const groupYear = String(body.academicYear || student.academicYear || year).trim();
  if (!student.classId) {
    await Student.updateOne(
      { _id: student._id, schoolId },
      {
        $set: {
          groupAssignmentStatus: "needs_review",
          groupFeeStatus: "not_started",
          groupFeeError: "Student has no class assigned",
        },
      },
    ).setOptions({ skipSession: true });
    return {
      status: "needs_review",
      reason: "Student has no class assigned",
      student,
    };
  }

  const source = STUDENT_GROUP_SOURCES.includes(body.source)
    ? body.source
    : "Admin Override";
  const effectiveFrom = optionalDate(body.effectiveDate, "effectiveDate") || new Date();
  const overrideGroupId = optionalObjectId(body.groupId, "groupId");

  let group = null;
  let overrideFlag = false;
  let resolved = null;

  if (overrideGroupId) {
    group = await StudentGroup.findOne({
      _id: overrideGroupId,
      schoolId,
    }).lean();
    if (!group) throw badRequest("Selected student group was not found");
    if (String(group.classId) !== String(student.classId?._id || student.classId)) {
      throw badRequest("Selected group belongs to a different class");
    }
    overrideFlag = true;
    resolved = {
      code: group.groupType,
      error: "",
      hostelOpted: asBoolean(student.hostelOpted, false),
      dayBoardingOpted: asBoolean(student.dayBoardingOpted, false),
      transportOpted: asBoolean(student.transportOpted, Boolean(student.transport)),
    };
  } else {
    resolved = groupTypeForStudent(student);
    if (resolved.error) {
      await Student.updateOne(
        { _id: student._id, schoolId },
        {
          $set: {
            groupAssignmentStatus: "needs_review",
            groupAssignmentSource: source,
            groupFeeError: resolved.error,
          },
        },
      ).setOptions({ skipSession: true });
      return { status: "needs_review", reason: resolved.error, student };
    }
    group = await ensureStudentGroup(req, {
      schoolId,
      academicYear: groupYear,
      classId: student.classId?._id || student.classId,
      groupType: resolved.code,
    });
  }

  const recorded = await recordAssignment({
    req,
    schoolId,
    academicYear: groupYear,
    student,
    group,
    effectiveFrom,
    source,
    overrideFlag,
    reason: optionalString(body.reason, { max: 300 }),
  });

  let fee = { status: "not_started" };
  const settings = await readStudentGroupSettings(schoolId);

  // Make sure transport / hostel enrollments reflect the resolved preferences
  // before any fee mapping runs. This covers create/update, the new-fee
  // preferences screen, bulk assignment and reconciliation alike.
  try {
    await syncStudentServiceEnrollments(req, recorded.student);
  } catch (enrollmentError) {
    console.error("[student-groups] service enrollment sync failed:", {
      studentId: String(student._id),
      message: enrollmentError?.message,
    });
  }

  if (settings.autoApplyFeeMapping) {
    try {
      fee = await applyPublishedFeeMapping(req, recorded.student, {
        customAdjustments: body.customAdjustments || [],
      });
    } catch (error) {
      fee = {
        status: "failed",
        error: error?.message || "Could not apply the published fee mapping",
      };
      await Student.updateOne(
        { _id: student._id, schoolId },
        {
          $set: {
            groupFeeStatus: "failed",
            groupFeeError: fee.error,
          },
        },
      ).setOptions({ skipSession: true });
    }
  }

  await writeFeeNewAudit(req, {
    action: "student_group_assigned",
    entityType: "StudentGroupMembership",
    entityId: recorded.membership._id,
    summary: `${student.firstName || ""} ${student.lastName || ""}`.trim()
      ? `Assigned ${student.firstName || ""} ${student.lastName || ""}`.trim() +
        ` to ${group.name}`
      : `Assigned student to ${group.name}`,
  });

  return {
    status: "assigned",
    student: recorded.student,
    group,
    membership: recorded.membership,
    fee,
    source,
    effectiveFrom,
  };
}

export async function updateStudentPreferences(req, studentId, body = {}) {
  const schoolId = schoolIdFromReq(req);
  const student = await Student.findOne({
    _id: requireObjectId(studentId, "studentId"),
    schoolId,
  })
    .setOptions({ skipSession: true })
    .lean();
  if (!student) throw notFound("Student not found");

  const prefs = parsePreferences(body, student);
  // Keep the student record's residence type in step with the fee desk's
  // choices. Without this a hostel choice made on the fee desk would be
  // silently reverted by the next admission-form save ("Day Scholar").
  const studentType = prefs.hostelOpted
    ? "Hosteller"
    : prefs.dayBoardingOpted
      ? "Day Boarder"
      : ["Hosteller", "Boarder", "Day Boarder"].includes(student.studentType)
        ? "Day Scholar"
        : student.studentType || "Day Scholar";
  await Student.updateOne(
    { _id: student._id, schoolId },
    {
      $set: {
        ...prefs,
        studentType,
        groupPreferencesConfirmed: true,
      },
    },
  ).setOptions({ skipSession: true });

  const updated = await Student.findOne({ _id: student._id, schoolId })
    .setOptions({ skipSession: true })
    .lean();

  let assignment = null;
  if (body.assign !== false) {
    assignment = await assignStudentToGroup(req, student._id, {
      effectiveDate: body.effectiveDate,
      reason: body.reason || "Student preferences updated",
      source: body.source || "Student Profile",
      groupId: body.groupId,
      academicYear: body.academicYear,
    });
  }

  return { student: updated, assignment };
}

export async function assignStudentsBulk(req, body = {}) {
  const schoolId = schoolIdFromReq(req);
  const year = String(body.academicYear || academicYearFromReq(req)).trim();
  const query = { schoolId, ...ACTIVE_STUDENT_FILTER, ...studentYearFilter(year) };
  if (body.classId) query.classId = requireObjectId(body.classId, "classId");
  if (body.groupId) query.studentGroupId = requireObjectId(body.groupId, "groupId");
  if (Array.isArray(body.studentIds) && body.studentIds.length) {
    query._id = {
      $in: body.studentIds.map((id) => requireObjectId(id, "studentId")),
    };
  }
  if (body.onlyPending !== false) {
    query.groupAssignmentStatus = { $ne: "assigned" };
  }

  const students = await Student.find(query)
    .setOptions({ skipSession: true })
    .select("_id firstName lastName studentId")
    .limit(Math.min(500, Math.max(1, Number(body.limit) || 500)))
    .lean();

  const results = [];
  for (const student of students) {
    try {
      const result = await assignStudentToGroup(req, student._id, {
        effectiveDate: body.effectiveDate,
        reason: body.reason || "Bulk student-group assignment",
        source: body.source || "System Reconciliation",
        academicYear: year,
      });
      results.push({
        studentId: student._id,
        admissionNumber: student.studentId,
        name: `${student.firstName || ""} ${student.lastName || ""}`.trim(),
        status: result.status,
        group: result.group?.name || "",
        feeStatus: result.fee?.status || "",
        reason: result.reason || "",
      });
    } catch (error) {
      results.push({
        studentId: student._id,
        admissionNumber: student.studentId,
        name: `${student.firstName || ""} ${student.lastName || ""}`.trim(),
        status: "error",
        reason: error?.message || "Assignment failed",
      });
    }
  }

  return {
    total: students.length,
    assigned: results.filter((row) => row.status === "assigned").length,
    needsReview: results.filter((row) => row.status === "needs_review").length,
    failed: results.filter((row) => row.status === "error").length,
    results,
  };
}

/**
 * Preview/apply reconciliation: compare stored group with the group derived
 * from current preferences. Applying uses the normal assignment path so fee
 * mappings are refreshed and history is retained.
 */
export async function reconcileStudentGroups(req, body = {}) {
  const schoolId = schoolIdFromReq(req);
  const year = String(body.academicYear || academicYearFromReq(req)).trim();
  const query = { schoolId, ...ACTIVE_STUDENT_FILTER, ...studentYearFilter(year) };
  if (body.classId) query.classId = requireObjectId(body.classId, "classId");

  const students = await Student.find(query)
    .setOptions({ skipSession: true })
    .select(
      "_id firstName lastName studentId classId hostelOpted dayBoardingOpted transportOpted transport studentGroupId studentGroupType groupAssignmentStatus",
    )
    .populate("classId", "name")
    .lean();

  const mismatches = [];
  for (const student of students) {
    const expected = groupTypeForStudent(student);
    const currentType = student.studentGroupType || "";
    if (expected.error || expected.code !== currentType || !student.studentGroupId) {
      mismatches.push({
        studentId: student._id,
        admissionNumber: student.studentId,
        name: `${student.firstName || ""} ${student.lastName || ""}`.trim(),
        className: student.classId?.name || "",
        currentGroupType: currentType,
        currentGroupTypeLabel: currentType
          ? STUDENT_GROUP_TYPE_LABEL(currentType)
          : "Unassigned",
        expectedGroupType: expected.code,
        expectedGroupTypeLabel: STUDENT_GROUP_TYPE_LABEL(expected.code),
        error: expected.error,
      });
    }
  }

  if (body.preview !== false) {
    return {
      preview: true,
      total: students.length,
      mismatchCount: mismatches.length,
      mismatches,
    };
  }

  const results = [];
  for (const row of mismatches) {
    try {
      const result = await assignStudentToGroup(req, row.studentId, {
        effectiveDate: body.effectiveDate,
        reason: body.reason || "System group reconciliation",
        source: "System Reconciliation",
        academicYear: year,
      });
      results.push({
        ...row,
        status: result.status,
        group: result.group?.name || "",
        feeStatus: result.fee?.status || "",
      });
    } catch (error) {
      results.push({
        ...row,
        status: "error",
        reason: error?.message || "Reconciliation failed",
      });
    }
  }

  return {
    preview: false,
    total: students.length,
    mismatchCount: mismatches.length,
    assigned: results.filter((row) => row.status === "assigned").length,
    needsReview: results.filter((row) => row.status === "needs_review").length,
    failed: results.filter((row) => row.status === "error").length,
    results,
  };
}

/**
 * Keep transport / hostel service enrollments in sync with the student's
 * preferences. Fee structures only generate their service-linked heads when an
 * active overlapping `FeeNewServiceEnrollment` exists, so a student who selects
 * transport or hostel on the admission form needs one before the fee mapping
 * runs.
 *
 * Manual enrollments are never modified. Auto-created enrollments are tagged
 * with `AUTO_ENROLLMENT_REFERENCE` so they can be closed when the student opts
 * back out of the service.
 */
const AUTO_ENROLLMENT_REFERENCE = "AUTO:STUDENT_PROFILE";

export async function syncStudentServiceEnrollments(req, student = {}) {
  const schoolId = schoolIdFromReq(req);
  const studentId = student?._id;
  if (!schoolId || !studentId) return { created: 0, closed: 0 };

  // Enrollments and fee dues are academic-session scoped. Prefer the request
  // session (the fee desk's active session) so due generation can see the
  // enrollment; fall back to the student record when the request has none.
  let academicYear = "";
  try {
    academicYear = academicYearFromReq(req);
  } catch {
    academicYear = String(student.academicYear || "").trim();
  }
  const prefs = studentGroupPreferences(student);
  const wantsHostel = prefs.hostelOpted === true;
  // The new-fee preferences screen can opt into transport without choosing a
  // route, so the route id must not gate enrollment creation.
  const wantsTransport = prefs.transportOpted === true;

  const filter = { schoolId, studentId };
  if (academicYear) filter.academicYear = academicYear;

  const activeEnrollments = await FeeNewServiceEnrollment.find({
    ...filter,
    active: true,
  })
    .setOptions({ skipSession: true })
    .lean();

  const manualTypes = new Set(
    activeEnrollments
      .filter((doc) => doc.referenceNo !== AUTO_ENROLLMENT_REFERENCE)
      .map((doc) => doc.type),
  );
  const autoEnrollmentFor = (type) =>
    activeEnrollments.find(
      (doc) =>
        doc.type === type && doc.referenceNo === AUTO_ENROLLMENT_REFERENCE,
    ) || null;

  const rawStart = student.admissionDate
    ? new Date(student.admissionDate)
    : new Date();
  const startDate = Number.isNaN(rawStart.getTime()) ? new Date() : rawStart;

  let created = 0;
  let closed = 0;

  /**
   * Ensure an active enrollment exists for a service. Manual enrollments are
   * authoritative and never touched. An existing auto enrollment is updated in
   * place (route / start date) instead of being closed and recreated, so due
   * generation keeps the same proration window.
   */
  const ensureEnrollment = async (type, details = {}) => {
    if (manualTypes.has(type)) return;
    const existing = autoEnrollmentFor(type);
    if (existing) {
      const update = {};
      if (
        details.route !== undefined &&
        String(existing.route || "") !== String(details.route || "")
      ) {
        update.route = details.route;
      }
      if (
        details.bus !== undefined &&
        String(existing.bus || "") !== String(details.bus || "")
      ) {
        update.bus = details.bus;
      }
      if (!existing.startDate && startDate) update.startDate = startDate;
      if (Object.keys(update).length) {
        await FeeNewServiceEnrollment.updateOne(
          { _id: existing._id, schoolId },
          { $set: update },
        ).setOptions({ skipSession: true });
      }
      return;
    }
    await FeeNewServiceEnrollment.create({
      schoolId,
      academicYear,
      studentId,
      type,
      startDate,
      endDate: null,
      active: true,
      referenceNo: AUTO_ENROLLMENT_REFERENCE,
      ...details,
    });
    created += 1;
  };

  if (wantsHostel) {
    await ensureEnrollment("hostel");
  }

  if (wantsTransport) {
    let routeName = "";
    let busName = "";
    if (student.transport) {
      try {
        const route = await TransportRoute.findOne({
          _id: student.transport,
          schoolId,
        })
          .select("name code bus primaryVehicle vendor")
          .lean();
        routeName = route?.name || "";
        const busId = route?.bus || route?.primaryVehicle;
        if (busId) {
          const bus = await Bus.findOne({ _id: busId, schoolId })
            .select("busId vehicleId regNo registrationNumber")
            .lean();
          busName =
            bus?.busId ||
            bus?.vehicleId ||
            bus?.regNo ||
            bus?.registrationNumber ||
            "";
        }
      } catch {
        routeName = "";
        busName = "";
      }
    }
    await ensureEnrollment("transport", { route: routeName, bus: busName });
  }

  // Close auto enrollments for services the student no longer uses. Manual
  // enrollments stay untouched and are managed on the Fee desk.
  const stale = activeEnrollments.filter(
    (doc) =>
      doc.referenceNo === AUTO_ENROLLMENT_REFERENCE &&
      ((doc.type === "hostel" && !wantsHostel) ||
        (doc.type === "transport" && !wantsTransport)),
  );

  for (const doc of stale) {
    await FeeNewServiceEnrollment.updateOne(
      { _id: doc._id, schoolId },
      { $set: { active: false, endDate: new Date() } },
    ).setOptions({ skipSession: true });
    closed += 1;
  }

  return { created, closed };
}

/**
 * Fire-and-forget hook used by student create/update controllers.
 * Never throws into the caller; logs errors instead.
 */
export async function autoAssignStudentAfterChange(
  req,
  student,
  { source = "Student Profile", customAdjustments = [] } = {},
) {
  if (!req?.user?.school_id || !student?._id) return null;
  try {
    const settings = await readStudentGroupSettings(
      new mongoose.Types.ObjectId(String(req.user.school_id)),
    );
    if (!settings.autoAssign) return null;

    const result = await assignStudentToGroup(req, student._id, {
      source,
      reason: "Automatic assignment after student profile change",
      customAdjustments,
    });
    return result;
  } catch (error) {
    console.error("[student-groups] auto assignment failed:", {
      studentId: String(student._id),
      message: error?.message,
    });
    return null;
  }
}

export { STUDENT_GROUP_TYPES, STUDENT_GROUP_TYPE_CODES };
