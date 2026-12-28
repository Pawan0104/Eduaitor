import {
  Award,
  BadgeCheck,
  Bell,
  BookCopy,
  BookMarked,
  BookOpen,
  Building2,
  BusFront,
  Calendar,
  CalendarCheck,
  CalendarDays,
  ChartNoAxesCombined,
  ChartPie,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  ClipboardCheck,
  ClipboardList,
  ClipboardPenLine,
  Clock,
  CreditCard,
  DoorOpen,
  FileBarChart,
  FileText,
  Files,
  FileCheck2,
  GraduationCap,
  Headset,
  Home,
  House,
  Hotel,
  IdCard,
  LayoutDashboard,
  Library,
  Lock,
  LogOut,
  MapPin,
  Megaphone,
  MessageSquare,
  NotebookPen,
  Receipt,
  Route,
  School,
  Settings,
  ShieldCheck,
  Store,
  Truck,
  Upload,
  UserCheck,
  UserCog,
  UserRound,
  Users,
  UsersRound,
  Wallet,
} from "lucide-react";

import { useNavigate, useLocation } from "react-router-dom";
import { useState } from "react";
import { useAuth } from "../context/AuthContext";
import { useLanguage } from "../context/LanguageContext";
import { useDashboardRole } from "../context/DashboardRoleContext.jsx";
import axios from "axios";
import { toast } from "react-toastify";
import { clearSessionKeepPrefs as preservePrefsAndClear } from "../utils/clearSessionKeepPrefs";
import {
  canAccessRoute,
  filterMenuBySubmoduleAccess,
} from "../utils/submodulePermissions.js";
import { canPerformDashboardAction } from "../constants/referenceDashboard.js";

const API = import.meta.env.VITE_API_URL;

// ── LUCIDE ICONS FOR EVERY MENU ITEM ──────────────────────────────────────────
// Keyed by the existing menu label so parent rows and child rows both get an
// icon without changing any name, route, permission, or click handler.
const MENU_ICONS = {
  "Access Control": ShieldCheck,
  "Access Control (RBAC)": ShieldCheck,
  "Academic Sessions": CalendarDays,
  "Add School": School,
  "Add Student": UserRound,
  "Admission Form": ClipboardCheck,
  "Admission Reports": FileBarChart,
  "All Reports": ChartNoAxesCombined,
  "All Schools": Building2,
  "All Students": Users,
  "All Teachers": UsersRound,
  Assignment: ClipboardPenLine,
  "Assignment Result": ClipboardCheck,
  Assignments: ClipboardPenLine,
  Attendance: CalendarCheck,
  "Attendance Report": FileBarChart,
  "Attendant Manage": UserCog,
  Blogs: BookOpen,
  "Bulk Upload": Upload,
  "Bus Manage": BusFront,
  Calendar: CalendarDays,
  Certificates: BadgeCheck,
  "Certificates & TC": Award,
  "Class Test": ClipboardCheck,
  "Class Tests": ClipboardCheck,
  "Classes & Subjects": GraduationCap,
  "Combined Dashboard": LayoutDashboard,
  "Connect Accounts": Building2,
  "Create Assignment": ClipboardPenLine,
  Dashboard: LayoutDashboard,
  Defaulters: FileBarChart,
  Diary: NotebookPen,
  "Document Designs": FileText,
  Documents: Files,
  Events: Calendar,
  "Exam Management": GraduationCap,
  "Exam Marks": FileBarChart,
  "Exam Papers": FileText,
  "Exam Results": Award,
  Exams: GraduationCap,
  "Fee Collection": Wallet,
  "Fee Defaulters": FileBarChart,
  "Fee History": Receipt,
  "Fee Management": Wallet,
  "Fee Management (New)": Wallet,
  "Fee Management (Legacy)": Wallet,
  "Modified Fee Management": Wallet,
  "Fee MIS Overview": ChartNoAxesCombined,
  "Fee Payment": Receipt,
  "Fee Reports": FileBarChart,
  "Fee Report": FileBarChart,
  "Fee Structure": FileText,
  Fees: Wallet,
  "Financial Report": FileBarChart,
  "GPS Tracking": MapPin,
  "Gate Pass": IdCard,
  "Gate Pass Desk": IdCard,
  Group: UsersRound,
  Groups: UsersRound,
  "Help / Support": Headset,
  "Help Requests": Headset,
  Home: Home,
  "Home Dashboard": Home,
  "Hostel Attendance": Building2,
  "Hostel Management": Hotel,
  "Hostel Outing": DoorOpen,
  "Hostel Visit": Hotel,
  "House Allocation": House,
  "Lead Management": ClipboardList,
  "Leave Management": ClipboardCheck,
  "Leave Request": CalendarCheck,
  Library: Library,
  "Mark Attendance": ClipboardCheck,
  "Marketing AI": Megaphone,
  "Marketing Autopilot": Megaphone,
  "Marks Entry": ClipboardPenLine,
  Messages: MessageSquare,
  "My Assignments": ClipboardPenLine,
  "My Child": UserRound,
  "My Classes": GraduationCap,
  "My ID Card": IdCard,
  "My Leave": CalendarCheck,
  "Notices & Messages": MessageSquare,
  Notices: Bell,
  Notifications: Bell,
  "Pages taught": BookOpen,
  "Pay Fee": CreditCard,
  Registration: ClipboardCheck,
  "Registration & Enquiry": ClipboardList,
  "Report Card": Award,
  "Reports & Analytics": ChartNoAxesCombined,
  Reports: ChartPie,
  "Role & Staff Access": ShieldCheck,
  "Route Manage": Route,
  "Schedule Exams": CalendarCheck,
  "Science Labs & Inventory": Library,
  School: School,
  "School Commerce": Store,
  "School Commerce Suite": Store,
  "School Diary": NotebookPen,
  "School Settings": Settings,
  "School Settings & Audit": ShieldCheck,
  Settings: UserCog,
  "School Store": Store,
  "School Subscription Plan": BadgeCheck,
  "Smart Exam Scheduler": CalendarCheck,
  "Smart Notifications": Bell,
  Staff: Users,
  "Staff & Teachers": Users,
  "Staff Leave": CalendarCheck,
  "Staff Leave Admin": CalendarCheck,
  "Staff Leave Types": CalendarCheck,
  "Staff Management": UserCog,
  "Staff Roles": ShieldCheck,
  "Staff Attendance": UserCheck,
  "Stop Manage": MapPin,
  "Student Attendance": GraduationCap,
  "Student Documents": FileCheck2,
  "Student ID Card": IdCard,
  "Student Leave": CalendarCheck,
  "Student Work": ClipboardPenLine,
  Students: GraduationCap,
  "Students Directory": Users,
  Syllabus: BookOpen,
  "Syllabus & Lesson Plan": BookOpen,
  "Syllabus Books": BookCopy,
  "Syllabus Catalog": BookMarked,
  "Teacher Substitution": UserCheck,
  Teachers: UsersRound,
  Timetable: Clock,
  "Timetable & Substitution": Clock,
  Transport: Truck,
  "Transport & GPS": MapPin,
  "Transport & GPS Fleet": BusFront,
  "Transport Attendance": BusFront,
  "Transport Management": BusFront,
  "Vendor Manage": UserCog,
};

const getItemIcon = (item, size = 16) => {
  const Icon = MENU_ICONS[item?.name] || CircleHelp;
  return <Icon size={size} strokeWidth={1.8} aria-hidden="true" />;
};

// Menu targets may carry query state (for example the reference fee screens).
// Active styling should follow the route only, not its view parameters.
const routePathOnly = (path = "") => String(path).split("?")[0];

const searchParamsEqual = (currentSearch = "", targetPath = "") => {
  const current = new URLSearchParams(currentSearch);
  const target = new URLSearchParams(String(targetPath).split("?")[1] || "");
  for (const [key, value] of target.entries()) {
    if (current.get(key) !== value) return false;
  }
  return true;
};

// ── WORK-BASED NAVIGATION GROUPS ──────────────────────────────────────────────
// Group headings and order mirror http://localhost:3000/ exactly. Groups start
// expanded; menu submenus stay collapsed until opened.
const WORK_GROUPS = [
  { key: "core", label: "Core & Administration" },
  { key: "attendance", label: "ATTENDANCE" },
  { key: "dailyClassroom", label: "Daily Classroom" },
  { key: "exams", label: "Exams" },
  { key: "finance", label: "Finance & Office" },
  { key: "operations", label: "Campus Operations" },
  { key: "communication", label: "Comm, Reports & Settings" },
];

// Exact operational order of each reference section.
const REFERENCE_MENU_ORDER = {
  core: [
    "Home Dashboard",
    "Academic Sessions",
    "Students Directory",
    "Classes & Subjects",
    "Staff & Teachers",
    "Access Control (RBAC)",
  ],
  attendance: [
    "Combined Dashboard",
    "Student Attendance",
    "Staff Attendance",
    "Leave Requests",
    "Staff Leave",
    "Transport Attendance",
    "Hostel Attendance",
    "Hostel Outing",
  ],
  dailyClassroom: [
    "Timetable & Substitution",
    "Syllabus & Lesson Plan",
    "Student Work",
    "School Diary",
  ],
  exams: ["Exam Management", "Report Card"],
  finance: [
    "Fee Management",
    "Fee Management (New)",
    "School Commerce",
    "Certificates & TC",
    "Student Documents",
  ],
  operations: [
    "Transport & GPS Fleet",
    "Hostel Management",
    "Library",
    "House Allocation",
    "Gate Pass Desk",
    "Science Labs & Inventory",
  ],
  communication: [
    "Notices & Messages",
    "Reports & Analytics",
    "School Settings",
    "School Settings & Audit",
  ],
};

const ITEM_GROUP_KEYS = {
  // Core & Administration
  Home: "core",
  "Home Dashboard": "core",
  Dashboard: "core",
  "Academic Sessions": "core",
  Students: "core",
  "Students Directory": "core",
  "All Students": "core",
  "Add Student": "core",
  "Bulk Upload": "core",
  "Document Designs": "core",
  "Lead Management": "core",
  Registration: "core",
  "Registration & Enquiry": "core",
  "Admission Form": "core",
  "Classes & Subjects": "core",
  "Staff & Teachers": "core",
  Staff: "core",
  "Staff Management": "core",
  "Staff Roles": "core",
  "Staff Leave Types": "core",
  "Staff Leave": "attendance",
  "Leave Requests": "attendance",
  "Staff Leave Admin": "core",
  "Leave Management": "core",
  "Student Leave": "core",
  "My Leave": "core",
  "Access Control (RBAC)": "core",
  "Access Control": "core",
  "My Child": "core",
  "My ID Card": "core",
  "Student ID Card": "core",
  "Add School": "core",
  "School Subscription Plan": "core",

  // Attendance
  Attendance: "attendance",
  "Combined Dashboard": "attendance",
  "Student Attendance": "attendance",
  "Staff Attendance": "attendance",
  "Transport Attendance": "attendance",
  "Hostel Attendance": "attendance",
  "Hostel Outing": "attendance",
  "Mark Attendance": "attendance",
  "Attendance Report": "attendance",
  "Leave Request": "attendance",

  // Daily Classroom
  "Timetable & Substitution": "dailyClassroom",
  Timetable: "dailyClassroom",
  "Syllabus & Lesson Plan": "dailyClassroom",
  Syllabus: "dailyClassroom",
  "Syllabus Catalog": "dailyClassroom",
  "Syllabus Books": "dailyClassroom",
  "Student Work": "dailyClassroom",
  Assignment: "dailyClassroom",
  Assignments: "dailyClassroom",
  "Create Assignment": "dailyClassroom",
  "Assignment Result": "dailyClassroom",
  "My Assignments": "dailyClassroom",
  "Pages taught": "dailyClassroom",
  "School Diary": "dailyClassroom",
  Diary: "dailyClassroom",
  Group: "dailyClassroom",
  Groups: "dailyClassroom",

  // Exams
  "Exam Management": "exams",
  Exams: "exams",
  "Class Test": "exams",
  "Class Tests": "exams",
  "Exam Papers": "exams",
  "Marks Entry": "exams",
  "Exam Marks": "exams",
  "Exam Results": "exams",
  "Report Card": "exams",
  "Schedule Exams": "exams",
  "Smart Exam Scheduler": "exams",

  // Finance & Office
  "Fee Management": "finance",
  "Fee Management (New)": "finance",
  "Modified Fee Management": "finance",
  "Certificates & TC": "finance",
  "Student Documents": "finance",
  Fees: "finance",
  "Pay Fee": "finance",
  "Fee Collection": "finance",
  "Fee History": "finance",
  "Fee Report": "finance",
  "Fee Defaulters": "finance",
  "Financial Report": "finance",
  Defaulters: "finance",
  "School Commerce": "finance",
  "School Commerce Suite": "finance",
  "School Store": "finance",
  Certificates: "finance",
  Documents: "finance",
  "Fee Structure": "finance",

  // Campus Operations
  "Transport & GPS Fleet": "operations",
  "Transport Management": "operations",
  Transport: "operations",
  "Transport & GPS": "operations",
  "Route Manage": "operations",
  "Bus Manage": "operations",
  "Stop Manage": "operations",
  "Attendant Manage": "operations",
  "Vendor Manage": "operations",
  "GPS Tracking": "operations",
  "Hostel Management": "operations",
  "Hostel Visit": "operations",
  Library: "operations",
  "House Allocation": "operations",
  "Gate Pass Desk": "operations",
  "Gate Pass": "operations",
  "Science Labs & Inventory": "operations",

  // Comm, Reports & Settings
  "Notices & Messages": "communication",
  Notices: "communication",
  Notifications: "communication",
  "Smart Notifications": "communication",
  Events: "communication",
  Calendar: "communication",
  Messages: "communication",
  Blogs: "communication",
  "Marketing AI": "communication",
  "Marketing Autopilot": "communication",
  "Connect Accounts": "communication",
  "Help Requests": "communication",
  "Help / Support": "communication",
  "Reports & Analytics": "communication",
  Reports: "communication",
  "All Reports": "communication",
  "Admission Reports": "communication",
  "School Settings": "communication",
  "School Settings & Audit": "communication",
  Settings: "communication",
  School: "communication",
};

const groupKeyForItem = (item) =>
  item?.group || ITEM_GROUP_KEYS[item?.name] || "core";

// Reference menu row tokens (localhost:3000).
const ITEM_ROW =
  "flex w-full items-center justify-between gap-2 rounded-lg px-3 py-1.5 text-xs transition-colors";
const ITEM_IDLE =
  "font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900";
const ITEM_ACTIVE = "bg-indigo-50 font-bold text-[#4834b8]";
const ITEM_LOCKED = "cursor-not-allowed font-medium text-slate-400 opacity-60";
const GROUP_HEADING =
  "flex w-full cursor-pointer items-center justify-between px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 hover:text-slate-600";

// ── NAV ICON — Lucide icon inherits the row's colour ──
const IconBadge = ({ icon, variant = "default" }) => (
  <span
    className={`flex h-4 w-4 shrink-0 items-center justify-center transition-colors ${
      variant === "active"
        ? "text-[#4834b8]"
        : variant === "locked"
          ? "text-slate-400 opacity-50"
          : "text-slate-400"
    }`}
  >
    {icon}
  </span>
);

// ── UPGRADE POPUP — shown when clicking a disabled module ──
const UpgradePopup = ({ moduleName, onClose }) => {
  const { t, tn } = useLanguage();
  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-999 p-4 overflow-y-auto">
      <div className="card w-full max-w-sm p-6 text-center">
        <div className="w-12 h-12 bg-orange-100 rounded-full flex items-center justify-center mx-auto mb-4">
          <Lock className="text-orange-500" size={20} />
        </div>
        <h3 className="text-base font-semibold mb-1 text-[rgb(var(--text))]">
          {t("upgrade.title")}
        </h3>
        <p className="text-sm mb-5 text-[rgb(var(--text-muted))]">
          <span className="font-medium text-[rgb(var(--text))]">
            {tn(moduleName)}
          </span>{" "}
          {t("upgrade.message")}
        </p>
        <button
          onClick={onClose}
          className="w-full py-2 bg-[rgb(var(--primary))] text-white rounded-lg
            text-sm font-medium transition hover:opacity-90"
        >
          {t("upgrade.ok")}
        </button>
      </div>
    </div>
  );
};

const Sidebar = ({ closeSidebar, unreadMessages = 0 }) => {
  const { user, setUser } = useAuth();
  const { activeSchoolRole, activeRole } = useDashboardRole();
  const { t, tn } = useLanguage();
  const navigate = useNavigate();
  const location = useLocation();
  const [upgradePopup, setUpgradePopup] = useState(null); // stores { moduleName }
  const [collapsedGroups, setCollapsedGroups] = useState({});
  // Main menu items are shown first; submenus stay collapsed until opened.
  const [expandedSubmenus, setExpandedSubmenus] = useState({});

  const toggleGroup = (key) =>
    setCollapsedGroups((state) => ({ ...state, [key]: !state[key] }));

  const toggleSubmenu = (key) =>
    setExpandedSubmenus((state) => ({ ...state, [key]: !state[key] }));

  const role = user?.role;

  // Path of this role's Messages page — used to show the unread badge
  const messagesPath =
    role === "teacher_admin"
      ? "/teacher/messages"
      : role === "school_admin"
        ? "/school/messages"
        : role === "staff_admin"
          ? "/staff/messages"
          : role === "student_admin"
            ? user?.loginAs === "parent"
              ? "/parent/messages"
              : "/student/messages"
            : null;

  // Reference footer shortcut for role and staff access.
  const accessControlPath =
    role === "school_admin"
      ? "/school/access-control"
      : role === "staff_admin"
        ? "/staff/staff-roles"
        : role === "super_admin"
          ? "/access-control"
          : null;

  const subscribedModules = user?.subscribed_modules || [];
  const needsModuleCheck = role !== "super_admin";

  // The top-bar role switcher previews dashboard data only. It must not remove
  // Finance & Office navigation once the school role arrives asynchronously.
  const privilegedLogin = role === "super_admin" || role === "school_admin";
  const FINANCE_MODULE_KEYS = ["fees", "commerce", "certificates", "documents"];

  const loginAllowsModule = (moduleKey) => {
    if (!moduleKey) return true;
    if (privilegedLogin) return true;
    return (
      (user?.permissions || []).includes(moduleKey) ||
      subscribedModules.includes(moduleKey)
    );
  };

  const isFinanceMenuTarget = (item) =>
    item?.group === "finance" || FINANCE_MODULE_KEYS.includes(item?.module);

  const activeRolePermissions = activeSchoolRole?.permissions || null;
  const previewRoleUser = activeRolePermissions
    ? {
        // A preview must not inherit the signed-in account's privileged role;
        // otherwise school-admin bypass would expose every submodule route.
        role: "school_role_preview",
        permissions: activeRolePermissions,
        submodulePermissions: activeSchoolRole?.submodulePermissions || [],
      }
    : null;

  // Some reference menu rows are grouped under "core" but still point at a
  // real module (for example Registration & Enquiry -> leads). When previewing
  // a school role, resolve those keys too so the sidebar matches the dashboard.
  const schoolRolePermissionForMenuItem = (item) => {
    if (!activeRolePermissions || !item) return null;
    if (item.module) return item.module;

    const byTestId = {
      "sidebar-nav-registrations": "leads",
      "sidebar-nav-admission_form": "students",
      "sidebar-nav-subject_master": "classes",
      "sidebar-nav-staff_panel": "staff",
      "sidebar-nav-access_control": "access_control",
      "sidebar-nav-module_gate_pass": "gatepass",
      "sidebar-nav-module_inventory_assets": "inventory_assets",
      "sidebar-nav-module_parent_communication": "notices",
      "sidebar-nav-student_reports": [
        "reports_analytics",
        "leads",
        "fees",
        "attendance",
      ],
      "sidebar-nav-module_system_settings": "access_control",
    }[item.testId];
    if (byTestId) return byTestId;

    return {
      "Lead Management": "leads",
      "Registration & Enquiry": "leads",
      "Admission Form": "students",
      "Admission Reports": "leads",
      "Classes & Subjects": "classes",
      "Staff & Teachers": "staff",
      "Access Control (RBAC)": "access_control",
      "Leave Management": ["leaveRequest", "staffLeave"],
      "Student Leave": "leaveRequest",
      "Staff Leave": ["staffLeave", "leaveRequest"],
      "Document Designs": "certificates",
      "Gate Pass Desk": "gatepass",
      "Science Labs & Inventory": "inventory_assets",
      "Notices & Messages": "notices",
      "Reports & Analytics": "reports_analytics",
      "Fee Report": "fees",
      "Fee Defaulters": "fees",
      "Attendance Report": "attendance",
      "School Settings & Audit": "access_control",
    }[item.name] || null;
  };

  const activeRoleAllowsMenuItem = (item) => {
    if (!activeRolePermissions) return true;
    // Finance & Office links follow the signed-in account. A previewed school
    // role must not hide them a few seconds after page load.
    if (isFinanceMenuTarget(item) && loginAllowsModule(item?.module)) {
      return true;
    }
    if (previewRoleUser && item?.path && !canAccessRoute(previewRoleUser, item.path)) {
      return false;
    }
    const permissionKey = schoolRolePermissionForMenuItem(item);
    if (!permissionKey) {
      if (item?.children?.length) {
        return item.children.some((child) => activeRoleAllowsMenuItem(child));
      }
      return true;
    }
    const keys = Array.isArray(permissionKey) ? permissionKey : [permissionKey];
    return keys.some((key) => activeRolePermissions.includes(key));
  };

  const hasModule = (moduleKey) => {
    if (!needsModuleCheck) return true;
    if (!moduleKey) return true;
    if (FINANCE_MODULE_KEYS.includes(moduleKey) && loginAllowsModule(moduleKey)) {
      return true;
    }
    if (activeRolePermissions) return activeRolePermissions.includes(moduleKey);
    return subscribedModules.includes(moduleKey);
  };

  // Parent/student portal: don't show locked modules at all.
  const hideLockedForPortal = role === "student_admin";

  const hasLeaveRequest =
    !needsModuleCheck ||
    (activeRolePermissions
      ? activeRolePermissions.includes("leaveRequest")
      : subscribedModules.length === 0 ||
        subscribedModules.includes("leaveRequest"));

  const hasStaffLeave =
    !needsModuleCheck ||
    (activeRolePermissions
      ? activeRolePermissions.includes("staffLeave") ||
        activeRolePermissions.includes("leaveRequest")
      : subscribedModules.length === 0 ||
        subscribedModules.includes("staffLeave") ||
        subscribedModules.includes("leaveRequest"));

  const logout = async () => {
    try {
      await axios.post(`${API}/auth/logout`, {}, { withCredentials: true });
      toast.info(t("topbar.logoutSuccess"));
    } catch (err) {
      console.error("Backend logout failed:", err);
      toast.error(t("topbar.logoutFailed"));
    }
    setUser(null);
    preservePrefsAndClear();
    navigate("/login", { replace: true });
  };

  /* ── SUPER ADMIN MENU ── */
  const superAdminMenu = [
    { name: "Dashboard", path: "/dashboard" },
    {
      name: "Access Control",
      path: "/access-control",
    },
    {
      name: "School",
      children: [
        { name: "All Schools", path: "/schools" },
        { name: "Add School", path: "/add-school" },
        { name: "School Subscription Plan", path: "/subscription-plan" },
      ],
    },
    {
      name: "Syllabus Catalog",
      path: "/syllabus-catalog",
    },
    {
      name: "Help Requests",
      path: "/messages",
    },
    {
      name: "Marketing AI",
      module: "marketing",
      children: [
        { name: "Marketing Autopilot", path: "/marketing" },
        { name: "Connect Accounts", path: "/marketing/accounts" },
      ],
    },
    { name: "Settings", path: "/settings", group: "communication" },
  ];

  /* ── SCHOOL ADMIN MENU — grouped like the reference ERP ── */
  const schoolAdminMenu = [
    // Core & Administration
    {
      name: "Home Dashboard",
      path: "/school/menu",
      group: "core",
      testId: "sidebar-nav-home",
    },
    {
      name: "Academic Sessions",
      path: "/school/academic-sessions",
      group: "core",
      testId: "sidebar-nav-module_sessions",
    },
    {
      name: "Students Directory",
      path: "/school/students",
      module: "students",
      group: "core",
      testId: "sidebar-nav-manage_student",
      children: [
        { name: "All Students", path: "/school/students" },
        {
          name: "Admission Form",
          path: "/school/student-manage",
          testId: "sidebar-nav-admission_form",
        },
        { name: "Bulk Upload", path: "/school/students/bulk-upload" },
        {
          name: "Document Designs",
          path: "/school/certificates/settings",
        },
        {
          name: "Lead Management",
          path: "/school/leads",
        },
        {
          name: "Registration & Enquiry",
          path: "/school/registrations",
          testId: "sidebar-nav-registrations",
        },
      ],
    },
    {
      name: "Classes & Subjects",
      path: "/school/classes-subjects",
      group: "core",
      testId: "sidebar-nav-subject_master",
    },
    {
      name: "Staff & Teachers",
      path: "/school/staff-and-teachers",
      group: "core",
      testId: "sidebar-nav-staff_panel",
    },
    {
      name: "Access Control (RBAC)",
      path: "/school/access-control",
      group: "core",
      testId: "sidebar-nav-access_control",
    },

    // ATTENDANCE
    {
      name: "Combined Dashboard",
      path: "/school/attendance/dashboard",
      module: "attendance",
      group: "attendance",
      testId: "sidebar-nav-attendance_dashboard",
    },
    {
      name: "Student Attendance",
      path: "/school/attendance/student",
      module: "attendance",
      group: "attendance",
      testId: "sidebar-nav-attendance_student",
    },
    {
      name: "Staff Attendance",
      path: "/school/staff-attendance",
      module: "attendance",
      group: "attendance",
      testId: "sidebar-nav-attendance_staff",
    },
    ...(hasStaffLeave
      ? [
          {
            name: "Leave Requests",
            path: "/school/leave-request",
            module: "leaveRequest",
            group: "attendance",
            testId: "sidebar-nav-attendance_leave_requests",
          },
          {
            name: "Staff Leave",
            path: "/school/staff-leave",
            module: "leaveRequest",
            group: "attendance",
            testId: "sidebar-nav-attendance_staff_leave",
          },
        ]
      : []),
    {
      name: "Transport Attendance",
      path: "/school/transport-attendance",
      module: "attendance",
      group: "attendance",
      testId: "sidebar-nav-attendance_transport",
    },
    {
      name: "Hostel Attendance",
      path: "/school/hostel-attendance",
      module: "attendance",
      group: "attendance",
      testId: "sidebar-nav-attendance_hostel",
    },
    {
      name: "Hostel Outing",
      path: "/school/hostel-outing",
      module: "attendance",
      group: "attendance",
      testId: "sidebar-nav-attendance_hostel_outing",
    },

    // Daily Classroom
    {
      name: "Timetable & Substitution",
      path: "/school/timetable",
      module: "timetable",
      group: "dailyClassroom",
      testId: "sidebar-nav-module_timetable",
    },
    {
      name: "Syllabus & Lesson Plan",
      path: "/school/syllabus",
      module: "syllabus",
      group: "dailyClassroom",
      testId: "sidebar-nav-module_syllabus",
    },
    {
      name: "Student Work",
      path: "/school/class-test",
      module: "exams",
      group: "dailyClassroom",
      testId: "sidebar-nav-module_homework",
    },
    {
      name: "School Diary",
      path: "/school/diary",
      module: "diary",
      group: "dailyClassroom",
      testId: "sidebar-nav-module_diary",
    },
    {
      name: "Group",
      path: "/school/group",
      module: "groups",
      group: "dailyClassroom",
    },
    {
      name: "Teachers",
      module: "teachers",
      group: "dailyClassroom",
      children: [
        { name: "All Teachers", path: "/school/teachers" },
        { name: "Teacher Substitution", path: "/school/proxy-teacher" },
      ],
    },

    // Exams
    {
      name: "Exam Management",
      path: "/school/exam-scheduler",
      module: "exams",
      group: "exams",
      testId: "sidebar-nav-module_exam_management",
      children: [
        { name: "Smart Exam Scheduler", path: "/school/exam-scheduler" },
        { name: "Class Tests", path: "/school/class-test" },
        { name: "Exam Papers", path: "/school/exam-papers" },
        { name: "Marks Entry", path: "/school/exam-marks-entry" },
        { name: "Exam Marks", path: "/school/exam-marks" },
      ],
    },
    {
      name: "Report Card",
      path: "/school/report-card",
      module: "exams",
      group: "exams",
    },

    // Finance & Office
    {
      name: "Fee Management",
      path: "/school/modified-fee-management?tab=overview",
      module: "fees",
      group: "finance",
      testId: "sidebar-nav-module_fee_management",
    },
    {
      name: "Fee Management (Legacy)",
      path: "/school/fee-management-new?tab=overview",
      module: "fees",
      group: "finance",
    },
    {
      name: "School Commerce",
      path: "/school/commerce-suite",
      module: "commerce",
      group: "finance",
      testId: "sidebar-nav-module_school_commerce",
    },
    {
      name: "Certificates & TC",
      path: "/school/certificates",
      module: "certificates",
      group: "finance",
      testId: "sidebar-nav-module_certificates",
    },
    {
      name: "Student Documents",
      path: "/school/documents",
      module: "documents",
      group: "finance",
      testId: "sidebar-nav-module_documents",
    },

    // Campus Operations
    {
      name: "Transport & GPS Fleet",
      path: "/school/transport",
      module: "transport",
      group: "operations",
      testId: "sidebar-nav-module_transport_management",
      children: [
        { name: "Transport", path: "/school/transport" },
        { name: "Route Manage", path: "/school/transport-route" },
        { name: "Bus Manage", path: "/school/transport-bus" },
        { name: "Stop Manage", path: "/school/transport-stop" },
        { name: "Attendant Manage", path: "/school/transport-attendant" },
        { name: "Vendor Manage", path: "/school/transport-vendor" },
        {
          name: "GPS Tracking",
          path: "/school/transport-gps",
          module: "gpsTracking",
        },
      ],
    },
    {
      name: "Hostel Management",
      path: "/school/hostel",
      module: "hostel",
      group: "operations",
      testId: "sidebar-nav-module_hostel_management",
    },
    {
      name: "Library",
      path: "/school/library",
      module: "library",
      group: "operations",
      testId: "sidebar-nav-module_library",
    },
    {
      name: "House Allocation",
      path: "/school/house",
      module: "house",
      group: "operations",
      testId: "sidebar-nav-module_house_allocation",
    },
    {
      name: "Gate Pass Desk",
      path: "/school/gatepass",
      group: "operations",
      testId: "sidebar-nav-module_gate_pass",
    },
    {
      name: "Bulk Upload",
      path: "/school/bulk-upload",
      group: "operations",
      testId: "sidebar-nav-bulk-upload",
    },
    
    // Comm, Reports & Settings
    {
      name: "Notices & Messages",
      path: "/school/notice",
      group: "communication",
      testId: "sidebar-nav-module_parent_communication",
      children: [
        { name: "Notices", path: "/school/notice" },
        { name: "Events", path: "/school/event" },
        { name: "Calendar", path: "/school/calendar" },
        { name: "Notifications", path: "/school/notification" },
        { name: "Smart Notifications", path: "/school/smart-notifications" },
        { name: "Messages", path: "/school/messages" },
        { name: "Blogs", path: "/school/blogs", module: "blogs" },
        {
          name: "Marketing AI",
          path: "/school/marketing",
          module: "marketing",
        },
        { name: "Help / Support", path: "/school/help" },
      ],
    },
    {
      name: "Reports & Analytics",
      path: "/school/reports",
      group: "communication",
      testId: "sidebar-nav-student_reports",
      children: [
        { name: "All Reports", path: "/school/reports" },
        { name: "Admission Reports", path: "/school/admission-reports" },
        { name: "Fee Report", path: "/school/financial-report" },
        { name: "Fee Defaulters", path: "/school/defaulters" },
        { name: "Attendance Report", path: "/school/attendance" },
      ],
    },
    {
      name: "School Settings",
      path: "/school/settings",
      group: "communication",
      testId: "sidebar-nav-school_settings",
    },
    {
      name: "School Settings & Audit",
      path: "/school/staff-roles",
      group: "communication",
      testId: "sidebar-nav-module_system_settings",
    },
    { name: "Settings", path: "/settings", group: "communication" },
  ];

  /* ── TEACHER ADMIN MENU ── */
  const teacherAdminMenu = [
    {
      name: "Dashboard",
      path: "/teacher/dashboard",
    },
    { name: "Notifications", path: "/teacher/notification" },
    {
      name: "Students",
      path: "/teacher/students",
      module: "students",
    },
    {
      name: "Attendance",
      module: "attendance",
      children: [
        { name: "Mark Attendance", path: "/teacher/attendance/mark" },
        { name: "My Attendance", path: "/teacher/attendance/my" },
        { name: "Attendance Report", path: "/teacher/attendance/report" },
        { name: "Student Leave", path: "/teacher/leave-request" },
        ...(hasStaffLeave
          ? [{ name: "My Leave", path: "/teacher/my-leave" }]
          : []),
      ],
    },
    {
      name: "My Classes",
      path: "/teacher/class",
      module: "classes",
    },
    {
      name: "Syllabus",
      path: "/teacher/syllabus",
      module: "syllabus",
    },
    {
      name: "Assignment",
      module: "assignments",
      children: [
        { name: "Create Assignment", path: "/teacher/assignment" },
        { name: "Assignment Result", path: "/teacher/assignment/result" },
      ],
    },
    {
      name: "Exams",
      module: "exams",
      children: [
        { name: "Class Test", path: "/teacher/class-test" },
        { name: "Exam Papers", path: "/teacher/exam-papers" },
        { name: "Marks Entry", path: "/teacher/exam" },
        { name: "Report Card", path: "/teacher/report-card" },
      ],
    },
    {
      name: "Timetable",
      path: "/teacher/timetable",
      module: "timetable",
    },
    {
      name: "Diary",
      path: "/teacher/diary",
      module: "diary",
    },
    {
      name: "Pages taught",
      path: "/teacher/page-progress",
      module: "assignments",
    },
    {
      name: "Group",
      path: "/teacher/group",
      module: "groups",
    },
    {
      name: "Notices",
      path: "/teacher/notice",
      module: "notices",
    },
    {
      name: "Events",
      path: "/teacher/event",
      module: "events",
    },
    { name: "Calendar", path: "/teacher/calendar" },
    {
      name: "Blogs",
      path: "/teacher/blogs",
      module: "blogs",
    },
    {
      name: "Marketing AI",
      path: "/teacher/marketing",
      module: "marketing",
    },
    {
      name: "Gate Pass",
      path: "/teacher/gatepass",
      module: "gatepass",
    },
    {
      name: "Messages",
      path: "/teacher/messages",
      module: "message",
    },
    {
      name: "Help / Support",
      path: "/teacher/help",
    },
    { name: "Settings", path: "/settings", group: "communication" },
  ];

  /* ── PARENT MENU ── */
  const parentMenu = [
    { name: "Dashboard", path: "/parent/dashboard" },
    { name: "Notifications", path: "/parent/notification" },
    {
      name: "My Child",
      path: "/parent/student",
      module: "students",
    },
    {
      name: "Diary",
      path: "/parent/diary",
      module: "diary",
    },
    {
      name: "Pay Fee",
      path: "/parent/fees",
    },
    {
      name: "School Store",
      path: "/parent/store",
      module: "commerce",
    },
    {
      name: "Transport & GPS",
      path: "/parent/transport",
      module: "transport",
    },
    {
      name: "Exam Results",
      path: "/parent/exam-result",
      module: "exams",
    },
    {
      name: "Report Card",
      path: "/parent/report-card",
      module: "exams",
    },
    {
      name: "Student ID Card",
      path: "/parent/id-card",
    },
    { name: "Notices", path: "/parent/notice" },
    { name: "Events", path: "/parent/event" },
    { name: "Calendar", path: "/parent/calendar" },
    {
      name: "Blogs",
      path: "/parent/blogs",
      module: "blogs",
    },
    {
      name: "Gate Pass",
      path: "/parent/gatepass",
      module: "gatepass",
    },
    {
      name: "Hostel Visit",
      path: "/parent/hostel-visit",
      module: "hostel",
    },
    {
      name: "Groups",
      path: "/parent/group",
      module: "groups",
    },
    {
      name: "House",
      path: "/parent/house",
      module: "house",
    },
    {
      name: "Certificates",
      path: "/parent/certificates",
      module: "certificates",
    },
    {
      name: "Attendance",
      module: "attendance",
      children: [
        { name: "Attendance", path: "/parent/attendance" },
        ...(hasLeaveRequest
          ? [{ name: "Leave Request", path: "/parent/leave-request" }]
          : []),
      ],
    },
    {
      name: "Assignments",
      module: "assignments",
      children: [
        { name: "My Assignments", path: "/parent/assignment" },
        { name: "Assignment Result", path: "/parent/assignment/result" },
      ],
    },
    {
      name: "Syllabus Books",
      path: "/parent/syllabus-books",
    },
    {
      name: "Messages",
      path: "/parent/messages",
    },
    {
      name: "Help / Support",
      path: "/parent/help",
    },
    { name: "Settings", path: "/settings", group: "communication" },
  ];

  /* ── STUDENT MENU ── */
  const studentMenu = [
    {
      name: "Dashboard",
      path: "/student/dashboard",
    },
    { name: "Notifications", path: "/student/notification" },
    {
      name: "Attendance",
      path: "/student/attendance",
      module: "attendance",
    },
    {
      name: "Timetable",
      path: "/student/timetable",
      module: "timetable",
    },
    {
      name: "Assignment",
      module: "assignments",
      children: [
        { name: "My Assignments", path: "/student/assignment" },
        { name: "Assignment Result", path: "/student/assignment/result" },
      ],
    },
    {
      name: "Exam Results",
      path: "/student/exam-result",
      module: "exams",
    },
    {
      name: "Report Card",
      path: "/student/report-card",
      module: "exams",
    },
    {
      name: "My ID Card",
      path: "/student/id-card",
    },
    {
      name: "Diary",
      path: "/student/diary",
      module: "diary",
    },
    {
      name: "Syllabus Books",
      path: "/student/syllabus-books",
    },
    {
      name: "Library",
      path: "/student/library",
      module: "library",
    },
    {
      name: "Group",
      path: "/student/group",
      module: "groups",
    },
    {
      name: "House",
      path: "/student/house",
      module: "house",
    },
    {
      name: "Certificates",
      path: "/student/certificates",
      module: "certificates",
    },
    { name: "Notices", path: "/student/notice" },
    { name: "Events", path: "/student/event" },
    { name: "Calendar", path: "/student/calendar" },
    {
      name: "Blogs",
      path: "/student/blogs",
      module: "blogs",
    },
    {
      name: "Messages",
      path: "/student/messages",
    },
    {
      name: "Help / Support",
      path: "/student/help",
    },
    { name: "Settings", path: "/settings", group: "communication" },
  ];

  const staffAdminMenu = [
    { name: "Dashboard", path: "/staff/dashboard" },
    { name: "My ID Card", path: "/staff/id-card" },
    { name: "Notifications", path: "/staff/notification" },
    {
      name: "Students",
      path: "/staff/students",
      module: "students",
    },
    {
      name: "Attendance",
      module: "attendance",
      children: [
        { name: "Attendance", path: "/staff/attendance" },
        { name: "Student Leave", path: "/staff/leave-request" },
        ...(hasStaffLeave
          ? [
              { name: "My Leave", path: "/staff/my-leave" },
              { name: "Staff Leave Admin", path: "/staff/staff-leave" },
            ]
          : []),
      ],
    },
    {
      name: "Fees",
      module: "fees",
      children: [
        { name: "Fee Management", path: "/staff/fee-management-new?tab=overview" },
        { name: "Modified Fee Management", path: "/staff/modified-fee-management?tab=overview" },
        { name: "Collect Fee", path: "/staff/fee-management-new?tab=collection&screen=collect" },
        { name: "Fee History", path: "/staff/fee-management-new?tab=collection&screen=payments" },
        { name: "Financial Reports", path: "/staff/fee-management-new?tab=reports" },
      ],
    },
    {
      name: "Library",
      path: "/staff/library",
      module: "library",
    },
    {
      name: "House Allocation",
      path: "/staff/house",
      module: "house",
    },
    {
      name: "Transport",
      module: "transport",
      children: [
        { name: "Transport", path: "/staff/transport" },
        { name: "Route Manage", path: "/staff/transport-route" },
        { name: "Bus Manage", path: "/staff/transport-bus" },
        { name: "Stop Manage", path: "/staff/transport-stop" },
        { name: "Attendant Manage", path: "/staff/transport-attendant" },
        { name: "Vendor Manage", path: "/staff/transport-vendor" },
      ],
    },
    {
      name: "Timetable",
      path: "/staff/timetable",
      module: "timetable",
    },
    {
      name: "Syllabus",
      path: "/staff/syllabus",
      module: "syllabus",
    },
    {
      name: "Diary",
      path: "/staff/diary",
      module: "diary",
    },
    {
      name: "Exams",
      module: "exams",
      children: [
        { name: "Schedule Exams", path: "/staff/exams" },
        { name: "Marks Entry", path: "/staff/exam-marks" },
      ],
    },
    {
      name: "Assignments",
      path: "/staff/assignments",
      module: "assignments",
    },
    {
      name: "Lead Management",
      path: "/staff/leads",
      module: "leads",
    },
    {
      name: "Registration",
      path: "/staff/registrations",
      module: "leads",
    },
    {
      name: "Reports",
      children: [
        { name: "All Reports", path: "/staff/reports" },
        { name: "Admission Reports", path: "/staff/admission-reports" },
        { name: "Fee Report", path: "/staff/financial-report" },
        { name: "Fee Defaulters", path: "/staff/defaulters" },
        { name: "Attendance Report", path: "/staff/attendance" },
      ],
    },
    {
      name: "Hostel Management",
      path: "/staff/hostel",
      module: "hostel",
    },
    {
      name: "Gate Pass",
      path: "/staff/gatepass",
      module: "gatepass",
    },
    {
      name: "Groups",
      path: "/staff/group",
      module: "groups",
    },
    {
      name: "Staff",
      path: "/staff/staff",
      module: "staff",
      children: [
        { name: "Staff Management", path: "/staff/staff" },
        { name: "Staff Roles", path: "/staff/staff-roles" },
      ],
    },
    { name: "Notices", path: "/staff/notice", module: "notices" },
    { name: "Events", path: "/staff/event", module: "events" },
    { name: "Calendar", path: "/staff/calendar", module: "events" },
    {
      name: "Marketing AI",
      path: "/staff/marketing",
      module: "marketing",
    },
    { name: "Settings", path: "/settings", group: "communication" },
  ];

  let menu = [];
  if (role === "super_admin") menu = superAdminMenu;
  else if (role === "school_admin") menu = schoolAdminMenu;
  else if (role === "teacher_admin") {
    const teacherPerms = user?.permissions || [];
    // Legacy teachers with no access role keep full teaching menu
    menu =
      teacherPerms.length === 0
        ? teacherAdminMenu
        : teacherAdminMenu.filter((item) => {
            if (!item.module) return true;
            return teacherPerms.includes(item.module);
          });
  } else if (role === "student_admin") {
    menu = user?.loginAs === "student" ? studentMenu : parentMenu;
  } else if (role === "staff_admin") {
    menu = staffAdminMenu.filter((item) => {
      if (!item.module) return true;
      return user?.permissions?.includes(item.module);
    });
  }

  // Dashboard disabled for now — welcome/menu hub already covers these actions
  menu = menu.filter((item) => item.name !== "Dashboard");

  const homePath =
    role === "super_admin"
      ? "/menu"
      : role === "school_admin"
        ? "/school/menu"
        : role === "teacher_admin"
          ? "/teacher/menu"
          : role === "staff_admin"
            ? "/staff/menu"
            : role === "student_admin"
              ? user?.loginAs === "parent"
                ? "/parent/menu"
                : "/student/menu"
              : null;

  if (homePath && !menu.some((item) => item.path === homePath)) {
    menu = [
      {
        name: "Home Dashboard",
        path: homePath,
        group: "core",
        testId: "sidebar-nav-home",
      },
      ...menu,
    ];
  }

  const handleItemClick = (item, childPath = null) => {
    if (!hasModule(item.module)) {
      setUpgradePopup({ moduleName: item.name });
      return;
    }
    if (childPath) {
      navigate(childPath);
      closeSidebar && closeSidebar();
      return;
    }
    if (item.path) {
      navigate(item.path);
      closeSidebar && closeSidebar();
      return;
    }
  };

  const sortMenuAlpha = (items = []) => {
    const byName = (a, b) =>
      String(a?.name || "").localeCompare(String(b?.name || ""), undefined, {
        sensitivity: "base",
      });

    return [...items]
      .map((item) =>
        item?.children?.length
          ? { ...item, children: [...item.children].sort(byName) }
          : item,
      )
      .sort((a, b) => {
        // Keep Home first when present; sort everything else A→Z. Grouped
        // ordering below then applies the exact reference sequence.
        if (
          a?.name === "Home Dashboard" &&
          b?.name !== "Home Dashboard"
        )
          return -1;
        if (
          b?.name === "Home Dashboard" &&
          a?.name !== "Home Dashboard"
        )
          return 1;
        return byName(a, b);
      });
  };

  const finalMenu = (() => {
    let next = menu;
    if (role === "super_admin" || role === "school_admin") {
      next = menu;
    } else if (role === "teacher_admin") {
      // Teachers: already filtered by personal permissions; also respect school subscription
      next = menu.filter((item) => !item.module || hasModule(item.module));
    } else {
      next = menu.filter((item) => !item.module || hasModule(item.module));
    }
    return sortMenuAlpha(filterMenuBySubmoduleAccess(next, user));
  })();

  // When a school role is previewed, narrow the visible menu to the modules
  // that role actually defines. Direct URLs still rely on login permissions.
  const permissionScopedMenu = activeRolePermissions
    ? finalMenu
        .filter(activeRoleAllowsMenuItem)
        .map((item) =>
          item.children?.length
            ? {
                ...item,
                children: item.children.filter(activeRoleAllowsMenuItem),
              }
            : item,
        )
        .filter((item) => !item.children || item.children.length > 0)
    : finalMenu;

  const groupedMenu = WORK_GROUPS.map((group) => {
    const items = permissionScopedMenu.filter(
      (item) => groupKeyForItem(item) === group.key,
    );
    const order = REFERENCE_MENU_ORDER[group.key] || [];

    items.sort((a, b) => {
      const aIndex = order.indexOf(a?.name);
      const bIndex = order.indexOf(b?.name);
      if (aIndex !== -1 && bIndex !== -1) return aIndex - bIndex;
      if (aIndex !== -1) return -1;
      if (bIndex !== -1) return 1;
      return String(a?.name || "").localeCompare(String(b?.name || ""), undefined, {
        sensitivity: "base",
      });
    });

    return { ...group, items };
  }).filter((group) => group.items.length > 0);

  /** Renders one main menu item; submenus are collapsed until opened. */
  const renderMenuItem = (item, index) => {
    const isSubscribed = hasModule(item.module);
    if (hideLockedForPortal && !isSubscribed) return null;
    const isParentActive = item.children?.some(
      (c) => location.pathname === routePathOnly(c.path),
    );
    const variant = !isSubscribed
      ? "locked"
      : isParentActive
        ? "active"
        : "default";
    const hasChildren = Boolean(item.children?.length);
    const menuKey = `${groupKeyForItem(item)}-${item.name || index}`;

    if (hasChildren) {
      // The whole row is clickable: it navigates when the parent has a path,
      // otherwise it expands/collapses its submenu.
      const expanded = Boolean(expandedSubmenus[menuKey]);
      return (
        <div key={menuKey}>
          <div
            data-testid={item.testId}
            onClick={
              !isSubscribed
                ? () => setUpgradePopup({ moduleName: item.name })
                : item.path
                  ? () => handleItemClick(item)
                  : () => toggleSubmenu(menuKey)
            }
            className={`${ITEM_ROW} ${
              !isSubscribed
                ? ITEM_LOCKED
                : isParentActive && isSubscribed
                  ? ITEM_ACTIVE
                  : `${ITEM_IDLE} cursor-pointer`
            }`}
          >
            <span className="flex min-w-0 items-center gap-2.5">
              <IconBadge icon={getItemIcon(item)} variant={variant} />
              <span className="truncate">{tn(item.name)}</span>
            </span>
            {!isSubscribed ? (
              <Lock
                size={12}
                strokeWidth={1.8}
                className="shrink-0 text-slate-400 opacity-60"
              />
            ) : (
              <button
                type="button"
                aria-label={`${expanded ? "Collapse" : "Expand"} ${tn(item.name)} submenu`}
                aria-expanded={expanded}
                onClick={(event) => {
                  event.stopPropagation();
                  toggleSubmenu(menuKey);
                }}
                className="flex shrink-0 cursor-pointer items-center justify-center rounded p-1 text-slate-400 transition-colors hover:bg-white/60 hover:text-slate-700"
              >
                <ChevronDown
                  size={14}
                  strokeWidth={2}
                  className={`transition-transform ${expanded ? "" : "-rotate-90"}`}
                  aria-hidden="true"
                />
              </button>
            )}
          </div>

          {isSubscribed && expanded && (
            <div className="ml-3 mt-0.5 space-y-0.5 pl-2">
              {item.children
                .filter((child) => !child.module || hasModule(child.module))
                .map((child, i) => {
                  const childPath = routePathOnly(child.path);
                  const isActive =
                    location.pathname === childPath &&
                    child.path?.includes("?")
                      ? searchParamsEqual(location.search, child.path)
                      : location.pathname === childPath;
                  return (
                    <div
                      key={i}
                      onClick={() => handleItemClick(item, child.path)}
                      className={`${ITEM_ROW} cursor-pointer ${
                        isActive ? ITEM_ACTIVE : ITEM_IDLE
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <IconBadge
                          icon={getItemIcon(child)}
                          variant={isActive ? "active" : "default"}
                        />
                        <span className="truncate">{tn(child.name)}</span>
                      </span>
                    </div>
                  );
                })}
            </div>
          )}
        </div>
      );
    }

    const isActive =
      location.pathname === routePathOnly(item.path) &&
      item.path?.includes("?")
        ? searchParamsEqual(location.search, item.path)
        : location.pathname === item.path;
    const leafVariant = !isSubscribed
      ? "locked"
      : isActive
        ? "active"
        : "default";

    return (
      <div
        key={`${groupKeyForItem(item)}-${item.name || index}`}
        data-testid={item.testId}
        onClick={() => handleItemClick(item)}
        className={`${ITEM_ROW} ${
          !isSubscribed
            ? ITEM_LOCKED
            : isActive && isSubscribed
              ? `${ITEM_ACTIVE} cursor-pointer`
              : `${ITEM_IDLE} cursor-pointer`
        }`}
      >
        <span className="flex min-w-0 items-center gap-2.5">
          <IconBadge icon={getItemIcon(item)} variant={leafVariant} />
          <span className="truncate">{tn(item.name)}</span>
        </span>
        {!isSubscribed ? (
          <Lock
            size={12}
            strokeWidth={1.8}
            className="shrink-0 text-slate-400 opacity-60"
          />
        ) : item.path === messagesPath && unreadMessages > 0 ? (
          <span className="flex h-[18px] min-w-[18px] shrink-0 items-center justify-center rounded-full bg-red-500 px-1 text-[9px] font-bold text-white">
            {unreadMessages > 9 ? "9+" : unreadMessages}
          </span>
        ) : item.path && !isActive ? (
          <ChevronRight
            size={14}
            strokeWidth={2}
            className="shrink-0 text-slate-300"
            aria-hidden="true"
          />
        ) : null}
      </div>
    );
  };

  return (
    <>
      {upgradePopup && (
        <UpgradePopup
          moduleName={upgradePopup.moduleName}
          onClose={() => setUpgradePopup(null)}
        />
      )}

      <aside className="sidebar-classic-blue flex h-full w-full flex-col border-r border-slate-200 bg-white text-slate-900">
        {/* MENU */}
        <div className="flex-1 space-y-3 overflow-y-auto px-2 py-2">
          {groupedMenu.map((group) => {
            const collapsed = Boolean(collapsedGroups[group.key]);
            return (
              <div key={group.key} className="space-y-0.5">
                <button
                  type="button"
                  aria-expanded={!collapsed}
                  onClick={() => toggleGroup(group.key)}
                  className={GROUP_HEADING}
                >
                  <span>{tn(group.label)}</span>
                  <ChevronDown
                    size={12}
                    strokeWidth={2}
                    className={`shrink-0 text-slate-400 transition-transform ${
                      collapsed ? "-rotate-90" : ""
                    }`}
                    aria-hidden="true"
                  />
                </button>
                {!collapsed &&
                  group.items.map((item, index) =>
                    renderMenuItem(item, index),
                  )}
              </div>
            );
          })}
        </div>

        {/* ROLE & STAFF ACCESS */}
        {accessControlPath &&
          (!activeRolePermissions ||
            canPerformDashboardAction(
              activeRole.id,
              "access_control",
              "view",
            )) && (
          <div className="border-t border-slate-200 bg-white px-2 pt-2">
            <button
              type="button"
              data-testid="sidebar-role-staff-access"
              onClick={() => {
                navigate(accessControlPath);
                closeSidebar && closeSidebar();
              }}
              className="flex w-full cursor-pointer items-center justify-between rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <span className="flex min-w-0 items-center gap-2.5">
                <IconBadge
                  icon={<ShieldCheck size={16} strokeWidth={1.8} />}
                  variant="default"
                />
                <span className="truncate">Role &amp; Staff Access</span>
              </span>
              <ChevronRight
                size={14}
                strokeWidth={2}
                className="shrink-0 text-slate-300"
                aria-hidden="true"
              />
            </button>
          </div>
        )}

        {/* LOGOUT */}
        <div className="border-t border-slate-200 bg-white p-2">
          <button
            onClick={logout}
            className={`${ITEM_ROW} ${ITEM_IDLE} cursor-pointer`}
          >
            <span className="flex min-w-0 items-center gap-2.5">
              <IconBadge
                icon={<LogOut size={16} strokeWidth={1.8} />}
                variant="default"
              />
              <span className="truncate">{t("common.logout")}</span>
            </span>
          </button>
        </div>
      </aside>
    </>
  );
};

export default Sidebar;
