import { MODULE_BY_ID, STAFF_ROLE_PRESETS } from "./staffForm.js";

/**
 * Reference-home dashboard model.
 *
 * The catalog, role presets and permission rules mirror the role switcher at
 * http://localhost:3000/. `permissionKey` keeps the reference module ids tied
 * to EduAitor's live backend module keys.
 */

export const MODULE_ACTIONS = [
  { key: "view", label: "View / Read", shortLabel: "View" },
  { key: "create", label: "Create / Add", shortLabel: "Create" },
  { key: "edit", label: "Edit / Update", shortLabel: "Edit" },
  { key: "delete", label: "Delete / Archive", shortLabel: "Delete" },
  { key: "export", label: "Export / Print", shortLabel: "Export" },
];

export const GROUP_FILTERS = [
  "All",
  "Academics",
  "Finance & Admin",
  "Operations",
  "Administration",
];

// These two reference cards duplicate primary unified workspaces.
export const CONSOLIDATED_SECONDARY_MODULE_IDS = new Set([
  "bus_gps_tracking",
  "assignments",
]);

const withPermissionKey = (module) => ({
  ...module,
  permissionKey: MODULE_BY_ID[module.id]?.permissionKey || module.id,
});

export const DASHBOARD_MODULES = [
  {
    id: "student_management",
    label: "Student Management",
    shortLabel: "Students",
    group: "Academics",
    description:
      "Student directory, profiles, status updates, progression & class records.",
    routeId: "manage_student",
    subLinks: [
      { label: "Student Directory", actionHint: "view", routeId: "manage_student" },
      { label: "Add / Admit Student", actionHint: "create", routeId: "admission_form" },
      {
        label: "Documents & Certificates",
        actionHint: "view",
        routeId: "module_certificates",
        moduleSubTab: "documents_matrix",
      },
    ],
  },
  {
    id: "admissions_registrations",
    label: "Admissions & Registrations",
    shortLabel: "Registration",
    group: "Finance & Admin",
    description:
      "Inquiry leads, admission forms, entrance verification & follow-ups.",
    routeId: "registrations",
    subLinks: [
      { label: "Registration Pipeline", actionHint: "view", routeId: "registrations" },
      { label: "New Admission Form", actionHint: "create", routeId: "admission_form" },
    ],
  },
  {
    id: "classes_sections",
    label: "Classes & Sections",
    shortLabel: "Classes",
    group: "Academics",
    description:
      "Class structure, sections, capacity, streams & class teacher setup.",
    routeId: "subject_master",
    subLinks: [
      {
        label: "Class & Sections Setup",
        actionHint: "view",
        routeId: "subject_master",
        subjectTab: "class_structure",
      },
      {
        label: "Assign Teachers",
        actionHint: "edit",
        routeId: "subject_master",
        subjectTab: "teachers_assignment",
      },
    ],
  },
  {
    id: "subjects_groups",
    label: "Subjects & Groups",
    shortLabel: "Subjects",
    group: "Academics",
    description:
      "Subject master, common/stream compulsory & optional elective groups.",
    routeId: "subject_master",
    subLinks: [
      {
        label: "Subjects Master",
        actionHint: "view",
        routeId: "subject_master",
        subjectTab: "subjects_master",
      },
      {
        label: "Optional Groups",
        actionHint: "edit",
        routeId: "subject_master",
        subjectTab: "optional_groups",
      },
    ],
  },
  {
    id: "teacher_management",
    label: "Staff & Teacher Management",
    shortLabel: "Staff & Teachers",
    group: "Administration",
    description:
      "Teaching and non-teaching staff directory, onboarding & credentials.",
    routeId: "staff_panel",
    subLinks: [
      { label: "Staff Directory", actionHint: "view", routeId: "staff_panel" },
      {
        label: "Subject Teachers Map",
        actionHint: "edit",
        routeId: "subject_master",
        subjectTab: "teachers_assignment",
      },
      {
        label: "Staff Leave Register",
        actionHint: "view",
        routeId: "module_attendance",
        moduleSubTab: "staff_leaves",
      },
    ],
  },
  {
    id: "access_control",
    label: "Access Control & Roles",
    shortLabel: "Access Control",
    group: "Administration",
    description:
      "Role definitions and granular view/create/edit/delete/export permissions.",
    routeId: "access_control",
  },
  {
    id: "attendance",
    label: "Attendance",
    shortLabel: "Attendance",
    group: "Academics",
    description:
      "Strictly separated Student, Staff, Transport & Hostel attendance with Admin-only Combined Dashboard.",
    routeId: "attendance_dashboard",
    subLinks: [
      {
        label: "Combined Attendance Dashboard",
        actionHint: "view",
        routeId: "attendance_dashboard",
      },
      { label: "Student Attendance", actionHint: "create", routeId: "attendance_student" },
      { label: "Staff Attendance", actionHint: "view", routeId: "attendance_staff" },
      {
        label: "Transport Attendance",
        actionHint: "view",
        routeId: "attendance_transport",
      },
      { label: "Hostel Attendance", actionHint: "view", routeId: "attendance_hostel" },
      {
        label: "Hostel Outing",
        actionHint: "view",
        routeId: "attendance_hostel_outing",
      },
    ],
  },
  {
    id: "timetable",
    label: "Timetable",
    shortLabel: "Timetable",
    group: "Academics",
    description:
      "Section-wise period schedules, teacher substitution & bell timings.",
    routeId: "module_timetable",
    subLinks: [
      {
        label: "Class Period Grid",
        actionHint: "view",
        routeId: "module_timetable",
        moduleSubTab: "class_grid",
      },
      {
        label: "Teacher Substitution / Proxy",
        actionHint: "edit",
        routeId: "module_timetable",
        moduleSubTab: "proxy_teacher",
      },
      {
        label: "Teacher Workload Summary",
        actionHint: "view",
        routeId: "module_timetable",
        moduleSubTab: "teacher_workload",
      },
    ],
  },
  {
    id: "syllabus",
    label: "Syllabus",
    shortLabel: "Syllabus",
    group: "Academics",
    description: "Term-wise curriculum units, chapter progress & lesson plans.",
    routeId: "module_syllabus",
  },
  {
    id: "exam_management",
    label: "Exam Management",
    shortLabel: "Exam Management",
    group: "Academics",
    description: "Exam schedules, marks entry, grade sheets & result publication.",
    routeId: "module_exam_management",
    subLinks: [
      {
        label: "Exam Scheduler",
        actionHint: "view",
        routeId: "module_exam_management",
        moduleSubTab: "scheduler",
      },
      {
        label: "Question Papers",
        actionHint: "view",
        routeId: "module_exam_management",
        moduleSubTab: "papers",
      },
      {
        label: "Marks Entry",
        actionHint: "edit",
        routeId: "module_exam_management",
        moduleSubTab: "marks_entry",
      },
      {
        label: "Result Sheet & Report Cards",
        actionHint: "export",
        routeId: "module_exam_management",
        moduleSubTab: "result_sheet",
      },
      {
        label: "Class Tests",
        actionHint: "view",
        routeId: "module_exam_management",
        moduleSubTab: "class_tests",
      },
    ],
  },
  {
    id: "homework",
    label: "Homework",
    shortLabel: "Homework",
    group: "Academics",
    description: "Daily class homework publishing and submission verification.",
    routeId: "module_homework",
  },
  {
    id: "assignments",
    label: "Assignments",
    shortLabel: "Assignments",
    group: "Academics",
    description: "Subject projects, practical assignments & rubric grading.",
    routeId: "module_assignments",
  },
  {
    id: "diary",
    label: "Diary",
    shortLabel: "Diary",
    group: "Academics",
    description: "Digital student diary notes and teacher-parent daily remarks.",
    routeId: "module_diary",
  },
  {
    id: "certificates",
    label: "Certificates",
    shortLabel: "Certificates",
    group: "Finance & Admin",
    description: "Bonafide, Character, Transfer Certificate (TC) & Migration issuance.",
    routeId: "module_certificates",
    subLinks: [
      {
        label: "Issue Certificate / TC",
        actionHint: "create",
        routeId: "module_certificates",
        moduleSubTab: "generator",
      },
      {
        label: "Issued Certificates Register",
        actionHint: "view",
        routeId: "module_certificates",
        moduleSubTab: "issued_register",
      },
      {
        label: "5-Doc Checklist Matrix",
        actionHint: "view",
        routeId: "module_certificates",
        moduleSubTab: "documents_matrix",
      },
    ],
  },
  {
    id: "fee_management",
    label: "Fee Management",
    shortLabel: "Fee Management",
    group: "Finance & Admin",
    description: "Fee slabs, receipt collection, dues tracking & concession approvals.",
    routeId: "module_fee_management",
    subLinks: [
      {
        label: "Collect Fee",
        actionHint: "create",
        routeId: "module_fee_management",
        moduleSubTab: "collect_fee",
      },
      {
        label: "Fee Structure",
        actionHint: "view",
        routeId: "module_fee_management",
        moduleSubTab: "fee_structure",
      },
      {
        label: "Fee History",
        actionHint: "view",
        routeId: "module_fee_management",
        moduleSubTab: "fee_history",
      },
      {
        label: "Defaulters List",
        actionHint: "view",
        routeId: "module_fee_management",
        moduleSubTab: "defaulters",
      },
      {
        label: "Reference Fee Workspace",
        actionHint: "view",
        routeId: "module_fee_management",
        moduleSubTab: "reference_workspace",
      },
      {
        label: "Fee MIS Overview",
        actionHint: "view",
        routeId: "module_fee_management",
        moduleSubTab: "mis_fee_overview",
      },
      {
        label: "Financial Reports & Razorpay",
        actionHint: "export",
        routeId: "module_fee_management",
        moduleSubTab: "gateway_reports",
      },
    ],
  },
  {
    id: "payroll_accounts",
    label: "Payroll & Accounts",
    shortLabel: "Payroll & Accounts",
    group: "Finance & Admin",
    description: "Monthly staff salary sheets, vouchers & institutional ledger.",
    routeId: "module_payroll_accounts",
  },
  {
    id: "school_commerce",
    label: "School Commerce Suite",
    shortLabel: "School Commerce Suite",
    group: "Finance & Admin",
    description: "Uniform, books, stationery counter billing & stock reconciliation.",
    routeId: "module_school_commerce",
  },
  {
    id: "transport_management",
    label: "Transport & GPS Fleet",
    shortLabel: "Transport & GPS Fleet",
    group: "Operations",
    description:
      "Bus routes, stop allocations, driver rosters, vehicle logs & live GPS tracking.",
    routeId: "module_transport_management",
    subLinks: [
      {
        label: "Fleet & Buses",
        actionHint: "view",
        routeId: "module_transport_management",
        moduleSubTab: "fleet_buses",
      },
      {
        label: "Routes & Stops",
        actionHint: "view",
        routeId: "module_transport_management",
        moduleSubTab: "routes_stops",
      },
      {
        label: "Drivers",
        actionHint: "view",
        routeId: "module_transport_management",
        moduleSubTab: "drivers_vendors",
      },
      {
        label: "Vendor Manage",
        actionHint: "view",
        routeId: "module_transport_management",
        moduleSubTab: "vendor_manage",
      },
      {
        label: "Transport & GPS Fleet",
        actionHint: "view",
        routeId: "module_transport_management",
        moduleSubTab: "transport_fleet",
      },
      {
        label: "Live Bus GPS Tracking",
        actionHint: "view",
        routeId: "module_transport_management",
        moduleSubTab: "gps_tracking",
      },
    ],
  },
  {
    id: "bus_gps_tracking",
    label: "Bus GPS Tracking",
    shortLabel: "Bus GPS Tracking",
    group: "Operations",
    description: "Live route status, trip alerts & pickup/drop verification.",
    routeId: "module_bus_gps_tracking",
  },
  {
    id: "hostel_management",
    label: "Hostel Management",
    shortLabel: "Hostel Management",
    group: "Operations",
    description:
      "3-Hostel multi-level rooms, boarder assignments, mess roster & visitor logs.",
    routeId: "module_hostel_management",
  },
  {
    id: "library",
    label: "Library",
    shortLabel: "Library",
    group: "Operations",
    description: "Book catalog, barcode issue/return & overdue fine register.",
    routeId: "module_library",
  },
  {
    id: "house_allocation",
    label: "House Allocation",
    shortLabel: "House Allocation",
    group: "Operations",
    description: "Student house allotment, inter-house events & points tally.",
    routeId: "module_house_allocation",
    subLinks: [
      {
        label: "Houses & Points Tally",
        actionHint: "view",
        routeId: "module_house_allocation",
        moduleSubTab: "houses",
      },
      {
        label: "Visitor & Student Gate Pass",
        actionHint: "create",
        routeId: "module_house_allocation",
        moduleSubTab: "gatepass",
      },
    ],
  },
  {
    id: "inventory_assets",
    label: "Science Labs, Inventory & QC",
    shortLabel: "Science Labs & Inventory",
    group: "Operations",
    description:
      "Research projects, science labs, sample tracking, experiments, SI reagent stock, equipment calibration & QC.",
    routeId: "module_inventory_assets",
    subLinks: [
      {
        label: "1. Research Projects",
        actionHint: "view",
        routeId: "module_inventory_assets",
        moduleSubTab: "projects",
      },
      {
        label: "2. Labs & Sample Tracking",
        actionHint: "view",
        routeId: "module_inventory_assets",
        moduleSubTab: "labs_samples",
      },
      {
        label: "3. Experiments & Protocols",
        actionHint: "view",
        routeId: "module_inventory_assets",
        moduleSubTab: "experiments",
      },
      {
        label: "4. Reagents & SI Stock",
        actionHint: "view",
        routeId: "module_inventory_assets",
        moduleSubTab: "reagents_inventory",
      },
      {
        label: "5. Equipment & Calibration",
        actionHint: "view",
        routeId: "module_inventory_assets",
        moduleSubTab: "equipment_calibration",
      },
      {
        label: "6. Testing & Quality Control",
        actionHint: "view",
        routeId: "module_inventory_assets",
        moduleSubTab: "qc_testing",
      },
      {
        label: "7. SOPs, SDS & ERP Audit",
        actionHint: "view",
        routeId: "module_inventory_assets",
        moduleSubTab: "sops_audit",
      },
    ],
  },
  {
    id: "parent_communication",
    label: "Notices & Communication",
    shortLabel: "Notices & Messages",
    group: "Academics",
    description:
      "School circulars, SMS/WhatsApp alerts, calendar & event announcements.",
    routeId: "module_parent_communication",
    subLinks: [
      {
        label: "Notice Board & Circulars",
        actionHint: "view",
        routeId: "module_parent_communication",
        moduleSubTab: "notices",
      },
      {
        label: "Academic Calendar",
        actionHint: "view",
        routeId: "module_parent_communication",
        moduleSubTab: "calendar",
      },
      {
        label: "School Events",
        actionHint: "view",
        routeId: "module_parent_communication",
        moduleSubTab: "events",
      },
      {
        label: "Smart Notifications",
        actionHint: "create",
        routeId: "module_parent_communication",
        moduleSubTab: "smart_notifications",
      },
      {
        label: "Messages & Broadcast Groups",
        actionHint: "view",
        routeId: "module_parent_communication",
        moduleSubTab: "messages_groups",
      },
    ],
  },
  {
    id: "reports_analytics",
    label: "Reports & Analytics",
    shortLabel: "Reports",
    group: "Finance & Admin",
    description: "Optional subject student lists, class strength & exportable registers.",
    routeId: "student_reports",
    subLinks: [
      {
        label: "Subject & Optional Reports",
        actionHint: "view",
        routeId: "student_reports",
        moduleSubTab: "subject_optional",
      },
      {
        label: "Admission & Enquiry Reports",
        actionHint: "view",
        routeId: "student_reports",
        moduleSubTab: "admission_enquiry",
      },
      {
        label: "Fee & Defaulter Reports",
        actionHint: "export",
        routeId: "student_reports",
        moduleSubTab: "fee_defaulters",
      },
    ],
  },
].map(withPermissionKey);

export const ALL_DASHBOARD_MODULE_IDS = DASHBOARD_MODULES.map((module) => module.id);

export const createEmptyModulePermissions = () => ({
  view: false,
  create: false,
  edit: false,
  delete: false,
  export: false,
});

export const createFullModulePermissions = () => ({
  view: true,
  create: true,
  edit: true,
  delete: true,
  export: true,
});

export const createStandardModulePermissions = () => ({
  view: true,
  create: true,
  edit: true,
  delete: false,
  export: true,
});

export const createViewOnlyModulePermissions = () => ({
  view: true,
  create: false,
  edit: false,
  delete: false,
  export: false,
});

const createAllModulesPermissionMap = (factory) =>
  DASHBOARD_MODULES.reduce((map, module) => {
    map[module.id] = factory();
    return map;
  }, {});

const roleSpecs = {
  school_admin: "full",
  principal_vice_principal: {
    student_management: "full",
    admissions_registrations: "full",
    classes_sections: "full",
    subjects_groups: "full",
    teacher_management: "full",
    access_control: "view",
    attendance: "full",
    timetable: "full",
    syllabus: "full",
    exam_management: "full",
    homework: "standard",
    assignments: "standard",
    diary: "standard",
    certificates: "full",
    fee_management: "view",
    payroll_accounts: "view",
    school_commerce: "view",
    transport_management: "view",
    bus_gps_tracking: "view",
    hostel_management: "standard",
    library: "view",
    house_allocation: "standard",
    inventory_assets: "view",
    parent_communication: "full",
    reports_analytics: "full",
  },
  teacher: {
    student_management: { view: true, create: false, edit: true, delete: false, export: true },
    classes_sections: "view",
    subjects_groups: "view",
    attendance: "standard",
    timetable: "view",
    syllabus: "standard",
    exam_management: "standard",
    homework: "full",
    assignments: "full",
    diary: "full",
    certificates: { view: true, create: true, edit: false, delete: false, export: true },
    parent_communication: "standard",
    reports_analytics: { view: true, create: false, edit: false, delete: false, export: true },
  },
  subject_teacher: {
    student_management: "view",
    classes_sections: "view",
    attendance: { view: true, create: true, edit: true, delete: false, export: false },
    timetable: "view",
    syllabus: "standard",
    exam_management: { view: true, create: true, edit: true, delete: false, export: false },
    homework: "standard",
    assignments: "standard",
    diary: "standard",
    parent_communication: { view: true, create: true, edit: false, delete: false, export: false },
  },
  academic_coordinator: {
    student_management: "standard",
    admissions_registrations: "view",
    classes_sections: "full",
    subjects_groups: "full",
    teacher_management: { view: true, create: false, edit: true, delete: false, export: true },
    attendance: "standard",
    timetable: "full",
    syllabus: "full",
    exam_management: "full",
    homework: "standard",
    assignments: "standard",
    diary: "standard",
    certificates: "view",
    house_allocation: "standard",
    parent_communication: "standard",
    reports_analytics: "full",
  },
  sports_activity_coach: {
    student_management: "view",
    attendance: { view: true, create: true, edit: true, delete: false, export: false },
    timetable: "view",
    house_allocation: "standard",
    inventory_assets: "standard",
    diary: "standard",
    parent_communication: { view: true, create: true, edit: false, delete: false, export: false },
  },
  office_assistant: {
    student_management: "standard",
    admissions_registrations: "full",
    classes_sections: "view",
    certificates: "full",
    attendance: "view",
    house_allocation: "standard",
    parent_communication: "standard",
    reports_analytics: { view: true, create: false, edit: false, delete: false, export: true },
  },
  accountant: {
    student_management: "view",
    admissions_registrations: "view",
    fee_management: "full",
    payroll_accounts: "full",
    school_commerce: "full",
    reports_analytics: { view: true, create: false, edit: false, delete: false, export: true },
  },
  librarian: {
    student_management: "view",
    library: "full",
    inventory_assets: "standard",
    reports_analytics: { view: true, create: false, edit: false, delete: false, export: true },
  },
  admission_counselor: {
    student_management: { view: true, create: true, edit: false, delete: false, export: false },
    admissions_registrations: "full",
    fee_management: "view",
    parent_communication: "standard",
    reports_analytics: { view: true, create: false, edit: false, delete: false, export: true },
  },
  transport_manager: {
    student_management: "view",
    transport_management: "full",
    bus_gps_tracking: "full",
    parent_communication: { view: true, create: true, edit: false, delete: false, export: false },
  },
  hostel_warden: {
    student_management: "view",
    hostel_management: "full",
    attendance: { view: true, create: true, edit: true, delete: false, export: true },
    inventory_assets: "standard",
    parent_communication: "standard",
  },
  erp_admin: "full",
  hr_admin: {
    teacher_management: "standard",
    attendance: "full",
    payroll_accounts: "standard",
    reports_analytics: { view: true, create: false, edit: false, delete: false, export: true },
  },
  student_parent: {
    attendance: "view",
  },
  support_staff: {
    inventory_assets: "standard",
    timetable: "view",
    diary: "standard",
  },
};

const buildPermissionsFromSpec = (spec) => {
  const map = createAllModulesPermissionMap(createEmptyModulePermissions);
  if (spec === "full") {
    return createAllModulesPermissionMap(createFullModulePermissions);
  }
  Object.entries(spec || {}).forEach(([moduleId, rule]) => {
    if (!(moduleId in map) || !rule) return;
    if (rule === "full") map[moduleId] = createFullModulePermissions();
    else if (rule === "standard") map[moduleId] = createStandardModulePermissions();
    else if (rule === "view") map[moduleId] = createViewOnlyModulePermissions();
    else map[moduleId] = { ...createEmptyModulePermissions(), ...rule };
  });
  return map;
};

const schoolAdminRole = {
  id: "school_admin",
  title: "School Admin",
  category: "Admin",
  description:
    "Complete institutional control across academics, staff, finance, operations & role access policies.",
  suggestedDesignation: "School Administrator",
  isSystem: true,
  defaultPermissions: createAllModulesPermissionMap(createFullModulePermissions),
};

export const DASHBOARD_ROLES = [
  schoolAdminRole,
  ...STAFF_ROLE_PRESETS.map((preset) => ({
    ...preset,
    defaultPermissions: buildPermissionsFromSpec(roleSpecs[preset.id]),
    isSystem: true,
  })),
];

export const DASHBOARD_ROLE_MATRIX = DASHBOARD_ROLES.reduce((matrix, role) => {
  matrix[role.id] = DASHBOARD_MODULES.reduce((map, module) => {
    map[module.id] = { ...(role.defaultPermissions[module.id] || createEmptyModulePermissions()) };
    return map;
  }, {});
  return matrix;
}, {});

export const getDashboardRole = (roleId) =>
  DASHBOARD_ROLES.find((role) => role.id === roleId) || schoolAdminRole;

export const getPermissionsForDashboardRole = (roleId) =>
  DASHBOARD_ROLE_MATRIX[roleId] || DASHBOARD_ROLE_MATRIX.school_admin;

export const canAccessDashboardModule = (roleId, moduleId) => {
  const permissions = getPermissionsForDashboardRole(roleId)[moduleId];
  return Boolean(
    permissions &&
      (permissions.view ||
        permissions.create ||
        permissions.edit ||
        permissions.delete ||
        permissions.export),
  );
};

export const canPerformDashboardAction = (roleId, moduleId, action) =>
  Boolean(getPermissionsForDashboardRole(roleId)[moduleId]?.[action]);

export const getModuleActionSummaryLabel = (permissions) => {
  if (!permissions) return "No Access";
  const active = MODULE_ACTIONS.filter((action) => permissions[action.key]);
  if (active.length === 0) return "No Access";
  if (active.length === MODULE_ACTIONS.length) return "Full Access";
  if (active.length === 1 && active[0].key === "view") return "View Only";
  return active.map((action) => action.shortLabel).join(" · ");
};

const ATTENDANCE_ADMIN_ROLE_IDS = new Set([
  "school_admin",
  "principal_vice_principal",
  "erp_admin",
]);

const canViewTransportForRole = (roleId) =>
  canPerformDashboardAction(roleId, "transport_management", "view") ||
  canPerformDashboardAction(roleId, "bus_gps_tracking", "view");

const canViewHostelForRole = (roleId) =>
  canPerformDashboardAction(roleId, "hostel_management", "view");

export const canAccessAttendanceNavItem = (navId, roleId) => {
  const isAdmin = ATTENDANCE_ADMIN_ROLE_IDS.has(roleId);
  const canViewAttendance = canPerformDashboardAction(roleId, "attendance", "view");
  const canViewTransport = canViewTransportForRole(roleId);
  const canViewHostel = canViewHostelForRole(roleId);

  switch (navId) {
    case "attendance_dashboard":
      return isAdmin && canViewAttendance;
    case "attendance_my_portal":
      return roleId === "student_parent";
    case "attendance_student":
      if (roleId === "student_parent") return false;
      if (isAdmin) return canViewAttendance;
      if (["hr_admin", "office_assistant", "transport_manager", "hostel_warden"].includes(roleId)) {
        return false;
      }
      return canViewAttendance;
    case "attendance_staff":
      if (roleId === "student_parent") return false;
      if (isAdmin) return canViewAttendance;
      return ["hr_admin", "office_assistant"].includes(roleId) && canViewAttendance;
    case "attendance_transport":
      if (roleId === "student_parent") return false;
      if (isAdmin) return canViewTransport || canViewAttendance;
      if (roleId === "transport_manager") return canViewTransport;
      return (
        canViewTransport &&
        !["teacher", "subject_teacher", "hr_admin", "hostel_warden"].includes(roleId)
      );
    case "attendance_hostel":
    case "attendance_hostel_outing":
      if (roleId === "student_parent") return false;
      if (isAdmin) return canViewHostel || canViewAttendance;
      if (roleId === "hostel_warden") return canViewHostel;
      return (
        canViewHostel &&
        !["teacher", "subject_teacher", "hr_admin", "transport_manager"].includes(roleId)
      );
    default:
      return isAdmin && canViewAttendance;
  }
};

export const getDefaultAttendanceRouteForActor = (roleId) => {
  const candidates = [
    "attendance_dashboard",
    "attendance_my_portal",
    "attendance_student",
    "attendance_staff",
    "attendance_transport",
    "attendance_hostel",
  ];
  return (
    candidates.find((routeId) => canAccessAttendanceNavItem(routeId, roleId)) || "home"
  );
};

const STAFF_ROLE_TO_DASHBOARD_ROLE = {
  principal: "principal_vice_principal",
  vice_principal: "principal_vice_principal",
  teacher: "teacher",
  receptionist: "office_assistant",
  accountant: "accountant",
  librarian: "librarian",
  counselor: "admission_counselor",
  hostel_warden: "hostel_warden",
  administrator: "erp_admin",
  driver: "transport_manager",
};

// Standard school roles whose names do not literally match a reference role
// title. The school role's permissions still drive the dashboard; this only
// selects the matching navigation/attendance template.
const SCHOOL_ROLE_NAME_TO_DASHBOARD_ROLE = {
  student: "student_parent",
  parent: "student_parent",
  "student parent": "student_parent",
  "class teacher": "teacher",
  "office admin": "office_assistant",
  reception: "office_assistant",
  "security guard": "support_staff",
  driver: "transport_manager",
  "pti / sports coach": "sports_activity_coach",
  "sports coach": "sports_activity_coach",
};

const matchesRoleText = (text) => {
  const normalized = String(text || "").trim().toLowerCase();
  if (SCHOOL_ROLE_NAME_TO_DASHBOARD_ROLE[normalized]) {
    return SCHOOL_ROLE_NAME_TO_DASHBOARD_ROLE[normalized];
  }
  return (
    DASHBOARD_ROLES.find((role) =>
      [role.id.replaceAll("_", " "), role.title.toLowerCase()]
        .filter(Boolean)
        .some((candidate) => normalized.includes(candidate)),
    )?.id || null
  );
};

export const inferDashboardRoleForStaff = (member) => {
  if (!member) return "office_assistant";
  const byCustomRole = matchesRoleText(
    member.customRoleName || member.roleName || member.name,
  );
  if (byCustomRole) return byCustomRole;
  if (member.teacherId || member.category === "Teaching") return "teacher";

  const staffRole = String(member.staffRole || "").toLowerCase();
  if (STAFF_ROLE_TO_DASHBOARD_ROLE[staffRole]) {
    return STAFF_ROLE_TO_DASHBOARD_ROLE[staffRole];
  }
  return "office_assistant";
};

export const getDefaultDashboardRoleId = (user) => {
  if (!user) return "school_admin";
  const role = String(user.role || "");
  if (role === "super_admin") return "erp_admin";
  if (role === "school_admin") return "school_admin";
  if (role === "teacher_admin") {
    return (
      matchesRoleText(user.customRoleName) ||
      (user.customRoleId ? inferDashboardRoleForStaff(user) : null) ||
      "teacher"
    );
  }
  if (role === "staff_admin") {
    return inferDashboardRoleForStaff(user);
  }
  if (role === "student_admin") return "student_parent";
  return "school_admin";
};

/** Build reference-style user overrides from EduAitor's backend permission keys. */
export const buildDashboardOverridesFromPermissions = ({
  permissions,
  roleId,
  staffId,
}) => {
  const keys = new Set(
    (Array.isArray(permissions) ? permissions : [])
      .map((key) => String(key))
      .filter(Boolean),
  );
  if (!staffId || keys.size === 0) return {};

  const rolePermissions = getPermissionsForDashboardRole(roleId);
  const override = DASHBOARD_MODULES.reduce((map, module) => {
    map[module.id] = keys.has(module.permissionKey)
      ? { ...(rolePermissions[module.id] || createEmptyModulePermissions()) }
      : createEmptyModulePermissions();
    return map;
  }, {});

  return { [staffId]: override };
};

/**
 * School-defined roles carry their own backend module keys. A key present on
 * the role grants that dashboard module. Student and Parent school roles use
 * explicit read-only submodule grants, so their dashboard actions stay view
 * only instead of inheriting staff-level create/edit flags.
 */
export const buildDashboardOverridesForSchoolRole = ({
  permissions,
  actorKey,
  roleId,
}) => {
  if (!actorKey) return {};
  const keys = new Set(
    (Array.isArray(permissions) ? permissions : [])
      .map((key) => String(key))
      .filter(Boolean),
  );
  const readOnly = roleId === "student_parent";
  const override = DASHBOARD_MODULES.reduce((map, module) => {
    if (!keys.has(module.permissionKey)) {
      map[module.id] = createEmptyModulePermissions();
      return map;
    }
    map[module.id] = readOnly
      ? createViewOnlyModulePermissions()
      : createFullModulePermissions();
    return map;
  }, {});
  return { [actorKey]: override };
};

export const getEffectiveDashboardPermissions = (roleId, overrides = {}, staffId = null) => {
  const basePermissions = getPermissionsForDashboardRole(roleId);
  const staffOverride = staffId ? overrides?.[staffId] : null;
  return DASHBOARD_MODULES.reduce((map, module) => {
    map[module.id] = {
      ...(staffOverride?.[module.id] ||
        basePermissions[module.id] ||
        createEmptyModulePermissions()),
    };
    return map;
  }, {});
};

export const canAccessDashboardModuleForActor = (
  roleId,
  moduleId,
  overrides = {},
  staffId = null,
) => {
  if (!staffId || !overrides?.[staffId]?.[moduleId]) {
    return canAccessDashboardModule(roleId, moduleId);
  }
  const permissions = overrides[staffId][moduleId];
  return Boolean(
    permissions.view ||
      permissions.create ||
      permissions.edit ||
      permissions.delete ||
      permissions.export,
  );
};

export const canPerformDashboardActionForActor = (
  roleId,
  moduleId,
  action,
  overrides = {},
  staffId = null,
) => {
  if (!staffId || !overrides?.[staffId]?.[moduleId]) {
    return canPerformDashboardAction(roleId, moduleId, action);
  }
  return Boolean(overrides[staffId][moduleId][action]);
};
