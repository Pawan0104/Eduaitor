import Teacher from "../models/teacher.js";
import Staff from "../models/staff.js";
import School from "../models/school.js";
import Group from "../models/group.js";
import { uploadToCloudinary } from "../utils/uploadToCloudinary.js";
import { deleteFromCloudinary } from "../utils/deleteFromCloudinary.js";
import bcrypt from "bcryptjs";
import {
  syncTeacherGroups,
  removeTeacherFromOldGroups,
} from "../utils/groupSync.js";
import {
  syncTeacherToClasses,
  removeTeacherFromClasses,
} from "../utils/teacherClassSync.js";
import { resolveRolePermissions } from "../utils/resolveRolePermissions.js";
import { getSubmoduleIdsForModule } from "../constants/submodules.js";
import { notifyCredentialsAsync } from "../services/credentials/notifyCredentials.js";
import {
  normalizeEmail,
  emailMatchQuery,
  isDuplicateKeyError,
  duplicateKeyMessage,
} from "../utils/emailUnique.js";
import { assertEmailAvailable, isValidEmail } from "../utils/emailValidation.js";
import { validateStaffDob } from "../utils/dobValidation.js";
import {
  mobileFlexibleRegex,
  mobileLookupVariants,
} from "../utils/identityNormalization.js";
import { parseGovernmentId, parsePan, parseAadhaar } from "../utils/governmentId.js";
import { createNotificationHelper } from "./notificationController.js";

/** Same-school teacher lookup that tolerates stored phone formats (+91, spaces). */
const findTeacherByPhone = async (schoolId, phone, excludeId = null) => {
  const value = String(phone || "").trim();
  if (!value) return null;
  const or = [{ phone: { $in: mobileLookupVariants(value) } }];
  const flexible = mobileFlexibleRegex(value);
  if (flexible) or.push({ phone: flexible });
  const filter = { schoolId, $or: or };
  if (excludeId) filter._id = { $ne: excludeId };
  return Teacher.findOne(filter).select("_id fullName").lean();
};

/* ================= GENERATE TEACHER ID ================= */

const generateTeacherId = async (schoolId) => {
  const count = await Teacher.countDocuments({ schoolId });

  const next = count + 1;

  return `TCH${String(next).padStart(4, "0")}`;
};

/* ================= CREATE TEACHER ================= */

export const createTeacher = async (req, res) => {
  try {
    const schoolId = req.user?.school_id;

    if (!schoolId) {
      return res.status(400).json({
        success: false,
        message: "School ID is required",
      });
    }

    if (req.body.dob !== undefined && req.body.dob !== null && String(req.body.dob).trim()) {
      const dobError = validateStaffDob(req.body.dob, { label: "Teacher" });
      if (dobError) {
        return res.status(400).json({ success: false, message: dobError });
      }
    }

    const files = req.files || {};

    let photo = null;

    if (files.photo) {
      const uploaded = await uploadToCloudinary(files.photo[0], "teachers");

      photo = {
        url: uploaded.url,
        public_id: uploaded.public_id,
        type: uploaded.type,
      };
    }

    // Auto-generate teacher ID based on school
    const teacherId = await generateTeacherId(schoolId);

    // Parse subjects if it's a JSON string
    let subjects = req.body.subjects;
    if (typeof subjects === "string") {
      try {
        subjects = JSON.parse(subjects);
      } catch (e) {
        subjects = [];
      }
    }

    // Parse assignedClasses if it's a JSON string
    let assignedClasses = req.body.assignedClasses;
    if (typeof assignedClasses === "string") {
      try {
        assignedClasses = JSON.parse(assignedClasses);
      } catch (e) {
        assignedClasses = [];
      }
    }

    const rawTeacherPassword = req.body.password;
    req.body.temp_password = rawTeacherPassword;
    req.body.firstTimeLogin = true;
    let hashedPassword = await bcrypt.hash(req.body.password, 10);
    req.body.password = hashedPassword;

    // Module access is assigned directly per person. A custom role stays
    // supported for API back-compat, but when it is omitted the submitted
    // module list (permissions) is used instead of being rejected.
    const customRoleId = req.body.customRoleId || null;

    const resolved = await resolveRolePermissions({
      schoolId,
      customRoleId,
      permissionsRaw: req.body.permissions,
      submodulePermissionsRaw: req.body.submodulePermissions,
      reqUser: req.user,
      entityLabel: "teacher",
    });
    if (resolved.error) {
      return res.status(400).json({
        success: false,
        message: resolved.error,
      });
    }

    const normalizedEmail = normalizeEmail(req.body.email);
    if (!normalizedEmail) {
      return res.status(400).json({ success: false, message: "Email is required so login details can be sent" });
    }
    if (!isValidEmail(normalizedEmail)) {
      return res.status(400).json({ success: false, message: "Teacher email must be a valid email address" });
    }
    const emailUsed = await assertEmailAvailable(normalizedEmail, { label: "Teacher email" });
    if (emailUsed) return res.status(400).json({ success: false, message: emailUsed });
    req.body.email = normalizedEmail;
    if (req.body.phone?.trim()) {
      const dupPhone = await findTeacherByPhone(schoolId, req.body.phone);
      if (dupPhone) {
        return res.status(400).json({
          success: false,
          message:
            "Another teacher in this school already uses this mobile number",
        });
      }
    }

    // PAN + Aadhaar are the required government IDs. The legacy single
    // `governmentId` field stays optional for older clients/data.
    if (String(req.body.governmentId || "").trim()) {
      const govId = parseGovernmentId(req.body.governmentId);
      if (!govId.ok) {
        return res.status(400).json({ success: false, message: govId.error });
      }
      req.body.governmentId = govId.normalized;
    } else {
      delete req.body.governmentId;
    }

    const panResult = parsePan(req.body.panNumber);
    if (!panResult.ok) {
      return res.status(400).json({ success: false, message: panResult.error, field: "panNumber" });
    }
    const aadhaarResult = parseAadhaar(req.body.aadhaarNumber);
    if (!aadhaarResult.ok) {
      return res.status(400).json({ success: false, message: aadhaarResult.error, field: "aadhaarNumber" });
    }
    req.body.panNumber = panResult.normalized;
    req.body.aadhaarNumber = aadhaarResult.normalized;

    const {
      customRoleId: _omitRole,
      permissions: _omitPerms,
      submodulePermissions: _omitSubPerms,
      ...restBody
    } = req.body;

    // A hostel warden must be able to act in the hostel module, so keep the
    // permission in sync with the flag even if the client omitted it.
    if (restBody.isHostelWarden) {
      if (!resolved.permissions.includes("hostel")) {
        resolved.permissions = [...resolved.permissions, "hostel"];
      }
      resolved.submodulePermissions = [
        ...new Set([
          ...(resolved.submodulePermissions || []),
          ...getSubmoduleIdsForModule("hostel"),
        ]),
      ];
    }

    const teacher = await Teacher.create({
      ...restBody,
      email: normalizedEmail || restBody.email,
      teacherId,
      photo,
      assignedClasses,
      subjects,
      schoolId,
      customRoleId: resolved.customRoleId,
      permissions: resolved.permissions,
      submodulePermissions: resolved.submodulePermissions,
    });

    // Sync teacher groups based on assigned classes and subjects
    await syncTeacherGroups(teacher);

    // Replicate class/subject assignments into the class-side records so
    // attendance, timetable and subject pages pick them up.
    try {
      await syncTeacherToClasses(teacher);
    } catch (syncErr) {
      console.error("Teacher -> class assignment sync failed:", syncErr);
    }

    const populated = await Teacher.findById(teacher._id)
      .select("-password -temp_password")
      .populate("customRoleId", "name permissions submodulePermissions isActive")
      .lean();

    const schoolDoc = await School.findById(schoolId).select("school_name").lean();
    const teacherUsername =
      teacher.username || teacher.email || String(teacher.email || "");
    notifyCredentialsAsync({
      role: "teacher",
      name: teacher.fullName,
      username: teacherUsername,
      password: rawTeacherPassword,
      email: teacher.email,
      mobile: teacher.phone,
      schoolName: schoolDoc?.school_name,
      credentialBlocks: [
        {
          title: "Teacher login",
          username: teacherUsername,
          password: rawTeacherPassword,
        },
      ],
    });

    res.status(201).json({
      success: true,
      message: "Teacher created successfully",
      data: {
        ...populated,
        customRoleName: populated.customRoleId?.name || null,
        customRoleId:
          populated.customRoleId?._id || populated.customRoleId || null,
      },
      credentialsNotified: Boolean(teacher.email),
    });
  } catch (error) {
    console.error("Create teacher error:", error);

    if (isDuplicateKeyError(error)) {
      return res.status(400).json({
        success: false,
        message: duplicateKeyMessage(
          error,
          "A teacher with this email already exists in your school",
        ),
      });
    }

    res.status(500).json({
      success: false,
      message: error.message || "Failed to create teacher",
    });
  }
};

/* ================= GET ALL TEACHERS ================= */

export const getTeachers = async (req, res) => {
  try {
    const schoolId = req.user?.school_id;

    if (!schoolId) {
      return res.status(400).json({
        success: false,
        message: "School ID is required",
      });
    }

    const teachers = await Teacher.find({ schoolId })
      .select("-password -temp_password")
      .populate("assignedClasses", "name className section")
      .populate("subjects", "name")
      .populate("customRoleId", "name permissions submodulePermissions isActive")
      .sort({ createdAt: -1 })
      .lean();

    res.json({
      success: true,
      data: teachers.map((t) => ({
        ...t,
        customRoleName: t.customRoleId?.name || null,
        customRoleId: t.customRoleId?._id || t.customRoleId || null,
      })),
    });
  } catch (error) {
    console.error("Get teachers error:", error);

    res.status(500).json({
      success: false,
      message: error.message || "Failed to fetch teachers",
    });
  }
};

/* ================= GET SINGLE TEACHER ================= */

export const getTeacher = async (req, res) => {
  try {
    const schoolId = req.user?.school_id;

    if (!schoolId) {
      return res.status(400).json({
        success: false,
        message: "School ID is required",
      });
    }

    const teacher = await Teacher.findOne({ _id: req.params.id, schoolId })
      .select(
        req.user?.role === "school_admin"
          ? "-password"
          : "-password -temp_password",
      )
      .populate("assignedClasses", "name className section")
      .populate("subjects", "name")
      .populate("customRoleId", "name permissions submodulePermissions isActive")
      .lean();

    if (!teacher) {
      return res.status(404).json({
        success: false,
        message: "Teacher not found",
      });
    }

    res.json({
      success: true,
      data: {
        ...teacher,
        customRoleName: teacher.customRoleId?.name || null,
        customRoleId:
          teacher.customRoleId?._id || teacher.customRoleId || null,
      },
    });
  } catch (error) {
    console.error("Get teacher error:", error);

    res.status(500).json({
      success: false,
      message: error.message || "Failed to fetch teacher",
    });
  }
};

/* ================= UPDATE TEACHER ================= */

export const updateTeacher = async (req, res) => {
  try {
    const schoolId = req.user?.school_id;

    if (!schoolId) {
      return res.status(400).json({
        success: false,
        message: "School ID is required",
      });
    }

    const safeSchoolId = Array.isArray(schoolId) ? schoolId[0] : schoolId;

    const { photo: _photoFromBody, ...safeBody } = req.body;

    if (safeBody.dob !== undefined && safeBody.dob !== null && String(safeBody.dob).trim()) {
      const dobError = validateStaffDob(safeBody.dob, { label: "Teacher" });
      if (dobError) {
        return res.status(400).json({ success: false, message: dobError });
      }
    }

    const teacher = await Teacher.findOne({
      _id: req.params.id,
      schoolId: safeSchoolId,
    });

    if (!teacher) {
      return res.status(404).json({
        success: false,
        message: "Teacher not found",
      });
    }

    const oldTeacher = teacher.toObject(); // for group sync comparison

    const files = req.files || {};
    let photo = teacher.photo?.url ? teacher.photo : null;

    if (files.photo) {
      // Delete old photo if exists
      if (photo?.public_id) {
        await deleteFromCloudinary(photo.public_id);
      }

      const uploaded = await uploadToCloudinary(files.photo[0], "teachers");

      photo = {
        url: uploaded.url,
        public_id: uploaded.public_id,
        type: uploaded.type,
      };
    }

    // Parse subjects if it's a JSON string
    let subjects = req.body.subjects;

    if (typeof subjects === "string") {
      try {
        subjects = JSON.parse(subjects);
      } catch {
        subjects = [];
      }
    }

    // Parse assignedClasses if it's a JSON string
    let assignedClasses = req.body.assignedClasses;
    if (typeof assignedClasses === "string") {
      try {
        assignedClasses = JSON.parse(assignedClasses);
      } catch (e) {
        assignedClasses = teacher.assignedClasses;
      }
    }

    delete req.body.schoolId;

    // Only hash password if a new one was actually provided
    if (safeBody.password && safeBody.password.trim() !== "") {
      // Guard against an already-hashed value being echoed back (e.g. an edit
      // form that prefilled the stored bcrypt hash) — re-hashing it would
      // silently change the teacher's password.
      if (/^\$2[aby]\$\d{2}\$/.test(safeBody.password.trim())) {
        delete safeBody.password;
        delete safeBody.temp_password;
      } else {
        safeBody.temp_password = safeBody.password;
        safeBody.password = await bcrypt.hash(safeBody.password, 10);
      }
    } else {
      delete safeBody.password;
      delete safeBody.temp_password;
    }

    // Prepare update data
    const {
      customRoleId: bodyRoleId,
      permissions: _bodyPerms,
      submodulePermissions: _bodySubPerms,
      ...restSafe
    } = safeBody;

    const updateData = {
      ...restSafe,
      subjects,
      schoolId: safeSchoolId,
      assignedClasses,
    };

    if (photo !== null && photo !== undefined) {
      updateData.photo = photo;
    }

    if (!photo) delete updateData.photo;

    if (updateData.phone !== undefined) {
      const nextPhone = String(updateData.phone || "").trim();
      if (nextPhone && nextPhone !== String(teacher.phone || "").trim()) {
        const dupPhone = await findTeacherByPhone(
          safeSchoolId,
          nextPhone,
          teacher._id,
        );
        if (dupPhone) {
          return res.status(400).json({
            success: false,
            message:
              "Another teacher in this school already uses this mobile number",
          });
        }
      }
    }

    if (updateData.governmentId !== undefined) {
      const incoming = String(updateData.governmentId || "").trim();
      const current = String(teacher.governmentId || "").trim();
      if (incoming && incoming !== current) {
        const govId = parseGovernmentId(incoming);
        if (!govId.ok) {
          return res.status(400).json({ success: false, message: govId.error });
        }
        updateData.governmentId = govId.normalized;
      } else if (!incoming) {
        updateData.governmentId = "";
      }
    }

    if (updateData.panNumber !== undefined && String(updateData.panNumber).trim()) {
      const panResult = parsePan(updateData.panNumber);
      if (!panResult.ok) {
        return res.status(400).json({ success: false, message: panResult.error, field: "panNumber" });
      }
      updateData.panNumber = panResult.normalized;
    }
    if (updateData.aadhaarNumber !== undefined && String(updateData.aadhaarNumber).trim()) {
      const aadhaarResult = parseAadhaar(updateData.aadhaarNumber);
      if (!aadhaarResult.ok) {
        return res.status(400).json({ success: false, message: aadhaarResult.error, field: "aadhaarNumber" });
      }
      updateData.aadhaarNumber = aadhaarResult.normalized;
    }

    // Module access is assigned directly per person. When the client submits a
    // module list it always wins, and any legacy role link is cleared so a
    // role sync can never silently overwrite the chosen modules.
    const hasDirectPerms =
      _bodyPerms !== undefined && _bodyPerms !== null && _bodyPerms !== "";

    if (hasDirectPerms) {
      const resolved = await resolveRolePermissions({
        schoolId: safeSchoolId,
        customRoleId: null,
        permissionsRaw: _bodyPerms,
        submodulePermissionsRaw: _bodySubPerms,
        reqUser: req.user,
        entityLabel: "teacher",
      });
      if (resolved.error) {
        return res.status(400).json({
          success: false,
          message: resolved.error,
        });
      }
      updateData.customRoleId = null;
      updateData.permissions = resolved.permissions;
      updateData.submodulePermissions = resolved.submodulePermissions;
    } else if (bodyRoleId) {
      // Legacy role-driven access, kept for API back-compat only.
      const resolved = await resolveRolePermissions({
        schoolId: safeSchoolId,
        customRoleId: bodyRoleId,
        submodulePermissionsRaw: _bodySubPerms,
        reqUser: req.user,
        entityLabel: "teacher",
      });
      if (resolved.error) {
        return res.status(400).json({
          success: false,
          message: resolved.error,
        });
      }
      updateData.customRoleId = resolved.customRoleId;
      updateData.permissions = resolved.permissions;
      updateData.submodulePermissions = resolved.submodulePermissions;
    } else if (teacher.customRoleId) {
      const resolved = await resolveRolePermissions({
        schoolId: safeSchoolId,
        customRoleId: teacher.customRoleId,
        reqUser: req.user,
        entityLabel: "teacher",
      });
      if (!resolved.error) {
        updateData.permissions = resolved.permissions;
        updateData.submodulePermissions = resolved.submodulePermissions;
      }
    }

    // A hostel warden must be able to act in the hostel module. Only touch
    // permissions that this request actually resolved.
    if (
      updateData.isHostelWarden &&
      Array.isArray(updateData.permissions) &&
      !updateData.permissions.includes("hostel")
    ) {
      updateData.permissions = [...updateData.permissions, "hostel"];
    }
    if (updateData.isHostelWarden) {
      const baseSubmodules = Array.isArray(updateData.submodulePermissions)
        ? updateData.submodulePermissions
        : Array.isArray(teacher.submodulePermissions)
          ? teacher.submodulePermissions
          : [];
      updateData.submodulePermissions = [
        ...new Set([...baseSubmodules, ...getSubmoduleIdsForModule("hostel")]),
      ];
    }

    if (updateData.email !== undefined) {
      const normalizedEmail = normalizeEmail(updateData.email);
      if (normalizedEmail) {
        if (!isValidEmail(normalizedEmail)) {
          return res.status(400).json({ success: false, message: "Teacher email must be a valid email address" });
        }
        const emailUsed = await assertEmailAvailable(normalizedEmail, { label: "Teacher email", exclude: { teacherId: teacher._id } });
        if (emailUsed) return res.status(400).json({ success: false, message: emailUsed });
        updateData.email = normalizedEmail;
      } else {
        updateData.email = "";
      }
    }

    const updatedTeacher = await Teacher.findByIdAndUpdate(
      req.params.id,
      { $set: updateData },
      { returnDocument: "after" },
    )
      .select("-password -temp_password")
      .populate("assignedClasses", "name className section")
      .populate("customRoleId", "name permissions submodulePermissions isActive");

    const normalizeForDiff = (value) => {
      if (value === null || value === undefined) return "";
      if (value instanceof Date) return value.toISOString();
      if (Array.isArray(value)) {
        return JSON.stringify(
          value
            .map((item) =>
              item && typeof item === "object"
                ? String(item._id ?? item)
                : String(item ?? ""),
            )
            .sort(),
        );
      }
      if (typeof value === "object") {
        return String(value._id ?? value.name ?? JSON.stringify(value));
      }
      return String(value).trim();
    };
    const classesChanged =
      normalizeForDiff(oldTeacher.assignedClasses) !==
      normalizeForDiff(updatedTeacher.assignedClasses);

    if (classesChanged) {
      await removeTeacherFromOldGroups(oldTeacher);
      await syncTeacherGroups(updatedTeacher);
    }

    // Keep the class-side records (class teacher + subject teachers) in sync
    // with whatever the teacher form was just saved with.
    try {
      await syncTeacherToClasses(updatedTeacher, {
        previousSubjects: oldTeacher.subjects,
      });
    } catch (syncErr) {
      console.error("Teacher -> class assignment sync failed:", syncErr);
    }

    const data = updatedTeacher.toObject();
    data.customRoleName = data.customRoleId?.name || null;
    data.customRoleId = data.customRoleId?._id || data.customRoleId || null;

    // Notify the teacher when any profile/assignment/status/permission field changes
    try {
      const IGNORED = new Set([
        "_id", "__v", "createdAt", "updatedAt", "password", "temp_password",
        "firstTimeLogin", "lastLoginAt", "idCardIssuedAt",
      ]);
      const FIELD_LABELS = {
        fullName: "Name",
        assignedClasses: "Assigned Classes",
        permissions: "Permissions",
        submodulePermissions: "Permissions",
        panNumber: "PAN Number",
        aadhaarNumber: "Aadhaar Number",
        customRoleId: "Access Role",
      };
      const oldObj = oldTeacher;
      const newObj = updatedTeacher.toObject ? updatedTeacher.toObject() : updatedTeacher;
      const keys = new Set([...Object.keys(oldObj), ...Object.keys(newObj)]);
      const changedFields = [];
      for (const key of keys) {
        if (IGNORED.has(key)) continue;
        if (normalizeForDiff(oldObj[key]) === normalizeForDiff(newObj[key])) continue;
        const label = FIELD_LABELS[key] || key.replace(/([A-Z])/g, " $1").replace(/^./, (c) => c.toUpperCase());
        if (!changedFields.includes(label)) changedFields.push(label);
      }
      if (changedFields.length > 0) {
        await createNotificationHelper({
          title: "Profile Updated",
          message: `Your teacher profile was updated: ${changedFields.join(", ")}.`,
          notificationType: "general",
          createdBy: req.user?._id || req.user?.id || null,
          schoolId: safeSchoolId,
          targets: [{ type: "teacher", teacherId: updatedTeacher._id }],
          systemKey: `teacher-update:${updatedTeacher._id}:${Date.now()}`,
        });
      }
    } catch (notifErr) {
      console.warn("Teacher update notification skipped:", notifErr?.message || notifErr);
    }

    res.json({
      success: true,
      message: "Teacher updated successfully",
      data,
    });
  } catch (error) {
    console.error("Update teacher error:", error);

    if (isDuplicateKeyError(error)) {
      return res.status(400).json({
        success: false,
        message: duplicateKeyMessage(
          error,
          "A teacher with this email already exists in your school",
        ),
      });
    }

    res.status(500).json({
      success: false,
      message: error.message || "Failed to update teacher",
    });
  }
};

/* ================= DELETE TEACHER ================= */

export const deleteTeacher = async (req, res) => {
  try {
    const schoolId = req.user?.school_id;

    if (!schoolId) {
      return res.status(400).json({
        success: false,
        message: "School ID is required",
      });
    }

    const teacher = await Teacher.findOne({
      _id: req.params.id,
      schoolId,
    });

    if (!teacher) {
      return res.status(404).json({
        success: false,
        message: "Teacher not found",
      });
    }

    const { getTeacherDeleteBlocker } = await import(
      "../utils/staffDeleteGuards.js"
    );
    const blocker = await getTeacherDeleteBlocker(teacher._id, schoolId);
    if (blocker) {
      return res.status(409).json({
        success: false,
        message: blocker,
      });
    }

    // Delete photo from cloudinary if exists
    if (teacher.photo?.public_id) {
      await deleteFromCloudinary(teacher.photo.public_id);
    }

    await Group.updateMany(
      {
        schoolId,
        "members.userId": teacher._id,
      },
      {
        $pull: {
          members: { userId: teacher._id },
        },
      },
    );

    // Drop the teacher from every class-side record (class teacher + subjects).
    try {
      await removeTeacherFromClasses(teacher._id, schoolId);
    } catch (syncErr) {
      console.error("Teacher -> class assignment cleanup failed:", syncErr);
    }

    await teacher.deleteOne();

    res.json({
      success: true,
      message: "Teacher deleted successfully",
    });
  } catch (error) {
    console.error("Delete teacher error:", error);

    res.status(500).json({
      success: false,
      message: error.message || "Failed to delete teacher",
    });
  }
};

/* ================= GET ALL TEACHERS (SUPER ADMIN) ================= */
export const getAllTeachers = async (req, res) => {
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

    const teachers = await Teacher.find({ schoolId })
      .select("-password -temp_password")
      .populate("assignedClasses", "name className section")
      .populate("subjects", "name")
      .sort({ createdAt: -1 });

    res.json({
      success: true,
      data: teachers,
    });
  } catch (error) {
    console.error("Get teachers error:", error);

    res.status(500).json({
      success: false,
      message: error.message || "Failed to fetch teachers",
    });
  }
};
