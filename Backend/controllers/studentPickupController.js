import PickupContact from "../models/studentPickupContact.js";
import PickupRequest from "../models/studentPickupRequest.js";
import Student from "../models/student.js";
import Class from "../models/class.js";
import Staff from "../models/staff.js";
import SchoolStaffRole from "../models/schoolStaffRole.js";
import { uploadToCloudinary } from "../utils/uploadToCloudinary.js";
import { createNotificationHelper } from "./notificationController.js";
import { dispatchChannel } from "../services/smartNotifications/adapters/index.js";
import {
  OTP_MAX_ATTEMPTS,
  createOtpSalt,
  decryptOtp,
  encryptOtp,
  generateOtp,
  hashOtp,
  isWithinOtpCooldown,
  otpExpiryDate,
  verifyOtpHash,
} from "../utils/pickupOtp.js";

const ACTIVE_STATUSES = [
  "request_created",
  "otp_generated",
  "verified_entry_authorized",
  "awaiting_teacher_handover",
  "handover_confirmed",
  "released_by_security",
];

const VERIFIABLE_STATUSES = ["otp_generated"];

const SLOT_ORDER = ["Father", "Mother", "Guardian1", "Guardian2"];
const ID_TYPES = ["Aadhaar", "PAN", "Driving License", "Voter ID"];
const normalizeId = (value) =>
  String(value || "").replace(/[\s-]+/g, "").toUpperCase();
const maskIdNumber = (value) => {
  const v = String(value || "");
  if (!v) return null;
  return v.length <= 4 ? "****" : `${v.slice(0, 2)}****${v.slice(-2)}`;
};
const SECURITY_PATTERN = /security|guard/i;
const RECEPTION_PATTERN = /reception|front office/i;
const ADMIN_PATTERN = /admin|principal|reception/i;

const normalizeMobile = (value) =>
  String(value || "")
    .trim()
    .replace(/[\s-]/g, "");

const isValidMobile = (value) => /^\d{10,15}$/.test(normalizeMobile(value));

const maskMobile = (value) => {
  const mobile = normalizeMobile(value);
  if (mobile.length < 6) return mobile ? `${mobile.slice(0, 2)}****` : "—";
  return `${mobile.slice(0, 2)}****${mobile.slice(-2)}`;
};

const studentName = (student) =>
  `${student?.firstName || ""} ${student?.lastName || ""}`.trim() || "Student";

const shortId = (id) => String(id || "").slice(-6).toUpperCase();

const addAudit = (
  doc,
  req,
  event,
  remarks = null,
  result = "success",
  actor = null
) => {
  doc.auditTrail.push({
    event,
    actorId: actor?.id || req?.user?._id || null,
    actorName: actor?.name || req?.user?.name || "System",
    actorRole: actor?.role || req?.user?.role || "system",
    result,
    remarks,
    at: new Date(),
  });
};

const toPlain = (doc) =>
  doc && typeof doc.toObject === "function" ? doc.toObject() : { ...doc };

const stripOtpSecrets = (obj) => {
  const { otpHash, otpSalt, otpCipher, ...safe } = obj;
  return safe;
};

const serializeForParent = (doc, otpOverride = undefined) => {
  const obj = toPlain(doc);
  const safe = stripOtpSecrets(obj);
  const otpActive =
    Boolean(obj.otpExpiresAt) &&
    new Date(obj.otpExpiresAt).getTime() > Date.now() &&
    !obj.otpUsed &&
    !obj.otpLocked;

  let otp = otpOverride;
  if (otp === undefined) {
    otp = otpActive ? decryptOtp(obj.otpCipher, obj._id?.toString()) : null;
  }

  return {
    ...safe,
    pickupPerson: safe.pickupPerson
      ? {
          ...safe.pickupPerson,
          idNumber: maskIdNumber(safe.pickupPerson.idNumber),
        }
      : safe.pickupPerson,
    otp: otp || null,
    otpVisible: Boolean(otp) && otpActive,
    otpVisibleUntil: otpActive ? obj.otpExpiresAt : null,
  };
};

const serializeForStaff = (doc) => {
  const obj = toPlain(doc);
  const safe = stripOtpSecrets(obj);
  delete safe.smsLogs;
  if (safe.pickupPerson) {
    safe.pickupPerson = {
      ...safe.pickupPerson,
      idNumber: maskIdNumber(safe.pickupPerson.idNumber),
    };
  }
  return { ...safe, otp: undefined };
};

const expireIfNeeded = async (doc) => {
  if (
    ACTIVE_STATUSES.includes(doc.status) &&
    doc.otpExpiresAt &&
    new Date(doc.otpExpiresAt).getTime() <= Date.now()
  ) {
    doc.status = "expired";
    doc.otpUsed = true;
    doc.otpCipher = null;
    doc.blocked = true;
    doc.blockReason = "OTP expired";
    doc.auditTrail.push({
      event: "otp_expired",
      result: "expired",
      remarks: "OTP crossed its 15 minute validity window",
      at: new Date(),
    });
    await doc.save();
    return true;
  }
  return false;
};

const getStudentForSchool = async (studentId, schoolId) =>
  Student.findOne({ _id: studentId, schoolId }).select(
    "firstName lastName studentId fatherName fatherMobile motherName motherMobile guardianName guardianMobile guardianRelation classId sectionId documents parentCredentials"
  );

const getEffectiveContacts = async (schoolId, student) => {
  const stored = await PickupContact.find({
    schoolId,
    studentId: student._id,
  }).lean();

  const bySlot = new Map(stored.map((item) => [item.slot, item]));
  const base = [
    {
      slot: "Father",
      contactType: "Parent",
      relation: "Father",
      name: student.fatherName || "",
      mobile: student.fatherMobile || "",
      photo: student.documents?.fatherPhoto || null,
    },
    {
      slot: "Mother",
      contactType: "Parent",
      relation: "Mother",
      name: student.motherName || "",
      mobile: student.motherMobile || "",
      photo: student.documents?.motherPhoto || null,
    },
    {
      slot: "Guardian1",
      contactType: "Guardian",
      relation: student.guardianRelation || "Guardian 1",
      name: student.guardianName || "",
      mobile: student.guardianMobile || "",
      photo: student.documents?.guardianPhoto || null,
    },
  ];

  const contacts = [...base];

  bySlot.forEach((item, slot) => {
    const index = contacts.findIndex((c) => c.slot === slot);
    const mapped = {
      ...item,
      _id: item._id,
      contactId: item._id,
      contactType: item.contactType,
      slot: item.slot,
      name: item.name,
      relation: item.relation,
      mobile: item.mobile,
      photo: item.photo || null,
      approvalStatus: item.approvalStatus,
      activeFlag: item.activeFlag,
      source: "pickupContact",
    };
    if (index >= 0) contacts[index] = mapped;
    else contacts.push(mapped);
  });

  return contacts.map((contact) => ({
    ...contact,
    contactId: contact.contactId || contact._id || null,
    approvalStatus: contact.approvalStatus || "Approved",
    activeFlag: contact.activeFlag !== false,
    source: contact.source || "student",
    key: contact.slot,
  }));
};

const findSelectableContact = (
  contacts,
  { contactId, slot, contactType }
) => {
  const selected = contacts.find((item) => {
    if (contactId && String(item.contactId) === String(contactId)) return true;
    if (!contactId && slot && item.slot === slot) {
      return !contactType || item.contactType === contactType;
    }
    return false;
  });

  if (!selected) {
    return {
      error: "Select an approved pickup person from the list",
      contact: null,
    };
  }

  if (selected.approvalStatus !== "Approved" || !selected.activeFlag) {
    return {
      error: "This pickup person is not approved for student pickup",
      contact: null,
    };
  }

  if (!selected.name?.trim() || !isValidMobile(selected.mobile)) {
    return {
      error: "This pickup person does not have a valid registered mobile number",
      contact: null,
    };
  }

  return { error: null, contact: selected };
};

const getStaffContext = async (req) => {
  const role = req.user?.role;

  if (role === "school_admin") {
    return {
      role,
      isAdmin: true,
      isReception: false,
      isSecurity: false,
      isTeacher: false,
      permissions: [],
    };
  }

  if (role === "teacher_admin") {
    return {
      role,
      isAdmin: false,
      isReception: false,
      isSecurity: false,
      isTeacher: true,
      permissions: [],
    };
  }

  if (role === "student_admin") {
    return {
      role,
      isParent: true,
      isAdmin: false,
      isReception: false,
      isSecurity: false,
      isTeacher: false,
      permissions: [],
    };
  }

  if (role !== "staff_admin") {
    return null;
  }

  const staff = await Staff.findById(req.user.staff_id)
    .select(
      "staffRole staffRoleCustom customRoleId isAdminGroup permissions status"
    )
    .populate("customRoleId", "name");

  if (!staff || staff.status === "Inactive") return null;

  const customName =
    staff.customRoleId?.name || staff.staffRoleCustom || "";

  return {
    role,
    staffId: staff._id,
    staffRole: staff.staffRole,
    customRoleName: customName,
    isAdmin:
      staff.isAdminGroup ||
      ["administrator", "principal"].includes(staff.staffRole) ||
      ADMIN_PATTERN.test(customName),
    isReception:
      staff.staffRole === "receptionist" || RECEPTION_PATTERN.test(customName),
    isSecurity:
      staff.staffRole === "security_guard" || SECURITY_PATTERN.test(customName),
    isTeacher: staff.staffRole === "teacher" || /teacher/i.test(customName),
    permissions: staff.permissions || [],
  };
};

const canViewQueue = (ctx) =>
  Boolean(
    ctx &&
      (ctx.isSecurity ||
        ctx.isAdmin ||
        ctx.isReception ||
        (ctx.permissions || []).includes("gatepass"))
  );

const canManageContacts = (ctx) =>
  Boolean(ctx && (ctx.isAdmin || ctx.isReception));

const canOperateGate = (ctx) =>
  Boolean(ctx && (ctx.isSecurity || ctx.isAdmin));

const notification = async ({
  schoolId,
  targets,
  title,
  message,
  systemKey,
  studentId = null,
  studentName: name = null,
  status = null,
  link = null,
}) => {
  try {
    await createNotificationHelper({
      title,
      message,
      notificationType: "gatepass",
      eventType: "PARENT.GATE_PASS",
      schoolId,
      targets,
      systemKey: `student-pickup:${systemKey}:${Date.now()}`,
      link,
      payloadExtras: {
        studentId,
        studentName: name,
        message,
        status,
      },
    });
  } catch (error) {
    console.error("Student pickup notification error:", error.message);
  }
};

const notifyParent = (schoolId, studentId, title, message, key, status) =>
  notification({
    schoolId,
    studentId,
    studentName: null,
    targets: [{ type: "student", studentId, schoolId }],
    title,
    message,
    systemKey: `parent:${studentId}:${key}`,
    status,
    link: "/parent/gatepass?tab=pickup",
  });

const getSchoolStaffTargets = async (schoolId, kind) => {
  const pattern =
    kind === "security" ? SECURITY_PATTERN : RECEPTION_PATTERN;
  const adminPattern =
    kind === "security" ? SECURITY_PATTERN : ADMIN_PATTERN;

  const roleDocs = await SchoolStaffRole.find({
    schoolId,
    name: { $regex: adminPattern },
  }).select("_id");

  const roleIds = roleDocs.map((role) => role._id);

  const staff = await Staff.find({
    schoolId,
    status: "Active",
    $or: [
      kind === "security"
        ? { staffRole: "security_guard" }
        : { staffRole: { $in: ["administrator", "principal", "receptionist"] } },
      { customRoleId: { $in: roleIds } },
      { staffRoleCustom: { $regex: pattern } },
    ],
  }).select("_id");

  return staff.map((item) => ({
    type: "role",
    roles: ["staff_admin"],
    staffId: item._id,
    schoolId,
  }));
};

const notifySchool = async ({
  schoolId,
  studentId,
  title,
  message,
  key,
  status,
  includeSecurity = true,
  includeAdmin = true,
}) => {
  const targets = [];

  if (includeSecurity) {
    targets.push(...(await getSchoolStaffTargets(schoolId, "security")));
  }
  if (includeAdmin) {
    targets.push({ type: "role", roles: ["school_admin"], schoolId });
    targets.push(...(await getSchoolStaffTargets(schoolId, "admin")));
  }

  if (!targets.length) return;

  await notification({
    schoolId,
    studentId,
    targets,
    title,
    message,
    systemKey: `school:${key}`,
    status,
  });
};

const dispatchSms = async ({
  schoolId,
  mobile,
  message,
  purpose,
  recipientContactId = null,
}) => {
  const normalized = normalizeMobile(mobile);
  if (!isValidMobile(normalized)) {
    return {
      dispatchStatus: "failed",
      failureReason: "No valid registered mobile number",
      maskedMobile: maskMobile(mobile),
      provider: null,
      providerMessageId: null,
      sentAt: null,
    };
  }

  try {
    const result = await dispatchChannel("sms", {
      job: {
        schoolId,
        channel: "sms",
        recipient: { mobile: normalized },
        subject: "EduAItor student pickup",
        body: message,
      },
    });

    const ok = Boolean(result?.ok);
    return {
      dispatchStatus: ok ? "sent" : "failed",
      failureReason: ok
        ? null
        : result?.responseSummary ||
          result?.errorCode ||
          "SMS provider unavailable",
      maskedMobile: maskMobile(normalized),
      provider: result?.provider || null,
      providerMessageId:
        result?.providerMessageId || result?.messageId || null,
      sentAt: ok ? new Date() : null,
    };
  } catch (error) {
    return {
      dispatchStatus: "failed",
      failureReason: error?.message || "SMS dispatch failed",
      maskedMobile: maskMobile(normalized),
      provider: null,
      providerMessageId: null,
      sentAt: null,
    };
  }
};

const guardianOtpMessage = (student, otp) =>
  `Your OTP for pickup verification of ${studentName(student)} is ${otp}. Valid for 15 minutes. DO NOT share this with anyone.`;

const sendParentFailureSms = async (schoolId, student, request) => {
  const mobile =
    student?.parentCredentials?.username ||
    student?.fatherMobile ||
    student?.motherMobile ||
    student?.guardianMobile;

  await dispatchSms({
    schoolId,
    mobile,
    purpose: "parent_authentication_failure",
    message: `Your ward's pickup authentication has failed. Please contact the school immediately. Request #${shortId(request?._id)}.`,
  });
};

/* ═══════════════════════════════════════════════════
   PARENT — approved pickup contacts
   ═══════════════════════════════════════════════════ */
export const getParentPickupContacts = async (req, res, next) => {
  try {
    if (req.user?.role !== "student_admin") {
      return res.status(403).json({
        success: false,
        message: "Only parents can view pickup contacts",
      });
    }

    const student = await getStudentForSchool(
      req.user.student_id,
      req.user.school_id
    );

    if (!student) {
      return res
        .status(404)
        .json({ success: false, message: "Student not found" });
    }

    const contacts = await getEffectiveContacts(req.user.school_id, student);
    const selectable = contacts.filter(
      (item) =>
        item.approvalStatus === "Approved" &&
        item.activeFlag &&
        item.name &&
        isValidMobile(item.mobile)
    );

    return res.json({ success: true, data: selectable });
  } catch (error) {
    next(error);
  }
};

/* ═══════════════════════════════════════════════════
   PARENT — create pickup request + OTP
   ═══════════════════════════════════════════════════ */
export const createPickupRequest = async (req, res, next) => {
  try {
    if (req.user?.role !== "student_admin") {
      return res.status(403).json({
        success: false,
        message: "Only parents can initiate a student pickup",
      });
    }

    const schoolId = req.user.school_id;
    const student = await getStudentForSchool(
      req.user.student_id,
      schoolId
    );

    if (!student) {
      return res
        .status(404)
        .json({ success: false, message: "Student not found" });
    }

    const contacts = await getEffectiveContacts(schoolId, student);
    const { error, contact } = findSelectableContact(contacts, {
      contactId: req.body.contactId || req.body.selectedContactId,
      slot: req.body.slot || req.body.selectedContactSlot,
      contactType: req.body.contactType || req.body.selectedContactType,
    });

    if (error) {
      return res.status(400).json({ success: false, message: error });
    }

    const duplicate = await PickupRequest.findOne({
      schoolId,
      studentId: student._id,
      status: { $in: ACTIVE_STATUSES },
    });

    if (duplicate) {
      return res.status(409).json({
        success: false,
        message: "An active pickup request already exists for this student",
        data: serializeForParent(duplicate),
      });
    }

    const idType = String(req.body.idType || "").trim();
    const idNumber = normalizeId(req.body.idNumber);
    if (!ID_TYPES.includes(idType)) {
      return res.status(400).json({
        success: false,
        message: "Select the pickup person's Government ID type",
      });
    }
    if (idNumber.length < 4) {
      return res.status(400).json({
        success: false,
        message: "Enter the pickup person's Government ID number",
      });
    }

    const request = await PickupRequest.create({
      schoolId,
      studentId: student._id,
      initiatedByParentId: req.user._id || student._id,
      selectedContactId: contact.contactId || null,
      selectedContactType: contact.contactType,
      selectedContactSlot: contact.slot,
      pickupPerson: {
        name: contact.name,
        relation: contact.relation,
        mobile: normalizeMobile(contact.mobile),
        photo: contact.photo || null,
        idType,
        idNumber,
      },
      status: "request_created",
    });

    addAudit(
      request,
      req,
      "request_created",
      `${contact.relation} selected as pickup person`
    );
    await request.save();

    const name = studentName(student);
    await notifyParent(
      schoolId,
      student._id,
      "Pickup Request Awaiting Approval",
      `Pickup request for ${name} is waiting for school approval.`,
      `created:${request._id}`,
      "request_created"
    );
    await notifySchool({
      schoolId,
      studentId: student._id,
      title: "Pickup Approval Required",
      message: `${name} pickup request for ${contact.name} (${contact.relation}) needs approval.`,
      key: `created:${request._id}`,
      status: "request_created",
    });

    return res.status(201).json({
      success: true,
      message: "Pickup request submitted. Awaiting school approval.",
      data: serializeForParent(request),
    });
  } catch (error) {
    next(error);
  }
};

/* ═══════════════════════════════════════════════════
   PARENT — active request + history
   ═══════════════════════════════════════════════════ */
const teacherAssignedToStudent = async (req, student) => {
  const teacherId = req.user?.teacher_id;
  if (!teacherId) return false;
  const classId = student?.classId?._id || student?.classId;
  const sectionId = student?.sectionId?._id || student?.sectionId;
  if (!classId) return false;
  const cls = await Class.findOne({
    _id: classId,
    schoolId: req.user.school_id,
  })
    .select("details")
    .lean();
  const detail = (cls?.details || []).find(
    (d) => String(d.sectionId || "") === String(sectionId || ""),
  );
  return Boolean(
    detail &&
      (String(detail.teacherId || "") === String(teacherId) ||
        (detail.subjectTeachers || []).some(
          (st) => String(st.teacherId || "") === String(teacherId),
        )),
  );
};

const issuePickupOtp = async (request, req) => {
  const otp = generateOtp();
  const salt = createOtpSalt();
  request.otpSalt = salt;
  request.otpHash = hashOtp(otp, salt);
  request.otpCipher = encryptOtp(otp, request._id.toString());
  request.otpGeneratedAt = new Date();
  request.otpExpiresAt = otpExpiryDate();
  request.lastOtpSentAt = new Date();
  request.otpAttempts = 0;
  request.otpLocked = false;
  request.otpUsed = false;
  request.status = "otp_generated";
  addAudit(
    request,
    req,
    "otp_generated",
    `Valid until ${request.otpExpiresAt.toISOString()}`,
  );

  if (request.selectedContactType === "Guardian") {
    const sms = await dispatchSms({
      schoolId: req.user.school_id,
      mobile: request.pickupPerson.mobile,
      message: guardianOtpMessage(request.studentId, otp),
      purpose: "guardian_otp",
      recipientContactId: request.selectedContactId || null,
    });
    request.otpDeliveryStatus = sms.dispatchStatus;
    request.otpDeliveryFailureReason = sms.failureReason;
    request.smsLogs.push({ purpose: "guardian_otp", ...sms });
    addAudit(
      request,
      req,
      "guardian_sms_dispatched",
      `${sms.dispatchStatus}${sms.failureReason ? ` - ${sms.failureReason}` : ""}`,
      sms.dispatchStatus === "sent" ? "success" : "failed",
    );
  } else {
    request.otpDeliveryStatus = "not_required";
    addAudit(
      request,
      req,
      "guardian_sms_skipped",
      "Parent pickup - OTP shown in parent app only",
    );
  }
  return otp;
};

/* ═══════════════════════════════════════════════════
   SCHOOL / TEACHER - approve request and issue OTP
   ═══════════════════════════════════════════════════ */
export const approvePickupRequest = async (req, res, next) => {
  try {
    const ctx = await getStaffContext(req);
    if (!ctx || !(ctx.isAdmin || ctx.isReception || ctx.isTeacher)) {
      return res.status(403).json({
        success: false,
        message:
          "Only school admin, reception or the student's teacher can approve pickup requests",
      });
    }

    const request = await PickupRequest.findOne({
      _id: req.params.id,
      schoolId: req.user.school_id,
    }).populate("studentId", "firstName lastName classId sectionId");

    if (!request) {
      return res
        .status(404)
        .json({ success: false, message: "Pickup request not found" });
    }
    if (request.status !== "request_created") {
      return res.status(400).json({
        success: false,
        message: `This pickup request is ${request.status.replaceAll("_", " ")}`,
      });
    }
    if (
      ctx.isTeacher &&
      !(await teacherAssignedToStudent(req, request.studentId))
    ) {
      return res.status(403).json({
        success: false,
        message: "You are not assigned to this student's class/section",
      });
    }

    const otp = await issuePickupOtp(request, req);
    request.approvedBy = req.user._id;
    request.approvedByName = req.user.name || ctx.customRoleName || "Staff";
    request.approvedByRole = ctx.staffRole || ctx.role;
    request.approvedAt = new Date();
    addAudit(
      request,
      req,
      "request_approved",
      `OTP issued to ${request.pickupPerson.name}`,
    );
    await request.save();

    await notifyParent(
      req.user.school_id,
      request.studentId?._id || request.studentId,
      "Pickup Approved",
      `OTP is now available in the app for ${request.pickupPerson.name}.`,
      `approved:${request._id}`,
      "otp_generated",
    );

    return res.json({
      success: true,
      message: "Pickup approved. OTP generated.",
      data: serializeForParent(request, otp),
    });
  } catch (error) {
    next(error);
  }
};

export const getMyPickupRequests = async (req, res, next) => {
  try {
    if (req.user?.role !== "student_admin") {
      return res.status(403).json({
        success: false,
        message: "Only parents can view pickup requests",
      });
    }

    const requests = await PickupRequest.find({
      schoolId: req.user.school_id,
      studentId: req.user.student_id,
    })
      .sort({ createdAt: -1 })
      .limit(100);

    const active = [];
    for (const request of requests) {
      await expireIfNeeded(request);
      active.push(serializeForParent(request));
    }

    return res.json({
      success: true,
      data: active.filter((item) => ACTIVE_STATUSES.includes(item.status)),
      history: active.filter((item) => !ACTIVE_STATUSES.includes(item.status)),
    });
  } catch (error) {
    next(error);
  }
};

/* ═══════════════════════════════════════════════════
   PARENT — resend OTP (30 second cooldown)
   ═══════════════════════════════════════════════════ */
export const resendPickupOtp = async (req, res, next) => {
  try {
    if (req.user?.role !== "student_admin") {
      return res
        .status(403)
        .json({ success: false, message: "Only parents can resend OTP" });
    }

    const request = await PickupRequest.findOne({
      _id: req.params.id,
      schoolId: req.user.school_id,
      studentId: req.user.student_id,
    });

    if (!request) {
      return res
        .status(404)
        .json({ success: false, message: "Pickup request not found" });
    }

    if (!["otp_generated", "expired"].includes(request.status)) {
      return res.status(400).json({
        success: false,
        message: `OTP cannot be resent for a ${request.status.replaceAll("_", " ")} request`,
      });
    }

    if (
      isWithinOtpCooldown(request.lastOtpSentAt) &&
      request.status !== "expired"
    ) {
      return res.status(429).json({
        success: false,
        message: "Please wait 30 seconds before requesting another OTP",
        retryAfter: 30,
      });
    }

    const student = await getStudentForSchool(
      req.user.student_id,
      req.user.school_id
    );

    const otp = generateOtp();
    const salt = createOtpSalt();
    request.otpSalt = salt;
    request.otpHash = hashOtp(otp, salt);
    request.otpCipher = encryptOtp(otp, request._id.toString());
    request.otpGeneratedAt = new Date();
    request.otpExpiresAt = otpExpiryDate();
    request.otpAttempts = 0;
    request.otpLocked = false;
    request.otpUsed = false;
    request.otpVerifiedAt = null;
    request.blocked = false;
    request.blockReason = null;
    request.lastOtpSentAt = new Date();
    request.status = "otp_generated";
    addAudit(request, req, "otp_resent", "Parent requested a fresh OTP");

    if (request.selectedContactType === "Guardian") {
      const sms = await dispatchSms({
        schoolId: req.user.school_id,
        mobile: request.pickupPerson.mobile,
        message: guardianOtpMessage(student, otp),
        purpose: "guardian_otp_resend",
        recipientContactId: request.selectedContactId,
      });
      request.otpDeliveryStatus = sms.dispatchStatus;
      request.otpDeliveryFailureReason = sms.failureReason;
      request.smsLogs.push({ purpose: "guardian_otp_resend", ...sms });
      addAudit(
        request,
        req,
        "guardian_sms_dispatched",
        `${sms.dispatchStatus}${sms.failureReason ? ` — ${sms.failureReason}` : ""}`,
        sms.dispatchStatus === "sent" ? "success" : "failed"
      );
    }

    await request.save();

    await notifyParent(
      req.user.school_id,
      req.user.student_id,
      "New Pickup OTP Generated",
      `A fresh OTP is available in the app for ${studentName(student)}.`,
      `resent:${request._id}:${Date.now()}`,
      "otp_generated"
    );

    return res.json({
      success: true,
      message: "OTP regenerated",
      data: serializeForParent(request, otp),
    });
  } catch (error) {
    next(error);
  }
};

/* ═══════════════════════════════════════════════════
   PARENT — cancel request (invalidates OTP immediately)
   ═══════════════════════════════════════════════════ */
export const cancelPickupRequest = async (req, res, next) => {
  try {
    if (req.user?.role !== "student_admin") {
      return res
        .status(403)
        .json({ success: false, message: "Only parents can cancel pickup" });
    }

    const request = await PickupRequest.findOne({
      _id: req.params.id,
      schoolId: req.user.school_id,
      studentId: req.user.student_id,
    });

    if (!request) {
      return res
        .status(404)
        .json({ success: false, message: "Pickup request not found" });
    }

    if (!ACTIVE_STATUSES.includes(request.status)) {
      return res.status(400).json({
        success: false,
        message: `Cannot cancel a ${request.status.replaceAll("_", " ")} pickup request`,
      });
    }

    request.status = "cancelled";
    request.cancelledAt = new Date();
    request.otpUsed = true;
    request.otpCipher = null;
    request.otpHash = null;
    addAudit(request, req, "request_cancelled", "Cancelled by parent");
    await request.save();

    await notifySchool({
      schoolId: req.user.school_id,
      studentId: request.studentId,
      title: "Student Pickup Cancelled",
      message: `Pickup request #${shortId(request._id)} was cancelled by the parent.`,
      key: `cancelled:${request._id}`,
      status: "cancelled",
    });

    return res.json({
      success: true,
      message: "Pickup request cancelled. OTP is no longer valid.",
      data: serializeForParent(request, null),
    });
  } catch (error) {
    next(error);
  }
};

/* ═══════════════════════════════════════════════════
   SECURITY / ADMIN — live pickup queue
   ═══════════════════════════════════════════════════ */
export const getPickupQueue = async (req, res, next) => {
  try {
    const ctx = await getStaffContext(req);
    if (!canViewQueue(ctx)) {
      return res.status(403).json({
        success: false,
        message: "You are not authorised to view the pickup queue",
      });
    }

    const filter = { schoolId: req.user.school_id };
    if (req.query.status && req.query.status !== "all") {
      filter.status = req.query.status;
    } else if (!req.query.status) {
      // Default to actionable requests; completed/cancelled history stays in audit.
      filter.status = { $in: ACTIVE_STATUSES };
    }

    const requests = await PickupRequest.find(filter)
      .populate({
        path: "studentId",
        select:
          "firstName lastName studentId classId sectionId documents.studentPhoto parentCredentials",
        populate: [
          { path: "classId", select: "name" },
          { path: "sectionId", select: "name" },
        ],
      })
      .sort({ createdAt: -1 })
      .limit(200);

    for (const request of requests) await expireIfNeeded(request);

    return res.json({
      success: true,
      canOperateGate: canOperateGate(ctx),
      canManageContacts: canManageContacts(ctx),
      data: requests.map(serializeForStaff),
    });
  } catch (error) {
    next(error);
  }
};

/* ═══════════════════════════════════════════════════
   SECURITY — verify OTP and authorise entry
   ═══════════════════════════════════════════════════ */
export const verifyPickupOtp = async (req, res, next) => {
  try {
    const ctx = await getStaffContext(req);
    if (!canOperateGate(ctx)) {
      return res.status(403).json({
        success: false,
        message: "Only authorised security users can verify pickup OTP",
      });
    }

    const request = await PickupRequest.findOne({
      _id: req.params.id,
      schoolId: req.user.school_id,
    }).populate(
      "studentId",
      "firstName lastName studentId fatherMobile motherMobile guardianMobile parentCredentials"
    );

    if (!request) {
      return res
        .status(404)
        .json({ success: false, message: "Pickup request not found" });
    }

    await expireIfNeeded(request);

    if (!VERIFIABLE_STATUSES.includes(request.status)) {
      return res.status(400).json({
        success: false,
        message: `This pickup request is ${request.status.replaceAll("_", " ")}`,
        data: serializeForStaff(request),
      });
    }

    if (request.blocked || request.otpLocked) {
      return res.status(423).json({
        success: false,
        message: "This request is blocked. Parent must cancel and create a new request.",
      });
    }

    const otp = String(req.body.otp || "").replace(/\D/g, "");
    if (!/^\d{4}$/.test(otp)) {
      return res
        .status(400)
        .json({ success: false, message: "Enter the 4-digit OTP" });
    }

    const providedId = normalizeId(req.body.idNumber);
    const expectedId = normalizeId(request.pickupPerson?.idNumber);
    if (expectedId && providedId !== expectedId) {
      addAudit(
        request,
        req,
        "government_id_mismatch",
        "Pickup person Government ID did not match the request",
        "failure",
      );
      await request.save();
      return res.status(400).json({
        success: false,
        message: "Government ID number does not match the pickup request",
      });
    }

    const valid = verifyOtpHash(
      otp,
      request.otpSalt,
      request.otpHash
    );

    if (!valid) {
      request.otpAttempts += 1;
      addAudit(
        request,
        req,
        "otp_verification_failed",
        `Attempt ${request.otpAttempts} of ${OTP_MAX_ATTEMPTS}`,
        "failure"
      );

      if (request.otpAttempts >= OTP_MAX_ATTEMPTS) {
        request.otpLocked = true;
        request.otpUsed = true;
        request.otpCipher = null;
        request.blocked = true;
        request.blockReason = "Too many incorrect OTP attempts";
        request.status = "authentication_failed";
        addAudit(
          request,
          req,
          "authentication_locked",
          "Maximum failed OTP attempts reached",
          "failure"
        );
      }

      await request.save();

      if (request.otpLocked) {
        await notifyParent(
          req.user.school_id,
          request.studentId,
          "Pickup Authentication Failed",
          `Your ward's pickup authentication has failed. Please contact the school immediately. Request #${shortId(request._id)}.`,
          `auth-failed:${request._id}`,
          "authentication_failed"
        );
        await sendParentFailureSms(
          req.user.school_id,
          request.studentId,
          request
        );
        await notifySchool({
          schoolId: req.user.school_id,
          studentId: request.studentId?._id || request.studentId,
          title: "Pickup Authentication Failure",
          message: `Request #${shortId(request._id)} is blocked after 3 incorrect OTP attempts. Contact the parent.`,
          key: `auth-failed:${request._id}`,
          status: "authentication_failed",
        });
      }

      return res.status(request.otpLocked ? 423 : 400).json({
        success: false,
        message: request.otpLocked
          ? "OTP locked after 3 failed attempts. Parent must create a new request."
          : `Incorrect OTP. ${OTP_MAX_ATTEMPTS - request.otpAttempts} attempt(s) remaining.`,
        attemptsRemaining: Math.max(0, OTP_MAX_ATTEMPTS - request.otpAttempts),
      });
    }

    request.otpUsed = true;
    request.otpVerifiedAt = new Date();
    request.verifiedBy = req.user._id;
    request.verifiedByName = req.user.name || ctx.customRoleName || "Security";
    request.verifiedByRole = ctx.staffRole || ctx.role;
    request.entryAuthorizedAt = new Date();
    request.status = "verified_entry_authorized";
    addAudit(
      request,
      req,
      "otp_verified",
      "OTP verified; school entry authorised",
      "success",
      {
        id: req.user._id,
        name: request.verifiedByName,
        role: request.verifiedByRole,
      }
    );
    request.status = "awaiting_teacher_handover";
    addAudit(
      request,
      req,
      "awaiting_teacher_handover",
      "Student must be physically handed to the selected pickup person",
      "success",
      {
        id: req.user._id,
        name: request.verifiedByName,
        role: request.verifiedByRole,
      }
    );
    await request.save();

    await notifyParent(
      req.user.school_id,
      request.studentId?._id || request.studentId,
      "Pickup Verified",
      `Entry authorised for ${request.pickupPerson.name}. Teacher handover is next.`,
      `verified:${request._id}`,
      "awaiting_teacher_handover"
    );

    return res.json({
      success: true,
      message: "OTP verified. Entry authorised. Awaiting teacher handover.",
      data: serializeForStaff(request),
    });
  } catch (error) {
    next(error);
  }
};

/* ═══════════════════════════════════════════════════
   SECURITY — pickup person mismatch escalation
   ═══════════════════════════════════════════════════ */
export const reportPickupMismatch = async (req, res, next) => {
  try {
    const ctx = await getStaffContext(req);
    if (!canOperateGate(ctx)) {
      return res.status(403).json({
        success: false,
        message: "Only authorised security users can report a mismatch",
      });
    }

    const request = await PickupRequest.findOne({
      _id: req.params.id,
      schoolId: req.user.school_id,
    }).populate(
      "studentId",
      "firstName lastName studentId fatherMobile motherMobile guardianMobile parentCredentials"
    );

    if (!request) {
      return res
        .status(404)
        .json({ success: false, message: "Pickup request not found" });
    }

    if (!ACTIVE_STATUSES.includes(request.status)) {
      return res.status(400).json({
        success: false,
        message: `This pickup request is ${request.status.replaceAll("_", " ")}`,
      });
    }

    const reason = req.body.reason?.trim() || "Person at gate does not match approved pickup contact";
    request.status = "mismatch_reported";
    request.blocked = true;
    request.blockReason = reason;
    request.otpUsed = true;
    request.otpCipher = null;
    request.otpHash = null;
    addAudit(request, req, "pickup_person_mismatch", reason, "failure");
    await request.save();

    await notifyParent(
      req.user.school_id,
      request.studentId?._id || request.studentId,
      "Pickup Authentication Failed",
      `Your ward's pickup authentication has failed. Please contact the school immediately. Request #${shortId(request._id)}.`,
      `mismatch:${request._id}`,
      "mismatch_reported"
    );
    await sendParentFailureSms(
      req.user.school_id,
      request.studentId,
      request
    );
    await notifySchool({
      schoolId: req.user.school_id,
      studentId: request.studentId?._id || request.studentId,
      title: "Pickup Person Mismatch",
      message: `Request #${shortId(request._id)}: ${reason}. Parent contacted and escalation required.`,
      key: `mismatch:${request._id}`,
      status: "mismatch_reported",
    });

    return res.json({
      success: true,
      message: "Mismatch recorded. Entry and release are blocked.",
      data: serializeForStaff(request),
    });
  } catch (error) {
    next(error);
  }
};

/* ═══════════════════════════════════════════════════
   TEACHER — confirm physical handover to pickup person
   ═══════════════════════════════════════════════════ */
export const confirmTeacherHandover = async (req, res, next) => {
  try {
    const teacherId = req.user?.teacher_id;
    if (req.user?.role !== "teacher_admin" || !teacherId) {
      return res.status(403).json({
        success: false,
        message: "Only the student's teacher can confirm handover",
      });
    }

    const request = await PickupRequest.findOne({
      _id: req.params.id,
      schoolId: req.user.school_id,
    }).populate("studentId", "firstName lastName classId sectionId");

    if (!request) {
      return res
        .status(404)
        .json({ success: false, message: "Pickup request not found" });
    }

    if (request.status !== "awaiting_teacher_handover") {
      return res.status(400).json({
        success: false,
        message: `This pickup request is ${request.status.replaceAll("_", " ")}`,
      });
    }

    const assigned = await teacherAssignedToStudent(req, request.studentId);
    if (!assigned) {
      return res.status(403).json({
        success: false,
        message: "You are not assigned to this student's class/section",
      });
    }

    request.status = "handover_confirmed";
    request.handoverConfirmedBy = req.user._id;
    request.handoverConfirmedByName = req.user.name || "Teacher";
    request.handoverConfirmedByRole = "teacher";
    request.handoverConfirmedAt = new Date();
    addAudit(
      request,
      req,
      "teacher_handover_confirmed",
      "Student handed over to the pickup person",
      "success",
    );
    await request.save();

    await notifyParent(
      req.user.school_id,
      request.studentId?._id || request.studentId,
      "Student Handed Over",
      `${studentName(request.studentId)} has been handed over to ${request.pickupPerson.name}. Security will confirm the exit.`,
      `handover:${request._id}`,
      "handover_confirmed",
    );

    return res.json({
      success: true,
      message: "Teacher handover confirmed. Security can confirm exit.",
      data: serializeForStaff(request),
    });
  } catch (error) {
    next(error);
  }
};

/* ═══════════════════════════════════════════════════
   SECURITY — final release / exit confirmation
   ═══════════════════════════════════════════════════ */
export const confirmPickupExit = async (req, res, next) => {
  try {
    const ctx = await getStaffContext(req);
    if (!canOperateGate(ctx)) {
      return res.status(403).json({
        success: false,
        message: "Only authorised security users can confirm student exit",
      });
    }

    const request = await PickupRequest.findOne({
      _id: req.params.id,
      schoolId: req.user.school_id,
    }).populate("studentId", "firstName lastName studentId");

    if (!request) {
      return res
        .status(404)
        .json({ success: false, message: "Pickup request not found" });
    }

    if (request.status !== "handover_confirmed") {
      return res.status(400).json({
        success: false,
        message:
          "Teacher handover must be confirmed before exit confirmation",
      });
    }

    const now = new Date();
    const actorName = req.user.name || ctx.customRoleName || "Security";
    const actorRole = ctx.staffRole || ctx.role;

    request.status = "released_by_security";
    request.releasedBy = req.user._id;
    request.releasedByName = actorName;
    request.releasedByRole = actorRole;
    request.releasedAt = now;
    addAudit(
      request,
      req,
      "released_by_security",
      "Student released after physical teacher handover",
      "success",
      { id: req.user._id, name: actorName, role: actorRole }
    );

    request.status = "completed_exit_confirmed";
    request.exitConfirmedBy = req.user._id;
    request.exitConfirmedByName = actorName;
    request.exitConfirmedAt = now;
    addAudit(
      request,
      req,
      "exit_confirmed",
      `Exit confirmed with ${request.pickupPerson.name}`,
      "success",
      { id: req.user._id, name: actorName, role: actorRole }
    );
    await request.save();

    await notifyParent(
      req.user.school_id,
      request.studentId?._id || request.studentId,
      "Pickup Completed",
      `${studentName(request.studentId)} has left the school with ${request.pickupPerson.name}.`,
      `completed:${request._id}`,
      "completed_exit_confirmed"
    );

    return res.json({
      success: true,
      message: "Student exit confirmed. Pickup request completed.",
      data: serializeForStaff(request),
    });
  } catch (error) {
    next(error);
  }
};

/* ═══════════════════════════════════════════════════
   ADMIN / RECEPTION — pickup contact management
   ═══════════════════════════════════════════════════ */
export const getPickupAdminStudents = async (req, res, next) => {
  try {
    const ctx = await getStaffContext(req);
    if (!canManageContacts(ctx)) {
      return res.status(403).json({
        success: false,
        message: "Only school admin or reception can manage pickup contacts",
      });
    }

    const students = await Student.find({ schoolId: req.user.school_id })
      .select("firstName lastName studentId classId sectionId")
      .populate("classId", "name")
      .populate("sectionId", "name")
      .sort({ firstName: 1 })
      .limit(500);

    return res.json({ success: true, data: students });
  } catch (error) {
    next(error);
  }
};

export const getPickupAdminContacts = async (req, res, next) => {
  try {
    const ctx = await getStaffContext(req);
    if (!canManageContacts(ctx)) {
      return res.status(403).json({
        success: false,
        message: "Only school admin or reception can manage pickup contacts",
      });
    }

    const studentId = req.query.studentId;
    const filter = { schoolId: req.user.school_id };
    if (studentId) filter.studentId = studentId;

    const contacts = await PickupContact.find(filter)
      .populate("studentId", "firstName lastName studentId")
      .sort({ createdAt: -1 });

    return res.json({ success: true, data: contacts });
  } catch (error) {
    next(error);
  }
};

const validateContactPayload = (body) => {
  if (!body.studentId) return "Student is required";
  if (!SLOT_ORDER.includes(body.slot)) return "Select a valid pickup slot";
  if (!body.name?.trim()) return "Pickup contact name is required";
  if (!body.relation?.trim()) return "Relationship is required";
  if (!isValidMobile(body.mobile)) return "Enter a valid 10-15 digit mobile number";
  if (!["Pending", "Approved", "Disabled"].includes(body.approvalStatus || "Approved")) {
    return "Select a valid approval status";
  }
  return null;
};

const buildPhoto = async (file) => {
  if (!file) return undefined;
  const uploaded = await uploadToCloudinary(file, "pickup-contacts");
  return {
    url: uploaded.url,
    public_id: uploaded.public_id,
    type: file.mimetype,
  };
};

export const upsertPickupContact = async (req, res, next) => {
  try {
    const ctx = await getStaffContext(req);
    if (!canManageContacts(ctx)) {
      return res.status(403).json({
        success: false,
        message: "Only school admin or reception can manage pickup contacts",
      });
    }

    const error = validateContactPayload(req.body);
    if (error) return res.status(400).json({ success: false, message: error });

    const student = await getStudentForSchool(
      req.body.studentId,
      req.user.school_id
    );
    if (!student) {
      return res
        .status(404)
        .json({ success: false, message: "Student not found" });
    }

    const approvalStatus = req.body.approvalStatus || "Approved";
    if (
      req.body.contactType === "Guardian" ||
      req.body.slot === "Guardian1" ||
      req.body.slot === "Guardian2"
    ) {
      if (approvalStatus === "Approved") {
        const approvedGuardians = await PickupContact.countDocuments({
          schoolId: req.user.school_id,
          studentId: student._id,
          slot: { $in: ["Guardian1", "Guardian2"] },
          approvalStatus: "Approved",
          activeFlag: true,
          _id: { $ne: req.body.contactId || null },
        });
        if (approvedGuardians >= 2) {
          return res.status(400).json({
            success: false,
            message: "Only two guardians can be approved per student",
          });
        }
      }
    }

    const photo = await buildPhoto(req.file);
    const contactType =
      req.body.contactType ||
      (req.body.slot === "Father" || req.body.slot === "Mother"
        ? "Parent"
        : "Guardian");

    const set = {
      schoolId: req.user.school_id,
      studentId: student._id,
      contactType,
      slot: req.body.slot,
      name: req.body.name.trim(),
      relation: req.body.relation.trim(),
      mobile: normalizeMobile(req.body.mobile),
      approvalStatus,
      activeFlag: req.body.activeFlag !== false,
      notes: req.body.notes || null,
      approvedBy:
        approvalStatus === "Approved" ? req.user._id || null : null,
      approvedByName:
        approvalStatus === "Approved"
          ? req.user.name || "School"
          : null,
      approvedAt: approvalStatus === "Approved" ? new Date() : null,
    };
    if (photo) set.photo = photo;

    const contact = await PickupContact.findOneAndUpdate(
      {
        schoolId: req.user.school_id,
        studentId: student._id,
        slot: req.body.slot,
      },
      { $set: set },
      { new: true, upsert: true, runValidators: true }
    );

    return res.json({
      success: true,
      message: "Pickup contact saved",
      data: contact,
    });
  } catch (error) {
    next(error);
  }
};

export const updatePickupContact = async (req, res, next) => {
  try {
    const ctx = await getStaffContext(req);
    if (!canManageContacts(ctx)) {
      return res.status(403).json({
        success: false,
        message: "Only school admin or reception can manage pickup contacts",
      });
    }

    const contact = await PickupContact.findOne({
      _id: req.params.id,
      schoolId: req.user.school_id,
    });
    if (!contact) {
      return res
        .status(404)
        .json({ success: false, message: "Pickup contact not found" });
    }

    const merged = { ...contact.toObject(), ...req.body };
    const error = validateContactPayload(merged);
    if (error) return res.status(400).json({ success: false, message: error });

    const approvalStatus = merged.approvalStatus;
    if (
      merged.slot === "Guardian1" ||
      merged.slot === "Guardian2"
    ) {
      if (approvalStatus === "Approved") {
        const approvedGuardians = await PickupContact.countDocuments({
          schoolId: req.user.school_id,
          studentId: contact.studentId,
          slot: { $in: ["Guardian1", "Guardian2"] },
          approvalStatus: "Approved",
          activeFlag: true,
          _id: { $ne: contact._id },
        });
        if (approvedGuardians >= 2) {
          return res.status(400).json({
            success: false,
            message: "Only two guardians can be approved per student",
          });
        }
      }
    }

    const photo = await buildPhoto(req.file);
    contact.name = merged.name.trim();
    contact.relation = merged.relation.trim();
    contact.mobile = normalizeMobile(merged.mobile);
    contact.approvalStatus = approvalStatus;
    contact.activeFlag = merged.activeFlag !== false;
    contact.notes = merged.notes || null;
    if (photo) contact.photo = photo;
    if (approvalStatus === "Approved") {
      contact.approvedBy = req.user._id || null;
      contact.approvedByName = req.user.name || "School";
      contact.approvedAt = new Date();
    } else {
      contact.approvedBy = null;
      contact.approvedByName = null;
      contact.approvedAt = null;
    }

    await contact.save();

    return res.json({
      success: true,
      message: "Pickup contact updated",
      data: contact,
    });
  } catch (error) {
    next(error);
  }
};
