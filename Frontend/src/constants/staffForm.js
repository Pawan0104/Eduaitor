/**
 * Reference-aligned ERP module catalog and staff role presets.
 *
 * These 25 modules and the predefined role grants mirror the reference school
 * workspace. `permissionKey` maps each reference module id to the live backend
 * module key used by EduAitor's navigation/access checks.
 */
export const ERP_MODULES = [
  { id: "student_management", label: "Student Management", group: "Academics", permissionKey: "students" },
  { id: "admissions_registrations", label: "Admissions & Registrations", group: "Finance & Admin", permissionKey: "leads" },
  { id: "classes_sections", label: "Classes & Sections", group: "Academics", permissionKey: "classes" },
  { id: "subjects_groups", label: "Subjects & Groups", group: "Academics", permissionKey: "groups" },
  { id: "teacher_management", label: "Staff & Teacher Management", group: "Administration", permissionKey: "staff" },
  { id: "access_control", label: "Access Control & Roles", group: "Administration", permissionKey: null },
  { id: "attendance", label: "Attendance", group: "Academics", permissionKey: "attendance" },
  { id: "timetable", label: "Timetable", group: "Academics", permissionKey: "timetable" },
  { id: "syllabus", label: "Syllabus", group: "Academics", permissionKey: "syllabus" },
  { id: "exam_management", label: "Exam Management", group: "Academics", permissionKey: "exams" },
  { id: "homework", label: "Homework", group: "Academics", permissionKey: "homework" },
  { id: "assignments", label: "Assignments", group: "Academics", permissionKey: "assignments" },
  { id: "diary", label: "Diary", group: "Academics", permissionKey: "diary" },
  { id: "certificates", label: "Certificates", group: "Finance & Admin", permissionKey: "certificates" },
  { id: "fee_management", label: "Fee Management", group: "Finance & Admin", permissionKey: "fees" },
  { id: "payroll_accounts", label: "Payroll & Accounts", group: "Finance & Admin", permissionKey: null },
  { id: "school_commerce", label: "School Commerce Suite", group: "Finance & Admin", permissionKey: "commerce" },
  { id: "transport_management", label: "Transport & GPS Fleet", group: "Operations", permissionKey: "transport" },
  { id: "bus_gps_tracking", label: "Bus GPS Tracking", group: "Operations", permissionKey: "gpsTracking" },
  { id: "hostel_management", label: "Hostel Management", group: "Operations", permissionKey: "hostel" },
  { id: "library", label: "Library", group: "Operations", permissionKey: "library" },
  { id: "house_allocation", label: "House Allocation", group: "Operations", permissionKey: "house" },
  { id: "inventory_assets", label: "Science Labs, Inventory & QC", group: "Operations", permissionKey: null },
  { id: "parent_communication", label: "Notices & Communication", group: "Academics", permissionKey: "notices" },
  { id: "reports_analytics", label: "Reports & Analytics", group: "Finance & Admin", permissionKey: null },
];

export const ALL_ERP_MODULE_IDS = ERP_MODULES.map((module) => module.id);

export const MODULE_BY_ID = ERP_MODULES.reduce((acc, module) => {
  acc[module.id] = module;
  return acc;
}, {});

export const STAFF_ROLE_PRESETS = [
  {
    id: "principal_vice_principal",
    title: "Principal / Vice Principal",
    category: "Teaching",
    description: "Academic and administrative oversight across all school modules, faculty & analytics.",
    suggestedDesignation: "Vice Principal",
    defaultModules: [...ALL_ERP_MODULE_IDS],
    staffRole: "principal",
  },
  {
    id: "teacher",
    title: "Teacher",
    category: "Teaching",
    description: "Classroom teacher with attendance, timetable, syllabus, homework, exams, certificates & parent notices.",
    suggestedDesignation: "PGT / TGT Teacher",
    defaultModules: [
      "student_management", "classes_sections", "subjects_groups", "attendance", "timetable",
      "syllabus", "exam_management", "homework", "assignments", "diary", "certificates",
      "parent_communication", "reports_analytics", "blogs",
    ],
    staffRole: "teacher",
  },
  {
    id: "subject_teacher",
    title: "Subject Teacher",
    category: "Teaching",
    description: "Subject teaching scope for attendance, syllabus tracking, homework, assignments & exam marks.",
    suggestedDesignation: "PGT / TGT",
    defaultModules: [
      "student_management", "classes_sections", "attendance", "timetable", "syllabus",
      "exam_management", "homework", "assignments", "diary", "parent_communication", "blogs",
    ],
    staffRole: "teacher",
  },
  {
    id: "academic_coordinator",
    title: "Academic Coordinator / HOD",
    category: "Teaching",
    description: "Curriculum architecture, subjects & groups, timetable planning, faculty allocation & academic reports.",
    suggestedDesignation: "Academic Coordinator",
    defaultModules: [
      "student_management", "admissions_registrations", "classes_sections", "subjects_groups",
      "teacher_management", "attendance", "timetable", "syllabus", "exam_management",
      "homework", "assignments", "diary", "certificates", "house_allocation",
      "parent_communication", "reports_analytics",
    ],
    staffRole: "other",
  },
  {
    id: "sports_activity_coach",
    title: "PTI / Sports & Activity Coach",
    category: "Teaching",
    description: "Ground attendance, sports house allocation, equipment inventory & student activity updates.",
    suggestedDesignation: "PTI & Sports Coach",
    defaultModules: [
      "student_management", "attendance", "timetable", "house_allocation",
      "inventory_assets", "diary", "parent_communication",
    ],
    staffRole: "other",
  },
  {
    id: "office_assistant",
    title: "Office Assistant / Clerk",
    category: "Non-Teaching",
    description: "Front-office student records, admissions, registration follow-ups, TC/certificates & circulars.",
    suggestedDesignation: "Office Assistant",
    defaultModules: [
      "student_management", "admissions_registrations", "classes_sections", "certificates",
      "attendance", "house_allocation", "parent_communication", "reports_analytics",
    ],
    staffRole: "receptionist",
  },
  {
    id: "accountant",
    title: "Accountant / Fee Desk",
    category: "Non-Teaching",
    description: "Fee collection, receipts, payroll accounts, school commerce counter & financial exports.",
    suggestedDesignation: "Senior Accountant",
    defaultModules: [
      "student_management", "admissions_registrations", "fee_management", "payroll_accounts",
      "school_commerce", "reports_analytics",
    ],
    staffRole: "accountant",
  },
  {
    id: "librarian",
    title: "Librarian",
    category: "Non-Teaching",
    description: "Book catalog management, issue/return circulation, library stock & reading reports.",
    suggestedDesignation: "Librarian",
    defaultModules: ["student_management", "library", "inventory_assets", "reports_analytics"],
    staffRole: "librarian",
  },
  {
    id: "admission_counselor",
    title: "Admission Counselor",
    category: "Non-Teaching",
    description: "Lead intake, registration pipeline, parent counseling & admission fee preview.",
    suggestedDesignation: "Admission Counselor",
    defaultModules: [
      "student_management", "admissions_registrations", "fee_management",
      "parent_communication", "reports_analytics",
    ],
    staffRole: "counselor",
  },
  {
    id: "transport_manager",
    title: "Transport & Fleet Incharge",
    category: "Non-Teaching",
    description: "Bus route setup, live GPS monitoring, student boarding rosters & route alerts.",
    suggestedDesignation: "Transport Incharge",
    defaultModules: [
      "student_management", "transport_management", "bus_gps_tracking", "parent_communication",
    ],
    staffRole: "other",
  },
  {
    id: "driver",
    title: "Driver",
    category: "Non-Teaching",
    description: "Assigned bus route, live GPS visibility, gate passes & duty communication.",
    suggestedDesignation: "Driver",
    defaultModules: [
      "transport_management", "bus_gps_tracking", "parent_communication",
    ],
    staffRole: "driver",
  },
  {
    id: "hostel_warden",
    title: "Hostel Warden",
    category: "Non-Teaching",
    description: "Hostel room allotment, evening roll-call attendance, hostel stock & guardian updates.",
    suggestedDesignation: "Hostel Warden",
    defaultModules: [
      "student_management", "hostel_management", "attendance", "inventory_assets",
      "parent_communication",
    ],
    includesHostel: true,
    staffRole: "hostel_warden",
  },
  {
    id: "erp_admin",
    title: "IT & ERP Administrator",
    category: "Non-Teaching",
    description: "Full ERP module access, role configuration & staff user credential administration.",
    suggestedDesignation: "ERP Administrator",
    defaultModules: [...ALL_ERP_MODULE_IDS],
    staffRole: "administrator",
  },
  {
    id: "hr_admin",
    title: "HR / Admin Staff",
    category: "Non-Teaching",
    description: "Dedicated Staff Attendance, biometric punch logs, manual corrections, staff leaves & payroll attendance exports.",
    suggestedDesignation: "HR & Admin Officer",
    defaultModules: ["teacher_management", "attendance", "payroll_accounts", "reports_analytics"],
    staffRole: "other",
  },
  {
    id: "student_parent",
    title: "Student & Parent",
    category: "Non-Teaching",
    description: "Read-only personal student attendance calendar, bus pickup/drop status, hostel log & student leave application.",
    suggestedDesignation: "Parent / Student Portal",
    defaultModules: ["attendance"],
    staffRole: "other",
  },
  {
    id: "support_staff",
    title: "Lab Attendant / Support Staff",
    category: "Non-Teaching",
    description: "Lab inventory tracking, timetable schedule lookup & daily operational diary.",
    suggestedDesignation: "Lab Attendant",
    defaultModules: ["inventory_assets", "timetable", "diary"],
    staffRole: "other",
  },
];

/**
 * Department for the built-in presets. School-defined roles carry their own
 * department, which keeps both sources grouped the same way in the picker.
 */
export const STATIC_ROLE_DEPARTMENTS = {
  principal_vice_principal: "School Leadership",
  teacher: "Teaching",
  subject_teacher: "Teaching",
  academic_coordinator: "Academics",
  sports_activity_coach: "Sports & Activities",
  office_assistant: "Front Office",
  accountant: "Finance & Accounts",
  librarian: "Library",
  admission_counselor: "Admissions",
  transport_manager: "Transport",
  driver: "Transport",
  hostel_warden: "Hostel",
  erp_admin: "IT & ERP",
  hr_admin: "HR & Administration",
  student_parent: "Parents",
  support_staff: "Support Services",
};

/**
 * The senior role of a multi-role department. Any other role in the same
 * department is shown as its sub-role (e.g. Driver under Transport Incharge).
 */
const ROLE_DEPARTMENT_LEADS = {
  transport: "transport & fleet incharge",
  teaching: "teacher",
  "front office": "office admin",
};

const roleDepartment = (role) =>
  String(role?.department || STATIC_ROLE_DEPARTMENTS[role?.id] || "").trim();

/**
 * Group roles by department for the dependent role picker. A group contains a
 * parent role and its sub-roles; single-role departments stay as standalone
 * entries. All roles remain selectable.
 */
export const buildRoleGroups = (roles = []) => {
  const byDepartment = new Map();
  const groups = [];

  (Array.isArray(roles) ? roles : []).forEach((role) => {
    if (!role?.id) return;
    const department = roleDepartment(role);
    if (!department) {
      groups.push({ key: `role:${role.id}`, label: "", parent: role, children: [] });
      return;
    }
    const key = department.toLowerCase();
    if (!byDepartment.has(key)) {
      byDepartment.set(key, { key, label: department, roles: [] });
    }
    byDepartment.get(key).roles.push(role);
  });

  byDepartment.forEach((group) => {
    const leadTitle = ROLE_DEPARTMENT_LEADS[group.key];
    let parentIndex = leadTitle
      ? group.roles.findIndex(
          (role) => String(role.title || "").trim().toLowerCase() === leadTitle,
        )
      : -1;

    // Fall back to the role with the widest default access as the lead.
    if (parentIndex < 0) {
      parentIndex = group.roles.reduce(
        (best, role, index, list) =>
          (role.defaultModules?.length || 0) >
          (list[best].defaultModules?.length || 0)
            ? index
            : best,
        0,
      );
    }

    const parent = group.roles[parentIndex];
    const children = group.roles
      .filter((_, index) => index !== parentIndex)
      .sort((a, b) => String(a.title || "").localeCompare(String(b.title || "")));

    groups.push({ key: group.key, label: group.label, parent, children });
  });

  return groups.sort((a, b) =>
    String(a.parent?.title || "").localeCompare(String(b.parent?.title || "")),
  );
};

export const getRolePresetById = (roleId, presets = STAFF_ROLE_PRESETS) =>
  presets.find((preset) => preset.id === roleId);

export const getRolePresetsForCategory = (
  category,
  presets = STAFF_ROLE_PRESETS,
) => presets.filter((preset) => preset.category === category);

export const getDefaultRoleIdForCategory = (category) =>
  category === "Teaching" ? "teacher" : "office_assistant";

const TEACHING_DEPARTMENTS = new Set([
  "teaching",
  "academics",
  "sports & activities",
  "school leadership",
]);

const moduleIdsFromPermissionKeys = (permissions = []) => {
  const keys = new Set(
    (Array.isArray(permissions) ? permissions : []).map((key) => String(key)),
  );
  return ERP_MODULES.filter((module) => keys.has(module.permissionKey)).map(
    (module) => module.id,
  );
};

const staffRoleForSchoolRole = (role) => {
  const name = String(role?.name || "").toLowerCase();
  if (/driver/.test(name)) return "driver";
  if (/principal|vice/.test(name)) return "principal";
  if (/librarian/.test(name)) return "librarian";
  if (/accountant/.test(name)) return "accountant";
  if (/reception|front office/.test(name)) return "receptionist";
  if (/counsel/.test(name)) return "counselor";
  if (/warden/.test(name)) return "hostel_warden";
  if (/security/.test(name)) return "security_guard";
  if (/administrat|erp|it &/.test(name)) return "administrator";
  return "other";
};

/**
 * Turn a school-defined role (from /school-staff-roles) into a staff-form
 * preset. `customRoleId` links the person to the role so permission changes
 * made in Access Control stay in sync.
 */
export const rolePresetFromSchoolRole = (role) => {
  const defaultModules = moduleIdsFromPermissionKeys(role?.permissions || []);
  return {
    id: `school-role:${role?._id}`,
    title: role?.name || "School role",
    category: TEACHING_DEPARTMENTS.has(
      String(role?.department || "").trim().toLowerCase(),
    )
      ? "Teaching"
      : "Non-Teaching",
    description:
      role?.description ||
      `School-defined access role${role?.department ? ` · ${role.department}` : ""}.`,
    department: role?.department || "",
    suggestedDesignation: role?.name || "",
    defaultModules: defaultModules.length
      ? defaultModules
      : ["student_management"],
    staffRole: staffRoleForSchoolRole(role),
    customRoleId: String(role?._id || ""),
    isSchoolRole: true,
  };
};

/**
 * Merge school-defined roles into the built-in presets. A school role that
 * shares a name with a built-in preset overrides it, so selecting "Driver"
 * assigns the actual role record instead of a static template.
 */
export const mergeRolePresets = (schoolRoles = []) => {
  const presets = STAFF_ROLE_PRESETS.map((preset) => ({ ...preset }));
  (Array.isArray(schoolRoles) ? schoolRoles : []).forEach((role) => {
    if (!role?._id || role.isActive === false) return;
    const preset = rolePresetFromSchoolRole(role);
    const key = preset.title.trim().toLowerCase();
    const existingIndex = presets.findIndex(
      (item) => item.title.trim().toLowerCase() === key,
    );
    if (existingIndex >= 0) {
      presets[existingIndex] = { ...presets[existingIndex], ...preset };
    } else {
      presets.push(preset);
    }
  });
  return presets;
};

export const resolveModuleAccessForRole = (
  roleId,
  isHostelWarden = false,
  presets = STAFF_ROLE_PRESETS,
) => {
  const preset = getRolePresetById(roleId, presets);
  const selected = new Set(preset?.defaultModules || []);
  if (isHostelWarden || preset?.includesHostel) selected.add("hostel_management");
  return ALL_ERP_MODULE_IDS.filter((id) => selected.has(id));
};

export const generateDefaultUsername = (name, staffCode) => {
  const cleanName = String(name || "")
    .toLowerCase()
    .replace(/\b(dr|mr|mrs|ms|pt|acharya)\b\.?/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .join(".");
  if (cleanName) return cleanName;
  return String(staffCode || "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "") || "staff.user";
};

export const generateNextStaffCode = (staffMembers = []) => {
  const max = staffMembers.reduce((highest, member) => {
    const match = String(member?.code || "").match(/STF-(\d+)/i);
    if (!match) return highest;
    return Math.max(highest, Number(match[1]));
  }, 0);
  return `STF-${String(max + 1).padStart(3, "0")}`;
};

export const permissionKeysForModuleIds = (moduleIds = []) =>
  [...new Set(
    moduleIds
      .map((id) => {
        const module = MODULE_BY_ID[id];
        // Reference-only modules (no backend module key) grant nothing.
        if (module) return module.permissionKey || null;
        return id; // already a backend permission key
      })
      .filter(Boolean),
  )];

export const moduleIdsFromPermissions = (permissions = []) => {
  const raw = new Set(
    (Array.isArray(permissions) ? permissions : []).map((item) =>
      typeof item === "object" ? item?.key || item?._id || item?.id : item,
    ),
  );
  return ALL_ERP_MODULE_IDS.filter((id) => {
    const key = MODULE_BY_ID[id]?.permissionKey || id;
    return raw.has(id) || raw.has(key);
  });
};

export const summarizeRoleAccessDiff = (
  roleId,
  moduleAccess = [],
  isHostelWarden = false,
  presets = STAFF_ROLE_PRESETS,
) => {
  const expected = resolveModuleAccessForRole(roleId, isHostelWarden, presets);
  const expectedSet = new Set(expected);
  const currentSet = new Set(moduleAccess);
  const extraModules = moduleAccess.filter((id) => !expectedSet.has(id));
  const removedModules = expected.filter((id) => !currentSet.has(id));
  return {
    extraModules,
    removedModules,
    isCustomized: extraModules.length > 0 || removedModules.length > 0,
  };
};

export const buildDummyStaffFormValues = (category, staffCode) => {
  if (category === "Teaching") {
    const roleId = "teacher";
    return {
      name: "Mrs. Meenakshi Sharma",
      dob: "1991-04-12",
      gender: "Female",
      mobile: "9876500001",
      email: "meenakshi.sharma@taparia-vidhyalay.edu.in",
      panNumber: "ABCDE1234F",
      aadhaarNumber: "123456789012",
      address: "12 Vidya Vihar Marg, Jaswantgarh, Rajasthan 341304",
      qualification: "M.Sc. Mathematics, B.Ed.",
      experienceYears: "5",
      designation: "PGT Mathematics",
      joiningDate: "2026-04-01",
      employmentType: "Full-Time",
      monthlySalary: "45000",
      dutyArea: "Academics",
      shiftTiming: "Morning (08:00 AM - 02:30 PM)",
      roleId,
      isHostelWarden: false,
      moduleAccess: resolveModuleAccessForRole(roleId, false),
      username: `meenakshi.${String(staffCode).toLowerCase().replace(/[^a-z0-9]/g, "")}`,
      password: "Staff@2026",
    };
  }

  const roleId = "accountant";
  return {
    name: "Mr. Harishankar Pareek",
    dob: "1989-08-19",
    gender: "Male",
    mobile: "9829055441",
    email: "harishankar.accounts@taparia-vidhyalay.edu.in",
    panNumber: "FGHIJ5678K",
    aadhaarNumber: "987654321098",
    address: "45 Station Road, Ladnun, Rajasthan 341306",
    qualification: "M.Com., Tally Prime",
    experienceYears: "6",
    designation: "Fee Desk Accountant",
    joiningDate: "2026-04-01",
    employmentType: "Full-Time",
    monthlySalary: "32000",
    dutyArea: "Accounts & Fee Desk",
    shiftTiming: "Full Day (08:00 AM - 04:00 PM)",
    roleId,
    isHostelWarden: false,
    moduleAccess: resolveModuleAccessForRole(roleId, false),
    username: `harishankar.${String(staffCode).toLowerCase().replace(/[^a-z0-9]/g, "")}`,
    password: "Staff@2026",
  };
};
