import { getDefaultAttendanceRouteForActor } from "../constants/referenceDashboard.js";

const MENU_PATHS = {
  "": "/menu",
  "/school": "/school/menu",
  "/teacher": "/teacher/menu",
  "/staff": "/staff/menu",
  "/student": "/student/menu",
  "/parent": "/parent/menu",
};

const SCHOOL_PATHS = {
  home: "/school/menu",
  manage_student: "/school/students",
  admission_form: "/school/admission-form",
  registrations: "/school/registrations",
  subject_master: "/school/classes-subjects",
  staff_panel: "/school/staff-and-teachers",
  student_reports: "/school/reports",
  access_control: "/school/access-control",
  attendance_dashboard: "/school/attendance/dashboard",
  attendance_my_portal: "/school/attendance/student",
  attendance_student: "/school/attendance/student",
  attendance_staff: "/school/staff-attendance",
  attendance_transport: "/school/transport-attendance",
  attendance_hostel: "/school/hostel-attendance",
  attendance_hostel_outing: "/school/hostel-outing",
  module_timetable: "/school/timetable",
  module_syllabus: "/school/syllabus",
  module_exam_management: "/school/exam-scheduler",
  module_homework: "/school/class-test",
  module_assignments: "/school/class-test",
  module_diary: "/school/diary",
  module_certificates: "/school/certificates",
  module_fee_management:
    "/school/fee-management-new?tab=overview",
  module_payroll_accounts: "/school/staff-attendance",
  module_school_commerce: "/school/commerce-suite",
  module_transport_management: "/school/transport",
  module_bus_gps_tracking: "/school/transport-gps",
  module_hostel_management: "/school/hostel",
  module_library: "/school/library",
  module_house_allocation: "/school/house",
  module_inventory_assets: "/school/commerce/inventory",
  module_parent_communication: "/school/notice",
  student_reports_route: "/school/reports",
};

const SUB_TAB_PATHS = {
  "/school": {
    subject_master: {
      class_structure: "/school/classes-subjects",
      subjects_master: "/school/subjects-master",
      optional_groups: "/school/optional-groups",
      teachers_assignment: "/school/teachers-assignment",
    },
    module_exam_management: {
      scheduler: "/school/exam-scheduler",
      papers: "/school/exam-papers",
      marks_entry: "/school/exam-marks-entry",
      marks_grid: "/school/exam-marks-entry",
      result_sheet: "/school/exam-marks",
      class_tests: "/school/class-test",
    },
    module_fee_management: {
      collect_fee:
        "/school/fee-management-new?tab=collection&screen=collect",
      fee_structure:
        "/school/fee-management-new?tab=configuration&screen=structure",
      fee_history:
        "/school/fee-management-new?tab=collection&screen=payments",
      defaulters: "/school/fee-management-new?tab=reports",
      reference_workspace:
        "/school/fee-management-new?tab=overview",
      mis_fee_overview:
        "/school/fee-management-new?tab=reports",
      gateway_reports:
        "/school/fee-management-new?tab=reports",
    },
    module_certificates: {
      generator: "/school/certificates",
      issued_register: "/school/certificates",
      documents_matrix: "/school/documents",
    },
    module_transport_management: {
      fleet_buses: "/school/transport-bus",
      routes_stops: "/school/transport-route",
      drivers_vendors: "/school/transport-driver",
      vendor_manage: "/school/transport-vendor",
      transport_fleet: "/school/transport",
      gps_tracking: "/school/transport-gps",
    },
    module_house_allocation: {
      houses: "/school/house",
      gatepass: "/school/gatepass",
    },
    module_inventory_assets: {
      projects: "/school/commerce/inventory",
      labs_samples: "/school/commerce/inventory",
      experiments: "/school/commerce/inventory",
      reagents_inventory: "/school/commerce/inventory",
      equipment_calibration: "/school/commerce/inventory",
      qc_testing: "/school/commerce/inventory",
      sops_audit: "/school/commerce/inventory",
    },
    module_parent_communication: {
      notices: "/school/notice",
      calendar: "/school/calendar",
      events: "/school/event",
      smart_notifications: "/school/smart-notifications",
      messages_groups: "/school/messages",
    },
    module_timetable: {
      class_grid: "/school/timetable",
      proxy_teacher: "/school/proxy-teacher",
      teacher_workload: "/school/timetable",
      proxy_mgmt: "/school/proxy-teacher",
    },
    student_reports: {
      subject_optional: "/school/reports",
      admission_enquiry: "/school/admission-reports",
      fee_defaulters: "/school/defaulters",
    },
  },
};

const TEACHER_PATHS = {
  home: "/teacher/menu",
  manage_student: "/teacher/students",
  admission_form: "/teacher/students",
  subject_master: "/teacher/class",
  staff_panel: "/teacher/menu",
  student_reports: "/teacher/report-card",
  access_control: "/teacher/menu",
  attendance_dashboard: "/teacher/attendance/report",
  attendance_my_portal: "/teacher/attendance/my",
  attendance_student: "/teacher/attendance/mark",
  attendance_staff: "/teacher/attendance/my",
  attendance_transport: "/teacher/attendance/my",
  attendance_hostel: "/teacher/attendance/my",
  attendance_hostel_outing: "/teacher/attendance/my",
  module_timetable: "/teacher/timetable",
  module_syllabus: "/teacher/syllabus",
  module_exam_management: "/teacher/exam",
  module_homework: "/teacher/assignment",
  module_assignments: "/teacher/assignment",
  module_diary: "/teacher/diary",
  module_certificates: "/teacher/students",
  module_fee_management: "/teacher/menu",
  module_payroll_accounts: "/teacher/menu",
  module_school_commerce: "/teacher/menu",
  module_transport_management: "/teacher/menu",
  module_bus_gps_tracking: "/teacher/menu",
  module_hostel_management: "/teacher/menu",
  module_library: "/teacher/menu",
  module_house_allocation: "/teacher/group",
  module_inventory_assets: "/teacher/menu",
  module_parent_communication: "/teacher/notice",
};

const STAFF_PATHS = {
  home: "/staff/menu",
  manage_student: "/staff/students",
  admission_form: "/staff/admission-form",
  registrations: "/staff/registrations",
  subject_master: "/staff/syllabus",
  staff_panel: "/staff/staff",
  student_reports: "/staff/reports",
  access_control: "/staff/staff-roles",
  attendance_dashboard: "/staff/attendance/manage",
  attendance_my_portal: "/staff/attendance",
  attendance_student: "/staff/attendance/manage",
  attendance_staff: "/staff/attendance/manage",
  attendance_transport: "/staff/transport-attendance",
  attendance_hostel: "/staff/hostel",
  attendance_hostel_outing: "/staff/gatepass",
  module_timetable: "/staff/timetable",
  module_syllabus: "/staff/syllabus",
  module_exam_management: "/staff/exams",
  module_homework: "/staff/assignments",
  module_assignments: "/staff/assignments",
  module_diary: "/staff/diary",
  module_certificates: "/staff/documents",
  module_fee_management: "/staff/fee-management-new?tab=overview",
  module_payroll_accounts: "/staff/attendance/manage",
  module_school_commerce: "/staff/menu",
  module_transport_management: "/staff/transport",
  module_bus_gps_tracking: "/staff/transport",
  module_hostel_management: "/staff/hostel",
  module_library: "/staff/library",
  module_house_allocation: "/staff/house",
  module_inventory_assets: "/staff/menu",
  module_parent_communication: "/staff/notice",
};

const STUDENT_PATHS = {
  home: "/student/menu",
  manage_student: "/student/menu",
  subject_master: "/student/timetable",
  student_reports: "/student/report-card",
  attendance_dashboard: "/student/attendance",
  attendance_my_portal: "/student/attendance",
  attendance_student: "/student/attendance",
  attendance_staff: "/student/menu",
  attendance_transport: "/student/menu",
  attendance_hostel: "/student/menu",
  attendance_hostel_outing: "/student/menu",
  module_timetable: "/student/timetable",
  module_syllabus: "/student/syllabus-books",
  module_exam_management: "/student/exam-result",
  module_homework: "/student/assignment",
  module_assignments: "/student/assignment",
  module_diary: "/student/diary",
  module_certificates: "/student/menu",
  module_fee_management: "/student/menu",
  module_payroll_accounts: "/student/menu",
  module_school_commerce: "/student/menu",
  module_transport_management: "/student/menu",
  module_bus_gps_tracking: "/student/menu",
  module_hostel_management: "/student/menu",
  module_library: "/student/library",
  module_house_allocation: "/student/group",
  module_inventory_assets: "/student/menu",
  module_parent_communication: "/student/notice",
};

const PARENT_PATHS = {
  home: "/parent/menu",
  manage_student: "/parent/student",
  subject_master: "/parent/notice",
  student_reports: "/parent/exam-result",
  attendance_dashboard: "/parent/attendance",
  attendance_my_portal: "/parent/attendance",
  attendance_student: "/parent/attendance",
  attendance_staff: "/parent/menu",
  attendance_transport: "/parent/transport",
  attendance_hostel: "/parent/hostel-visit",
  attendance_hostel_outing: "/parent/gatepass",
  module_timetable: "/parent/notice",
  module_syllabus: "/parent/syllabus-books",
  module_exam_management: "/parent/exam-result",
  module_homework: "/parent/assignment",
  module_assignments: "/parent/assignment",
  module_diary: "/parent/diary",
  module_certificates: "/parent/menu",
  module_fee_management: "/parent/fees",
  module_payroll_accounts: "/parent/menu",
  module_school_commerce: "/parent/store",
  module_transport_management: "/parent/transport",
  module_bus_gps_tracking: "/parent/transport",
  module_hostel_management: "/parent/hostel-visit",
  module_library: "/parent/menu",
  module_house_allocation: "/parent/gatepass",
  module_inventory_assets: "/parent/menu",
  module_parent_communication: "/parent/notice",
};

const SUPER_ADMIN_PATHS = {
  home: "/menu",
  access_control: "/access-control",
  staff_panel: "/schools",
  student_reports: "/platform-analytics",
  module_certificates: "/syllabus-catalog",
  module_inventory_assets: "/syllabus-catalog",
};

const ROUTE_MAPS = {
  "": SUPER_ADMIN_PATHS,
  "/school": SCHOOL_PATHS,
  "/teacher": TEACHER_PATHS,
  "/staff": STAFF_PATHS,
  "/student": STUDENT_PATHS,
  "/parent": PARENT_PATHS,
};

export const resolveDashboardPath = ({
  routeId,
  subTab,
  basePath = "/school",
  roleId = "school_admin",
}) => {
  const base = ROUTE_MAPS[basePath] ? basePath : "/school";
  const fallback = MENU_PATHS[base] || "/menu";
  let resolvedRouteId = routeId;

  if (routeId === "module_attendance") {
    if (subTab === "daily_mark" || subTab === "student_leaves") {
      resolvedRouteId = "attendance_student";
    } else if (subTab === "staff_leaves") {
      resolvedRouteId = "attendance_staff";
    } else {
      resolvedRouteId = getDefaultAttendanceRouteForActor(roleId);
    }
  }

  if (resolvedRouteId === "home") return fallback;

  const subTabPath = SUB_TAB_PATHS[base]?.[resolvedRouteId]?.[subTab];
  if (subTabPath) return subTabPath;

  return ROUTE_MAPS[base][resolvedRouteId] || fallback;
};

export default resolveDashboardPath;
