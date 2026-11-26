import mongoose from "mongoose";
import SchoolStaffRole from "../models/schoolStaffRole.js";
import Staff from "../models/staff.js";
import Teacher from "../models/teacher.js";
import { MODULES, MODULE_KEYS } from "../constants/module.js";
import {
  SUBMODULE_IDS,
  SUBMODULE_BY_ID,
  getSubmoduleIdsForModule,
} from "../constants/submodules.js";
import {
  getSchoolWithModules,
  resolveSubscribedModules,
  ensureDefaultSchoolModules,
} from "../utils/schoolModules.js";

const getSchoolModules = async (schoolId, reqUser = {}) => {
  let school = await getSchoolWithModules(schoolId);
  if (!school) return [];
  const ctx = { userEmail: reqUser.email, role: reqUser.role };
  school = await ensureDefaultSchoolModules(school, ctx);
  return resolveSubscribedModules(school, ctx);
};

const validatePermissions = (permissions, schoolModules) => {
  if (!Array.isArray(permissions) || permissions.length === 0) {
    return "Select at least one module permission";
  }
  const invalid = permissions.filter((p) => !MODULE_KEYS.includes(p));
  if (invalid.length) {
    return `Invalid permission(s): ${invalid.join(", ")}`;
  }
  const notAllowed = permissions.filter((p) => !schoolModules.includes(p));
  if (notAllowed.length) {
    return `School does not have access to: ${notAllowed.join(", ")}`;
  }
  return null;
};

const validateSubmodulePermissions = (
  modulePermissions,
  submodulePermissions,
  schoolModules,
) => {
  if (submodulePermissions === undefined || submodulePermissions === null) {
    return null;
  }
  if (!Array.isArray(submodulePermissions)) {
    return "Invalid sub-module permissions format";
  }

  const invalid = submodulePermissions.filter((id) => !SUBMODULE_IDS.includes(id));
  if (invalid.length) {
    return `Invalid sub-module permission(s): ${invalid.join(", ")}`;
  }

  const notAllowed = submodulePermissions.filter((id) => {
    const submodule = SUBMODULE_BY_ID[id];
    if (!submodule?.module) return false;
    if (!modulePermissions.includes(submodule.module)) return true;
    if (schoolModules.length > 0 && !schoolModules.includes(submodule.module)) return true;
    return false;
  });
  if (notAllowed.length) {
    return `Sub-modules are not available for this role: ${notAllowed.join(", ")}`;
  }

  return null;
};

const deriveSubmodules = (modulePermissions, schoolModules) => [
  ...new Set(
    modulePermissions.flatMap((key) =>
      schoolModules.length > 0 && !schoolModules.includes(key)
        ? []
        : getSubmoduleIdsForModule(key),
    ),
  ),
];

// Standard school-scoped roles. These are seeded on first role access, then
// kept in sync for system roles only; school-created roles are never overwritten.
const STANDARD_ROLES = [
  {
    name: "Principal / Vice Principal",
    department: "School Leadership",
    description: "Full institutional oversight across academics, staff, finance & operations",
    permissions: [...MODULE_KEYS],
  },
  {
    name: "Academic Coordinator / HOD",
    department: "Academics",
    description: "Curriculum planning, subjects, timetable, exams & academic reports",
    permissions: [
      "students", "teachers", "classes", "attendance", "exams", "timetable", "syllabus",
      "homework", "assignments", "diary", "certificates", "house", "notices", "events",
      "groups", "message",
    ],
  },
  {
    name: "Teacher",
    department: "Teaching",
    description: "Classroom teaching — attendance, syllabus, homework, exams & parent communication",
    permissions: [
      "students", "classes", "attendance", "exams", "timetable", "syllabus", "homework",
      "assignments", "diary", "certificates", "notices", "events", "groups", "message",
    ],
  },
  {
    name: "Class Teacher",
    department: "Teaching",
    description: "Class teacher scope with marks, diary, subject slots & student leave approvals",
    permissions: [
      "students", "classes", "attendance", "exams", "timetable", "syllabus", "homework",
      "assignments", "diary", "certificates", "notices", "events", "groups", "message",
      "leaveRequest",
    ],
  },
  {
    name: "Subject Teacher",
    department: "Teaching",
    description: "Subject-only teaching scope for syllabus tracking, homework & marks entry",
    permissions: [
      "students", "classes", "attendance", "exams", "timetable", "syllabus", "homework",
      "assignments", "diary", "notices", "message",
    ],
  },
  {
    name: "PTI / Sports Coach",
    department: "Sports & Activities",
    description: "Sports attendance, houses, activity calendar & inventory requests",
    permissions: [
      "students", "attendance", "timetable", "house", "notices", "events", "message",
    ],
  },
  {
    name: "Office Admin",
    department: "Front Office",
    description: "Student records, admissions, certificates, notices & daily office operations",
    permissions: [
      "students", "documents", "certificates", "teachers", "classes", "attendance",
      "notices", "events", "message", "leads", "staff", "gatepass", "leaveRequest",
    ],
  },
  {
    name: "Reception",
    department: "Front Office",
    description: "Front desk visitor passes, student lookup, hostel entry & communication",
    permissions: [
      "students", "gatepass", "hostel", "notices", "events", "message", "attendance",
      "leads",
    ],
  },
  {
    name: "Accountant",
    department: "Finance & Accounts",
    description: "Fee collection, receipts, defaulters, school commerce & financial records",
    permissions: ["fees", "students", "commerce", "documents", "notices", "message"],
  },
  {
    name: "Admission Counselor",
    department: "Admissions",
    description: "Lead intake, registration pipeline, counseling & admission fee preview",
    permissions: [
      "leads", "students", "fees", "notices", "events", "message", "documents",
    ],
  },
  {
    name: "Librarian",
    department: "Library",
    description: "Book catalog, issue/return circulation, reading reports & student lookup",
    permissions: ["students", "library", "documents", "notices", "message"],
  },
  {
    name: "Transport & Fleet Incharge",
    department: "Transport",
    description: "Bus routes, GPS tracking, boarding rosters & transport alerts",
    permissions: [
      "students", "transport", "gpsTracking", "attendance", "notices", "message",
    ],
  },
  {
    name: "Driver",
    department: "Transport",
    description: "Assigned bus routes, GPS visibility, gate passes & duty messages",
    permissions: ["transport", "gpsTracking", "gatepass", "notices", "message"],
  },
  {
    name: "Hostel Warden",
    department: "Hostel",
    description: "Room allotment, residents, evening attendance, visitors & guardian updates",
    permissions: [
      "students", "hostel", "attendance", "gatepass", "notices", "message",
    ],
  },
  {
    name: "Security Guard",
    department: "Security",
    description: "Gate visitor approvals, hostel entry checks & emergency notices",
    permissions: ["gatepass", "hostel", "students", "notices", "message", "attendance"],
  },
  {
    name: "IT & ERP Administrator",
    department: "IT & ERP",
    description: "Full ERP module access with role and staff credential administration",
    permissions: [...MODULE_KEYS],
  },
  {
    name: "HR / Admin Staff",
    department: "HR & Administration",
    description: "Staff directory, staff attendance, leave administration & payroll exports",
    permissions: [
      "staff", "teachers", "attendance", "staffLeave", "leaveRequest", "documents",
      "notices", "message",
    ],
  },
  {
    name: "Lab Attendant / Support Staff",
    department: "Support Services",
    description: "Lab inventory support, timetable lookup & daily operational diary",
    permissions: ["students", "classes", "timetable", "library", "notices", "message"],
  },
  {
    name: "Student",
    department: "Students",
    description: "Read-only student portal — own attendance, results, timetable, diary & notices",
    permissions: [
      "students", "attendance", "exams", "timetable", "syllabus", "diary",
      "assignments", "library", "transport", "gatepass", "notices", "events",
      "documents", "message",
    ],
    submodules: [
      "students.profileView", "attendance.studentView", "exams.results",
      "exams.reportCard", "timetable.view", "syllabus.books", "diary.view",
      "assignments.studentList", "assignments.studentResult", "library.manage",
      "transport.overview", "gatepass.view", "notices.list", "events.list",
      "events.calendar", "idCards.student", "messages.inbox", "helpSupport.general",
    ],
  },
  {
    name: "Parent",
    department: "Parents",
    description: "Read-only parent portal — child attendance, results, fees, bus & hostel updates",
    permissions: [
      "students", "attendance", "exams", "timetable", "syllabus", "diary",
      "assignments", "library", "transport", "hostel", "gatepass", "fees",
      "notices", "events", "documents", "message",
    ],
    submodules: [
      "students.profileView", "students.credentials", "attendance.parentView",
      "exams.results", "exams.reportCard", "timetable.view", "syllabus.books",
      "diary.view", "assignments.studentList", "assignments.studentResult",
      "library.manage", "transport.overview", "hostel.parentVisit", "gatepass.view",
      "fees.receipt", "notices.list", "events.list", "events.calendar",
      "idCards.student", "messages.inbox", "helpSupport.general",
    ],
  },
];

const samePermissionSet = (current = [], next = []) =>
  current.length === next.length &&
  current.every((value, index) => value === next[index]);

const resolveStandardPermissions = (standard, schoolModules) => {
  const permissions = standard.permissions.filter((key) => schoolModules.includes(key));
  const submodulePermissions = standard.submodules
    ? standard.submodules.filter((id) => {
        const submodule = SUBMODULE_BY_ID[id];
        if (!submodule) return false;
        if (submodule.module && !permissions.includes(submodule.module)) return false;
        if (
          submodule.module &&
          schoolModules.length > 0 &&
          !schoolModules.includes(submodule.module)
        ) {
          return false;
        }
        return true;
      })
    : deriveSubmodules(permissions, schoolModules);
  return { permissions, submodulePermissions };
};

const syncAssignedPermissionChanges = async (schoolId, roleId, permissions, submodulePermissions) => {
  await Promise.all([
    Staff.updateMany(
      { schoolId, customRoleId: roleId },
      { $set: { permissions, submodulePermissions } },
    ),
    Teacher.updateMany(
      { schoolId, customRoleId: roleId },
      { $set: { permissions, submodulePermissions } },
    ),
  ]);
};

/** Create missing standard roles and refresh roles that use a standard name. */
const ensureStandardRoles = async (schoolId, schoolModules) => {
  if (schoolModules.length === 0) return [];

  const touched = [];
  for (const standard of STANDARD_ROLES) {
    const { permissions, submodulePermissions } = resolveStandardPermissions(
      standard,
      schoolModules,
    );
    if (permissions.length === 0) continue;

    const nameKey = standard.name.trim().toLowerCase();
    const existing = await SchoolStaffRole.findOne({ schoolId, nameKey });

    if (!existing) {
      try {
        const created = await SchoolStaffRole.create({
          schoolId,
          name: standard.name,
          nameKey,
          description: standard.description,
          department: standard.department,
          permissions,
          submodulePermissions,
          isActive: true,
          isSystem: true,
        });
        touched.push(created);
      } catch (err) {
        if (err?.code !== 11000) {
          console.error("ensureStandardRoles:", err.message);
        }
      }
      continue;
    }

    // A school may have created a role with a standard name before these
    // presets existed. Treat it as the standard role and bring it up to date.
    const permissionsChanged = !samePermissionSet(existing.permissions, permissions);
    const submodulesChanged = !samePermissionSet(
      existing.submodulePermissions,
      submodulePermissions,
    );
    const departmentChanged = existing.department !== standard.department;
    const systemChanged = !existing.isSystem;
    if (
      !permissionsChanged &&
      !submodulesChanged &&
      !departmentChanged &&
      !systemChanged
    ) {
      continue;
    }

    existing.permissions = permissions;
    existing.submodulePermissions = submodulePermissions;
    existing.department = standard.department;
    existing.description = standard.description;
    existing.isActive = true;
    existing.isSystem = true;
    await existing.save();
    await syncAssignedPermissionChanges(
      schoolId,
      existing._id,
      permissions,
      submodulePermissions,
    );
    touched.push(existing);
  }
  return touched;
};

const roleToJson = (doc, staffCount = 0) => ({
  _id: doc._id,
  name: doc.name,
  description: doc.description || "",
  department: doc.department || "",
  permissions: doc.permissions || [],
  submodulePermissions: doc.submodulePermissions || [],
  isActive: doc.isActive !== false,
  isSystem: !!doc.isSystem,
  staffCount,
  createdAt: doc.createdAt,
  updatedAt: doc.updatedAt,
});

/** GET /school-staff-roles/modules */
export const getAvailableModules = async (req, res, next) => {
  try {
    const schoolId = req.user.school_id;
    const schoolModules = await getSchoolModules(schoolId, req.user);
    const modules = MODULES.filter((m) => schoolModules.includes(m.key));
    return res.json({ success: true, data: modules, keys: schoolModules });
  } catch (error) {
    next(error);
  }
};

/** GET /school-staff-roles — creates and refreshes the school's standard roles */
export const listRoles = async (req, res, next) => {
  try {
    const schoolId = req.user.school_id;
    let roles = await SchoolStaffRole.find({ schoolId }).sort({ name: 1 }).lean();

    const schoolModules = await getSchoolModules(schoolId, req.user);
    await ensureStandardRoles(schoolId, schoolModules);
    roles = await SchoolStaffRole.find({ schoolId }).sort({ name: 1 }).lean();

    let countMap = {};
    if (mongoose.Types.ObjectId.isValid(schoolId)) {
      try {
        const schoolOid = new mongoose.Types.ObjectId(schoolId);
        const [staffCounts, teacherCounts] = await Promise.all([
          Staff.aggregate([
            {
              $match: {
                schoolId: schoolOid,
                customRoleId: { $ne: null },
              },
            },
            { $group: { _id: "$customRoleId", count: { $sum: 1 } } },
          ]),
          Teacher.aggregate([
            {
              $match: {
                schoolId: schoolOid,
                customRoleId: { $ne: null },
              },
            },
            { $group: { _id: "$customRoleId", count: { $sum: 1 } } },
          ]),
        ]);
        for (const c of staffCounts) {
          countMap[String(c._id)] = (countMap[String(c._id)] || 0) + c.count;
        }
        for (const c of teacherCounts) {
          countMap[String(c._id)] = (countMap[String(c._id)] || 0) + c.count;
        }
      } catch (aggErr) {
        console.error("listRoles assignee counts:", aggErr.message);
      }
    }

    return res.json({
      success: true,
      data: roles.map((r) => roleToJson(r, countMap[String(r._id)] || 0)),
    });
  } catch (error) {
    console.error("listRoles:", error);
    next(error);
  }
};

/** POST /school-staff-roles */
export const createRole = async (req, res, next) => {
  try {
    const schoolId = req.user.school_id;
    const { name, description, department, permissions, submodulePermissions, isActive } = req.body;

    if (!name?.trim()) {
      return res.status(400).json({ success: false, message: "Role name is required" });
    }

    const schoolModules = await getSchoolModules(schoolId, req.user);
    const permError = validatePermissions(permissions, schoolModules);
    if (permError) {
      return res.status(400).json({ success: false, message: permError });
    }
    const subPermError = validateSubmodulePermissions(
      permissions,
      submodulePermissions,
      schoolModules,
    );
    if (subPermError) {
      return res.status(400).json({ success: false, message: subPermError });
    }

    const existing = await SchoolStaffRole.findOne({
      schoolId,
      nameKey: name.trim().toLowerCase(),
    });
    if (existing) {
      return res.status(400).json({
        success: false,
        message: "A role with this name already exists",
      });
    }

    const role = await SchoolStaffRole.create({
      schoolId,
      name: name.trim(),
      description: description?.trim() || "",
      department: department?.trim() || "",
      permissions,
      submodulePermissions:
        submodulePermissions === undefined
          ? deriveSubmodules(permissions, schoolModules)
          : submodulePermissions,
      isActive: isActive !== false,
      isSystem: false,
    });

    return res.status(201).json({
      success: true,
      message: "Role created",
      data: roleToJson(role, 0),
    });
  } catch (error) {
    if (error?.code === 11000) {
      return res.status(400).json({
        success: false,
        message: "A role with this name already exists",
      });
    }
    next(error);
  }
};

/** PUT /school-staff-roles/:id */
export const updateRole = async (req, res, next) => {
  try {
    const schoolId = req.user.school_id;
    const role = await SchoolStaffRole.findOne({ _id: req.params.id, schoolId });
    if (!role) {
      return res.status(404).json({ success: false, message: "Role not found" });
    }

    const { name, description, department, permissions, submodulePermissions, isActive } = req.body;

    if (name !== undefined) {
      if (!String(name).trim()) {
        return res.status(400).json({ success: false, message: "Role name is required" });
      }
      const clash = await SchoolStaffRole.findOne({
        schoolId,
        nameKey: String(name).trim().toLowerCase(),
        _id: { $ne: role._id },
      });
      if (clash) {
        return res.status(400).json({
          success: false,
          message: "A role with this name already exists",
        });
      }
      role.name = String(name).trim();
    }

    if (description !== undefined) {
      role.description = String(description).trim();
    }

    if (department !== undefined) {
      role.department = String(department).trim();
    }

    if (isActive !== undefined) {
      role.isActive = Boolean(isActive);
    }

    let permissionsChanged = false;
    let submodulesChanged = false;

    if (permissions !== undefined) {
      const schoolModules = await getSchoolModules(schoolId, req.user);
      const permError = validatePermissions(permissions, schoolModules);
      if (permError) {
        return res.status(400).json({ success: false, message: permError });
      }
      role.permissions = permissions;
      permissionsChanged = true;

      const nextSubmodules =
        submodulePermissions === undefined
          ? deriveSubmodules(role.permissions, schoolModules)
          : submodulePermissions;
      const subPermError = validateSubmodulePermissions(
        role.permissions,
        nextSubmodules,
        schoolModules,
      );
      if (subPermError) {
        return res.status(400).json({ success: false, message: subPermError });
      }
      role.submodulePermissions = nextSubmodules;
      submodulesChanged = true;
    } else if (submodulePermissions !== undefined) {
      const schoolModules = await getSchoolModules(schoolId, req.user);
      const subPermError = validateSubmodulePermissions(
        role.permissions,
        submodulePermissions,
        schoolModules,
      );
      if (subPermError) {
        return res.status(400).json({ success: false, message: subPermError });
      }
      role.submodulePermissions = submodulePermissions;
      submodulesChanged = true;
    }

    await role.save();

    // Live-sync: update all staff AND teachers assigned this role
    if (permissionsChanged || submodulesChanged) {
      await Promise.all([
        Staff.updateMany(
          { schoolId, customRoleId: role._id },
          {
            $set: {
              permissions: role.permissions,
              submodulePermissions: role.submodulePermissions,
            },
          },
        ),
        Teacher.updateMany(
          { schoolId, customRoleId: role._id },
          {
            $set: {
              permissions: role.permissions,
              submodulePermissions: role.submodulePermissions,
            },
          },
        ),
      ]);
    }

    const [staffCount, teacherCount] = await Promise.all([
      Staff.countDocuments({ schoolId, customRoleId: role._id }),
      Teacher.countDocuments({ schoolId, customRoleId: role._id }),
    ]);

    return res.json({
      success: true,
      message: "Role updated",
      data: roleToJson(role, staffCount + teacherCount),
    });
  } catch (error) {
    if (error?.code === 11000) {
      return res.status(400).json({
        success: false,
        message: "A role with this name already exists",
      });
    }
    next(error);
  }
};

/** DELETE /school-staff-roles/:id — blocked if staff assigned */
export const deleteRole = async (req, res, next) => {
  try {
    const schoolId = req.user.school_id;
    const role = await SchoolStaffRole.findOne({ _id: req.params.id, schoolId });
    if (!role) {
      return res.status(404).json({ success: false, message: "Role not found" });
    }

    const [staffCount, teacherCount] = await Promise.all([
      Staff.countDocuments({ schoolId, customRoleId: role._id }),
      Teacher.countDocuments({ schoolId, customRoleId: role._id }),
    ]);
    const assigneeCount = staffCount + teacherCount;
    if (assigneeCount > 0) {
      return res.status(400).json({
        success: false,
        message: `Cannot delete: ${assigneeCount} staff/teacher(s) use this role. Deactivate it or reassign them first.`,
      });
    }

    await role.deleteOne();
    return res.json({ success: true, message: "Role deleted" });
  } catch (error) {
    next(error);
  }
};
