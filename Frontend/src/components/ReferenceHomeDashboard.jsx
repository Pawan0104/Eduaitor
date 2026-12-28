import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import {
  AlertTriangle,
  Award,
  Bell,
  BookMarked,
  BookOpen,
  Briefcase,
  Building2,
  Bus,
  CalendarCheck,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  CreditCard,
  FileSpreadsheet,
  FileText,
  Flag,
  FlaskConical,
  GraduationCap,
  Layers,
  MapPin,
  NotebookPen,
  Search,
  ShieldCheck,
  ShoppingBag,
  Users,
  Wallet,
} from "lucide-react";
import api from "../config/axios";
import {
  CONSOLIDATED_SECONDARY_MODULE_IDS,
  DASHBOARD_MODULES,
  GROUP_FILTERS,
  canAccessAttendanceNavItem,
  canAccessDashboardModuleForActor,
  canPerformDashboardActionForActor,
  getDefaultAttendanceRouteForActor,
  getEffectiveDashboardPermissions,
  getModuleActionSummaryLabel,
} from "../constants/referenceDashboard.js";
import { useAuth } from "../context/AuthContext.jsx";
import { useDashboardRole } from "../context/DashboardRoleContext.jsx";
import { resolveDashboardPath } from "../utils/referenceDashboardNavigation.js";

const MODULE_VISUAL_STYLES = {
  student_management: {
    icon: Users,
    bg: "bg-indigo-100",
    fg: "text-indigo-700",
    badgeBg: "bg-indigo-600",
  },
  admissions_registrations: {
    icon: ClipboardList,
    bg: "bg-amber-100",
    fg: "text-amber-700",
    badgeBg: "bg-amber-600",
  },
  classes_sections: {
    icon: Building2,
    bg: "bg-violet-100",
    fg: "text-violet-700",
    badgeBg: "bg-violet-600",
  },
  subjects_groups: {
    icon: Layers,
    bg: "bg-sky-100",
    fg: "text-sky-700",
    badgeBg: "bg-sky-600",
  },
  teacher_management: {
    icon: Briefcase,
    bg: "bg-emerald-100",
    fg: "text-emerald-700",
    badgeBg: "bg-emerald-600",
  },
  access_control: {
    icon: ShieldCheck,
    bg: "bg-indigo-100",
    fg: "text-[#4330b8]",
  },
  attendance: {
    icon: CalendarCheck,
    bg: "bg-teal-100",
    fg: "text-teal-700",
    badgeBg: "bg-teal-600",
  },
  timetable: { icon: CalendarDays, bg: "bg-blue-100", fg: "text-blue-700" },
  syllabus: { icon: BookOpen, bg: "bg-emerald-100", fg: "text-emerald-700" },
  exam_management: {
    icon: ClipboardCheck,
    bg: "bg-rose-100",
    fg: "text-rose-700",
    badgeBg: "bg-rose-600",
  },
  homework: { icon: NotebookPen, bg: "bg-orange-100", fg: "text-orange-700" },
  assignments: { icon: FileText, bg: "bg-cyan-100", fg: "text-cyan-700" },
  diary: { icon: BookMarked, bg: "bg-slate-200", fg: "text-slate-700" },
  certificates: { icon: Award, bg: "bg-yellow-100", fg: "text-yellow-700" },
  fee_management: {
    icon: CreditCard,
    bg: "bg-emerald-100",
    fg: "text-emerald-700",
    badgeBg: "bg-emerald-600",
  },
  payroll_accounts: {
    icon: Wallet,
    bg: "bg-indigo-100",
    fg: "text-indigo-700",
  },
  school_commerce: {
    icon: ShoppingBag,
    bg: "bg-fuchsia-100",
    fg: "text-fuchsia-700",
  },
  transport_management: {
    icon: Bus,
    bg: "bg-amber-100",
    fg: "text-amber-800",
    badgeBg: "bg-amber-600",
  },
  bus_gps_tracking: { icon: MapPin, bg: "bg-sky-100", fg: "text-sky-700" },
  hostel_management: {
    icon: GraduationCap,
    bg: "bg-slate-200",
    fg: "text-slate-700",
  },
  library: { icon: BookOpen, bg: "bg-rose-100", fg: "text-rose-700" },
  house_allocation: { icon: Flag, bg: "bg-violet-100", fg: "text-violet-700" },
  inventory_assets: {
    icon: FlaskConical,
    bg: "bg-indigo-100",
    fg: "text-[#4834b8]",
    badgeBg: "bg-[#4834b8]",
  },
  parent_communication: {
    icon: Bell,
    bg: "bg-pink-100",
    fg: "text-pink-700",
  },
  reports_analytics: {
    icon: FileSpreadsheet,
    bg: "bg-amber-100",
    fg: "text-amber-700",
    badgeBg: "bg-indigo-600",
  },
};

// No demo/reference numbers may be rendered before the signed-in school's API
// data arrives. `null` means "not loaded" and is hidden or shown as a dash.
const EMPTY_COUNTS = {
  students: null,
  registrations: null,
  staff: null,
  classes: null,
  subjects: null,
  dueFollowUps: null,
  timetableSlots: null,
  homework: null,
  diary: null,
  hostels: null,
  boarders: null,
  buses: null,
  books: null,
  feeDefaulters: null,
};

const extractList = (payload) => {
  if (Array.isArray(payload)) return payload;
  if (!payload || typeof payload !== "object") return [];
  const candidates = [
    payload.data,
    payload.students,
    payload.registrations,
    payload.leads,
    payload.staff,
    payload.classes,
    payload.subjects,
    payload.defaulters,
    payload.hostels,
    payload.residents,
    payload.buses,
    payload.books,
    payload.data?.students,
    payload.data?.registrations,
    payload.data?.leads,
    payload.data?.staff,
    payload.data?.classes,
    payload.data?.subjects,
    payload.data?.defaulters,
    payload.data?.hostels,
    payload.data?.residents,
    payload.data?.buses,
    payload.data?.books,
  ];
  const match = candidates.find(Array.isArray);
  return match || [];
};

const countDueFollowUps = (registrations) => {
  const today = new Date();
  today.setHours(23, 59, 59, 999);
  return registrations.filter((item) => {
    const rawDate = item?.nextFollowUpDate || item?.followUpDate || item?.next_follow_up;
    if (!rawDate) return false;
    const date = new Date(rawDate);
    return !Number.isNaN(date.getTime()) && date <= today;
  }).length;
};

/* ── Priority activity helpers (Today / Tomorrow / This week) ── */
const startOfLocalDay = (d) => {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
};
const endOfLocalDay = (d) => {
  const x = new Date(d);
  x.setHours(23, 59, 59, 999);
  return x;
};
const localDateKey = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const addLocalDays = (d, n) => {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
};
const activityBucketForDate = (date, todayStart) => {
  const d = startOfLocalDay(date);
  const diff = Math.round((d.getTime() - todayStart.getTime()) / 86400000);
  if (diff === 0) return "today";
  if (diff === 1) return "tomorrow";
  if (diff >= 2 && diff <= 6) return "week";
  return null;
};
const ACTIVITY_BUCKET_LABELS = {
  today: "Today",
  tomorrow: "Tomorrow",
  week: "This week",
};
const ACTIVITY_BUCKET_CLASSES = {
  today: "bg-rose-50 text-rose-700 border-rose-200",
  tomorrow: "bg-amber-50 text-amber-800 border-amber-200",
  week: "bg-sky-50 text-sky-800 border-sky-200",
};
const fmtActivityDate = (d) =>
  d
    ? new Date(d).toLocaleDateString("en-IN", {
        weekday: "short",
        day: "2-digit",
        month: "short",
      })
    : "";

const buttonClass =
  "flex items-center gap-2 px-3 py-2.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-indigo-50 hover:border-indigo-200 text-slate-800 hover:text-[#4834b8] font-semibold transition cursor-pointer text-left";

// Ordered so the most common daily actions stay first. Each entry is filtered
// against the active role's effective permissions before it is rendered.
const QUICK_ACTION_CATALOG = [
  {
    id: "attendance",
    testId: "quick-action-attendance",
    label: "Mark Attendance",
    icon: CalendarCheck,
    tone: "text-teal-700",
    moduleId: "attendance",
    action: "create",
    routeId: "__default_attendance__",
  },
  {
    id: "attendance-overview",
    testId: "quick-action-attendance-overview",
    label: "Attendance Overview",
    icon: CalendarCheck,
    tone: "text-teal-700",
    moduleId: "attendance",
    action: "view",
    routeId: "attendance_dashboard",
    roleIds: ["school_admin", "principal_vice_principal", "erp_admin"],
  },
  {
    id: "my-attendance",
    testId: "quick-action-my-attendance",
    label: "My Attendance",
    icon: CalendarCheck,
    tone: "text-teal-700",
    moduleId: "attendance",
    action: "view",
    routeId: "attendance_my_portal",
    roleIds: ["student_parent"],
  },
  {
    id: "staff-attendance",
    testId: "quick-action-staff-attendance",
    label: "Staff Attendance",
    icon: CalendarCheck,
    tone: "text-teal-700",
    moduleId: "attendance",
    action: "view",
    routeId: "attendance_staff",
    attendanceNavId: "attendance_staff",
  },
  {
    id: "bser-exams",
    testId: "quick-action-bser-exams",
    label: "Enter BSER Marks",
    icon: ClipboardCheck,
    tone: "text-rose-700",
    moduleId: "exam_management",
    action: "edit",
    routeId: "module_exam_management",
    subTab: "marks_grid",
  },
  {
    id: "homework",
    testId: "quick-action-homework",
    label: "Homework / Assignment",
    icon: NotebookPen,
    tone: "text-orange-700",
    moduleIds: ["homework", "assignments"],
    action: "create",
    routeIds: { homework: "module_homework", assignments: "module_assignments" },
  },
  {
    id: "timetable",
    testId: "quick-action-timetable",
    label: "Timetable & Substitution",
    icon: CalendarDays,
    tone: "text-blue-700",
    moduleId: "timetable",
    action: "view",
    routeId: "module_timetable",
  },
  {
    id: "syllabus",
    testId: "quick-action-syllabus",
    label: "Syllabus & Plans",
    icon: BookOpen,
    tone: "text-emerald-700",
    moduleId: "syllabus",
    action: "view",
    routeId: "module_syllabus",
  },
  {
    id: "diary",
    testId: "quick-action-diary",
    label: "Write School Diary",
    icon: BookMarked,
    tone: "text-[#4834b8]",
    moduleId: "diary",
    action: "create",
    routeId: "module_diary",
  },
  {
    id: "admissions",
    testId: "quick-action-admissions",
    label: "Admission Follow-ups",
    icon: ClipboardList,
    tone: "text-amber-700",
    moduleId: "admissions_registrations",
    action: "edit",
    routeId: "registrations",
  },
  {
    id: "fee-collection",
    testId: "quick-action-fee-collection",
    label: "Collect Fee",
    icon: CreditCard,
    tone: "text-emerald-700",
    moduleId: "fee_management",
    action: "create",
    routeId: "module_fee_management",
    subTab: "collect_fee",
  },
  {
    id: "fee-defaulters",
    testId: "quick-action-fee-defaulters",
    label: "Fee Defaulters",
    icon: CreditCard,
    tone: "text-rose-700",
    moduleId: "fee_management",
    action: "view",
    routeId: "module_fee_management",
    subTab: "defaulters",
  },
  {
    id: "certificates",
    testId: "quick-action-certificates",
    label: "Issue Certificate",
    icon: Award,
    tone: "text-yellow-700",
    moduleId: "certificates",
    action: "create",
    routeId: "module_certificates",
    subTab: "generator",
  },
  {
    id: "transport",
    testId: "quick-action-transport",
    label: "Live Bus GPS",
    icon: MapPin,
    tone: "text-sky-700",
    moduleIds: ["bus_gps_tracking", "transport_management"],
    action: "view",
    routeId: "module_bus_gps_tracking",
  },
  {
    id: "hostel",
    testId: "quick-action-hostel",
    label: "Hostel Boarders",
    icon: GraduationCap,
    tone: "text-slate-700",
    moduleId: "hostel_management",
    action: "view",
    routeId: "module_hostel_management",
  },
  {
    id: "library",
    testId: "quick-action-library",
    label: "Library Issue / Return",
    icon: BookOpen,
    tone: "text-rose-700",
    moduleId: "library",
    action: "view",
    routeId: "module_library",
  },
  {
    id: "notices",
    testId: "quick-action-notices",
    label: "Post Notice",
    icon: Bell,
    tone: "text-pink-700",
    moduleId: "parent_communication",
    action: "create",
    routeId: "module_parent_communication",
    subTab: "notices",
  },
  {
    id: "reports",
    testId: "quick-action-reports",
    label: "Reports & Exports",
    icon: FileSpreadsheet,
    tone: "text-amber-700",
    moduleId: "reports_analytics",
    action: "export",
    routeId: "student_reports",
  },
  {
    id: "staff-directory",
    testId: "quick-action-staff-directory",
    label: "Staff Directory",
    icon: Briefcase,
    tone: "text-emerald-700",
    moduleId: "teacher_management",
    action: "view",
    routeId: "staff_panel",
  },
  {
    id: "access-control",
    testId: "quick-action-access-control",
    label: "Access Control",
    icon: ShieldCheck,
    tone: "text-[#4330b8]",
    moduleId: "access_control",
    action: "view",
    routeId: "access_control",
  },
  {
    id: "students-directory",
    testId: "quick-action-students-directory",
    label: "Students Directory",
    icon: Users,
    tone: "text-indigo-700",
    moduleId: "student_management",
    action: "view",
    routeId: "manage_student",
  },
  {
    id: "parent-diary",
    testId: "quick-action-parent-diary",
    label: "Diary",
    icon: BookMarked,
    tone: "text-sky-700",
    moduleId: "diary",
    action: "view",
    routeId: "module_diary",
    roleIds: ["student_parent"],
  },
  {
    id: "parent-assignments",
    testId: "quick-action-parent-assignments",
    label: "Assignments",
    icon: FileText,
    tone: "text-cyan-700",
    moduleIds: ["homework", "assignments"],
    action: "view",
    routeIds: { homework: "module_homework", assignments: "module_assignments" },
    roleIds: ["student_parent"],
  },
  {
    id: "parent-results",
    testId: "quick-action-parent-results",
    label: "Exam Results",
    icon: ClipboardCheck,
    tone: "text-rose-700",
    moduleId: "exam_management",
    action: "view",
    routeId: "module_exam_management",
    roleIds: ["student_parent"],
  },
  {
    id: "parent-fees",
    testId: "quick-action-parent-fees",
    label: "Pay Fee",
    icon: CreditCard,
    tone: "text-emerald-700",
    moduleId: "fee_management",
    action: "view",
    routeId: "module_fee_management",
    roleIds: ["student_parent"],
  },
  {
    id: "parent-store",
    testId: "quick-action-parent-store",
    label: "School Store",
    icon: ShoppingBag,
    tone: "text-fuchsia-700",
    moduleId: "school_commerce",
    action: "view",
    routeId: "module_school_commerce",
    roleIds: ["student_parent"],
  },
  {
    id: "parent-transport",
    testId: "quick-action-parent-transport",
    label: "Transport",
    icon: Bus,
    tone: "text-amber-700",
    moduleIds: ["bus_gps_tracking", "transport_management"],
    action: "view",
    routeId: "module_bus_gps_tracking",
    roleIds: ["student_parent"],
  },
  {
    id: "parent-certificates",
    testId: "quick-action-parent-certificates",
    label: "Certificates",
    icon: Award,
    tone: "text-yellow-700",
    moduleId: "certificates",
    action: "view",
    routeId: "module_certificates",
    roleIds: ["student_parent"],
  },
];

// Explicit, role-specific quick action lists. A role only gets what belongs
// to that login instead of the first generic catalog items.
const ROLE_QUICK_ACTION_ALLOWLIST = {
  school_admin: [
    "students-directory",
    "attendance-overview",
    "admissions",
    "fee-collection",
    "fee-defaulters",
    "certificates",
    "notices",
    "reports",
    "staff-directory",
    "access-control",
    "timetable",
  ],
  erp_admin: [
    "students-directory",
    "attendance-overview",
    "admissions",
    "fee-collection",
    "fee-defaulters",
    "certificates",
    "notices",
    "reports",
    "staff-directory",
    "access-control",
  ],
  principal_vice_principal: [
    "students-directory",
    "attendance-overview",
    "bser-exams",
    "timetable",
    "syllabus",
    "homework",
    "diary",
    "reports",
    "staff-directory",
    "access-control",
    "notices",
  ],
  teacher: [
    "attendance",
    "homework",
    "bser-exams",
    "timetable",
    "syllabus",
    "diary",
  ],
  subject_teacher: [
    "attendance",
    "homework",
    "bser-exams",
    "timetable",
    "syllabus",
    "diary",
  ],
  academic_coordinator: [
    "students-directory",
    "attendance",
    "homework",
    "bser-exams",
    "timetable",
    "syllabus",
    "diary",
    "reports",
  ],
  student_parent: [
    "my-attendance",
    "parent-diary",
    "parent-assignments",
    "parent-results",
    "parent-fees",
    "parent-store",
    "parent-transport",
    "parent-certificates",
  ],
};

// Per-role task metrics: each role sees the numbers it is responsible for.
const TASK_METRIC_DEFS = {
  timetableSlots: { moduleId: "timetable", label: "Timetable Slots" },
  homework: { moduleId: "homework", label: "Homework" },
  diary: { moduleId: "diary", label: "Diary Notices" },
  students: { moduleId: "student_management", label: "Students" },
  classes: { moduleId: "classes_sections", label: "Classes" },
  subjects: { moduleId: "subjects_groups", label: "Subjects" },
  dueFollowUps: {
    moduleId: "admissions_registrations",
    label: "Follow-ups Due",
    onlyPositive: true,
  },
  staff: { moduleId: "staff", label: "Staff" },
  hostels: { moduleId: "hostel_management", label: "Hostels" },
  boarders: { moduleId: "hostel_management", label: "Boarders" },
  buses: { moduleId: "transport_management", label: "Buses" },
  books: { moduleId: "library", label: "Books" },
  feeDefaulters: { moduleId: "fee_management", label: "Fee Defaulters" },
};

const DEFAULT_TASK_METRIC_ORDER = [
  "timetableSlots",
  "homework",
  "diary",
  "students",
  "classes",
  "subjects",
  "dueFollowUps",
];

// Each role lists its responsibilities first; the default order fills the rest.
const ROLE_TASK_METRIC_ORDER = {
  student_parent: ["timetableSlots", "homework", "diary", "books"],
  teacher: ["timetableSlots", "homework", "diary", "students"],
  accountant: ["feeDefaulters", "students", "classes", "staff"],
  librarian: ["books", "students", "classes", "staff"],
  hostel_warden: ["boarders", "hostels", "students", "staff"],
  transport_manager: ["buses", "students", "staff", "classes"],
  admission_counselor: ["dueFollowUps", "students", "classes", "subjects"],
  principal_vice_principal: ["students", "staff", "classes", "homework"],
  erp_admin: ["students", "staff", "classes", "subjects"],
  hr_admin: ["staff", "students", "classes", "subjects"],
  office_assistant: ["students", "classes", "staff", "subjects"],
  support_staff: ["diary", "timetableSlots", "homework", "students"],
};

// Role-first ordering for quick actions; unlisted actions keep catalogue order.
const ROLE_QUICK_ACTION_ORDER = {
  student_parent: [
    "my-attendance",
    "timetable",
    "homework",
    "diary",
    "library",
    "transport",
  ],
  teacher: [
    "attendance",
    "homework",
    "bser-exams",
    "timetable",
    "syllabus",
    "diary",
    "library",
  ],
  accountant: [
    "fee-collection",
    "fee-defaulters",
    "reports",
    "certificates",
  ],
  librarian: ["library", "reports", "notices"],
  hostel_warden: ["hostel", "attendance", "reports", "notices"],
  transport_manager: ["transport", "attendance", "reports"],
  admission_counselor: ["admissions", "attendance", "notices", "reports"],
  support_staff: ["attendance", "diary", "timetable", "notices"],
  principal_vice_principal: [
    "attendance",
    "bser-exams",
    "timetable",
    "reports",
    "staff-directory",
    "access-control",
  ],
};

export const ReferenceHomeDashboard = ({ basePath = "/school", onOpenAllMenus }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const {
    activeRole,
    activeStaffMember,
    activeActorStaffId,
    userOverrides,
  } = useDashboardRole();

  const { user } = useAuth();
  const isSuperAdmin = user?.role === "super_admin";
  const schoolKey = String(user?.school_id || user?.schoolId || "");
  const studentKey = String(user?.student_id || "");
  const roleBase =
    basePath ||
    (user?.role === "teacher_admin"
      ? "/teacher"
      : user?.role === "staff_admin"
        ? "/staff"
        : user?.role === "student_admin"
          ? user?.loginAs === "parent"
            ? "/parent"
            : "/student"
          : "/school");

  const [searchQuery, setSearchQuery] = useState("");
  const [groupFilter, setGroupFilter] = useState("All");
  const [expandedModuleId, setExpandedModuleId] = useState(null);
  const [counts, setCounts] = useState(EMPTY_COUNTS);
  const [countsLoading, setCountsLoading] = useState(true);
  const [priorityItems, setPriorityItems] = useState([]);

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      if (cancelled) return;
      setCounts(EMPTY_COUNTS);
      setCountsLoading(true);

      // Super Admin has no school_id; every school-scoped count API would
      // return 400, so skip them and show the platform shortcuts instead.
      if (isSuperAdmin) {
        setPriorityItems([]);
        setCountsLoading(false);
        return;
      }

      const permissions = getEffectiveDashboardPermissions(
        activeRole.id,
        userOverrides,
        activeActorStaffId,
      );
      const can = (moduleId, action = "view") =>
        Boolean(permissions[moduleId]?.[action]);

      // Only request counts for modules this actor can open. Parent/student/
      // teacher dashboards previously fired protected admin requests on load.
      const requestIf = (moduleId, path) =>
        can(moduleId) ? api.get(path) : Promise.resolve(null);

      const isTeacherRole = ["teacher", "subject_teacher"].includes(
        activeRole.id,
      );
      const [studentsRes, registrationsRes, staffRes, classesRes, subjectsRes] =
        await Promise.allSettled([
          requestIf(
            "student_management",
            isTeacherRole ? "/students/teacher/my-students" : "/students",
          ),
          requestIf("admissions_registrations", "/registrations"),
          requestIf("teacher_management", "/staff"),
          requestIf(
            "classes_sections",
            isTeacherRole ? "/classes/teacher/my-classes" : "/classes/all",
          ),
          requestIf("subjects_groups", "/subjects/all"),
        ]);

      if (cancelled) return;

      const countOf = (result) =>
        result?.status === "fulfilled" && result.value
          ? extractList(result.value.data).length
          : null;
      const registrationsAvailable =
        registrationsRes?.status === "fulfilled" && Boolean(registrationsRes.value);
      const registrations = registrationsAvailable
        ? extractList(registrationsRes.value.data)
        : [];
      const classList = extractList(
        classesRes?.status === "fulfilled" ? classesRes.value?.data : [],
      );
      const ids = classList
        .map((item) => item?._id || item?.id)
        .filter(Boolean)
        .map(String);

      const nextCounts = {
        students: countOf(studentsRes),
        registrations: registrationsAvailable ? registrations.length : null,
        staff: countOf(staffRes),
        classes: classesRes?.status === "fulfilled" ? classList.length : null,
        subjects: countOf(subjectsRes),
        dueFollowUps: registrationsAvailable
          ? countDueFollowUps(registrations)
          : null,
        timetableSlots: null,
        homework: null,
        diary: null,
        hostels: null,
        boarders: null,
        buses: null,
        books: null,
        feeDefaulters: null,
      };

      // Only request task counts for modules this actor can actually open.
      if ((can("homework") || can("assignments")) && !cancelled) {
        const homeworkRes =
          activeRole.id === "student_parent"
            ? await api.get("/assignment/student/list").catch(() => null)
            : await api.get("/homework/school").catch(() => null);
        if (!cancelled && homeworkRes) {
          nextCounts.homework = extractList(homeworkRes.data).length;
        }
      }

      if (can("diary") && !cancelled) {
        if (activeRole.id === "student_parent") {
          const diaryRes = studentKey
            ? await api.get(`/diary/parent/${studentKey}`).catch(() => null)
            : null;
          if (!cancelled && diaryRes) {
            nextCounts.diary = extractList(diaryRes.data).length;
          }
        } else if (isTeacherRole) {
          const diaryRes = await api.get("/diary").catch(() => null);
          if (!cancelled && diaryRes) {
            nextCounts.diary = extractList(diaryRes.data).length;
          }
        } else {
          const diaryRes = await api
            .get("/diary/principal", { params: { limit: 1 } })
            .catch(() => null);
          if (!cancelled && diaryRes) {
            nextCounts.diary =
              diaryRes.data?.stats?.total ??
              diaryRes.data?.pagination?.total ??
              0;
          }
        }
      }

      if (can("timetable") && ids.length > 0 && !cancelled) {
        const timetableResults = await Promise.allSettled(
          ids
            .slice(0, 20)
            .map((classId) => api.get(`/timetable/preview/${classId}`)),
        );
        nextCounts.timetableSlots = timetableResults.reduce((total, result) => {
          if (result.status !== "fulfilled") return total;
          const payload = result.value?.data?.data;
          // Old shape: { assignments: {...} }
          if (payload && !Array.isArray(payload) && payload.assignments) {
            return (
              total +
              (Array.isArray(payload.assignments)
                ? payload.assignments.length
                : Object.keys(payload.assignments).length)
            );
          }
          // Current shape: [{ periodConfigs, schedule: [{ day, periods: [...] }] }]
          const timetables = Array.isArray(payload) ? payload : [];
          return (
            total +
            timetables.reduce(
              (sum, tt) =>
                sum +
                (tt.schedule || []).reduce(
                  (s, day) => s + (day.periods || []).length,
                  0,
                ),
              0,
            )
          );
        }, 0);
      }

      if (can("hostel_management") && !cancelled) {
        const [hostelsRes, residentsRes] = await Promise.allSettled([
          api.get("/hostel"),
          api.get("/hostel/residents"),
        ]);
        nextCounts.hostels =
          hostelsRes.status === "fulfilled"
            ? extractList(hostelsRes.value?.data).length
            : null;
        nextCounts.boarders =
          residentsRes.status === "fulfilled"
            ? extractList(residentsRes.value?.data).length
            : null;
      }

      if (
        (can("transport_management") || can("bus_gps_tracking")) &&
        !cancelled
      ) {
        const busesRes = await api.get("/transport/buses").catch(() => null);
        if (busesRes) nextCounts.buses = extractList(busesRes.data).length;
      }

      if (can("library") && !cancelled) {
        const booksRes = await api.get("/library/books").catch(() => null);
        if (booksRes) nextCounts.books = extractList(booksRes.data).length;
      }

      if (
        can("fee_management") &&
        activeRole.id !== "student_parent" &&
        !cancelled
      ) {
        const defaultersRes = await api
          .get("/fee-new/reports", { params: { type: "defaulters" } })
          .catch(() => null);
        if (defaultersRes) {
          const payload = defaultersRes.data?.data ?? defaultersRes.data;
          nextCounts.feeDefaulters = extractList(payload).length;
        }
      }

      // ── Priority activities: Today -> Tomorrow -> This week ─────────────
      try {
        const todayStart = startOfLocalDay(new Date());
        const weekEnd = endOfLocalDay(addLocalDays(todayStart, 6));
        const todayKey = localDateKey(todayStart);
        const weekEndKey = localDateKey(weekEnd);
        const raw = [];
        const pushItem = (item) => {
          if (!item?.date) return;
          const bucket = activityBucketForDate(item.date, todayStart);
          if (!bucket) return;
          raw.push({ ...item, bucket });
        };

        const [eventsRes, noticesRes, calendarRes] = await Promise.all([
          api.get("/events").catch(() => null),
          api.get("/notices").catch(() => null),
          api
            .get("/calendar", {
              params: { start: todayKey, end: weekEndKey },
            })
            .catch(() => null),
        ]);

        for (const ev of eventsRes?.data?.events || []) {
          const startD = new Date(ev.startDate);
          const endD = ev.endDate ? new Date(ev.endDate) : startD;
          if (endD < todayStart) continue;
          pushItem({
            id: `event:${ev._id}`,
            type: "event",
            typeLabel: "Event",
            title: ev.title || "School event",
            detail: [ev.type, ev.time, ev.location].filter(Boolean).join(" · "),
            date: startD < todayStart ? todayStart : startD,
            priority: ev.priority === "High" ? 0 : 1,
            path: `${roleBase}/event`,
          });
        }

        for (const ev of calendarRes?.data?.events || []) {
          const startD = new Date(ev.startDate);
          const endD = ev.endDate ? new Date(ev.endDate) : startD;
          if (endD < todayStart) continue;
          pushItem({
            id: `cal:${ev._id}`,
            type: "event",
            typeLabel: ev.type || "Event",
            title: ev.title || "Calendar event",
            detail: [ev.location, ev.isAllDay ? "All day" : ""]
              .filter(Boolean)
              .join(" · "),
            date: startD < todayStart ? todayStart : startD,
            priority: ev.type === "Exam" ? 0 : 1,
            path: `${roleBase}/calendar`,
          });
        }

        for (const n of noticesRes?.data?.notices || []) {
          if (n.isActive === false) continue;
          const publish = n.publishDate
            ? startOfLocalDay(new Date(n.publishDate))
            : todayStart;
          const expiry = n.expiryDate
            ? endOfLocalDay(new Date(n.expiryDate))
            : weekEnd;
          if (expiry < todayStart || publish > weekEnd) continue;
          const effDate = publish < todayStart ? todayStart : publish;
          if (effDate > weekEnd) continue;
          pushItem({
            id: `notice:${n._id}`,
            type: "notice",
            typeLabel: "Notice",
            title: n.title || "Notice",
            detail: [n.category, n.priority === "High" ? "High priority" : ""]
              .filter(Boolean)
              .join(" · "),
            date: effDate,
            priority: n.priority === "High" ? 0 : 1,
            path: `${roleBase}/notice`,
          });
        }

        if (activeRole.id === "student_parent") {
          const [diaryRes, assignRes, testsRes, examsRes] =
            await Promise.all([
              studentKey
                ? api.get(`/diary/parent/${studentKey}`).catch(() => null)
                : Promise.resolve(null),
              api.get("/assignment/student/list").catch(() => null),
              api.get("/classtest/student/upcoming").catch(() => null),
              api.get("/exam/student/upcoming").catch(() => null),
            ]);

          const seenHomework = new Set();
          for (const entry of Array.isArray(diaryRes?.data)
            ? diaryRes.data
            : []) {
            if (entry.type !== "homework" || !entry.dueDate) continue;
            const due = startOfLocalDay(new Date(entry.dueDate));
            if (due < todayStart || due > weekEnd) continue;
            const firstLine = String(entry.content || "")
              .split(/\r?\n/)[0]
              .trim();
            if (!firstLine) continue;
            const key = `${localDateKey(due)}|${firstLine.toLowerCase()}`;
            if (seenHomework.has(key)) continue;
            seenHomework.add(key);
            pushItem({
              id: `hw:${key}`,
              type: "homework",
              typeLabel: "Homework",
              title: firstLine,
              detail: [entry.subjectId?.name, entry.teacherId?.fullName]
                .filter(Boolean)
                .join(" · "),
              date: due,
              priority: 1,
              path: `${roleBase}/diary`,
            });
          }

          for (const a of assignRes?.data?.data || []) {
            if (a.mySubmission) continue;
            const due = startOfLocalDay(new Date(a.dueDate));
            if (due < todayStart || due > weekEnd) continue;
            pushItem({
              id: `assign:${a._id}`,
              type: "assignment",
              typeLabel: "Assignment",
              title: a.title || "Assignment",
              detail: a.subjectId?.name || "",
              date: due,
              priority: 1,
              path: `${roleBase}/assignment`,
            });
          }

          for (const t of testsRes?.data?.data || []) {
            pushItem({
              id: `ct:${t.testId}`,
              type: "class_test",
              typeLabel: "Class Test",
              title: t.title || `${t.subjectName || "Subject"} Class Test`,
              detail: [
                t.subjectName,
                t.startTime && t.endTime
                  ? `${t.startTime}–${t.endTime}`
                  : "",
              ]
                .filter(Boolean)
                .join(" · "),
              date: new Date(t.testDate),
              priority: 0,
              path: `${roleBase}/exam-result`,
            });
          }

          for (const e of examsRes?.data?.data || []) {
            pushItem({
              id: `exam:${e.examId}`,
              type: "exam",
              typeLabel: "Exam",
              title: e.title || `${e.subjectName || "Subject"} Exam`,
              detail: [
                e.subjectName,
                e.startTime && e.endTime
                  ? `${e.startTime}–${e.endTime}`
                  : "",
              ]
                .filter(Boolean)
                .join(" · "),
              date: new Date(e.examDate),
              priority: 0,
              path: `${roleBase}/exam-result`,
            });
          }
        }

        const deduped = new Map();
        for (const item of raw) {
          if (!deduped.has(item.id)) deduped.set(item.id, item);
        }
        const bucketRank = { today: 1, tomorrow: 2, week: 3 };
        const typeRank = {
          exam: 1,
          class_test: 1,
          event: 2,
          homework: 3,
          assignment: 3,
          notice: 4,
        };
        const sorted = [...deduped.values()].sort((a, b) => {
          const br =
            (bucketRank[a.bucket] || 9) - (bucketRank[b.bucket] || 9);
          if (br !== 0) return br;
          const pr = (a.priority ?? 1) - (b.priority ?? 1);
          if (pr !== 0) return pr;
          const tr = (typeRank[a.type] || 9) - (typeRank[b.type] || 9);
          if (tr !== 0) return tr;
          const dd = new Date(a.date) - new Date(b.date);
          if (dd !== 0) return dd;
          return String(a.title || "").localeCompare(String(b.title || ""));
        });
        const caps = { today: 5, tomorrow: 3, week: 4 };
        const used = { today: 0, tomorrow: 0, week: 0 };
        const picked = [];
        for (const item of sorted) {
          if ((used[item.bucket] || 0) >= (caps[item.bucket] || 2)) continue;
          used[item.bucket] = (used[item.bucket] || 0) + 1;
          picked.push(item);
          if (picked.length >= 8) break;
        }
        if (!cancelled) setPriorityItems(picked);
      } catch {
        if (!cancelled) setPriorityItems([]);
      }

      if (!cancelled) {
        setCounts(nextCounts);
        setCountsLoading(false);
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [activeRole.id, userOverrides, activeActorStaffId, schoolKey, studentKey, isSuperAdmin]);

  const effectivePermissions = useMemo(
    () =>
      getEffectiveDashboardPermissions(
        activeRole.id,
        userOverrides,
        activeActorStaffId,
      ),
    [activeRole.id, userOverrides, activeActorStaffId],
  );

  const permittedModules = useMemo(
    () =>
      DASHBOARD_MODULES.filter(
        (module) =>
          !CONSOLIDATED_SECONDARY_MODULE_IDS.has(module.id) &&
          // The platform Super Admin has no single school context, so the
          // school module grid is not meaningful - keep only platform RBAC.
          (!isSuperAdmin || module.id === "access_control") &&
          canAccessDashboardModuleForActor(
            activeRole.id,
            module.id,
            userOverrides,
            activeActorStaffId,
          ),
      ),
    [activeRole.id, userOverrides, activeActorStaffId, isSuperAdmin],
  );

  const filteredModules = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return permittedModules.filter((module) => {
      if (groupFilter !== "All" && module.group !== groupFilter) return false;
      if (!query) return true;
      return (
        module.label.toLowerCase().includes(query) ||
        module.shortLabel.toLowerCase().includes(query) ||
        module.group.toLowerCase().includes(query) ||
        module.description.toLowerCase().includes(query)
      );
    });
  }, [permittedModules, groupFilter, searchQuery]);

  const canManageAccessControl = canPerformDashboardActionForActor(
    activeRole.id,
    "access_control",
    "view",
    userOverrides,
    activeActorStaffId,
  );

  const metricValue = (value) =>
    value === null || value === undefined
      ? countsLoading
        ? "…"
        : "—"
      : value;

  const countBadgeByModule = {
    student_management: counts.students,
    admissions_registrations: counts.registrations,
    classes_sections: counts.classes,
    subjects_groups: counts.subjects,
    teacher_management: counts.staff,
    hostel_management: counts.hostels,
    reports_analytics: counts.dueFollowUps > 0 ? counts.dueFollowUps : undefined,
  };

  const canOpenModule = (moduleId) =>
    canAccessDashboardModuleForActor(
      activeRole.id,
      moduleId,
      userOverrides,
      activeActorStaffId,
    );

  const hasModuleAction = (moduleId, action) =>
    canPerformDashboardActionForActor(
      activeRole.id,
      moduleId,
      action,
      userOverrides,
      activeActorStaffId,
    );

  const attendanceRoute = getDefaultAttendanceRouteForActor(activeRole.id);
  const canMarkDefaultAttendance =
    attendanceRoute !== "home" && hasModuleAction("attendance", "create");

  const taskMetrics = [];
  const addTaskMetric = (moduleId, label, value) => {
    if (value === null || value === undefined) return;
    if (!Number.isFinite(Number(value))) return;
    if (!canOpenModule(moduleId)) return;
    taskMetrics.push({ label, value: Number(value) });
  };

  // Role-first order, then the default order as fallback, de-duplicated.
  const taskMetricOrder = [
    ...(ROLE_TASK_METRIC_ORDER[activeRole.id] || []),
    ...DEFAULT_TASK_METRIC_ORDER,
  ];
  const seenTaskMetrics = new Set();
  for (const metricKey of taskMetricOrder) {
    if (seenTaskMetrics.has(metricKey)) continue;
    seenTaskMetrics.add(metricKey);
    const definition = TASK_METRIC_DEFS[metricKey];
    if (!definition) continue;
    if (definition.onlyPositive && !(Number(counts[metricKey]) > 0)) continue;
    addTaskMetric(
      definition.moduleId,
      definition.label,
      counts[metricKey],
    );
    if (taskMetrics.length >= 4) break;
  }
  const visibleTaskMetrics = taskMetrics.slice(0, 4);

  const quickActionsForRole = QUICK_ACTION_CATALOG.map((action) => {
    if (action.roleIds && !action.roleIds.includes(activeRole.id)) return null;
    if (
      action.id === "staff-attendance" &&
      canMarkDefaultAttendance
    ) {
      return null;
    }
    if (
      action.attendanceNavId &&
      !canAccessAttendanceNavItem(action.attendanceNavId, activeRole.id)
    ) {
      return null;
    }

    const moduleIds = action.moduleIds || [action.moduleId];
    const moduleId = moduleIds.find((id) => hasModuleAction(id, action.action));
    if (!moduleId) return null;

    let routeId = action.routeIds?.[moduleId] || action.routeId;
    if (routeId === "__default_attendance__") routeId = attendanceRoute;
    if (!routeId || routeId === "home") return null;

    return { ...action, moduleId, routeId };
  }).filter(Boolean);

  // Restrict to the active role's allowlist (when defined) and keep its order.
  const roleAllowlist = ROLE_QUICK_ACTION_ALLOWLIST[activeRole.id] || null;
  const quickActionPriority =
    roleAllowlist || ROLE_QUICK_ACTION_ORDER[activeRole.id] || [];
  const quickActionRank = (id) => {
    const index = quickActionPriority.indexOf(id);
    return index === -1 ? quickActionPriority.length : index;
  };
  const quickActions = quickActionsForRole
    .filter((action) => !roleAllowlist || roleAllowlist.includes(action.id))
    .slice()
    .sort((a, b) => quickActionRank(a.id) - quickActionRank(b.id))
    .slice(0, 6);

  // Super Admin: platform-level shortcuts only (no school modules).
  if (isSuperAdmin) {
    quickActions.length = 0;
    quickActions.push(
      { id: "sa-schools", label: "All Schools", icon: Briefcase, tone: "text-[#4834b8]", path: "/schools" },
      { id: "sa-add-school", label: "Add School", icon: ClipboardList, tone: "text-emerald-700", path: "/add-school" },
      { id: "sa-plans", label: "Subscription Plans", icon: CreditCard, tone: "text-amber-700", path: "/subscription-plan" },
      { id: "sa-access", label: "Access Control", icon: ShieldCheck, tone: "text-indigo-700", path: "/access-control" },
      { id: "sa-syllabus", label: "Syllabus Catalog", icon: BookOpen, tone: "text-rose-700", path: "/syllabus-catalog" },
      { id: "sa-marketing", label: "Marketing AI", icon: FileText, tone: "text-fuchsia-700", path: "/marketing" },
    );
  }

  const hasStudents = canOpenModule("student_management");
  const hasAdmissions = canOpenModule("admissions_registrations");
  const hasHostel = canOpenModule("hostel_management");
  const hasTransport =
    canOpenModule("transport_management") ||
    canOpenModule("bus_gps_tracking");
  const hasStaff = canOpenModule("teacher_management");
  const hasFees = canOpenModule("fee_management");
  const hasLibrary = canOpenModule("library");
  const hasAttendanceOverview =
    canOpenModule("attendance") && attendanceRoute !== "home";

  const overviewCards = [];

  if (hasStudents || hasAdmissions) {
    overviewCards.push({
      id: "students-admissions",
      title: hasStudents ? "Students" : "Registrations",
      icon: Users,
      iconTone: "text-[#4834b8]",
      value: hasStudents
        ? metricValue(counts.students)
        : metricValue(counts.registrations),
      detail: countsLoading
        ? "Loading live school counts..."
        : hasAdmissions
          ? `${metricValue(counts.registrations)} Registrations (${metricValue(counts.dueFollowUps)} follow-ups due)`
          : `${metricValue(counts.classes)} Classes - ${metricValue(counts.subjects)} Subjects`,
      detailTone: "text-amber-700",
      routeId: hasStudents ? "manage_student" : "registrations",
    });
  }

  if (hasHostel) {
    const hostelDetail = Number.isFinite(counts.hostels)
      ? `${counts.hostels} Hostel${counts.hostels === 1 ? "" : "s"}`
      : null;
    overviewCards.push({
      id: "hostel-overview",
      title: "Hostel",
      icon: GraduationCap,
      iconTone: "text-emerald-700",
      value: metricValue(counts.boarders),
      detail:
        hostelDetail ||
        (countsLoading ? "Loading live school counts..." : "Live data unavailable"),
      detailTone: "text-emerald-700",
      routeId: "module_hostel_management",
    });
  }

  if (hasTransport) {
    const fleetDetail = Number.isFinite(counts.buses)
      ? `${counts.buses} GPS Bus${counts.buses === 1 ? "" : "es"}`
      : null;
    overviewCards.push({
      id: "transport-fleet",
      title: "Transport & GPS Fleet",
      icon: Bus,
      iconTone: "text-amber-800",
      value: metricValue(counts.buses),
      detail:
        fleetDetail ||
        (countsLoading ? "Loading live school counts..." : "Live data unavailable"),
      detailTone: "text-emerald-700",
      routeId: "module_transport_management",
    });
  }

  if (hasStaff) {
    overviewCards.push({
      id: "staff-directory",
      title: "Staff & Teachers",
      icon: Briefcase,
      iconTone: "text-emerald-700",
      value: metricValue(counts.staff),
      detail: "Teaching & non-teaching directory",
      detailTone: "text-emerald-700",
      routeId: "staff_panel",
    });
  }

  if (hasFees) {
    overviewCards.push({
      id: "fee-desk",
      title: "Fee Desk",
      icon: CreditCard,
      iconTone: "text-emerald-700",
      value: metricValue(counts.feeDefaulters),
      detail: "Fee defaulters to follow up",
      detailTone: "text-rose-600",
      routeId: "module_fee_management",
      subTab: "defaulters",
    });
  }

  if (hasLibrary) {
    overviewCards.push({
      id: "library",
      title: "Library",
      icon: BookOpen,
      iconTone: "text-rose-700",
      value: metricValue(counts.books),
      detail: "Titles in catalog",
      detailTone: "text-rose-700",
      routeId: "module_library",
    });
  }

  if (hasAttendanceOverview && !hasStudents) {
    overviewCards.push({
      id: "attendance",
      title: "Attendance",
      icon: CalendarCheck,
      iconTone: "text-teal-700",
      value: "Today",
      detail: "Open your attendance portal",
      detailTone: "text-teal-700",
      routeId: attendanceRoute,
    });
  }

  // Reminders follow the same actor permissions as the module grid. A role
  // that cannot open a module must not see its alert or its navigation chip.
  const reminderToneClasses = {
    amber:
      "bg-amber-50 hover:bg-amber-100 border-amber-200 text-amber-900",
    blue: "bg-blue-50 hover:bg-blue-100 border-blue-200 text-blue-900",
    rose: "bg-rose-50 hover:bg-rose-100 border-rose-200 text-rose-800",
    indigo:
      "bg-indigo-50 hover:bg-indigo-100 border-indigo-200 text-[#4834b8]",
    teal: "bg-teal-50 hover:bg-teal-100 border-teal-200 text-teal-800",
  };
  const reminders = [];

  if (hasFees && counts.feeDefaulters > 0) {
    reminders.push({
      id: "fee-defaulters",
      label: `${counts.feeDefaulters} Fee Defaulters`,
      routeId: "module_fee_management",
      subTab: "defaulters",
      tone: "rose",
    });
  }

  const roleManagementPath = basePath?.startsWith("/staff")
    ? "/staff/staff-roles"
    : "/school/staff-roles";

  const activityIconFor = (type) => {
    switch (type) {
      case "exam":
      case "class_test":
        return ClipboardCheck;
      case "homework":
      case "assignment":
        return NotebookPen;
      case "event":
        return CalendarDays;
      case "notice":
        return Bell;
      default:
        return Bell;
    }
  };

  const navigateToModule = (routeId, subTab) => {
    navigate(
      resolveDashboardPath({
        routeId,
        subTab,
        basePath,
        roleId: activeRole.id,
      }),
    );
  };

  const openAllMenus = () => {
    if (onOpenAllMenus) {
      onOpenAllMenus();
      return;
    }
    navigate(`${location.pathname}?view=menus`);
  };

  const actorLabel = activeStaffMember
    ? `${activeStaffMember.name || "Staff"} (${activeRole.title})`
    : activeRole.title;

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-5 space-y-6">
      {/* Operational & scientific overview */}
      <section
        aria-label="Operational and scientific ERP overview"
        data-testid="home-scientific-overview"
        className="space-y-3"
      >
        {countsLoading && (
          <p
            data-testid="home-live-data-loading"
            className="text-[11px] font-semibold text-slate-500"
          >
            Loading live school data…
          </p>
        )}
        {/* Today's tasks & two-click quick actions — filtered by active role */}
        {(visibleTaskMetrics.length > 0 ||
          quickActions.length > 0 ||
          canManageAccessControl) && (
          <div
            data-testid="home-todays-tasks-bar"
            className="bg-white border border-slate-200 rounded-xl p-4 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Today&apos;s Academic Tasks &amp; 2-Click Quick Actions
                </h2>
                <p className="text-xs text-slate-500">
                  Start any daily teaching or school office task in one click — no technical setup needed.
                </p>
              </div>
              {canManageAccessControl && (
                <button
                  type="button"
                  data-testid="home-manage-role-cards"
                  onClick={() => navigate(roleManagementPath)}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-[11px] font-semibold text-slate-600 transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-[#4834b8]"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Manage role-based cards
                </button>
              )}
              {activeRole.id !== "student_parent" &&
                visibleTaskMetrics.length > 0 && (
                  <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 font-mono tabular-nums">
                    {visibleTaskMetrics.map((metric, index) => (
                      <span key={metric.label} className="inline-flex items-center gap-3">
                        {index > 0 && <span aria-hidden="true">·</span>}
                        <span>
                          {metric.label}:{" "}
                          <strong className="text-slate-900">{metric.value}</strong>
                        </span>
                      </span>
                    ))}
                  </div>
                )}
            </div>

            {priorityItems.length > 0 && (
              <div data-testid="home-priority-activities" className="space-y-1.5">
                <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                  Priority for you
                </p>
                <div className="flex flex-wrap gap-2 text-xs">
                  {priorityItems.map((item) => {
                    const ActivityIcon = activityIconFor(item.type);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        data-testid={`priority-activity-${item.type}`}
                        onClick={() => navigate(item.path)}
                        title={[item.typeLabel, item.title, item.detail]
                          .filter(Boolean)
                          .join(": ")}
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-semibold transition hover:brightness-95 ${
                          ACTIVITY_BUCKET_CLASSES[item.bucket] ||
                          "bg-slate-50 text-slate-700 border-slate-200"
                        }`}
                      >
                        <span className="text-[9px] font-extrabold uppercase opacity-80">
                          {ACTIVITY_BUCKET_LABELS[item.bucket]}
                        </span>
                        <span className="opacity-50">·</span>
                        <ActivityIcon className="w-3 h-3 shrink-0" />
                        <span>{item.typeLabel}:</span>
                        <span className="max-w-[200px] truncate">
                          {item.title}
                        </span>
                        {item.bucket === "week" && (
                          <span className="text-[9px] opacity-70">
                            {fmtActivityDate(item.date)}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
            {activeRole.id === "student_parent" &&
              priorityItems.length === 0 && (
                <p
                  data-testid="home-priority-activities-empty"
                  className="text-xs text-slate-500"
                >
                  No events, homework or updates for today, tomorrow or this week.
                </p>
              )}

            {quickActions.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-2.5 text-xs">
                {quickActions.map((action) => {
                  const ActionIcon = action.icon;
                  return (
                    <button
                      key={action.id}
                      type="button"
                      data-testid={action.testId}
                      onClick={() =>
                        action.path
                          ? navigate(action.path)
                          : navigateToModule(action.routeId, action.subTab)
                      }
                      className={buttonClass}
                    >
                      <ActionIcon
                        className={`w-4 h-4 ${action.tone} shrink-0`}
                      />
                      <span className="truncate">{action.label}</span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-slate-500">
                No quick actions are enabled for {actorLabel}.
              </p>
            )}
          </div>
        )}

        {/* Fee alerts stay on top; school-reminder and lab-alert chips were removed. */}
        {reminders.length > 0 && (
          <div
            data-testid="home-pending-reminders"
            className="bg-white border border-slate-200 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
          >
            <div className="flex items-center gap-2 font-bold text-slate-800">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              <span>Fee Alerts:</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {reminders.map((reminder) => (
                <button
                  key={reminder.id}
                  type="button"
                  data-testid={`reminder-${reminder.id}`}
                  onClick={() => navigateToModule(reminder.routeId, reminder.subTab)}
                  className={`px-2.5 py-1 rounded-lg border font-semibold cursor-pointer ${reminderToneClasses[reminder.tone]}`}
                >
                  {reminder.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Module launcher directory */}
      <section aria-label="Module launcher directory" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-xs font-bold tracking-wider uppercase text-slate-500">
              All Modules
            </h1>
            <span className="text-xs text-slate-400" aria-hidden="true">
              ·
            </span>
            <span className="text-xs font-medium text-slate-600">
              Showing permissions for{" "}
              <strong className="text-slate-900">{actorLabel}</strong>
            </span>
            <button
              type="button"
              onClick={openAllMenus}
              className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-bold text-slate-700 cursor-pointer"
            >
              All menus
            </button>
          </div>

          <div className="flex items-center gap-3">
            <div
              role="tablist"
              aria-label="Filter modules by domain group"
              className="hidden md:flex items-center gap-1 bg-white border border-slate-200 p-1 rounded-lg"
            >
              {GROUP_FILTERS.map((group) => (
                <button
                  key={group}
                  type="button"
                  role="tab"
                  aria-selected={groupFilter === group}
                  onClick={() => setGroupFilter(group)}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                    groupFilter === group
                      ? "bg-[#4834b8] text-white"
                      : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
                  }`}
                >
                  {group}
                </button>
              ))}
            </div>

            <span
              data-testid="home-modules-count"
              className="text-sm font-bold font-mono tabular-nums text-[#4834b8]"
            >
              {filteredModules.length}
            </span>
          </div>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            placeholder="Search modules..."
            aria-label="Search modules"
            className="w-full pl-11 pr-20 py-2.5 bg-white border border-slate-200 rounded-xl text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#4834b8] focus:ring-2 focus:ring-indigo-100 transition"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-500 hover:text-slate-800 px-2 py-1 cursor-pointer"
            >
              Clear
            </button>
          )}
        </div>

        <div className="flex md:hidden items-center gap-1 overflow-x-auto pb-1">
          {GROUP_FILTERS.map((group) => (
            <button
              key={group}
              type="button"
              onClick={() => setGroupFilter(group)}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                groupFilter === group
                  ? "bg-[#4834b8] text-white"
                  : "bg-white border border-slate-200 text-slate-600"
              }`}
            >
              {group}
            </button>
          ))}
        </div>

        {filteredModules.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-3">
            <div className="text-sm font-bold text-slate-900">
              {permittedModules.length === 0
                ? `No ERP modules are enabled for "${actorLabel}".`
                : `No permitted modules match "${searchQuery}".`}
            </div>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              {permittedModules.length === 0
                ? "Enable at least View access on modules in Access Control or switch to another role/user."
                : "Try clearing the search box or choosing All groups to view available ERP modules."}
            </p>
            <div className="flex items-center justify-center gap-2 pt-1">
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery("");
                    setGroupFilter("All");
                  }}
                  className="px-4 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  Reset Filters
                </button>
              )}
              {canManageAccessControl && (
                <button
                  type="button"
                  onClick={() => navigateToModule("access_control")}
                  className="px-4 py-2 rounded-lg bg-[#4834b8] text-white text-xs font-bold cursor-pointer"
                >
                  Open Access Control
                </button>
              )}
            </div>
          </div>
        ) : (
          <div
            data-testid="home-module-grid"
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
          >
            {filteredModules.map((module) => {
              const style = MODULE_VISUAL_STYLES[module.id] || {
                icon: Layers,
                bg: "bg-slate-100",
                fg: "text-slate-700",
              };
              const IconComp = style.icon;
              const badgeCount = countBadgeByModule[module.id];
              const summaryLabel = getModuleActionSummaryLabel(
                effectivePermissions[module.id],
              );
              const allowedSubLinks = (module.subLinks || []).filter((subLink) => {
                if (subLink.routeId?.startsWith("attendance_")) {
                  return canAccessAttendanceNavItem(subLink.routeId, activeRole.id);
                }
                if (!subLink.actionHint) return true;
                return canPerformDashboardActionForActor(
                  activeRole.id,
                  module.id,
                  subLink.actionHint,
                  userOverrides,
                  activeActorStaffId,
                );
              });
              const isExpanded = expandedModuleId === module.id;
              const resolvedCardRoute =
                module.id === "attendance"
                  ? getDefaultAttendanceRouteForActor(activeRole.id)
                  : module.routeId;

              return (
                <div
                  key={module.id}
                  data-testid={`module-card-${module.id}`}
                  className="bg-white border border-slate-200/90 hover:border-indigo-300 rounded-2xl p-4 flex flex-col items-center text-center transition-colors relative"
                >
                  <button
                    type="button"
                    onClick={() => navigateToModule(resolvedCardRoute)}
                    className="group flex flex-col items-center w-full cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4834b8] rounded-xl py-1"
                  >
                    <div className="relative inline-flex items-center justify-center mb-3">
                      <div
                        className={`w-14 h-14 rounded-xl ${style.bg} ${style.fg} flex items-center justify-center transition-transform duration-150 group-hover:scale-105`}
                      >
                        <IconComp className="w-7 h-7" />
                      </div>
                      {typeof badgeCount === "number" && (
                        <span
                          className={`absolute -top-2 -right-2.5 min-w-[24px] h-6 px-1.5 rounded-full ${
                            style.badgeBg || "bg-[#4834b8]"
                          } text-white text-[11px] font-bold font-mono tabular-nums flex items-center justify-center border-2 border-white`}
                        >
                          {badgeCount}
                        </span>
                      )}
                    </div>

                    <div className="text-[15px] font-bold text-slate-900 group-hover:text-[#4834b8] transition-colors">
                      {module.id === "homework"
                        ? "Student Work"
                        : module.shortLabel}
                    </div>
                    <div className="text-xs text-slate-500 mt-1 line-clamp-1">
                      {module.id === "homework"
                        ? "Daily Classroom · Homework, Assignments & Projects"
                        : module.id === "exam_management"
                          ? "Exams · BSER Marks & Report Cards"
                          : `${module.group} · ${summaryLabel}`}
                    </div>
                  </button>

                  {allowedSubLinks.length > 0 && (
                    <div className="mt-2.5 w-full flex flex-col items-center">
                      <button
                        type="button"
                        aria-expanded={isExpanded}
                        onClick={() =>
                          setExpandedModuleId((previous) =>
                            previous === module.id ? null : module.id,
                          )
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-bold tracking-wide text-[#4834b8] hover:bg-indigo-50 cursor-pointer uppercase"
                      >
                        <span>Open</span>
                        <ChevronDown
                          className={`w-3.5 h-3.5 transition-transform ${
                            isExpanded ? "rotate-180" : ""
                          }`}
                        />
                      </button>

                      {isExpanded && (
                        <div className="mt-2 w-full border-t border-slate-100 pt-2 space-y-1 text-left">
                          {allowedSubLinks.map((subLink) => (
                            <button
                              key={subLink.label}
                              type="button"
                              onClick={() =>
                                navigateToModule(
                                  subLink.routeId || module.routeId,
                                  subLink.subjectTab || subLink.moduleSubTab,
                                )
                              }
                              className="w-full px-3 py-1.5 rounded-lg text-xs font-medium text-slate-700 hover:text-[#4834b8] hover:bg-indigo-50/70 flex items-center justify-between cursor-pointer transition"
                            >
                              <span>{subLink.label}</span>
                              <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};

export const HomeDashboardPage = ({ legacy, basePath }) => {
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();

  if (searchParams.get("view") === "menus") {
    const LegacyMenu = legacy;
    return <LegacyMenu />;
  }

  return (
    <ReferenceHomeDashboard
      basePath={basePath}
      onOpenAllMenus={() => navigate(`${location.pathname}?view=menus`)}
    />
  );
};

export default ReferenceHomeDashboard;
