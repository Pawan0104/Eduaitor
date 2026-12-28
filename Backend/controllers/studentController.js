import mongoose from "mongoose";
import Student from "../models/student.js";
import HostelResident from "../models/hostelResident.js";
import Lead from "../models/lead.js";
import Registration from "../models/registration.js";
import Group from "../models/group.js";
import Teacher from "../models/teacher.js";
import Class from "../models/class.js";
import Subject from "../models/subject.js";
import Stream from "../models/stream.js";
import School from "../models/school.js";
import House from "../models/house.js";
import { uploadToCloudinary } from "../utils/uploadToCloudinary.js";
import { deleteFromCloudinary } from "../utils/deleteFromCloudinary.js";
import {
  syncStudentGroups,
  removeStudentFromOldGroups,
} from "../utils/groupSync.js";
import { ensureDefaultHouses } from "../utils/ensureDefaultHouses.js";
import { autoAssignStudentAfterChange } from "../services/studentGroupService.js";
import {
  assignStudents as assignFeeProStudents,
  getStructureForClass,
} from "../services/feeProService.js";
import { assignStudentTransportByLegacyRoute } from "../services/feeProTransportService.js";
import { schoolAllowsEntranceExam } from "../utils/registration.js";
import {
  parsePagination,
  applyPagination,
  sendPaginated,
} from "../utils/pagination.js";
import bcrypt from "bcryptjs";
import { resolveParentCredentialsForCreate } from "../utils/parentChildren.js";
import { notifyCredentialsAsync } from "../services/credentials/notifyCredentials.js";
import { resolveStream } from "../utils/resolveStream.js";
import { assertEmailAvailable, emailFieldError, normalizeEmail } from "../utils/emailValidation.js";
import {
  applyAcademicYearInclusive,
  sessionForWrite,
} from "../middlewares/academicSession.js";
import { createNotificationHelper } from "./notificationController.js";

const isValidObjectId = (value) =>
  Boolean(value) && mongoose.Types.ObjectId.isValid(String(value));

const resolveAdmitActor = (user = {}) => ({
  userId: user._id || user.id || user.staff_id || user.teacher_id || user.school_id || "system",
  name: user.name || user.email || "System",
  role: user.role || "system",
});

const makeAdmitFollowUp = (actor, comment) => ({
  comment: String(comment || "")
    .trim()
    .slice(0, 1000),
  addedBy: {
    userId: actor?.userId || "system",
    name: actor?.name || "System",
    role: actor?.role || "system",
  },
  createdAt: new Date(),
});

/** Coerce FormData ObjectId fields; optional fields become null when missing/invalid. */
const sanitizeStudentObjectIds = (safeBody) => {
  const errors = [];
  const optionalIds = new Set(["sectionId", "transport", "houseId"]);

  for (const key of ["classId", "sectionId", "transport", "houseId"]) {
    // Do NOT wipe sectionId/transport/houseId on partial updates where the field was omitted.
    if (safeBody[key] === undefined) {
      continue;
    }
    if (safeBody[key] === null || safeBody[key] === "") {
      if (optionalIds.has(key)) safeBody[key] = null;
      continue;
    }
    const raw = String(safeBody[key]).trim();
    if (!isValidObjectId(raw)) {
      // Bad placeholders like "Section" â€” drop optional ids instead of failing create
      if (optionalIds.has(key)) {
        safeBody[key] = null;
        continue;
      }
      errors.push(`Invalid ${key}`);
      continue;
    }
    safeBody[key] = raw;
  }

  return errors;
};

const toBool = (value) =>
  value === true ||
  value === "true" ||
  value === "1" ||
  value === "on" ||
  value === 1;

const escapeRegexText = (value) =>
  String(value || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const aadhaarDigits = (value) => String(value || "").replace(/\D/g, "");

/** Match a stored Aadhaar regardless of spaces/dashes between digits. */
const aadhaarStoredRegex = (digits) =>
  new RegExp(`^[\\s-]*${digits.split("").join("[\\s-]*")}[\\s-]*$`);

/**
 * SR No. must be unique within the school/session and Aadhaar must not be
 * shared by two students. Returns a user-facing message or null.
 */
/** 400 response tagged with the form field it belongs to, so the UI can show it there. */
const sendFieldError = (res, field, message) =>
  res.status(400).json({ success: false, message, ...(field ? { field } : {}) });
const identityErrorField = (message) =>
  /SR No/i.test(message) ? "srNo" : /Aadhaar/i.test(message) ? "aadhaarNumber" : "";

const findStudentIdentityConflict = async ({
  schoolId,
  srNo,
  aadhaarNumber,
  excludeId = null,
}) => {
  const sr = String(srNo || "").trim();
  if (sr) {
    const filter = {
      schoolId,
      srNo: new RegExp(`^${escapeRegexText(sr)}$`, "i"),
    };
    if (excludeId) filter._id = { $ne: excludeId };
    const duplicate = await Student.findOne(filter).select("_id").lean();
    if (duplicate) {
      return "SR No. is already used by another student in this school";
    }
  }

  const digits = aadhaarDigits(aadhaarNumber);
  if (digits) {
    if (digits.length !== 12) return "Aadhaar number must be 12 digits";
    const filter = { aadhaarNumber: aadhaarStoredRegex(digits) };
    if (excludeId) filter._id = { $ne: excludeId };
    const duplicate = await Student.findOne(filter).select("_id").lean();
    if (duplicate) {
      return "Aadhaar number is already used by another student";
    }
  }
  return null;
};

/**
 * Map the admission form's residence + transport choices onto the preference
 * flags used by the student-group / fee automation engine.
 *
 * `studentType` is the source of truth for hostel vs day scholar (and legacy
 * day-boarder values). We only derive transport for students who are not
 * hostellers, mirroring the form which disables transport for hostellers.
 */
export const deriveResidencePreferences = (safeBody, existing = {}) => {
  const hasStudentTypeField = safeBody.studentType !== undefined;
  const rawType = hasStudentTypeField
    ? safeBody.studentType
    : existing.studentType;
  const type = String(rawType || "")
    .trim()
    .toLowerCase();

  const isHosteller = [
    "hosteller",
    "boarder",
    "hostel",
    "resident",
  ].includes(type);
  const isDayBoarder = [
    "day boarder",
    "day boarding",
    "day-boarder",
    "dayboarding",
  ].includes(type);

  const transportProvided = safeBody.transport !== undefined;

  if (hasStudentTypeField && type) {
    // The admission form omits empty FormData values, so an absent `transport`
    // on a full form save means "no route selected" — clear any old route.
    const transportId = transportProvided ? safeBody.transport : null;

    safeBody.hostelOpted = isHosteller;
    // The admission form only exposes Day Scholar / Hosteller, so a plain
    // "Day Scholar" save must not wipe a day-boarding choice made on the fee
    // desk. Explicit day-boarder types still set it, and hostel clears it.
    safeBody.dayBoardingOpted = isHosteller
      ? false
      : isDayBoarder
        ? true
        : Boolean(existing.dayBoardingOpted);
    safeBody.transportOpted = isHosteller ? false : Boolean(transportId);
    if (isHosteller || !transportId) {
      safeBody.transport = null;
    }
    // The fee desk can opt a student into transport without a route. A plain
    // "Day Scholar" save from the admission form has no way to express that
    // opt, so keep it rather than silently closing the transport enrollment.
    if (
      !isHosteller &&
      !transportId &&
      existing.transportOpted === true &&
      !existing.transport
    ) {
      safeBody.transportOpted = true;
    }
    return;
  }

  // Transport changed without an explicit residence-mode change: keep hostel
  // status, but hostellers still never count as transport users.
  if (transportProvided) {
    safeBody.transportOpted =
      existing.hostelOpted === true ? false : Boolean(safeBody.transport);
  }
};

const normalizeStudentFeeFields = (safeBody) => {
  ["isSpecialChild", "isEws", "isPhysicallyDisabled"].forEach((key) => {
    if (safeBody[key] !== undefined) {
      safeBody[key] = toBool(safeBody[key]);
    }
  });
  if (safeBody.aadhaarNumber !== undefined) {
    safeBody.aadhaarNumber = String(safeBody.aadhaarNumber || "")
      .replace(/\D/g, "")
      .slice(0, 12);
  }
  if (safeBody.feeBatch !== undefined) {
    safeBody.feeBatch =
      String(safeBody.feeBatch || "").trim() === "Old" ? "Old" : "New";
  }
  if (safeBody.transport === "") {
    safeBody.transport = null;
  }

  if (typeof safeBody.selectedOptionalFees === "string") {
    try {
      safeBody.selectedOptionalFees = JSON.parse(safeBody.selectedOptionalFees);
    } catch {
      safeBody.selectedOptionalFees = [];
    }
  }

  if (!Array.isArray(safeBody.selectedOptionalFees)) {
    safeBody.selectedOptionalFees = [];
  }

  if (typeof safeBody.optionalSubjectIds === "string") {
    try {
      safeBody.optionalSubjectIds = JSON.parse(safeBody.optionalSubjectIds);
    } catch {
      safeBody.optionalSubjectIds = [];
    }
  }

  if (safeBody.optionalSubjectIds !== undefined) {
    const list = Array.isArray(safeBody.optionalSubjectIds)
      ? safeBody.optionalSubjectIds
      : [];
    safeBody.optionalSubjectIds = [
      ...new Set(
        list
          .map((id) => String(id || "").trim())
          .filter((id) => isValidObjectId(id)),
      ),
    ];
  }

  safeBody.busFeeFrequency =
    safeBody.busFeeFrequency === "quarterly" ? "quarterly" : "annually";
  safeBody.busFeeQuarter =
    safeBody.busFeeFrequency === "quarterly"
      ? safeBody.busFeeQuarter || ""
      : "";
};

/** Keep optional subjects that belong to the school and are not stream-compulsory. */
const resolveOptionalSubjectIds = async (schoolId, safeBody) => {
  if (safeBody.optionalSubjectIds === undefined) return undefined;

  const unique = (safeBody.optionalSubjectIds || []).map(String);
  if (!unique.length) return [];

  const subjects = await Subject.find({
    schoolId,
    _id: { $in: unique },
  })
    .select("_id")
    .lean();
  const allowed = new Set(subjects.map((s) => String(s._id)));

  let compulsory = new Set();
  const streamId = safeBody.streamId;
  if (streamId && isValidObjectId(streamId)) {
    const stream = await Stream.findOne({ _id: streamId, schoolId })
      .select("compulsorySubjectIds")
      .lean();
    compulsory = new Set(
      (stream?.compulsorySubjectIds || []).map((id) => String(id)),
    );
  }

  return unique
    .filter((id) => allowed.has(id) && !compulsory.has(id))
    .map((id) => new mongoose.Types.ObjectId(id));
};

/* ============ ADMIN-DEFINED (CUSTOM) ADMISSION FIELDS ============ */
const CUSTOM_FIELD_FILE_PREFIX = "customField_";

/** Parse the JSON blob the wizard sends for admin-created fields. */
const parseCustomFieldMeta = (raw) => {
  if (!raw) return null;
  try {
    const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (!Array.isArray(parsed)) return null;

    return parsed
      .filter((field) => field && typeof field.key === "string" && field.key)
      .map((field) => ({
        key: String(field.key).slice(0, 60),
        label: String(field.label ?? "").slice(0, 120),
        type: String(field.type ?? "text").slice(0, 20),
        value:
          field.value === undefined || field.value === null
            ? ""
            : String(field.value).slice(0, 4000),
      }));
  } catch {
    return null;
  }
};

/**
 * Merge submitted custom-field values with previously saved ones (so an edit
 * that does not re-send a file/value keeps the existing data).
 */
const buildCustomFields = async ({
  meta,
  files = {},
  existing = [],
  uploadFailures = [],
}) => {
  const existingByKey = new Map(
    (existing || []).filter(Boolean).map((field) => [field.key, field])
  );
  const result = [];

  for (const field of meta) {
    const previous = existingByKey.get(field.key);
    const uploadedFile = files[`${CUSTOM_FIELD_FILE_PREFIX}${field.key}`]?.[0];

    if (field.type === "file") {
      if (uploadedFile) {
        try {
          const uploaded = await uploadToCloudinary(uploadedFile, "documents");
          if (previous?.file?.public_id) {
            await deleteFromCloudinary(previous.file.public_id).catch(() => {});
          }
          result.push({
            ...field,
            value: uploaded.url,
            file: {
              url: uploaded.url,
              public_id: uploaded.public_id,
              type: uploaded.type,
            },
          });
        } catch (err) {
          console.error(`Upload failed for custom field ${field.key}`, err);
          uploadFailures.push(
            `${field.label || field.key}: ${err?.message || "upload failed"}`
          );
        }
      } else if (previous?.file?.url) {
        result.push({
          ...field,
          value: field.value || previous.value || previous.file.url,
          file: previous.file,
        });
      } else {
        result.push({ ...field, value: field.value || "" });
      }
      continue;
    }

    // Non-file field: keep the previous value when this request omits one
    // (e.g. a partial update from an older screen).
    const value =
      field.value || (previous?.value && previous.type === field.type
        ? previous.value
        : "");
    result.push({ ...field, value });
  }

  return result;
};

/* ================= GENERATE STUDENT ID ================= */
const normalizeAdmissionNumber = (value) =>
  String(value || "")
    .trim()
    .toUpperCase();

/**
 * Next STU#### for a school based on the highest existing STU number
 * (not document count — count+1 collides when IDs have gaps or custom prefixes).
 * Scans every academic year (skipSession) because uniqueness is per school,
 * not per session. `avoid` skips IDs that just failed a unique-index insert.
 */
const generateStudentId = async (schoolId, avoid = []) => {
  const avoidSet = new Set(
    (Array.isArray(avoid) ? avoid : [avoid])
      .map((id) => normalizeAdmissionNumber(id))
      .filter(Boolean),
  );

  const rows = await Student.find({ schoolId })
    .select("studentId studentCredentials.username")
    .setOptions({ skipSession: true })
    .lean();

  const used = new Set(avoidSet);
  for (const row of rows) {
    const sid = normalizeAdmissionNumber(row.studentId);
    const uname = normalizeAdmissionNumber(row.studentCredentials?.username);
    if (sid) used.add(sid);
    if (uname) used.add(uname);
  }

  let maxStu = 0;
  for (const id of used) {
    const m = /^STU(\d+)$/.exec(id);
    if (m) maxStu = Math.max(maxStu, parseInt(m[1], 10));
  }

  for (let n = maxStu + 1; n <= maxStu + 5000; n++) {
    const candidate = `STU${String(n).padStart(4, "0")}`;
    if (used.has(candidate)) continue;

    // Re-check live so a concurrent admit between the scan and return
    // does not hand out a number that is already taken.
    const clash = await Student.findOne({
      schoolId,
      $or: [
        { studentId: candidate },
        { "studentCredentials.username": candidate },
      ],
    })
      .select("_id")
      .setOptions({ skipSession: true })
      .lean();
    if (!clash) return candidate;
    used.add(candidate);
  }

  const err = new Error("Could not generate a unique admission number");
  err.statusCode = 500;
  throw err;
};

/** Resolve admission/student ID: use provided value or auto-generate; reject duplicates. */
const resolveAdmissionNumber = async (schoolId, rawValue, excludeStudentId = null) => {
  const custom = normalizeAdmissionNumber(rawValue);
  if (custom) {
    const query = { schoolId, studentId: custom };
    if (excludeStudentId) query._id = { $ne: excludeStudentId };
    const exists = await Student.findOne(query)
      .select("_id")
      .setOptions({ skipSession: true })
      .lean();
    if (exists) {
      const err = new Error("Admission number already exists");
      err.statusCode = 400;
      err.code = "DUPLICATE_ADMISSION";
      throw err;
    }
    return custom;
  }
  return generateStudentId(schoolId);
};


/** Count active students in a class section and enforce capacity. */
const assertSectionCapacity = async (schoolId, classId, sectionId, excludeStudentId = null) => {
  if (!classId) return;
  const cls = await Class.findOne({ _id: classId, schoolId }).lean();
  if (!cls) {
    const err = new Error("Selected class was not found");
    err.statusCode = 400;
    throw err;
  }

  let capacity = null;
  if (sectionId && Array.isArray(cls.details)) {
    const detail = cls.details.find(
      (d) => String(d.sectionId) === String(sectionId),
    );
    if (detail && detail.capacity != null) capacity = Number(detail.capacity);
  }
  if (capacity == null && Array.isArray(cls.details) && cls.details.length) {
    const caps = cls.details
      .map((d) => Number(d.capacity))
      .filter((n) => Number.isFinite(n) && n > 0);
    capacity = caps.length ? Math.max(...caps) : null;
  }
  if (!capacity || capacity <= 0) return;

  const query = { schoolId, classId };
  if (sectionId) query.sectionId = sectionId;
  if (excludeStudentId) query._id = { $ne: excludeStudentId };

  const count = await Student.countDocuments(query);
  if (count >= capacity) {
    const err = new Error(
      `Class/section is full (${count}/${capacity}). Cannot admit more students.`,
    );
    err.statusCode = 400;
    throw err;
  }
};

/* ================= CREATE STUDENT ================= */

/** Validate per-student fee breakdown edits sent by the admission form. */
const parseFeeCustomAdjustments = (value) => {
  if (!value) return [];
  let list = value;
  if (typeof value === "string") {
    try {
      list = JSON.parse(value);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(list)) return [];
  return list.slice(0, 50).flatMap((entry) => {
    const headId = String(entry?.headId || "").trim();
    const amountPaise = Number(entry?.amountPaise);
    if (!mongoose.Types.ObjectId.isValid(headId)) return [];
    if (!Number.isSafeInteger(amountPaise) || amountPaise === 0) return [];
    return [
      {
        headId,
        amountPaise,
        label: String(entry?.label || "Admission fee edit").slice(0, 120),
        reason: String(
          entry?.reason || "Admission fee breakdown edited",
        ).slice(0, 300),
      },
    ];
  });
};

export const createStudent = async (req, res) => {
  try {
    const schoolId = req.user?.school_id;
    const { ...safeBody } = req.body;
    const feeCustomAdjustments = parseFeeCustomAdjustments(
      req.body?.feeCustomAdjustments,
    );
    delete safeBody.feeCustomAdjustments;
    const transportStopId = String(req.body?.transportStopId || "").trim();
    delete safeBody.transportStopId;
    let admissionDiscountRuleIds = [];
    try {
      const rawDiscounts = req.body?.discountRuleIds;
      const parsedDiscounts =
        typeof rawDiscounts === "string" ? JSON.parse(rawDiscounts) : rawDiscounts;
      admissionDiscountRuleIds = Array.isArray(parsedDiscounts)
        ? parsedDiscounts.filter(Boolean).map(String).slice(0, 20)
        : [];
    } catch {
      admissionDiscountRuleIds = [];
    }
    delete safeBody.discountRuleIds;
    normalizeStudentFeeFields(safeBody);

    const idErrors = sanitizeStudentObjectIds(safeBody);
    if (idErrors.length > 0) {
      return res.status(400).json({
        success: false,
        message: idErrors[0],
      });
    }

    deriveResidencePreferences(safeBody);

    const totalDue = Number(safeBody.finalFee) || 0;

    if (!schoolId) {
      return res.status(400).json({
        success: false,
        message: "School ID is required",
      });
    }

    const rawFiles = req.files || [];
    const files = Array.isArray(rawFiles)
      ? rawFiles.reduce((acc, file) => {
          const field = file.fieldname;
          acc[field] = acc[field] || [];
          acc[field].push(file);
          return acc;
        }, {})
      : rawFiles;

    const documents = {};
    const uploadFailures = [];

    const uploadFile = async (field, folder) => {
      try {
        if (!files[field] || !files[field][0]) return;

        const uploaded = await uploadToCloudinary(files[field][0], folder);

        documents[field] = {
          url: uploaded.url,
          public_id: uploaded.public_id,
          type: uploaded.type,
          displayName: "",
          status: "Pending",
        };
      } catch (err) {
        console.error(`Upload failed for ${field}`, err);
        uploadFailures.push(
          `${field}: ${err?.message || "upload failed"}`,
        );
      }
    };

    const parseExtraDocumentsMeta = () => {
      if (!safeBody.extraDocumentsMeta) return [];

      try {
        return JSON.parse(safeBody.extraDocumentsMeta).map((doc) => ({
          fieldName: doc.fieldName,
          label: doc.label || "",
        }));
      } catch {
        return [];
      }
    };

    // Upload images
    await uploadFile("studentPhoto", "students");
    await uploadFile("fatherPhoto", "students");
    await uploadFile("motherPhoto", "students");
    await uploadFile("guardianPhoto", "students");

    // Upload documents
    await uploadFile("birthCertificate", "documents");
    await uploadFile("transferCertificate", "documents");
    await uploadFile("characterCertificate", "documents");
    await uploadFile("lastMarksheet", "documents");

    await uploadFile("studentAadhar", "documents");
    await uploadFile("fatherAadhar", "documents");
    await uploadFile("motherAadhar", "documents");

    const extraDocumentsMeta = parseExtraDocumentsMeta();
    delete safeBody.extraDocumentsMeta;
    const extraDocuments = [];

    for (const docMeta of extraDocumentsMeta) {
      const field = docMeta.fieldName;
      if (!files[field] || !files[field][0]) continue;

      try {
        const uploaded = await uploadToCloudinary(files[field][0], "documents");
        extraDocuments.push({
          fieldName: field,
          label: docMeta.label || "",
          url: uploaded.url,
          public_id: uploaded.public_id,
          type: uploaded.type,
        });
      } catch (err) {
        console.error(`Upload failed for extra document ${field}`, err);
        uploadFailures.push(
          `${field}: ${err?.message || "upload failed"}`,
        );
      }
    }

    if (uploadFailures.length > 0) {
      return res.status(502).json({
        success: false,
        message: uploadFailures[0],
      });
    }

    // Admin-defined admission fields (Admission Form Builder).
    const customFieldsMeta = parseCustomFieldMeta(safeBody.customFieldsMeta);
    delete safeBody.customFieldsMeta;
    let customFields = [];
    if (customFieldsMeta) {
      customFields = await buildCustomFields({
        meta: customFieldsMeta,
        files,
        existing: [],
        uploadFailures,
      });
    }

    if (uploadFailures.length > 0) {
      return res.status(502).json({
        success: false,
        message: uploadFailures[0],
      });
    }

    // Resolve confirmation early — Non-Confirmed skips every mandatory check
    // so draft admissions can be saved incomplete.
    const confirmationStatus =
      String(safeBody.confirmationStatus || "").trim() === "Confirmed"
        ? "Confirmed"
        : "Non-Confirmed";
    delete safeBody.confirmationStatus;
    const requireFields = confirmationStatus === "Confirmed";

    if (requireFields && !String(safeBody.password || "").trim()) {
      return sendFieldError(res, "password", "Password is required to create student and parent login credentials");
    }
    if (
      requireFields &&
      !String(safeBody.fatherMobile || safeBody.username || "").trim()
    ) {
      return sendFieldError(res, "fatherMobile", "Father mobile (parent username) is required");
    }
    if (requireFields && !String(safeBody.firstName || "").trim()) {
      return sendFieldError(res, "firstName", "First name is required for confirmed admissions");
    }
    if (requireFields && !String(safeBody.lastName || "").trim()) {
      return sendFieldError(res, "lastName", "Last name is required for confirmed admissions");
    }
    // Guardian details are optional (the prototype has no guardian mobile
    // field). Never block a save just because the guardian block is partial.

    // Admission number is system-assigned (locked on the form). Never trust a
    // client-supplied value — the preview can go stale between open and save,
    // which used to surface as "Admission number already exists".
    delete safeBody.studentId;
    delete safeBody.admissionNumber;

    // Validate format of all parent email fields.
    const studentEmailFields = [
      ["Father email", "fatherEmail"],
      ["Mother email", "motherEmail"],
      ["Guardian email", "guardianEmail"],
    ];
    for (const [label, key] of studentEmailFields) {
      const err = emailFieldError(label, safeBody[key]);
      if (err) return sendFieldError(res, key, err);
    }
    // Global uniqueness is enforced for login-bearing parent emails only.
    // Guardian email is informational (no login identity, no form field), so
    // a legacy guardian value must never block an admission.
    const uniqueStudentEmailFields = [
      ["Father email", "fatherEmail"],
      ["Mother email", "motherEmail"],
    ];
    for (const [label, key] of uniqueStudentEmailFields) {
      const n = normalizeEmail(safeBody[key]);
      if (!n) continue;
      const used = await assertEmailAvailable(n, { label });
      if (used) return sendFieldError(res, key, used);
    }

    let studentId;
    try {
      studentId = await generateStudentId(schoolId);
    } catch (err) {
      return res.status(err.statusCode || 400).json({
        success: false,
        message: err.message || "Invalid admission number",
      });
    }
    // Always auto on create so unique-index races retry with a fresh STU####.
    const isAutoAdmission = true;

    // â”€â”€ HASH PASSWORD (parent account; student may override) â”€â”€
    const rawPassword = safeBody.password?.trim();
    const rawStudentPassword = String(safeBody.studentPassword || "").trim();
    if (rawStudentPassword && rawStudentPassword.length < 5) {
      return sendFieldError(res, "studentPassword", "Student password must be at least 5 characters");
    }
    const hashedPassword = rawPassword
      ? await bcrypt.hash(rawPassword, 10)
      : undefined;
    const hashedStudentPassword = rawStudentPassword
      ? await bcrypt.hash(rawStudentPassword, 10)
      : hashedPassword;

    // â”€â”€ BUILD CREDENTIAL OBJECTS â”€â”€
    const studentCredentials = {
      username: studentId, // STU0001 â€” auto generated
      password: hashedStudentPassword,
      temp_password: rawStudentPassword || rawPassword || undefined,
      firstTimeLogin: true,
    };

    const parentCredentials = await resolveParentCredentialsForCreate({
      schoolId,
      fatherMobile: safeBody.fatherMobile,
      hashedPassword,
      rawPassword,
    });

    // â”€â”€ STRIP OLD TOP-LEVEL CREDENTIAL FIELDS â”€â”€
    delete safeBody.username;
    delete safeBody.password;
    delete safeBody.studentPassword;
    delete safeBody.studentUsername;
    delete safeBody.temp_password;
    delete safeBody.firstTimeLogin;

    const leadIdRaw = safeBody.leadId || safeBody.convertedFromLeadId || null;
    delete safeBody.leadId;
    delete safeBody.convertedFromLeadId;

    let convertedFromLeadId = null;
    if (leadIdRaw) {
      if (!mongoose.Types.ObjectId.isValid(leadIdRaw)) {
        return res.status(400).json({
          success: false,
          message: "Invalid lead reference",
        });
      }

      const leadQuery = { _id: leadIdRaw, schoolId };
      if (req.user?.role === "staff_admin" && req.user?.staff_id) {
        leadQuery["assignedTo.userType"] = "staff";
        leadQuery["assignedTo.userId"] = req.user.staff_id;
      }

      const lead = await Lead.findOne(leadQuery);
      if (!lead) {
        return res.status(404).json({
          success: false,
          message: "Lead not found or not assigned to you",
        });
      }
      if (lead.studentId) {
        return res.status(400).json({
          success: false,
          message: "This lead has already been converted to a student",
        });
      }
      if (String(lead.status || "").toLowerCase() === "cancelled") {
        return res.status(400).json({
          success: false,
          message: "Cancelled leads cannot be admitted",
        });
      }
      convertedFromLeadId = lead._id;
    }

    const registrationIdRaw =
      safeBody.registrationId || safeBody.convertedFromRegistrationId || null;
    delete safeBody.registrationId;
    delete safeBody.convertedFromRegistrationId;

    let registrationDoc = null;
    if (registrationIdRaw) {
      if (!mongoose.Types.ObjectId.isValid(registrationIdRaw)) {
        return res.status(400).json({
          success: false,
          message: "Invalid registration reference",
        });
      }

      registrationDoc = await Registration.findOne({
        _id: registrationIdRaw,
        schoolId,
      });
      if (!registrationDoc) {
        return res.status(404).json({
          success: false,
          message: "Registration not found",
        });
      }
      if (registrationDoc.status === "admitted" || registrationDoc.studentId) {
        return res.status(400).json({
          success: false,
          message: "This registration has already been admitted",
        });
      }
      if (registrationDoc.status === "cancelled") {
        return res.status(400).json({
          success: false,
          message: "Cancelled registrations cannot be admitted",
        });
      }
      if (
        (await schoolAllowsEntranceExam(schoolId)) &&
        registrationDoc.entranceExamId &&
        registrationDoc.entrance?.result !== "pass"
      ) {
        return res.status(400).json({
          success: false,
          message:
            registrationDoc.entrance?.result === "fail"
              ? "This candidate did not pass the entrance exam"
              : "Entrance exam result is still pending. Add the marks first.",
        });
      }

      // A registration opened from a lead keeps that lead in sync.
      if (!convertedFromLeadId && registrationDoc.leadId) {
        const linkedLead = await Lead.findOne({
          _id: registrationDoc.leadId,
          schoolId,
        })
          .select("_id studentId status")
          .lean();
        if (linkedLead && !linkedLead.studentId) {
          convertedFromLeadId = linkedLead._id;
        }
      }

      // Carry registration custom fields / notes into the student when omitted.
      if (Array.isArray(registrationDoc.customFields) && registrationDoc.customFields.length) {
        const byKey = new Map(
          (customFields || []).map((field) => [field.key, field]),
        );
        for (const src of registrationDoc.customFields) {
          if (!src?.key) continue;
          const current = byKey.get(src.key);
          if (current) {
            if (!String(current.value || "").trim() && src.value) {
              current.value = String(src.value).slice(0, 4000);
            }
          } else {
            customFields.push({
              key: String(src.key).slice(0, 60),
              label: String(src.label || "").slice(0, 120),
              type: String(src.type || "text").slice(0, 20),
              value:
                src.value === undefined || src.value === null
                  ? ""
                  : String(src.value).slice(0, 4000),
            });
          }
        }
      }
      if (
        registrationDoc.notes &&
        !String(safeBody.medicalConditionRemarks || "").trim()
      ) {
        safeBody.medicalConditionRemarks = String(registrationDoc.notes).slice(
          0,
          600,
        );
      }
    }

    let resolvedStreamOnAdmit = { streamId: null, stream: "" };
    try {
      resolvedStreamOnAdmit = await resolveStream(
        schoolId,
        safeBody.streamId || null,
        safeBody.classId || null,
      );
    } catch (streamErr) {
      return res.status(streamErr.statusCode || 400).json({
        success: false,
        message: streamErr.message || "Invalid stream selected.",
      });
    }
    if (!resolvedStreamOnAdmit.streamId && safeBody.stream) {
      resolvedStreamOnAdmit.stream = String(safeBody.stream).trim();
    }

    const optionalSubjectIds = await resolveOptionalSubjectIds(schoolId, {
      ...safeBody,
      streamId: resolvedStreamOnAdmit.streamId,
    });

    // Auto-assign a random active house when school uses House Allocation
    let houseId = safeBody.houseId || null;
    if (!houseId) {
      try {
        const school = await School.findById(schoolId)
          .select("subscribed_modules")
          .lean();
        if (school?.subscribed_modules?.includes("house")) {
          await ensureDefaultHouses(schoolId);
          const houses = await House.find({
            schoolId,
            status: "Active",
          }).select("_id");
          if (houses.length > 0) {
            houseId = houses[Math.floor(Math.random() * houses.length)]._id;
          }
        }
      } catch {
        /* non-blocking */
      }
    }

    const identityConflict = await findStudentIdentityConflict({
      schoolId,
      srNo: safeBody.srNo,
      aadhaarNumber: safeBody.aadhaarNumber,
    });
    if (identityConflict) {
      return sendFieldError(res, identityErrorField(identityConflict), identityConflict);
    }

    await assertSectionCapacity(
      schoolId,
      safeBody.classId,
      safeBody.sectionId,
    );

    // Create with a bounded retry. `generateStudentId` is read-then-write, so two
    // simultaneous admissions can pick the same number and the second one fails
    // the unique index. That is a race, not a user error — re-generate and retry.

    // Prefer the registration's academic year; otherwise stamp the request
    // session from `req` (not AsyncLocalStorage). Multipart/multer admits often
    // lose ALS, so the session plugin never stamps and the student vanishes
    // from the session-scoped All Students list.
    const academicYear =
      String(registrationDoc?.academicYear || "").trim() ||
      sessionForWrite(req) ||
      "";

    const buildStudentDoc = (nextId) => ({
      ...safeBody,
      schoolId,
      studentId: nextId,
      studentCredentials: { ...studentCredentials, username: nextId },
      totalDue,
      totalPaid: 0,
      documents,
      extraDocuments,
      customFields,
      parentCredentials,
      houseId,
      streamId: resolvedStreamOnAdmit.streamId,
      stream: resolvedStreamOnAdmit.stream,
      optionalSubjectIds: optionalSubjectIds || [],
      idCardIssuedAt: new Date(),
      confirmationStatus,
      isActive: true,
      ...(academicYear ? { academicYear } : {}),
      convertedFromLeadId,
      convertedFromRegistrationId: registrationDoc?._id || null,
    });

    let student = null;
    const failedAdmissionIds = [];
    for (let attempt = 0; attempt < 8; attempt += 1) {
      try {
        student = await Student.create(buildStudentDoc(studentId));
        break;
      } catch (createErr) {
        const keyPattern = createErr?.keyPattern || {};
        const keyValue = createErr?.keyValue || {};
        const clashBlob = `${JSON.stringify(keyPattern)} ${JSON.stringify(keyValue)} ${createErr?.message || ""}`;
        const isAdmissionClash =
          createErr?.code === 11000 &&
          (keyPattern.studentId ||
            keyPattern["studentCredentials.username"] ||
            /studentId|studentCredentials\.username/i.test(clashBlob));

        if (isAdmissionClash && isAutoAdmission && attempt < 7) {
          failedAdmissionIds.push(studentId);
          // Always advance past the ID that just collided — generate can
          // otherwise return the same value when a legacy global unique index
          // (or another school) owns that STU####.
          studentId = await generateStudentId(schoolId, failedAdmissionIds);
          continue;
        }
        throw createErr;
      }
    }

    const admitActor = resolveAdmitActor(req.user);
    const admitRemark = `Admitted as student ${student.studentId}${
      registrationDoc?.registrationNumber
        ? ` via Registration ${registrationDoc.registrationNumber}`
        : ""
    }.`;

    if (registrationDoc) {
      registrationDoc.status = "admitted";
      registrationDoc.studentId = student._id;
      registrationDoc.admittedAt = new Date();
      registrationDoc.followUps = registrationDoc.followUps || [];
      registrationDoc.followUps.push(
        makeAdmitFollowUp(admitActor, admitRemark),
      );
      await registrationDoc.save();
    }

    if (convertedFromLeadId) {
      const leadUpdate = {
        $set: {
          status: "admitted",
          studentId: student._id,
          ...(registrationDoc?._id
            ? { registrationId: registrationDoc._id }
            : {}),
        },
        $push: {
          followUps: makeAdmitFollowUp(admitActor, admitRemark),
        },
      };
      await Lead.findOneAndUpdate(
        {
          _id: convertedFromLeadId,
          schoolId,
          $or: [{ studentId: null }, { studentId: { $exists: false } }],
        },
        leadUpdate,
      );
    }

    // AUTO ADD TO GROUPS (non-blocking for admit)
    try {
      await syncStudentGroups(student);
    } catch (syncErr) {
      console.error("syncStudentGroups after create failed:", syncErr);
    }

    // Bind the fee source selected by the school: Modified Fee Management or
    // the existing Fee Management (New). Only one system writes the assignment.
    const feeSource = await School.findById(schoolId)
      .select("feeSettings.useModifiedFeeForAdmission")
      .lean();
    if (feeSource?.feeSettings?.useModifiedFeeForAdmission) {
      getStructureForClass(req, {
        classId: student.classId?._id || student.classId,
        sectionId: student.sectionId?._id || student.sectionId,
        studentId: student._id,
      })
        .then(async ({ structure }) => {
          if (!structure) return;
          await assignFeeProStudents(req, {
            structureId: String(structure.id),
            studentIds: [String(student._id)],
            customAdjustments: feeCustomAdjustments,
            skipServiceTypes: transportStopId ? ["transport"] : [],
            discountRuleIds: admissionDiscountRuleIds,
          });
        })
        .catch((feeErr) => {
          console.error("fee-pro assignment after create failed:", feeErr);
        });
    } else {
      autoAssignStudentAfterChange(req, student, {
        source: "Admission",
        customAdjustments: feeCustomAdjustments,
      }).catch((groupErr) => {
        console.error("student-group auto assignment after create failed:", groupErr);
      });
    }

    if (feeSource?.feeSettings?.useModifiedFeeForAdmission && transportStopId && student.transport) {
      assignStudentTransportByLegacyRoute(req, {
        studentId: String(student._id),
        legacyRouteId: String(student.transport),
        stopId: transportStopId,
        effectiveFrom: new Date().toISOString().slice(0, 10),
        reason: "Admission transport",
      }).catch((transportErr) => {
        console.error("fee-pro transport assignment after create failed:", transportErr);
      });
    }

    const schoolDoc = await School.findById(schoolId)
      .select("school_name")
      .lean();
    const parentEmails = [
      student.fatherEmail,
      student.motherEmail,
    ].filter(Boolean);
    const parentMobile =
      student.fatherMobile || student.motherMobile || student.guardianMobile || "";
    const parentUsername =
      student.parentCredentials?.username || parentMobile;
    const parentPassword =
      student.parentCredentials?.temp_password || rawPassword;
    const studentUsername =
      student.studentCredentials?.username || student.studentId;
    const studentPassword =
      student.studentCredentials?.temp_password || rawPassword || parentPassword;

    if (parentEmails.length || parentMobile) {
      notifyCredentialsAsync({
        role: "parent",
        name: student.fatherName || student.motherName || "Parent",
        username: parentUsername,
        password: parentPassword,
        emails: parentEmails,
        mobile: parentMobile,
        schoolName: schoolDoc?.school_name,
        credentialBlocks: [
          {
            title: "Parent login",
            username: parentUsername,
            password: parentPassword,
          },
          {
            title: "Student login",
            username: studentUsername,
            password: studentPassword,
          },
        ],
        extraLines: [
          student.firstName || student.lastName
            ? `Student: ${[student.firstName, student.lastName].filter(Boolean).join(" ")}`
            : null,
        ].filter(Boolean),
      });
    }

    res.status(201).json({
      success: true,
      message: "Student created successfully. ID card is ready to download.",
      data: student,
      idCardReady: true,
      credentialsNotified: parentEmails.length > 0,
    });
  } catch (error) {
    console.error("Create student error:", error);

    if (error?.code === 11000 && error?.keyPattern?.convertedFromLeadId) {
      return res.status(400).json({
        success: false,
        message: "This lead has already been converted to a student",
      });
    }

    if (
      error?.code === 11000 &&
      error?.keyPattern?.convertedFromRegistrationId
    ) {
      return res.status(400).json({
        success: false,
        message: "This registration has already been admitted",
      });
    }

    if (
      error?.code === 11000 &&
      (error?.keyPattern?.studentId ||
        error?.keyPattern?.["studentCredentials.username"])
    ) {
      return res.status(400).json({
        success: false,
        message: "Admission number already exists",
      });
    }

    res.status(error.statusCode || 500).json({
      success: false,
      message: error.message || "Failed to create student",
    });
  }
};

/* ================= NEXT ROLL NUMBER ================= */

/**
 * Next auto-increment roll number for a class (+ optional section).
 * Scoped to the school so two schools can both have roll "1".
 */
export const getNextAdmissionNumber = async (req, res) => {
  try {
    const schoolId = req.user?.school_id;
    if (!schoolId) {
      return res.status(400).json({
        success: false,
        message: "School ID is required",
      });
    }

    const nextId = await generateStudentId(schoolId);
    return res.json({ success: true, data: nextId });
  } catch (error) {
    console.error("Get next admission number error:", error);
    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message || "Failed to resolve next admission number",
    });
  }
};

export const getNextRollNo = async (req, res) => {
  try {
    const schoolId = req.user?.school_id;
    if (!schoolId) {
      return res.status(400).json({
        success: false,
        message: "School ID is required",
      });
    }

    const { classId, sectionId } = req.query;

    const query = { schoolId, rollNo: { $exists: true, $ne: "" } };

    if (classId && isValidObjectId(classId)) {
      query.classId = classId;
      if (sectionId && isValidObjectId(sectionId)) {
        query.sectionId = sectionId;
      }
    }

    const rows = await Student.find(query)
      .select("rollNo")
      .lean();

    // Only plain integers participate in the sequence; anything custom
    // (e.g. "A-01") is left alone and never blocks allocation.
    const max = rows.reduce((acc, r) => {
      const n = parseInt(String(r.rollNo ?? "").trim(), 10);
      return Number.isFinite(n) && n > acc ? n : acc;
    }, 0);

    return res.json({ success: true, data: max + 1 });
  } catch (error) {
    console.error("Get next roll number error:", error);
    return res.status(500).json({
      success: false,
      message: error.message || "Failed to resolve next roll number",
    });
  }
};

/* ================= GET ALL STUDENTS ================= */

export const getStudents = async (req, res) => {
  try {
    const schoolId = req.user?.school_id;

    if (!schoolId) {
      return res.status(400).json({
        success: false,
        message: "School ID is required",
      });
    }

    const { page, limit, skip, paginate } = parsePagination(req.query);
    const {
      search,
      classId,
      sectionId,
      gender,
      category,
      status,
      confirmationStatus,
      feeBatch,
      facility,
      feeDue,
      sort,
    } = req.query;

    const filter = { schoolId };

    const andClauses = [];

    if (classId && mongoose.Types.ObjectId.isValid(String(classId))) {
      filter.classId = classId;
    }

    const sectionIdRaw = String(sectionId ?? "").trim().toLowerCase();
    if (sectionIdRaw === "null" || sectionIdRaw === "none" || sectionIdRaw === "unassigned") {
      andClauses.push({
        $or: [
          { sectionId: null },
          { sectionId: { $exists: false } },
        ],
      });
    } else if (sectionId && mongoose.Types.ObjectId.isValid(String(sectionId))) {
      filter.sectionId = sectionId;
    }

    if (gender === "Male" || gender === "Female") {
      filter.gender = gender;
    }

    if (category) {
      if (category === "General") {
        andClauses.push({
          $or: [
            { category: "General" },
            { category: { $exists: false } },
            { category: null },
          ],
        });
      } else {
        filter.category = category;
      }
    }

    // Admission confirmation (legacy rows without the field count as Confirmed).
    if (confirmationStatus === "Confirmed") {
      andClauses.push({
        $or: [
          { confirmationStatus: "Confirmed" },
          { confirmationStatus: { $exists: false } },
          { confirmationStatus: null },
        ],
      });
    } else if (
      confirmationStatus === "Not Confirmed" ||
      confirmationStatus === "Non-Confirmed"
    ) {
      filter.confirmationStatus = "Non-Confirmed";
    }

    // New vs old/promoted intake (legacy rows default to New).
    if (feeBatch === "Old") {
      filter.feeBatch = "Old";
    } else if (feeBatch === "New") {
      andClauses.push({
        $or: [
          { feeBatch: "New" },
          { feeBatch: { $exists: false } },
          { feeBatch: null },
        ],
      });
    }

    // Outstanding fees.
    if (feeDue === "due" || feeDue === "true") {
      filter.totalDue = { $gt: 0 };
    } else if (feeDue === "clear") {
      andClauses.push({
        $or: [
          { totalDue: { $lte: 0 } },
          { totalDue: { $exists: false } },
          { totalDue: null },
        ],
      });
    }

    // Facility: school transport or active hostel residency.
    if (facility === "Transport") {
      // `$ne: null` also matches missing fields in MongoDB. Require a real
      // transport value so legacy unassigned students cannot appear filtered
      // in as transport users.
      filter.transport = { $ne: null, $exists: true, $nin: [null, ""] };
    } else if (facility === "Boarding") {
      const residentIds = await HostelResident.find({
        schoolId,
        status: "Active",
      }).distinct("studentId");
      andClauses.push({ _id: { $in: residentIds } });
    }

    // Default: Active only (legacy rows without isActive count as Active).
    const statusKey = String(status || "Active").trim().toLowerCase();
    if (statusKey === "inactive") {
      filter.isActive = false;
    } else if (statusKey === "all") {
      /* no status filter */
    } else {
      andClauses.push({
        $or: [
          { isActive: true },
          { isActive: { $exists: false } },
          { isActive: null },
        ],
      });
    }

    if (search?.trim()) {
      const q = search.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const rx = new RegExp(q, "i");
      andClauses.push({
        $or: [
          { firstName: rx },
          { lastName: rx },
          { studentId: rx },
          { rollNo: rx },
          { srNo: rx },
          { aadhaarNumber: rx },
          { fatherName: rx },
          { motherName: rx },
          { guardianName: rx },
          { fatherMobile: rx },
          { motherMobile: rx },
          { guardianMobile: rx },
        ],
      });
    }

    if (andClauses.length === 1) {
      Object.assign(filter, andClauses[0]);
    } else if (andClauses.length > 1) {
      filter.$and = andClauses;
    }

    // skipSession: apply year filter ourselves so untagged admits (empty
    // academicYear after multer lost ALS) still show in the active session.
    applyAcademicYearInclusive(req, filter);

    const total = await Student.countDocuments(filter).setOptions({
      skipSession: true,
    });

    const SORTABLE_FIELDS = {
      admNo: "studentId",
      studentId: "studentId",
      srNo: "srNo",
      name: "firstName",
      admissionDate: "admissionDate",
      dob: "dob",
      rollNo: "rollNo",
    };
    const sortKey = String(sort || "").trim();
    const sortDesc = sortKey.startsWith("-");
    const sortField = SORTABLE_FIELDS[sortKey.replace(/^-/, "")];
    const sortSpec = sortField
      ? { [sortField]: sortDesc ? -1 : 1, createdAt: -1 }
      : { createdAt: -1 };

    const studentDocs = await applyPagination(
      Student.find(filter)
        .setOptions({ skipSession: true })
        .populate("classId", "name className")
        .populate("sectionId", "name sectionName")
        .populate("transport", "name routeId")
        .populate("houseId", "name code color")
        .sort(sortSpec)
        .collation({ locale: "en", numericOrdering: true }),
      { page, limit, skip, paginate },
    );

    const studentList = studentDocs.map((doc) =>
      typeof doc.toObject === "function" ? doc.toObject() : doc,
    );

    const pageIds = studentList.map((s) => s._id).filter(Boolean);
    let boardingIds = new Set();
    if (pageIds.length) {
      const residents = await HostelResident.find({
        schoolId,
        status: "Active",
        studentId: { $in: pageIds },
      })
        .select("studentId")
        .lean();
      boardingIds = new Set(residents.map((r) => String(r.studentId)));
    }

    // Directory defaults for legacy rows stored before these fields existed.
    const items = studentList.map((s) => ({
      ...s,
      feeBatch: s.feeBatch || "New",
      confirmationStatus: s.confirmationStatus || "Confirmed",
      category: s.category || "General",
      isBoarding: boardingIds.has(String(s._id)),
    }));

    if (!paginate) {
      return res.json({ success: true, data: items });
    }

    return res.json(sendPaginated(res, { items, total, page, limit }));
  } catch (error) {
    console.error("Get students error:", error);

    res.status(500).json({
      success: false,
      message: error.message || "Failed to fetch students",
    });
  }
};

/* ================= DIRECTORY KPI COUNTS ================= */

export const getStudentDirectoryStats = async (req, res) => {
  try {
    const schoolId = req.user?.school_id;
    if (!schoolId) {
      return res.status(400).json({
        success: false,
        message: "School ID is required",
      });
    }

    // Aggregations skip Mongoose casting, so the school id must be an ObjectId.
    const filter = { schoolId: new mongoose.Types.ObjectId(String(schoolId)) };
    applyAcademicYearInclusive(req, filter);

    const [facet] = await Student.aggregate(
      [
        { $match: filter },
        {
          $facet: {
            total: [{ $count: "n" }],
            inactive: [{ $match: { isActive: false } }, { $count: "n" }],
            old: [{ $match: { feeBatch: "Old" } }, { $count: "n" }],
            male: [{ $match: { gender: "Male" } }, { $count: "n" }],
            female: [{ $match: { gender: "Female" } }, { $count: "n" }],
            notConfirmed: [
              { $match: { confirmationStatus: "Non-Confirmed" } },
              { $count: "n" },
            ],
            feeDue: [{ $match: { totalDue: { $gt: 0 } } }, { $count: "n" }],
            transport: [{ $match: { transport: { $ne: null, $exists: true, $nin: [null, ""] } } }, { $count: "n" }],
          },
        },
      ],
      { skipSession: true },
    );

    const count = (key) => Number(facet?.[key]?.[0]?.n || 0);
    const total = count("total");
    const inactive = count("inactive");
    const old = count("old");
    const notConfirmed = count("notConfirmed");

    let boarding = 0;
    try {
      const residentIds = await HostelResident.find({
        schoolId,
        status: "Active",
      }).distinct("studentId");
      if (residentIds.length) {
        boarding = await Student.countDocuments({
          schoolId,
          _id: { $in: residentIds },
        }).setOptions({ skipSession: true });
      }
    } catch (hostelError) {
      console.error("Boarding KPI error:", hostelError);
    }

    res.json({
      success: true,
      data: {
        total,
        active: total - inactive,
        inactive,
        old,
        new: total - old,
        male: count("male"),
        female: count("female"),
        boarding,
        transport: count("transport"),
        feeDue: count("feeDue"),
        confirmed: total - notConfirmed,
        notConfirmed,
      },
    });
  } catch (error) {
    console.error("Student directory stats error:", error);
    res.status(500).json({
      success: false,
      message: error.message || "Failed to load directory stats",
    });
  }
};

/* ================= GET SINGLE STUDENT ================= */

export const getStudent = async (req, res) => {
  try {
    const schoolId = req.user?.school_id;

    if (!schoolId) {
      return res.status(400).json({
        success: false,
        message: "School ID is required",
      });
    }

    // Parents/students may only view their own linked student record.
    if (
      req.user?.role === "student_admin" &&
      String(req.params.id) !== String(req.user.student_id)
    ) {
      return res.status(403).json({
        success: false,
        message: "Access denied",
      });
    }

    // skipSession: list/delete already include untagged admits; view must too.
    const student = await Student.findOne({
      _id: req.params.id,
      schoolId,
    })
      .setOptions({ skipSession: true })
      .populate("classId", "name className")
      .populate("sectionId", "name sectionName")
      .populate("transport", "name routeId")
      .populate("houseId", "name code color");

    if (!student) {
      return res.status(404).json({
        success: false,
        message: "Student not found",
      });
    }

    const payload = student.toObject();
    // Never expose bcrypt hashes. The initial plain password is only returned
    // to the school admin's viewing sheet.
    if (payload.parentCredentials) {
      delete payload.parentCredentials.password;
    }
    if (payload.studentCredentials) {
      delete payload.studentCredentials.password;
    }
    if (req.user?.role !== "school_admin") {
      if (payload.parentCredentials) {
        delete payload.parentCredentials.temp_password;
      }
      if (payload.studentCredentials) {
        delete payload.studentCredentials.temp_password;
      }
    }

    res.json({
      success: true,
      data: payload,
    });
  } catch (error) {
    console.error("Get student error:", error);

    res.status(500).json({
      success: false,
      message: error.message || "Failed to fetch student",
    });
  }
};

/* ================= UPDATE STUDENT ================= */

export const updateStudent = async (req, res) => {
  try {
    const schoolId = req.user?.school_id;
    const { ...safeBody } = req.body;
    const feeCustomAdjustments = parseFeeCustomAdjustments(
      req.body?.feeCustomAdjustments,
    );
    delete safeBody.feeCustomAdjustments;

    if (!schoolId) {
      return res.status(400).json({
        success: false,
        message: "School ID is required",
      });
    }

    // Admission number stays system-locked; confirmation / active are editable.
    delete safeBody.studentId;
    delete safeBody.admissionNumber;
    {
      const studentEmailFields = [
        ["Father email", "fatherEmail"],
        ["Mother email", "motherEmail"],
        ["Guardian email", "guardianEmail"],
      ];
      for (const [label, key] of studentEmailFields) {
        const err = emailFieldError(label, safeBody[key]);
        if (err) return res.status(400).json({ success: false, message: err });
      }
      // Guardian email is informational only and must not block a save.
      const uniqueStudentEmailFields = [
        ["Father email", "fatherEmail"],
        ["Mother email", "motherEmail"],
      ];
      for (const [label, key] of uniqueStudentEmailFields) {
        const n = normalizeEmail(safeBody[key]);
        if (!n) continue;
        const used = await assertEmailAvailable(n, {
          label,
          exclude: { studentId: req.params.id },
        });
        if (used) return res.status(400).json({ success: false, message: used });
      }
    }
    if (safeBody.confirmationStatus !== undefined) {
      safeBody.confirmationStatus =
        String(safeBody.confirmationStatus || "").trim() === "Confirmed"
          ? "Confirmed"
          : "Non-Confirmed";
    }
    if (safeBody.isActive !== undefined) {
      const raw = safeBody.isActive;
      safeBody.isActive =
        raw === true ||
        raw === "true" ||
        raw === "1" ||
        String(raw).trim().toLowerCase() === "active";
    }

    normalizeStudentFeeFields(safeBody);

    const idErrors = sanitizeStudentObjectIds(safeBody);
    if (idErrors.length > 0) {
      return res.status(400).json({
        success: false,
        message: idErrors[0],
      });
    }

    // skipSession: blank/untagged admits are visible in the list but would 404
    // under the normal academic-year filter.
    const student = await Student.findOne({
      _id: req.params.id,
      schoolId,
    }).setOptions({ skipSession: true });

    if (!student) {
      return res.status(404).json({
        success: false,
        message: "Student not found",
      });
    }

    const oldStudent = student.toObject(); // Reference for group sync

    // Re-derive preference flags from the submitted residence mode / transport
    // so group + fee automation sees the new selection immediately.
    deriveResidencePreferences(safeBody, student);

    const rawFiles = req.files || [];
    const files = Array.isArray(rawFiles)
      ? rawFiles.reduce((acc, file) => {
          const field = file.fieldname;
          acc[field] = acc[field] || [];
          acc[field].push(file);
          return acc;
        }, {})
      : rawFiles;

    const documents = student.documents || {};
    const extraDocuments = student.extraDocuments || [];
    const uploadFailures = [];

    const updateFile = async (field, folder) => {
      if (files[field] && files[field][0]) {
        try {
          // Delete old file
          if (documents[field]?.public_id) {
            await deleteFromCloudinary(documents[field].public_id);
          }

          const uploaded = await uploadToCloudinary(files[field][0], folder);

          const previousFile = documents[field];
          documents[field] = {
            url: uploaded.url,
            public_id: uploaded.public_id,
            type: uploaded.type,
            displayName: previousFile?.displayName || "",
            status: "Pending",
          };
        } catch (err) {
          console.error(`Upload failed for ${field}`, err);
          uploadFailures.push(
            `${field}: ${err?.message || "upload failed"}`,
          );
        }
      }
    };

    const parseExtraDocumentsMeta = () => {
      if (!safeBody.extraDocumentsMeta) return [];

      try {
        return JSON.parse(safeBody.extraDocumentsMeta).map((doc) => ({
          fieldName: doc.fieldName,
          label: doc.label || "",
        }));
      } catch {
        return [];
      }
    };

    // Update images
    await updateFile("studentPhoto", "students");
    await updateFile("fatherPhoto", "students");
    await updateFile("motherPhoto", "students");
    await updateFile("guardianPhoto", "students");

    // Update documents
    await updateFile("birthCertificate", "documents");
    await updateFile("transferCertificate", "documents");
    await updateFile("characterCertificate", "documents");
    await updateFile("lastMarksheet", "documents");

    await updateFile("studentAadhar", "documents");
    await updateFile("fatherAadhar", "documents");
    await updateFile("motherAadhar", "documents");

    const extraDocumentsMeta = parseExtraDocumentsMeta();
    delete safeBody.extraDocumentsMeta;
    const newExtraDocuments = [];

    for (const docMeta of extraDocumentsMeta) {
      const field = docMeta.fieldName;
      if (!files[field] || !files[field][0]) continue;

      try {
        const uploaded = await uploadToCloudinary(files[field][0], "documents");
        newExtraDocuments.push({
          fieldName: field,
          label: docMeta.label || "",
          url: uploaded.url,
          public_id: uploaded.public_id,
          type: uploaded.type,
        });
      } catch (err) {
        console.error(`Upload failed for extra document ${field}`, err);
        uploadFailures.push(
          `${field}: ${err?.message || "upload failed"}`,
        );
      }
    }

    if (uploadFailures.length > 0) {
      return res.status(502).json({
        success: false,
        message: uploadFailures[0],
      });
    }

    // Admin-defined admission fields: only touch them when the client sent the
    // meta blob, otherwise a normal edit would wipe previously stored values.
    const customFieldsMeta = parseCustomFieldMeta(safeBody.customFieldsMeta);
    delete safeBody.customFieldsMeta;
    let nextCustomFields = null;
    if (customFieldsMeta) {
      nextCustomFields = await buildCustomFields({
        meta: customFieldsMeta,
        files,
        existing: student.customFields || [],
        uploadFailures,
      });
    }

    if (uploadFailures.length > 0) {
      return res.status(502).json({
        success: false,
        message: uploadFailures[0],
      });
    }

    // â”€â”€ STRIP OLD TOP-LEVEL CREDENTIAL FIELDS â”€â”€
    delete safeBody.username;
    delete safeBody.firstTimeLogin;

    // â”€â”€ Admission number (studentId) â”€â”€
    const requestedAdmission =
      safeBody.studentId || safeBody.admissionNumber || "";
    delete safeBody.admissionNumber;
    if (requestedAdmission) {
      try {
        const nextId = await resolveAdmissionNumber(
          schoolId,
          requestedAdmission,
          student._id,
        );
        if (nextId !== student.studentId) {
          safeBody.studentId = nextId;
        } else {
          delete safeBody.studentId;
        }
      } catch (err) {
        return res.status(err.statusCode || 400).json({
          success: false,
          message: err.message || "Invalid admission number",
        });
      }
    } else {
      delete safeBody.studentId;
    }

    // â”€â”€ BUILD SEPARATE $set FOR NESTED CREDENTIAL FIELDS â”€â”€
    const credentialUpdate = {};

    if (safeBody.studentId) {
      credentialUpdate["studentCredentials.username"] = safeBody.studentId;
    }

    if (safeBody.password && safeBody.password.trim() !== "") {
      const rawPassword = safeBody.password.trim();
      const hashedPassword = await bcrypt.hash(rawPassword, 10);

      credentialUpdate["parentCredentials.password"] = hashedPassword;
      credentialUpdate["parentCredentials.temp_password"] = rawPassword;
      // Keep the student login in sync with the parent unless an explicit
      // student password was provided below.
      if (!String(safeBody.studentPassword || "").trim()) {
        credentialUpdate["studentCredentials.password"] = hashedPassword;
        credentialUpdate["studentCredentials.temp_password"] = rawPassword;
      }
    }

    if (safeBody.studentPassword && safeBody.studentPassword.trim() !== "") {
      const rawStudentPassword = safeBody.studentPassword.trim();
      if (rawStudentPassword.length < 5) {
        return res.status(400).json({
          success: false,
          message: "Student password must be at least 5 characters",
        });
      }
      const hashedStudentPassword = await bcrypt.hash(rawStudentPassword, 10);
      credentialUpdate["studentCredentials.password"] = hashedStudentPassword;
      credentialUpdate["studentCredentials.temp_password"] =
        rawStudentPassword;
    }

    // Sync parent username if fatherMobile changed
    if (safeBody.fatherMobile) {
      credentialUpdate["parentCredentials.username"] = safeBody.fatherMobile;
      // Reuse sibling parent password when linking to an existing father mobile
      const sibling = await Student.findOne({
        schoolId,
        _id: { $ne: student._id },
        "parentCredentials.username": String(safeBody.fatherMobile).trim(),
        "parentCredentials.password": { $exists: true, $ne: null },
      })
        .select("parentCredentials")
        .lean();
      if (sibling?.parentCredentials?.password && !safeBody.password) {
        credentialUpdate["parentCredentials.password"] =
          sibling.parentCredentials.password;
        credentialUpdate["parentCredentials.temp_password"] =
          sibling.parentCredentials.temp_password;
        credentialUpdate["parentCredentials.firstTimeLogin"] =
          sibling.parentCredentials.firstTimeLogin ?? false;
      }
    }

    // â”€â”€ STRIP password from safeBody so it doesn't conflict â”€â”€
    delete safeBody.password;
    delete safeBody.studentPassword;
    delete safeBody.studentUsername;
    delete safeBody.temp_password;

    // â”€â”€ ALSO STRIP any nested credential objects if accidentally in safeBody â”€â”€
    delete safeBody.studentCredentials;
    delete safeBody.parentCredentials;

    const totalPaid = Number(student.totalPaid) || 0;
    const finalFee = Number(safeBody.finalFee);

    await assertSectionCapacity(
      schoolId,
      safeBody.classId || student.classId,
      safeBody.sectionId !== undefined ? safeBody.sectionId : student.sectionId,
      req.params.id,
    );

    if (safeBody.streamId !== undefined || safeBody.stream !== undefined) {
      try {
        const resolved = await resolveStream(
          schoolId,
          safeBody.streamId || null,
          safeBody.classId || student.classId || null,
        );
        safeBody.streamId = resolved.streamId;
        safeBody.stream =
          resolved.stream ||
          (safeBody.stream ? String(safeBody.stream).trim() : "");
      } catch (streamErr) {
        return res.status(streamErr.statusCode || 400).json({
          success: false,
          message: streamErr.message || "Invalid stream selected.",
        });
      }
    }

    if (safeBody.optionalSubjectIds !== undefined) {
      safeBody.optionalSubjectIds = await resolveOptionalSubjectIds(schoolId, {
        ...safeBody,
        streamId: safeBody.streamId || student.streamId,
      });
    }

    const updatedStudent = await Student.findOneAndUpdate(
      { _id: req.params.id, schoolId },
      {
        ...safeBody,
        ...(Number.isFinite(finalFee)
          ? {
              totalDue: Math.max(0, finalFee - totalPaid),
            }
          : {}),
        documents,
        extraDocuments: [...extraDocuments, ...newExtraDocuments],
        ...(nextCustomFields ? { customFields: nextCustomFields } : {}),
        ...credentialUpdate,
      },
      { new: true },
    )
      .setOptions({ skipSession: true })
      .populate("classId", "name className")
      .populate("sectionId", "name sectionName")
      .populate("transport", "name routeId");

    const classChanged =
      String(oldStudent.classId?._id || oldStudent.classId || "") !==
      String(updatedStudent.classId?._id || updatedStudent.classId || "");

    const sectionChanged =
      String(oldStudent.sectionId?._id || oldStudent.sectionId || "") !==
      String(updatedStudent.sectionId?._id || updatedStudent.sectionId || "");

    if (classChanged || sectionChanged) {
      // remove from old groups
      await removeStudentFromOldGroups(oldStudent);

      // add to new groups
      await syncStudentGroups(updatedStudent);
    }

    // Re-evaluate the fee source after class / preference changes.
    const updateFeeSource = await School.findById(schoolId)
      .select("feeSettings.useModifiedFeeForAdmission")
      .lean();
    if (updateFeeSource?.feeSettings?.useModifiedFeeForAdmission) {
      getStructureForClass(req, {
        classId: updatedStudent.classId?._id || updatedStudent.classId,
        sectionId: updatedStudent.sectionId?._id || updatedStudent.sectionId,
        studentId: updatedStudent._id,
      })
        .then(async ({ structure }) => {
          if (!structure) return;
          await assignFeeProStudents(req, {
            structureId: String(structure.id),
            studentIds: [String(updatedStudent._id)],
            customAdjustments: feeCustomAdjustments,
          });
        })
        .catch((feeErr) => {
          console.error("fee-pro assignment after update failed:", feeErr);
        });
    } else {
      autoAssignStudentAfterChange(req, updatedStudent, {
        source: "Student Profile",
        customAdjustments: feeCustomAdjustments,
      }).catch((groupErr) => {
        console.error("student-group auto assignment after update failed:", groupErr);
      });
    }

    // Keep sibling parent logins in sync (same father mobile)
    const sharedParentUser =
      updatedStudent?.parentCredentials?.username ||
      String(safeBody.fatherMobile || "").trim();
    if (
      sharedParentUser &&
      (credentialUpdate["parentCredentials.password"] ||
        credentialUpdate["parentCredentials.username"])
    ) {
      const siblingSet = {};
      if (credentialUpdate["parentCredentials.password"]) {
        siblingSet["parentCredentials.password"] =
          credentialUpdate["parentCredentials.password"];
        siblingSet["parentCredentials.temp_password"] =
          credentialUpdate["parentCredentials.temp_password"];
      }
      if (credentialUpdate["parentCredentials.firstTimeLogin"] !== undefined) {
        siblingSet["parentCredentials.firstTimeLogin"] =
          credentialUpdate["parentCredentials.firstTimeLogin"];
      }
      if (Object.keys(siblingSet).length) {
        await Student.updateMany(
          {
            schoolId,
            "parentCredentials.username": sharedParentUser,
            _id: { $ne: updatedStudent._id },
          },
          { $set: siblingSet },
        );
      }
    }

    // Notify the student/parent whenever any student data actually changes
    try {
      const IGNORED_DIFF_KEYS = new Set([
        "_id", "__v", "createdAt", "updatedAt", "documents",
        "extraDocuments", "parentCredentials", "password", "temp_password",
      ]);
      const nextObj = updatedStudent.toObject ? updatedStudent.toObject() : updatedStudent;
      const serialize = (value) => {
        if (value === null || value === undefined) return "";
        if (value instanceof Date) return value.toISOString();
        if (Array.isArray(value)) return JSON.stringify(value);
        if (typeof value === "object") return String(value._id || value.name || JSON.stringify(value));
        return String(value).trim();
      };
      const changedFields = [];
      const keys = new Set([
        ...Object.keys(oldStudent.toObject ? oldStudent.toObject() : oldStudent),
        ...Object.keys(nextObj),
      ]);
      for (const key of keys) {
        if (IGNORED_DIFF_KEYS.has(key)) continue;
        if (serialize(oldStudent[key]) !== serialize(nextObj[key])) {
          changedFields.push(key.replace(/([A-Z])/g, " $1").replace(/^./, (c) => c.toUpperCase()));
        }
      }
      const statusChanged =
        (oldStudent.isActive !== false) !== (updatedStudent.isActive !== false);
      if (changedFields.length > 0) {
        const studentName = `${updatedStudent.firstName || ""} ${updatedStudent.lastName || ""}`.trim() || "Student";
        const rolePrefix = req.user?.role === "school_admin" ? "School Admin" : "Staff";
        const classLabel = updatedStudent.classId?.name || updatedStudent.classId?.className || "";
        const sectionLabel = updatedStudent.sectionId?.name || updatedStudent.sectionId?.sectionName || "";
        const extraPlacement =
          classChanged || sectionChanged
            ? ` Current class: ${classLabel}${sectionLabel ? ` - ${sectionLabel}` : ""}.`
            : "";
        await createNotificationHelper({
          title: statusChanged && updatedStudent.isActive === false
            ? "Account Marked Inactive"
            : "Student Data is updated",
          message: `${studentName}'s data was updated by ${rolePrefix}: ${changedFields.join(", ")}.${extraPlacement}`,
          notificationType: "general",
          createdBy: req.user._id || req.user.id || null,
          schoolId,
          targets: [{ type: "student", studentId: updatedStudent._id }],
          systemKey: `student-update:${updatedStudent._id}:${Date.now()}`,
          payloadExtras: {
            studentId: updatedStudent._id,
            actionType: "student_profile_updated",
          },
        });
      }
    } catch (notifErr) {
      console.warn("Student update notification skipped:", notifErr?.message || notifErr);
    }

    res.json({
      success: true,
      message: "Student updated successfully",
      data: updatedStudent,
    });
  } catch (error) {
    console.error("Update student error:", error);

    if (
      error?.code === 11000 &&
      (error?.keyPattern?.studentId ||
        error?.keyPattern?.["studentCredentials.username"])
    ) {
      return res.status(400).json({
        success: false,
        message: "Admission number already exists",
      });
    }

    res.status(error.statusCode || 500).json({
      success: false,
      message: error.message || "Failed to update student",
    });
  }
};

/* ================= DELETE STUDENT ================= */

export const deleteStudent = async (req, res) => {
  try {
    if (
      !["school_admin", "staff_admin", "super_admin"].includes(req.user?.role)
    ) {
      return res.status(403).json({
        success: false,
        message: "Only school admin or staff can delete students",
      });
    }
    const schoolId = req.user?.school_id;

    if (!schoolId) {
      return res.status(400).json({
        success: false,
        message: "School ID is required",
      });
    }

    if (!mongoose.Types.ObjectId.isValid(String(req.params.id || ""))) {
      return res.status(400).json({
        success: false,
        message: "Invalid student id",
      });
    }

    // skipSession: draft/blank admits may have no academicYear and would 404
    // under the normal session filter (they still appear in the inclusive list).
    const student = await Student.findOne({
      _id: req.params.id,
      schoolId,
    }).setOptions({ skipSession: true });

    if (!student) {
      return res.status(404).json({
        success: false,
        message: "Student not found",
      });
    }

    const docs = student.documents || {};

    // Delete all files from Cloudinary (ignore individual failures).
    for (const key in docs) {
      if (docs[key]?.public_id) {
        try {
          await deleteFromCloudinary(docs[key].public_id);
        } catch (cloudErr) {
          console.warn(
            `Cloudinary cleanup failed for ${key}:`,
            cloudErr?.message || cloudErr,
          );
        }
      }
    }

    if (Array.isArray(student.extraDocuments)) {
      for (const doc of student.extraDocuments) {
        if (!doc?.public_id) continue;
        try {
          await deleteFromCloudinary(doc.public_id);
        } catch (cloudErr) {
          console.warn(
            `Cloudinary cleanup failed for extra doc:`,
            cloudErr?.message || cloudErr,
          );
        }
      }
    }

    await Group.updateMany(
      {
        schoolId,
        "members.userId": student._id,
      },
      {
        $pull: {
          members: { userId: student._id },
        },
      },
    );

    // Detach registration / lead links so they can be re-admitted if needed.
    try {
      await Registration.updateMany(
        { schoolId, studentId: student._id },
        {
          $unset: { studentId: 1, admittedAt: 1 },
          $set: { status: "registered" },
        },
      );
      await Lead.updateMany(
        { schoolId, studentId: student._id },
        { $unset: { studentId: 1 }, $set: { status: "active" } },
      );
    } catch (linkErr) {
      console.warn(
        "Student link cleanup skipped:",
        linkErr?.message || linkErr,
      );
    }

    await Student.deleteOne({ _id: student._id, schoolId }).setOptions({
      skipSession: true,
    });

    res.json({
      success: true,
      message: "Student deleted successfully",
    });
  } catch (error) {
    console.error("Delete student error:", error);

    res.status(500).json({
      success: false,
      message: error.message || "Failed to delete student",
    });
  }
};

/* ================= GET ALL STUDENTS FOR SUPER ADMIN ================= */
export const getAllStudents = async (req, res) => {
  try {
    if (req.user.role !== "super_admin") {
      return res.status(403).json({
        success: false,
        message: "Access denied",
      });
    }

    const schoolId = req.query.schoolId;

    if (!schoolId) {
      return res.status(400).json({
        success: false,
        message: "School ID is required",
      });
    }

    const students = await Student.find({ schoolId })
      .populate("classId", "name className")
      .populate("sectionId", "name sectionName")
      .populate("transport", "name routeId")
      .populate("houseId", "name code color")
      .sort({ createdAt: -1 });

    res.json({
      success: true,
      data: students,
    });
  } catch (error) {
    console.error("Get students error:", error);

    res.status(500).json({
      success: false,
      message: error.message || "Failed to fetch students",
    });
  }
};

/* ================= GET STUDENTS FOR TEACHER ================= */
export const getStudentsByTeacher = async (req, res) => {
  try {
    const schoolId = req.user?.school_id;
    const rawTeacherId = req.user?.teacher_id;

    if (!schoolId || !rawTeacherId) {
      return res
        .status(400)
        .json({ success: false, message: "Missing credentials" });
    }

    const teacherObjId = new mongoose.Types.ObjectId(rawTeacherId);
    const schoolObjId = new mongoose.Types.ObjectId(schoolId);

    // Source 1 & 2: classes where teacher appears in details.teacherId OR subjectTeachers
    const classesFromClassDoc = await Class.find({
      schoolId: schoolObjId,
      $or: [
        { "details.teacherId": teacherObjId },
        { "details.subjectTeachers.teacherId": teacherObjId },
      ],
    }).select("_id");

    // Source 3: Teacher.assignedClasses[]
    const teacher =
      await Teacher.findById(teacherObjId).select("assignedClasses");

    if (!teacher) {
      return res
        .status(404)
        .json({ success: false, message: "Teacher not found" });
    }

    // Merge and deduplicate all class IDs
    const allClassIds = new Set([
      ...classesFromClassDoc.map((c) => c._id.toString()),
      ...(teacher.assignedClasses || []).map((id) => id.toString()),
    ]);

    if (allClassIds.size === 0) {
      return res.json({ success: true, data: [], assignedClasses: [] });
    }

    const classIdArray = [...allClassIds].map(
      (id) => new mongoose.Types.ObjectId(id),
    );

    // Fetch all class docs for the dropdown (includes empty classes)
    const allClassDocs = await Class.find({
      _id: { $in: classIdArray },
    })
      .select("_id name")
      .sort({ name: 1 });

    const { page, limit, skip, paginate } = parsePagination(req.query);
    const { search, classId, gender, category } = req.query;

    const filter = {
      schoolId: schoolObjId,
      classId: { $in: classIdArray },
      // Teachers should only see active students in their assigned classes.
      isActive: { $ne: false },
    };

    if (classId) {
      if (
        mongoose.Types.ObjectId.isValid(String(classId)) &&
        allClassIds.has(String(classId))
      ) {
        filter.classId = classId;
      } else {
        return res.json({
          success: true,
          data: [],
          assignedClasses: allClassDocs,
          pagination: { total: 0, page: 1, limit, totalPages: 0, hasNextPage: false, hasPrevPage: false },
        });
      }
    }

    if (gender === "Male" || gender === "Female") {
      filter.gender = gender;
    }

    if (category) {
      if (category === "General") {
        filter.$or = [
          { category: "General" },
          { category: { $exists: false } },
          { category: null },
        ];
      } else {
        filter.category = category;
      }
    }

    if (search?.trim()) {
      const q = search.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const rx = new RegExp(q, "i");
      const searchOr = [
        { firstName: rx },
        { lastName: rx },
        { studentId: rx },
        { rollNo: rx },
        { fatherName: rx },
        { motherName: rx },
        { guardianName: rx },
        { fatherMobile: rx },
        { motherMobile: rx },
        { guardianMobile: rx },
      ];

      if (filter.$or) {
        filter.$and = [{ $or: filter.$or }, { $or: searchOr }];
        delete filter.$or;
      } else {
        filter.$or = searchOr;
      }
    }

    const total = await Student.countDocuments(filter);

    const students = await applyPagination(
      Student.find(filter)
        .populate("classId", "name")
        .populate("sectionId", "name")
        .sort({ createdAt: -1 }),
      { page, limit, skip, paginate },
    );

    if (!paginate) {
      return res.json({
        success: true,
        data: students,
        assignedClasses: allClassDocs,
      });
    }

    const meta = sendPaginated(res, { items: students, total, page, limit });
    return res.json({ ...meta, assignedClasses: allClassDocs });
  } catch (error) {
    console.error("getStudentsByTeacher error:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};
/* ================= STUDENT DOCUMENTS DIRECTORY ================= */

const DOCUMENT_LABELS = {
  studentPhoto: "Student Passport Photo",
  fatherPhoto: "Father Photo",
  motherPhoto: "Mother Photo",
  guardianPhoto: "Guardian Photo",
  birthCertificate: "Birth Certificate",
  transferCertificate: "Transfer Certificate",
  characterCertificate: "Character Certificate",
  lastMarksheet: "Last Qualifying Marksheet",
  studentAadhar: "Student Aadhaar Card",
  fatherAadhar: "Father Aadhaar",
  motherAadhar: "Mother Aadhaar",
};

const pushDocRow = (rows, base, key, label, file, source) => {
  const url = String(file?.url || "").trim();
  if (!url) return;
  rows.push({
    ...base,
    documentKey: key,
    documentLabel: label || key,
    url,
    fileType: file?.type || "",
    displayName: String(file?.displayName || "").trim(),
    status: file?.status === "Approved" ? "Approved" : "Pending",
    source,
  });
};

/**
 * Normalise an ERP document key coming from the client.
 * Accepts "passportPhoto"/"aadhar"/"lastYearMarksheet" aliases so older
 * uploads in the admission form still resolve to a stored document.
 */
const DOCUMENT_KEY_ALIASES = {
  passportphoto: "studentPhoto",
  studentpassportphoto: "studentPhoto",
  photo: "studentPhoto",
  aadhar: "studentAadhar",
  aadhaar: "studentAadhar",
  studentaadhaar: "studentAadhar",
  lastyearmarksheet: "lastMarksheet",
  lastqualifyingmarksheet: "lastMarksheet",
  marksheet: "lastMarksheet",
  tc: "transferCertificate",
  character: "characterCertificate",
};

const resolveDocumentKey = (value) => {
  const raw = String(value || "").trim();
  if (!raw) return "";
  if (DOCUMENT_LABELS[raw]) return raw;
  return DOCUMENT_KEY_ALIASES[raw.toLowerCase()] || "";
};

export const getStudentDocuments = async (req, res) => {
  try {
    const schoolId = req.user?.school_id;
    if (!schoolId) {
      return res.status(400).json({
        success: false,
        message: "School ID is required",
      });
    }

    const { classId, sectionId, search } = req.query;
    const filter = { schoolId };

    if (classId && mongoose.Types.ObjectId.isValid(String(classId))) {
      filter.classId = classId;
    }
    if (sectionId && mongoose.Types.ObjectId.isValid(String(sectionId))) {
      filter.sectionId = sectionId;
    }

    if (search?.trim()) {
      const q = search.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const rx = new RegExp(q, "i");
      filter.$or = [
        { firstName: rx },
        { lastName: rx },
        { studentId: rx },
        { rollNo: rx },
      ];
    }

    applyAcademicYearInclusive(req, filter);

    const students = await Student.find(filter)
      .setOptions({ skipSession: true })
      .select(
        "firstName lastName studentId rollNo fatherName motherName isActive classId sectionId documents extraDocuments customFields hostelOpted studentType",
      )
      .populate("classId", "name className")
      .populate("sectionId", "name sectionName")
      .sort({ createdAt: -1 })
      .lean();

    const rows = [];
    for (const student of students) {
      const base = {
        studentMongoId: String(student._id),
        studentId: student.studentId || "",
        studentName: `${student.firstName || ""} ${student.lastName || ""}`.trim(),
        rollNo: student.rollNo || "",
        fatherName: student.fatherName || "",
        motherName: student.motherName || "",
        isActive: student.isActive !== false,
        className:
          student.classId?.name || student.classId?.className || "",
        sectionName:
          student.sectionId?.name || student.sectionId?.sectionName || "",
      };

      const before = rows.length;
      const docs = student.documents || {};
      Object.entries(DOCUMENT_LABELS).forEach(([key, label]) => {
        pushDocRow(rows, base, key, label, docs[key], "documents");
      });

      (student.extraDocuments || []).forEach((doc, index) => {
        pushDocRow(
          rows,
          base,
          doc.fieldName || `extra_${index}`,
          doc.label || doc.fieldName || "Extra document",
          doc,
          "extraDocuments",
        );
      });

      (student.customFields || []).forEach((field) => {
        if (String(field?.type || "") !== "file") return;
        pushDocRow(
          rows,
          base,
          field.key || "custom_file",
          field.label || field.key || "Custom document",
          field.file,
          "customFields",
        );
      });

      // Keep students with no uploads in the Documents list so staff can upload.
      if (rows.length === before) {
        rows.push({
          ...base,
          documentKey: "",
          documentLabel: "",
          url: "",
          fileType: "",
          displayName: "",
          status: "",
          source: "none",
        });
      }
    }

    return res.json({
      success: true,
      data: rows,
      total: rows.length,
    });
  } catch (error) {
    console.error("getStudentDocuments error:", error);
    return res.status(500).json({
      success: false,
      message: error.message || "Failed to fetch student documents",
    });
  }
};

/** Update a stored student document's approval status, display name or category. */
export const updateStudentDocumentMeta = async (req, res) => {
  try {
    const schoolId = req.user?.school_id;
    if (!schoolId) {
      return res
        .status(400)
        .json({ success: false, message: "School ID is required" });
    }

    const documentKey = resolveDocumentKey(req.params.documentKey);
    if (!documentKey) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid document category" });
    }

    const student = await Student.findOne({
      _id: req.params.id,
      schoolId,
    }).setOptions({ skipSession: true });

    if (!student) {
      return res
        .status(404)
        .json({ success: false, message: "Student not found" });
    }

    const current = student.documents?.[documentKey];
    if (!current?.url) {
      return res
        .status(404)
        .json({ success: false, message: "Document not found" });
    }

    const requestedCategory =
      typeof req.body?.category === "string" && req.body.category.trim()
        ? resolveDocumentKey(req.body.category)
        : "";
    const targetKey = requestedCategory || documentKey;

    const status = ["Approved", "Pending"].includes(req.body?.status)
      ? req.body.status
      : current.status === "Approved"
        ? "Approved"
        : "Pending";

    const displayName =
      typeof req.body?.displayName === "string"
        ? req.body.displayName.trim().slice(0, 180)
        : String(current.displayName || "").trim();

    const nextFile = {
      url: current.url,
      public_id: current.public_id,
      type: current.type,
      displayName,
      status,
    };

    student.set(`documents.${targetKey}`, nextFile);
    if (targetKey !== documentKey) {
      student.set(`documents.${documentKey}`, undefined);
    }
    student.markModified("documents");
    await student.save();

    return res.json({
      success: true,
      message: "Document updated",
      data: {
        studentMongoId: String(student._id),
        documentKey: targetKey,
        documentLabel: DOCUMENT_LABELS[targetKey] || targetKey,
        displayName,
        status,
      },
    });
  } catch (error) {
    console.error("updateStudentDocumentMeta error:", error);
    return res.status(500).json({
      success: false,
      message: error.message || "Failed to update document",
    });
  }
};

/** Permanently delete one stored student document. */
export const deleteStudentDocument = async (req, res) => {
  try {
    const schoolId = req.user?.school_id;
    if (!schoolId) {
      return res
        .status(400)
        .json({ success: false, message: "School ID is required" });
    }

    const documentKey = resolveDocumentKey(req.params.documentKey);
    if (!documentKey) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid document category" });
    }

    const student = await Student.findOne({
      _id: req.params.id,
      schoolId,
    }).setOptions({ skipSession: true });

    if (!student) {
      return res
        .status(404)
        .json({ success: false, message: "Student not found" });
    }

    const current = student.documents?.[documentKey];
    if (!current?.url) {
      return res
        .status(404)
        .json({ success: false, message: "Document not found" });
    }

    if (current.public_id) {
      await deleteFromCloudinary(current.public_id).catch(() => {});
    }

    student.set(`documents.${documentKey}`, undefined);
    student.markModified("documents");
    await student.save();

    return res.json({
      success: true,
      message: "Document deleted",
      data: { documentKey },
    });
  } catch (error) {
    console.error("deleteStudentDocument error:", error);
    return res.status(500).json({
      success: false,
      message: error.message || "Failed to delete document",
    });
  }
};

/* ============ OPTIONAL SUBJECT BULK ASSIGNMENT ============ */

/** Students of a class who have not chosen any optional subject yet. */
export const getStudentsWithoutOptionalSubjects = async (req, res) => {
  try {
    const schoolId = req.user?.school_id;
    if (!schoolId) {
      return res
        .status(400)
        .json({ success: false, message: "School ID is required" });
    }

    const classId = String(req.query.classId || "").trim();
    const streamId = String(req.query.streamId || "").trim();
    const filter = {
      schoolId,
      $or: [
        { optionalSubjectIds: { $exists: false } },
        { optionalSubjectIds: { $size: 0 } },
      ],
    };
    if (classId) {
      if (!mongoose.Types.ObjectId.isValid(classId)) {
        return res
          .status(400)
          .json({ success: false, message: "Invalid classId" });
      }
      filter.classId = classId;
    }
    if (streamId) {
      if (!mongoose.Types.ObjectId.isValid(streamId)) {
        return res
          .status(400)
          .json({ success: false, message: "Invalid streamId" });
      }
      filter.streamId = streamId;
    }

    const students = await Student.find(filter)
      .select("firstName lastName studentId rollNo classId sectionId")
      .populate("classId", "name")
      .populate("sectionId", "name")
      .sort({ firstName: 1, lastName: 1 })
      .lean();

    return res.json({ success: true, count: students.length, students });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Failed to load students",
    });
  }
};

/** Assign optional subjects to selected students (only those with none). */
export const assignOptionalSubjectsBulk = async (req, res) => {
  try {
    const schoolId = req.user?.school_id;
    if (!schoolId) {
      return res
        .status(400)
        .json({ success: false, message: "School ID is required" });
    }

    const rawStudentIds = Array.isArray(req.body?.studentIds)
      ? req.body.studentIds
      : [];
    const studentIds = [
      ...new Set(
        rawStudentIds
          .map((id) => String(id || "").trim())
          .filter((id) => mongoose.Types.ObjectId.isValid(id)),
      ),
    ];
    if (!studentIds.length) {
      return res
        .status(400)
        .json({ success: false, message: "Select at least one student" });
    }

    const rawSubjectIds = Array.isArray(req.body?.subjectIds)
      ? req.body.subjectIds
      : [];
    if (!rawSubjectIds.length) {
      return res
        .status(400)
        .json({ success: false, message: "Select at least one subject" });
    }

    const students = await Student.find({
      _id: { $in: studentIds },
      schoolId,
    }).select("classId streamId optionalSubjectIds");

    const skipped = [];
    const failed = [];
    let updated = 0;

    for (const student of students) {
      if ((student.optionalSubjectIds || []).length) {
        skipped.push({
          studentId: student._id,
          reason: "Optional subject already assigned",
        });
        continue;
      }
      try {
        const resolved = await resolveOptionalSubjectIds(schoolId, {
          optionalSubjectIds: rawSubjectIds,
          streamId: student.streamId,
        });
        if (!resolved || !resolved.length) {
          failed.push({
            studentId: student._id,
            reason: "No valid subject for this student",
          });
          continue;
        }
        student.optionalSubjectIds = resolved;
        await student.save();
        updated += 1;
      } catch (error) {
        failed.push({
          studentId: student._id,
          reason: error.message || "Failed to assign",
        });
      }
    }

    return res.json({ success: true, updated, skipped, failed });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Failed to assign optional subjects",
    });
  }
};
