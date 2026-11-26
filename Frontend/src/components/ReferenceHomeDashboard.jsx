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
  Gauge,
  GraduationCap,
  Layers,
  MapPin,
  Microscope,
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
import {
  useDashboardRole,
} from "../context/DashboardRoleContext.jsx";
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

const DEFAULT_COUNTS = {
  students: 363,
  registrations: 10,
  staff: 19,
  classes: 7,
  subjects: 26,
  dueFollowUps: 3,
  timetableSlots: null,
  homework: null,
  diary: null,
  hostels: null,
  boarders: null,
  buses: null,
  books: null,
  feeDefaulters: null,
};

const SCIENCE_SUMMARY = {
  activeProjectsCount: 3,
  activeSamplesCount: 4,
  lockedApprovedExperimentsCount: 2,
  operationalLabsCount: 4,
  lowStockReagentsCount: 2,
  calibrationDueEquipmentCount: 1,
  pendingQcVerificationsCount: 1,
  pendingProjectApprovalsCount: 1,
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
    label: "Student Work",
    icon: NotebookPen,
    tone: "text-orange-700",
    moduleIds: ["homework", "assignments"],
    action: "create",
    routeIds: { homework: "module_homework", assignments: "module_assignments" },
  },
  {
    id: "timetable",
    testId: "quick-action-timetable",
    label: "Timetable & Proxy",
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
    id: "science-labs",
    testId: "quick-action-science-labs",
    label: "Science Lab Overview",
    icon: FlaskConical,
    tone: "text-[#4834b8]",
    moduleId: "inventory_assets",
    action: "view",
    routeId: "module_inventory_assets",
    subTab: "projects",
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
];

export const ReferenceHomeDashboard = ({ basePath = "/school", onOpenAllMenus }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const {
    activeRole,
    activeStaffMember,
    activeActorStaffId,
    userOverrides,
  } = useDashboardRole();

  const [searchQuery, setSearchQuery] = useState("");
  const [groupFilter, setGroupFilter] = useState("All");
  const [expandedModuleId, setExpandedModuleId] = useState(null);
  const [counts, setCounts] = useState(DEFAULT_COUNTS);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      const permissions = getEffectiveDashboardPermissions(
        activeRole.id,
        userOverrides,
        activeActorStaffId,
      );
      const can = (moduleId, action = "view") =>
        Boolean(permissions[moduleId]?.[action]);

      const [studentsRes, registrationsRes, staffRes, classesRes, subjectsRes] =
        await Promise.allSettled([
          api.get("/students"),
          api.get("/registrations"),
          api.get("/staff"),
          api.get("/classes/all"),
          api.get("/subjects/all"),
        ]);

      if (cancelled) return;

      const value = (result, fallback) =>
        result?.status === "fulfilled"
          ? extractList(result.value?.data).length
          : fallback;
      const registrations = extractList(
        registrationsRes?.status === "fulfilled"
          ? registrationsRes.value?.data
          : [],
      );
      const classList = extractList(
        classesRes?.status === "fulfilled" ? classesRes.value?.data : [],
      );
      const ids = classList
        .map((item) => item?._id || item?.id)
        .filter(Boolean)
        .map(String);

      const nextCounts = {
        students: value(studentsRes, DEFAULT_COUNTS.students),
        registrations:
          registrationsRes?.status === "fulfilled"
            ? registrations.length
            : DEFAULT_COUNTS.registrations,
        staff: value(staffRes, DEFAULT_COUNTS.staff),
        classes: classList.length || DEFAULT_COUNTS.classes,
        subjects: value(subjectsRes, DEFAULT_COUNTS.subjects),
        dueFollowUps:
          registrationsRes?.status === "fulfilled"
            ? countDueFollowUps(registrations)
            : DEFAULT_COUNTS.dueFollowUps,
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
      if (
        (can("homework") || can("assignments")) &&
        !cancelled
      ) {
        const homeworkRes = await api
          .get("/homework/school")
          .catch(() => null);
        if (!cancelled && homeworkRes) {
          nextCounts.homework = extractList(homeworkRes.data).length;
        }
      }

      if (can("diary") && !cancelled) {
        const diaryRes = await api.get("/diary").catch(() => null);
        if (!cancelled && diaryRes) {
          nextCounts.diary = extractList(diaryRes.data).length;
        }
      }

      if (can("timetable") && ids.length > 0 && !cancelled) {
        const timetableResults = await Promise.allSettled(
          ids.slice(0, 20).map((classId) => api.get(`/timetable/${classId}`)),
        );
        nextCounts.timetableSlots = timetableResults.reduce((total, result) => {
          if (result.status !== "fulfilled") return total;
          const assignments = result.value?.data?.data?.assignments;
          return total + (Array.isArray(assignments) ? assignments.length : 0);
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

      if (can("fee_management") && !cancelled) {
        const defaultersRes = await api
          .get("/fees/defaulters")
          .catch(() => null);
        if (defaultersRes) {
          nextCounts.feeDefaulters = extractList(defaultersRes.data).length;
        }
      }

      if (!cancelled) setCounts(nextCounts);
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [activeRole.id, userOverrides, activeActorStaffId]);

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
          canAccessDashboardModuleForActor(
            activeRole.id,
            module.id,
            userOverrides,
            activeActorStaffId,
          ),
      ),
    [activeRole.id, userOverrides, activeActorStaffId],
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

  const canViewScienceLabs = canAccessDashboardModuleForActor(
    activeRole.id,
    "inventory_assets",
    userOverrides,
    activeActorStaffId,
  );

  const countBadgeByModule = {
    student_management: counts.students,
    admissions_registrations: counts.registrations,
    classes_sections: counts.classes,
    subjects_groups: counts.subjects,
    teacher_management: counts.staff,
    hostel_management: 34,
    inventory_assets:
      SCIENCE_SUMMARY.activeProjectsCount + SCIENCE_SUMMARY.activeSamplesCount,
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
  addTaskMetric("timetable", "Timetable Slots", counts.timetableSlots);
  addTaskMetric("homework", "Homework", counts.homework);
  addTaskMetric("diary", "Diary Notices", counts.diary);
  addTaskMetric("student_management", "Students", counts.students);
  addTaskMetric("classes_sections", "Classes", counts.classes);
  addTaskMetric("subjects_groups", "Subjects", counts.subjects);
  if (counts.dueFollowUps > 0) {
    addTaskMetric(
      "admissions_registrations",
      "Follow-ups Due",
      counts.dueFollowUps,
    );
  }
  const visibleTaskMetrics = taskMetrics.slice(0, 4);

  const quickActions = QUICK_ACTION_CATALOG.map((action) => {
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
  })
    .filter(Boolean)
    .slice(0, 6);

  const hasStudents = canOpenModule("student_management");
  const hasAdmissions = canOpenModule("admissions_registrations");
  const hasScience = canOpenModule("inventory_assets");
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
      title: hasStudents
        ? "Students & Direct Admissions"
        : "Direct Admissions",
      icon: Users,
      iconTone: "text-[#4834b8]",
      value: hasStudents ? counts.students : counts.registrations,
      detail: hasAdmissions
        ? `${counts.registrations} Without-Exam Leads (${counts.dueFollowUps} Due)`
        : `${counts.classes} Classes · ${counts.subjects} Subjects`,
      detailTone: "text-amber-700",
      routeId: hasStudents ? "manage_student" : "registrations",
    });
  }

  if (hasScience) {
    overviewCards.push(
      {
        id: "science-projects",
        title: "Science Labs & Research Projects",
        icon: Microscope,
        iconTone: "text-[#4834b8]",
        value: SCIENCE_SUMMARY.activeProjectsCount,
        detail: `${SCIENCE_SUMMARY.activeSamplesCount} Samples · ${SCIENCE_SUMMARY.lockedApprovedExperimentsCount} SI Locked`,
        detailTone: "text-[#4834b8]",
        routeId: "module_inventory_assets",
        subTab: "projects",
      },
      {
        id: "reagents-qc",
        title: "SI Reagents & Calibration QC",
        icon: Gauge,
        iconTone: "text-teal-700",
        value: `${SCIENCE_SUMMARY.operationalLabsCount} Labs`,
        detail: `${SCIENCE_SUMMARY.lowStockReagentsCount} Low Stock · ${SCIENCE_SUMMARY.calibrationDueEquipmentCount} Cal. Due`,
        detailTone: "text-rose-600",
        routeId: "module_inventory_assets",
        subTab: "reagents_inventory",
      },
    );
  }

  if (hasHostel || hasTransport) {
    const hostelDetail =
      counts.hostels !== null
        ? `${counts.hostels} Hostel${counts.hostels === 1 ? "" : "s"}`
        : "3 Hostels";
    const fleetDetail =
      counts.buses !== null
        ? `${counts.buses} GPS Bus${counts.buses === 1 ? "" : "es"}`
        : null;
    overviewCards.push({
      id: "hostel-fleet",
      title:
        hasHostel && hasTransport
          ? "Hostel & GPS Fleet"
          : hasHostel
            ? "Hostel Boarders & Rooms"
            : "Transport & GPS Fleet",
      icon: hasHostel ? GraduationCap : Bus,
      iconTone: hasHostel ? "text-emerald-700" : "text-amber-800",
      value: hasHostel ? (counts.boarders ?? "…") : (counts.buses ?? "…"),
      detail: [hasHostel ? hostelDetail : null, fleetDetail]
        .filter(Boolean)
        .join(" · "),
      detailTone: "text-emerald-700",
      routeId: hasHostel
        ? "module_hostel_management"
        : "module_transport_management",
    });
  }

  if (hasStaff) {
    overviewCards.push({
      id: "staff-directory",
      title: "Staff & Teachers",
      icon: Briefcase,
      iconTone: "text-emerald-700",
      value: counts.staff,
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
      value: counts.feeDefaulters ?? "…",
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
      value: counts.books ?? "…",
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

  const visibleOverviewCards = overviewCards.slice(0, 4);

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

  if (counts.dueFollowUps > 0 && hasAdmissions) {
    reminders.push({
      id: "admission-follow-ups",
      label: `${counts.dueFollowUps} Direct Admission Follow-ups`,
      routeId: "registrations",
      tone: "amber",
    });
  }

  if (canOpenModule("timetable")) {
    reminders.push({
      id: "substitute-cover",
      label: "1 Active Substitute Cover",
      routeId: "module_timetable",
      subTab: "proxy_mgmt",
      tone: "blue",
    });
  }

  if (canViewScienceLabs) {
    reminders.push(
      {
        id: "reagent-alerts",
        label: `${SCIENCE_SUMMARY.lowStockReagentsCount + SCIENCE_SUMMARY.calibrationDueEquipmentCount} Reagent Batch / Expiry Alerts`,
        routeId: "module_inventory_assets",
        subTab: "reagents_inventory",
        tone: "rose",
      },
      {
        id: "calibration-due",
        label: `${SCIENCE_SUMMARY.calibrationDueEquipmentCount} Instrument Calibration Due`,
        routeId: "module_inventory_assets",
        subTab: "equipment_calibration",
        tone: "indigo",
      },
      {
        id: "qc-verification",
        label: `${SCIENCE_SUMMARY.pendingQcVerificationsCount} QC Verification · ${SCIENCE_SUMMARY.pendingProjectApprovalsCount} Project Approval`,
        routeId: "module_inventory_assets",
        subTab: "qc_testing",
        tone: "teal",
      },
    );
  }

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
        {visibleOverviewCards.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {visibleOverviewCards.map((card) => {
              const OverviewIcon = card.icon;
              return (
                <button
                  key={card.id}
                  type="button"
                  data-testid={`overview-card-${card.id}`}
                  onClick={() => navigateToModule(card.routeId, card.subTab)}
                  className="bg-white border border-slate-200 hover:border-indigo-300 rounded-2xl p-4 text-left transition cursor-pointer"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      {card.title}
                    </span>
                    <OverviewIcon className={`w-4 h-4 ${card.iconTone}`} />
                  </div>
                  <div className="mt-2 flex items-baseline justify-between">
                    <span className="text-2xl font-bold font-mono tabular-nums text-slate-900">
                      {card.value}
                    </span>
                    <span
                      className={`text-xs font-semibold ${card.detailTone}`}
                    >
                      {card.detail}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {/* Today's tasks & two-click quick actions — filtered by active role */}
        {(visibleTaskMetrics.length > 0 || quickActions.length > 0) && (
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
              {visibleTaskMetrics.length > 0 && (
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
                        navigateToModule(action.routeId, action.subTab)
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

        {/* Pending reminders & lab alerts — only for modules this role can open */}
        {reminders.length > 0 && (
          <div
            data-testid="home-pending-reminders"
            className="bg-white border border-slate-200 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
          >
            <div className="flex items-center gap-2 font-bold text-slate-800">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              <span>Pending School Reminders &amp; Lab Alerts:</span>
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
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4"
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
                  className="bg-white border border-slate-200/90 hover:border-indigo-300 rounded-2xl p-5 flex flex-col items-center text-center transition-colors relative"
                >
                  <button
                    type="button"
                    onClick={() => navigateToModule(resolvedCardRoute)}
                    className="group flex flex-col items-center w-full cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4834b8] rounded-xl py-1"
                  >
                    <div className="relative inline-flex items-center justify-center mb-3">
                      <div
                        className={`w-12 h-12 rounded-xl ${style.bg} ${style.fg} flex items-center justify-center transition-transform duration-150 group-hover:scale-105`}
                      >
                        <IconComp className="w-6 h-6" />
                      </div>
                      {typeof badgeCount === "number" && (
                        <span
                          className={`absolute -top-2 -right-2.5 min-w-[22px] h-[22px] px-1.5 rounded-full ${
                            style.badgeBg || "bg-[#4834b8]"
                          } text-white text-[10px] font-bold font-mono tabular-nums flex items-center justify-center border-2 border-white`}
                        >
                          {badgeCount}
                        </span>
                      )}
                    </div>

                    <div className="text-sm font-bold text-slate-900 group-hover:text-[#4834b8] transition-colors">
                      {module.id === "homework"
                        ? "Student Work"
                        : module.shortLabel}
                    </div>
                    <div className="text-[11.5px] text-slate-500 mt-1 line-clamp-1">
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

export const HomeDashboardPage = ({ legacy: LegacyMenu, basePath }) => {
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();

  if (searchParams.get("view") === "menus") {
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
