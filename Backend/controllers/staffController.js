import Staff from "../models/staff.js";
import Teacher from "../models/teacher.js";
import SchoolStaffRole from "../models/schoolStaffRole.js";
import Group from "../models/group.js";
import { Driver } from "../models/transport.js";
import bcrypt from "bcryptjs";
import { uploadToCloudinary } from "../utils/uploadToCloudinary.js";
import { deleteFromCloudinary } from "../utils/deleteFromCloudinary.js";
import { MODULE_KEYS } from "../constants/module.js";
import {
  resolveSubmodulePermissions,
  resolveRoleSubmodulePermissions,
} from "../utils/submodulePermissions.js";
import { getSubmoduleIdsForModule } from "../constants/submodules.js";
import {
  getSchoolWithModules,
  resolveSubscribedModules,
  ensureDefaultSchoolModules,
} from "../utils/schoolModules.js";
import {
  getTeacherDeleteBlocker,
  getDriverDeleteBlocker,
  getStaffDeleteBlocker,
} from "../utils/staffDeleteGuards.js";
import { notifyCredentialsAsync } from "../services/credentials/notifyCredentials.js";
import School from "../models/school.js";
import {
  normalizeEmail,
  emailMatchQuery,
  isDuplicateKeyError,
  duplicateKeyMessage,
} from "../utils/emailUnique.js";
import { assertEmailAvailable, isValidEmail } from "../utils/emailValidation.js";
import { validateStaffDob } from "../utils/dobValidation.js";
import { parsePan, parseAadhaar } from "../utils/governmentId.js";
import { createNotificationHelper } from "./notificationController.js";

/** Accept both "Full Time" and "Full-Time" from older clients. */
const normalizeEmploymentType = (value, fallback = "Full-Time") => {
  const raw = String(value || "").trim();
  if (!raw) return fallback;
  const key = raw.toLowerCase().replace(/[\s_]+/g, "-");
  if (key === "full-time" || key === "fulltime") return "Full-Time";
  if (key === "part-time" || key === "parttime") return "Part-Time";
  if (key === "contract") return "Contract";
  if (key === "visiting") return "Visiting";
  return raw;
};

/** Resolve permissions from custom role or client payload; enforce school modules. */
const resolveStaffPermissions = async ({
  schoolId,
  customRoleId,
  permissionsRaw,
  submodulePermissionsRaw,
  requireRole = false,
  reqUser = {},
}) => {
  let school = await getSchoolWithModules(schoolId);
  const ctx = { userEmail: reqUser.email, role: reqUser.role };
  school = await ensureDefaultSchoolModules(school, ctx);
  const schoolModules = resolveSubscribedModules(school, ctx);

  if (customRoleId) {
    const role = await SchoolStaffRole.findOne({
      _id: customRoleId,
      schoolId,
    });
    if (!role) {
      return { error: "Custom role not found" };
    }
    if (!role.isActive) {
      return { error: "Selected role is inactive" };
    }
    const permissions = (role.permissions || []).filter((p) =>
      schoolModules.includes(p),
    );
    if (permissions.length === 0) {
      return {
        error:
          "Selected role has no modules available for your school. Update the role first.",
      };
    }
    const submodulePermissions = resolveRoleSubmodulePermissions({
      role,
      modulePermissions: permissions,
      schoolModules,
    });
    return {
      permissions,
      submodulePermissions,
      customRoleId: role._id,
      role,
    };
  }

  if (requireRole) {
    return { error: "Custom role is required for new staff" };
  }

  let parsedPermissions = [];
  if (permissionsRaw) {
    try {
      parsedPermissions =
        typeof permissionsRaw === "string"
          ? JSON.parse(permissionsRaw)
          : permissionsRaw;
    } catch {
      return { error: "Invalid permissions format" };
    }
  }

  const invalidPerms = parsedPermissions.filter((p) => !MODULE_KEYS.includes(p));
  if (invalidPerms.length > 0) {
    return { error: `Invalid permission(s): ${invalidPerms.join(", ")}` };
  }

  const invalidForSchool = parsedPermissions.filter(
    (p) => !schoolModules.includes(p),
  );
  if (invalidForSchool.length > 0) {
    return {
      error: `School has not subscribed to: ${invalidForSchool.join(", ")}`,
    };
  }

  const resolvedSubmodules = resolveSubmodulePermissions({
    submodulePermissionsRaw,
    modulePermissions: parsedPermissions,
    schoolModules,
  });
  if (resolvedSubmodules.error) {
    return { error: resolvedSubmodules.error };
  }

  return {
    permissions: parsedPermissions,
    submodulePermissions: resolvedSubmodules.submodulePermissions,
    customRoleId: null,
    role: null,
  };
};

/* ── HELPER — auto generate staffId ─────────────────
   Finds highest existing staffId in school and increments
   e.g. STF001, STF002, STF003...
─────────────────────────────────────────────────────*/
const generateStaffId = async (schoolId) => {
  const last = await Staff
    .findOne({ schoolId })
    .sort({ createdAt: -1 })
    .select("staffId");

  if (!last?.staffId) return "STF001";

  const num = parseInt(last.staffId.replace("STF", ""), 10);
  return `STF${String(num + 1).padStart(3, "0")}`;
};

/* ── HELPER — auto generate username ────────────────
   firstname + last 3 digits of staffId
   e.g. john001
─────────────────────────────────────────────────────*/
const generateUsername = (fullName, staffId) => {
  const first = fullName.split(" ")[0].toLowerCase().replace(/[^a-z]/g, "");
  const suffix = staffId.slice(-3);
  return `${first}${suffix}`;
};

/* ---------------- CREATE STAFF ---------------- */
export const createStaff = async (req, res, next) => {
  try {
    const {
      fullName,
      email,
      phone,
      dob,
      gender,
      address,
      staffRole,
      staffRoleCustom,
      customRoleId,
      joiningDate,
      employmentType,
      salary,
      permissions,  // JSON string from FormData (ignored when customRoleId set)
      submodulePermissions, // JSON string from FormData (ignored when customRoleId set)
      password,
      status,
      isHostelWarden,
      panNumber,
      aadhaarNumber,
    } = req.body;

    const parsedPan = parsePan(panNumber);
    if (!parsedPan.ok) return res.status(400).json({ success: false, message: parsedPan.error, field: "panNumber" });
    const parsedAadhaar = parseAadhaar(aadhaarNumber);
    if (!parsedAadhaar.ok) return res.status(400).json({ success: false, message: parsedAadhaar.error, field: "aadhaarNumber" });

    // FormData sends booleans as strings; normalize to a real boolean.
    const isHostelWardenFlag =
      isHostelWarden === true || isHostelWarden === "true";

    // ── 1. GET SCHOOL ID FROM AUTH ────────────────
    // works for both school_admin and administrator staff
    const schoolId = req.user.school_id;

    // ── 2. VALIDATE REQUIRED ──────────────────────
    if (!fullName?.trim())  return res.status(400).json({ success: false, message: "Full name is required" });
    if (!email?.trim())     return res.status(400).json({ success: false, message: "Email is required" });
    if (!staffRole)         return res.status(400).json({ success: false, message: "Job title is required" });
    if (!password?.trim())  return res.status(400).json({ success: false, message: "Password is required" });
    if (dob !== undefined && dob !== null && String(dob).trim()) {
      const dobError = validateStaffDob(dob, { label: "Staff member" });
      if (dobError) return res.status(400).json({ success: false, message: dobError });
    }
    if (staffRole === "other" && !staffRoleCustom?.trim()) {
      return res.status(400).json({ success: false, message: "Please specify the custom job title" });
    }
    // Module access is assigned directly per person; a custom role is optional
    // and the submitted module list is used when no role is chosen.

    // ── 3. CHECK EMAIL UNIQUE IN SCHOOL ───────────
    const normalizedEmail = normalizeEmail(email);
    if (!isValidEmail(normalizedEmail)) {
      return res.status(400).json({ success: false, message: "A valid staff email is required" });
    }
    const emailUsed = await assertEmailAvailable(normalizedEmail, { label: "Staff email" });
    if (emailUsed) return res.status(400).json({ success: false, message: emailUsed });

    if (phone?.trim()) {
      const phoneExists = await Staff.findOne({ schoolId, phone: phone.trim() });
      if (phoneExists) {
        return res.status(400).json({
          success: false,
          message: "A staff member with this phone already exists in your school",
        });
      }
    }

    // ── 4–5. RESOLVE PERMISSIONS FROM CUSTOM ROLE ─
    const resolved = await resolveStaffPermissions({
      schoolId,
      customRoleId,
      permissionsRaw: permissions,
      submodulePermissionsRaw: submodulePermissions,
      reqUser: req.user,
    });
    if (resolved.error) {
      return res.status(400).json({ success: false, message: resolved.error });
    }

    // A hostel warden keeps "hostel" module access in sync with the flag even
    // if the client omitted the permission from the submitted module list.
    if (isHostelWardenFlag) {
      if (!resolved.permissions.includes("hostel")) {
        resolved.permissions = [...resolved.permissions, "hostel"];
      }
      const hostelSubmodules = getSubmoduleIdsForModule("hostel");
      resolved.submodulePermissions = [
        ...new Set([...(resolved.submodulePermissions || []), ...hostelSubmodules]),
      ];
    }

    // ── 6. GENERATE IDs ───────────────────────────
    const staffId  = await generateStaffId(schoolId);
    const username = generateUsername(fullName, staffId);

    // ── 7. HASH PASSWORD ──────────────────────────
    const hashedPassword = await bcrypt.hash(password, 10);

    // ── 8. HANDLE PHOTO ───────────────────────────
    let photo = null;
    if (req.file) {
      const uploaded = await uploadToCloudinary(req.file, "staff");
      photo = {
        url:       uploaded.url,
        public_id: uploaded.public_id,
        type:      req.file.mimetype,
      };
    }

    // ── 9. CREATE ─────────────────────────────────
    const staff = await Staff.create({
      fullName,
      email: normalizedEmail,
      phone,
      dob:            dob        || null,
      gender,
      address,
      staffRole,
      staffRoleCustom: staffRole === "other" ? staffRoleCustom : null,
      customRoleId:   resolved.customRoleId,
      joiningDate:    joiningDate || null,
      employmentType: normalizeEmploymentType(employmentType),
      salary:         salary     || null,
      permissions:    resolved.permissions,
      submodulePermissions: resolved.submodulePermissions,
      staffId,
      username,
      password:       hashedPassword,
      temp_password:  password,
      firstTimeLogin: true,
      status:         status     || "Active",
      photo,
      isHostelWarden: isHostelWardenFlag,
      panNumber: parsedPan.normalized,
      aadhaarNumber: parsedAadhaar.normalized,
      schoolId,
      idCardIssuedAt: new Date(),
    });

    const schoolDoc = await School.findById(schoolId).select("school_name").lean();
    notifyCredentialsAsync({
      role: "staff",
      name: staff.fullName,
      username: staff.username,
      password,
      email: staff.email,
      mobile: staff.phone,
      schoolName: schoolDoc?.school_name,
      credentialBlocks: [
        {
          title: "Staff login",
          username: staff.username,
          password,
        },
      ],
    });

    return res.status(201).json({
      success: true,
      message: "Staff member created successfully. ID card is ready to download.",
      data: staff,
      idCardReady: true,
      credentialsNotified: Boolean(staff.email),
    });

  } catch (error) {
    console.error("Create staff error:", error);

    if (isDuplicateKeyError(error)) {
      return res.status(400).json({
        success: false,
        message: duplicateKeyMessage(
          error,
          "A staff member with this email already exists in your school",
        ),
      });
    }

    return res.status(500).json({
      success: false,
      message: error.message || "Failed to create staff",
    });
  }
};

/* ---------------- GET ALL STAFF ---------------- */
export const getStaff = async (req, res, next) => {
  try {
    const schoolId = req.user.school_id;
    // Only the school admin viewing sheet may see the initial password.
    const personSelect =
      req.user?.role === "school_admin"
        ? "-password"
        : "-password -temp_password";

    const [staff, teachers, drivers] = await Promise.all([
      Staff.find({ schoolId })
        .select(personSelect)
        .populate("customRoleId", "name permissions submodulePermissions isActive")
        .sort({ createdAt: -1 })
        .lean(),
      Teacher.find({ schoolId })
        .select(personSelect)
        .populate("customRoleId", "name permissions submodulePermissions isActive")
        .sort({ createdAt: -1 })
        .lean(),
      Driver.find({ schoolId })
        .populate("bus", "busId regNo")
        .populate("route", "name")
        .sort({ createdAt: -1 })
        .lean(),
    ]);

    const teacherItems = teachers.map((teacher) => ({
      ...teacher,
      staffRole: "teacher",
      staffRoleCustom: null,
      customRoleName: teacher.customRoleId?.name || null,
      customRoleId:
        teacher.customRoleId?._id || teacher.customRoleId || null,
      staffId: teacher.teacherId,
      permissions: teacher.permissions || [],
      submodulePermissions: teacher.submodulePermissions || [],
      status: teacher.status === "Inactive" ? "Inactive" : "Active",
      model: "Teacher",
      personType: "Teaching",
    }));

    const staffItems = staff.map((item) => ({
      ...item,
      customRoleName: item.customRoleId?.name || null,
      customRoleId: item.customRoleId?._id || item.customRoleId || null,
      model: "Staff",
      personType: "Non-Teaching",
    }));

    const driverItems = drivers.map((driver) => ({
      ...driver,
      fullName: driver.name,
      email: "",
      staffRole: "driver",
      staffRoleCustom: null,
      customRoleName: null,
      customRoleId: null,
      staffId: driver.driverId,
      permissions: [],
      submodulePermissions: [],
      photo: driver.photo?.url
        ? {
            url: driver.photo.url,
            public_id: driver.photo.publicId || driver.photo.public_id,
            type: driver.photo.type,
          }
        : null,
      status: driver.status === "Inactive" ? "Inactive" : "Active",
      employmentType: null,
      joiningDate: null,
      isAdminGroup: false,
      model: "Driver",
      personType: "Transport",
      busLabel: driver.bus?.busId || null,
      routeLabel: driver.route?.name || null,
    }));

    const merged = [...staffItems, ...teacherItems, ...driverItems].sort(
      (a, b) => new Date(b.createdAt) - new Date(a.createdAt),
    );

    // The same person can exist as both a Staff and a Teacher record (and the
    // directory also merges drivers). Collapse them into one row per identity
    // so the panel does not list the same teacher twice.
    const dedupeKey = (item) => {
      const phone = String(item?.phone || "").replace(/\D/g, "").slice(-10);
      if (phone) return `phone:${phone}`;
      const email = String(item?.email || "").trim().toLowerCase();
      if (email) return `email:${email}`;
      return `${item?.model || "row"}:${item?._id || ""}`;
    };
    const priority = { Teacher: 3, Staff: 2, Driver: 1 };
    const byKey = new Map();
    for (const item of merged) {
      const key = dedupeKey(item);
      const existing = byKey.get(key);
      if (!existing) {
        byKey.set(key, item);
        continue;
      }
      const keep =
        (priority[item.model] || 0) > (priority[existing.model] || 0)
          ? item
          : existing;
      const other = keep === item ? existing : item;
      const roles = new Set(
        [...(keep.duplicateRoles || []), keep.staffRole, other.staffRole]
          .filter(Boolean)
          .map((role) => String(role)),
      );
      byKey.set(key, { ...keep, duplicateRoles: [...roles] });
    }
    const deduped = [...byKey.values()].sort(
      (a, b) => new Date(b.createdAt) - new Date(a.createdAt),
    );

    return res.json({
      success: true,
      data: deduped,
    });
  } catch (error) {
    next(error);
  }
};

/* ---------------- GET SINGLE STAFF ---------------- */
export const getSingleStaff = async (req, res, next) => {
  try {
    const schoolId = req.user.school_id;

    const staff = await Staff
      .findOne({ _id: req.params.id, schoolId })
      .select("-password -temp_password")
      .populate("customRoleId", "name permissions submodulePermissions isActive");

    if (!staff) {
      return res.status(404).json({ success: false, message: "Staff member not found" });
    }

    const data = staff.toObject();
    data.customRoleName = data.customRoleId?.name || null;
    data.customRoleId = data.customRoleId?._id || data.customRoleId || null;

    return res.json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

/* ---------------- UPDATE STAFF ---------------- */
export const updateStaff = async (req, res, next) => {
  try {
    const schoolId = req.user.school_id;

    const {
      fullName,
      email,
      phone,
      dob,
      gender,
      address,
      staffRole,
      staffRoleCustom,
      customRoleId,
      joiningDate,
      employmentType,
      salary,
      permissions,
      submodulePermissions,
      password,
      status,
      isHostelWarden,
      panNumber,
      aadhaarNumber,
    } = req.body;

    // ── 1. FIND STAFF ─────────────────────────────
    const staff = await Staff.findOne({ _id: req.params.id, schoolId });
    if (!staff) {
      return res.status(404).json({ success: false, message: "Staff member not found" });
    }

    if (panNumber !== undefined && String(panNumber).trim()) {
      const parsedPan = parsePan(panNumber);
      if (!parsedPan.ok) return res.status(400).json({ success: false, message: parsedPan.error, field: "panNumber" });
    }
    if (aadhaarNumber !== undefined && String(aadhaarNumber).trim()) {
      const parsedAadhaar = parseAadhaar(aadhaarNumber);
      if (!parsedAadhaar.ok) return res.status(400).json({ success: false, message: parsedAadhaar.error, field: "aadhaarNumber" });
    }

    if (dob !== undefined && dob !== null && String(dob).trim()) {
      const dobError = validateStaffDob(dob, { label: "Staff member" });
      if (dobError) return res.status(400).json({ success: false, message: dobError });
    }

    // ── 2. BUILD UPDATE OBJECT ────────────────────
    const updateData = {};

    if (fullName?.trim())  updateData.fullName  = fullName;
    if (email !== undefined && String(email).trim()) {
      const normalizedEmail = normalizeEmail(email);
      if (!isValidEmail(normalizedEmail)) {
        return res.status(400).json({ success: false, message: "Staff email must be a valid email address" });
      }
      const emailUsed = await assertEmailAvailable(normalizedEmail, { label: "Staff email", exclude: { staffId: staff._id } });
      if (emailUsed) return res.status(400).json({ success: false, message: emailUsed });
      updateData.email = normalizedEmail;
    }
    if (phone)             updateData.phone     = phone;
    if (dob)               updateData.dob       = dob;
    if (gender)            updateData.gender    = gender;
    if (address)           updateData.address   = address;
    if (staffRole)         updateData.staffRole = staffRole;
    if (joiningDate)       updateData.joiningDate   = joiningDate;
    if (employmentType)    updateData.employmentType = normalizeEmploymentType(employmentType);
    if (salary)            updateData.salary    = salary;
    if (status)            updateData.status    = status;
    if (isHostelWarden !== undefined)
      updateData.isHostelWarden =
        isHostelWarden === true || isHostelWarden === "true";

    if (panNumber !== undefined && String(panNumber).trim()) {
      updateData.panNumber = parsePan(panNumber).normalized;
    }
    if (aadhaarNumber !== undefined && String(aadhaarNumber).trim()) {
      updateData.aadhaarNumber = parseAadhaar(aadhaarNumber).normalized;
    }

    if (staffRole === "other" && staffRoleCustom?.trim()) {
      updateData.staffRoleCustom = staffRoleCustom;
    }

    // ── 3. HANDLE CUSTOM ROLE / PERMISSIONS ───────
    const roleChanging = customRoleId !== undefined && customRoleId !== "";
    const roleClearing = customRoleId === "" || customRoleId === "null";

    if (roleChanging && !roleClearing) {
      const resolved = await resolveStaffPermissions({
        schoolId,
        customRoleId,
        permissionsRaw: permissions,
        submodulePermissionsRaw: submodulePermissions,
        requireRole: false,
        reqUser: req.user,
      });
      if (resolved.error) {
        return res.status(400).json({ success: false, message: resolved.error });
      }
      updateData.customRoleId = resolved.customRoleId;
      updateData.permissions = resolved.permissions;
      updateData.submodulePermissions = resolved.submodulePermissions;
    } else if (roleClearing) {
      updateData.customRoleId = null;
      if (permissions) {
        const resolved = await resolveStaffPermissions({
          schoolId,
          customRoleId: null,
          permissionsRaw: permissions,
          submodulePermissionsRaw: submodulePermissions,
          reqUser: req.user,
        });
        if (resolved.error) {
          return res.status(400).json({ success: false, message: resolved.error });
        }
        updateData.permissions = resolved.permissions;
        updateData.submodulePermissions = resolved.submodulePermissions;
      }
    } else if (staff.customRoleId) {
      // Keep role-driven permissions in sync (ignore client permission overrides)
      const resolved = await resolveStaffPermissions({
        schoolId,
        customRoleId: staff.customRoleId,
        reqUser: req.user,
      });
      if (!resolved.error) {
        updateData.permissions = resolved.permissions;
        updateData.submodulePermissions = resolved.submodulePermissions;
      }
    } else if (permissions) {
      const resolved = await resolveStaffPermissions({
        schoolId,
        customRoleId: null,
        permissionsRaw: permissions,
        submodulePermissionsRaw: submodulePermissions,
        reqUser: req.user,
      });
      if (resolved.error) {
        return res.status(400).json({ success: false, message: resolved.error });
      }
      updateData.permissions = resolved.permissions;
      updateData.submodulePermissions = resolved.submodulePermissions;
    }

    // Keep "hostel" module access in sync with the warden flag: the flag is
    // the source of truth, and the form always sends it along with the module
    // list. Turning the flag off revokes access through the resolved list.
    if (updateData.isHostelWarden) {
      const base = Array.isArray(updateData.permissions)
        ? updateData.permissions
        : Array.isArray(staff.permissions)
          ? staff.permissions
          : [];
      if (!base.includes("hostel")) {
        updateData.permissions = [...base, "hostel"];
      }
      const baseSubmodules = Array.isArray(updateData.submodulePermissions)
        ? updateData.submodulePermissions
        : Array.isArray(staff.submodulePermissions)
          ? staff.submodulePermissions
          : [];
      updateData.submodulePermissions = [
        ...new Set([...baseSubmodules, ...getSubmoduleIdsForModule("hostel")]),
      ];
    }

    // ── 4. HANDLE PASSWORD ────────────────────────
    if (password?.trim()) {
      updateData.password      = await bcrypt.hash(password, 10);
      updateData.temp_password = password;
    }

    // ── 5. HANDLE PHOTO ───────────────────────────
    if (req.file) {
      const uploaded = await uploadToCloudinary(req.file, "staff");
      updateData.photo = {
        url:       uploaded.url,
        public_id: uploaded.public_id,
        type:      req.file.mimetype,
      };
    }

    // ── 6. UPDATE ─────────────────────────────────
    const updated = await Staff.findByIdAndUpdate(
      req.params.id,
      updateData,
      { new: true, runValidators: true }
    )
      .select("-password -temp_password")
      .populate("customRoleId", "name permissions submodulePermissions isActive");

    const data = updated.toObject();
    data.customRoleName = data.customRoleId?.name || null;
    data.customRoleId = data.customRoleId?._id || data.customRoleId || null;

    // Notify the staff member when any profile/role/status/permission field changes
    try {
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
      const IGNORED = new Set([
        "_id", "__v", "createdAt", "updatedAt", "password", "temp_password",
        "firstTimeLogin", "lastLoginAt",
      ]);
      const FIELD_LABELS = {
        fullName: "Name",
        staffRole: "Role",
        permissions: "Permissions",
        submodulePermissions: "Permissions",
        customRoleId: "Access Role",
        panNumber: "PAN Number",
        aadhaarNumber: "Aadhaar Number",
      };
      const oldObj = staff.toObject ? staff.toObject() : staff;
      const newObj = updated.toObject ? updated.toObject() : updated;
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
          message: `Your staff profile was updated: ${changedFields.join(", ")}.`,
          notificationType: "general",
          createdBy: req.user?._id || req.user?.id || null,
          schoolId,
          targets: [{ type: "role", roles: ["staff_admin"], staffId: updated._id }],
          systemKey: `staff-update:${updated._id}:${Date.now()}`,
        });
      }
    } catch (notifErr) {
      console.warn("Staff update notification skipped:", notifErr?.message || notifErr);
    }

    return res.json({
      success: true,
      message: "Staff member updated successfully",
      data,
    });

  } catch (error) {
    console.error("Update staff error:", error);

    if (isDuplicateKeyError(error)) {
      return res.status(400).json({
        success: false,
        message: duplicateKeyMessage(
          error,
          "A staff member with this email already exists in your school",
        ),
      });
    }

    return res.status(500).json({
      success: false,
      message: error.message || "Failed to update staff",
    });
  }
};

/* ---------------- TOGGLE STATUS ---------------- */
export const toggleStaffStatus = async (req, res, next) => {
  try {
    const schoolId = req.user.school_id;
    const id = req.params.id;

    let member = await Staff.findOne({ _id: id, schoolId });
    let kind = "Staff";
    if (!member) {
      member = await Teacher.findOne({ _id: id, schoolId });
      kind = "Teacher";
    }
    if (!member) {
      member = await Driver.findOne({ _id: id, schoolId });
      kind = "Driver";
    }
    if (!member) {
      return res.status(404).json({ success: false, message: "Staff member not found" });
    }

    if (kind === "Driver") {
      member.status = member.status === "Active" ? "Inactive" : "Active";
    } else if (kind === "Teacher") {
      member.status = member.status === "Inactive" ? "Active" : "Inactive";
    } else {
      member.status = member.status === "Active" ? "Inactive" : "Active";
    }
    await member.save();

    const activeLabel =
      member.status === "Active" || member.status === "Present"
        ? "activated"
        : "deactivated";

    return res.json({
      success: true,
      message: `${kind} ${activeLabel} successfully`,
      data: {
        status: member.status === "Inactive" ? "Inactive" : "Active",
      },
    });
  } catch (error) {
    next(error);
  }
};

/* ---------------- TOGGLE ADMIN GROUP ---------------- */
export const toggleAdminGroupMembership = async (req, res, next) => {
  try {
    const schoolId = req.user.school_id;
    const { model } = req.params;
    const { isAdminGroup } = req.body;

    const normalizedModel = String(model || "").toLowerCase();
    const TargetModel = normalizedModel === "teacher" ? Teacher : Staff;

    if (!["teacher", "staff"].includes(normalizedModel)) {
      return res.status(400).json({
        success: false,
        message: "Invalid member type",
      });
    }

    const member = await TargetModel.findOne({ _id: req.params.id, schoolId });

    if (!member) {
      return res.status(404).json({
        success: false,
        message: `${normalizedModel === "teacher" ? "Teacher" : "Staff member"} not found`,
      });
    }

    member.isAdminGroup = Boolean(isAdminGroup);
    await member.save();

    return res.json({
      success: true,
      message: "Admin group membership updated successfully",
      data: { isAdminGroup: member.isAdminGroup },
    });
  } catch (error) {
    next(error);
  }
};

/* ---------------- DELETE STAFF ---------------- */
export const deleteStaff = async (req, res, next) => {
  try {
    const schoolId = req.user.school_id;
    const id = req.params.id;

    const staff = await Staff.findOne({ _id: id, schoolId });
    if (staff) {
      const blocker = await getStaffDeleteBlocker(staff._id, schoolId);
      if (blocker) {
        return res.status(409).json({ success: false, message: blocker });
      }
      if (staff.photo?.public_id) {
        try {
          await deleteFromCloudinary(staff.photo.public_id);
        } catch {
          /* non-blocking */
        }
      }
      await staff.deleteOne();
      return res.json({
        success: true,
        message: "Staff member deleted successfully",
      });
    }

    const teacher = await Teacher.findOne({ _id: id, schoolId });
    if (teacher) {
      const blocker = await getTeacherDeleteBlocker(teacher._id, schoolId);
      if (blocker) {
        return res.status(409).json({ success: false, message: blocker });
      }
      if (teacher.photo?.public_id) {
        try {
          await deleteFromCloudinary(teacher.photo.public_id);
        } catch {
          /* non-blocking */
        }
      }
      await Group.updateMany(
        { schoolId, "members.userId": teacher._id },
        { $pull: { members: { userId: teacher._id } } },
      );
      await teacher.deleteOne();
      return res.json({
        success: true,
        message: "Teacher deleted successfully",
      });
    }

    const driver = await Driver.findOne({ _id: id, schoolId });
    if (driver) {
      const blocker = await getDriverDeleteBlocker(driver);
      if (blocker) {
        return res.status(409).json({ success: false, message: blocker });
      }
      await driver.deleteOne();
      return res.json({
        success: true,
        message: "Driver deleted successfully",
      });
    }

    return res.status(404).json({
      success: false,
      message: "Staff member not found",
    });
  } catch (error) {
    next(error);
  }
};