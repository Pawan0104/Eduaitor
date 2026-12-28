import { lazy, Suspense } from "react";
import { Routes, Route, Navigate, useLocation } from "react-router-dom";
import Login from "./components/Login";
import ForgotPassword from "./pages/ForgotPassword";
import ResetPassword from "./pages/ResetPassword";
import ProtectedRoute from "./components/ProtectedRoute";
import AdminLayout, { getMenuPath } from "./components/AdminLayout";
import { useAuth } from "./context/AuthContext";

import SuperAdminMenu from "./pages/SuperAdminMenu";
import PlatformAnalytics from "./pages/PlatformAnalytics";
import AccessControl from "./pages/AccessControl";
import Schools from "./pages/Schools";
import SchoolSubscription from "./pages/SchoolSubscription";
import SchoolView from "./components/SchoolView";
import SchoolDetail from "./pages/SchoolDetail";
import AddSchool from "./pages/AddSchool";
import FeeReceipt from "./pages/FeeReceipt";
import FinancialReport from "./pages/FinancialReport";
const FeeManagementNew = lazy(() => import("./pages/FeeManagementNew"));
const ModifiedFeeManagement = lazy(
  () => import("./pages/ModifiedFeeManagement"),
);
import SchoolCommerce from "./pages/SchoolCommerce";

import SchoolMenu from "./pages/SchoolMenu";
import Students from "./pages/Students";
import StudentDocuments from "./pages/StudentDocuments";
import StudentManagement from "./pages/StudentManagement";
import AdmissionFormSettings from "./pages/AdmissionFormSettings";
import AcademicSessions from "./pages/AcademicSessions";
import StudentView from "./components/StudentView";
import Teachers from "./pages/Teachers";
import TeacherManagement from "./pages/TeacherManagement";
import TeacherView from "./components/TeacherView";
import SectionManagement from "./pages/SectionManagement";
import StreamManagement from "./pages/StreamManagement";
import Class from "./pages/Class";
import ClassesSubjects from "./pages/ClassesSubjects";
import CompulsorySubjects from "./pages/CompulsorySubjects";
import OptionalGroups from "./pages/OptionalGroups";
import TeachersAssignment from "./pages/TeachersAssignment";
import FlowSimulator from "./pages/FlowSimulator";
import ClassView from "./components/ClassView";
import Subject from "./pages/Subject";
import SubjectsMaster from "./pages/SubjectsMaster";
import TimeTable from "./pages/TimeTable";
import Event from "./pages/Event";
import EventView from "./components/EventView";
import Notice from "./pages/Notice";
import Defaulters from "./pages/Defaulters";
import Transport from "./pages/Transport";
import DriverManagement from "./pages/DriverManagement";
import BusManagement from "./pages/BusManagement";
import BusGpsTracking from "./pages/BusGpsTracking";
import RouteManagement from "./pages/RouteManagement";
import TransportStops from "./pages/TransportStops";
import TransportAttendants from "./pages/TransportAttendants";
import TransportVendors from "./pages/TransportVendors";
import ExamCreate from "./pages/ExamCreate";
import ClassTest from "./pages/ClassTest";
import SmartExamScheduler from "./pages/SmartExamScheduler";
import ExamPapers from "./pages/ExamPapers";
import ProxyTeacher from "./pages/ProxyTeacher";
import LibraryManagement from "./pages/LibraryManagement";
import HostelManagement from "./pages/HostelManagement";
import HostelBuildings from "./pages/HostelBuildings";
import HostelRooms from "./pages/HostelRooms";
import HostelResidents from "./pages/HostelResidents";
import HostelVisitors from "./pages/HostelVisitors";
import HouseAllocation from "./pages/HouseAllocation";
import TeacherHouseAllocation from "./pages/TeacherHouseAllocation";
import CommerceSuite from "./pages/CommerceSuite";
import CommerceInventory from "./pages/CommerceInventory";
import CommerceStore from "./pages/CommerceStore";
import CommerceOrders from "./pages/CommerceOrders";
import Syllabus from "./pages/Syllabus";
import SyllabusCatalogAdmin from "./pages/SyllabusCatalogAdmin";
import SyllabusBooksViewer from "./pages/SyllabusBooksViewer";
import ClassAttendanceReportPrincipal from "./pages/ClassAttendanceReportPrincipal";
import AttendanceDashboard from "./pages/AttendanceDashboard";
import StudentAttendance from "./pages/StudentAttendance";
import StaffAttendanceHub from "./pages/StaffAttendanceHub";
import TransportAttendance from "./pages/TransportAttendance";
import BulkUpload from "./pages/BulkUpload";
import HostelAttendance from "./pages/HostelAttendance";
import HostelOuting from "./pages/HostelOuting";
import Calendar from "./pages/Calendar";
import Group from "./pages/Group";
import DiaryPrincipal from "./pages/DiaryPrincipal";
import TeacherPageProgress from "./pages/TeacherPageProgress";
import PrincipalResultView from "./pages/PrincipalResultView";
import StaffAttendance from "./pages/StaffAttendance";
import StaffSelfAttendance from "./pages/StaffSelfAttendance";
import StaffMenu from "./pages/StaffMenu";

import TeacherMenu from "./pages/TeacherMenu";
import TeacherStudents from "./pages/TeacherStudents";
import Assignment from "./pages/Assignment";
import AttendanceReportTeacher from "./pages/AttendanceReportTeacher";
import DiaryTeacher from "./pages/DiaryTeacher";
import TeacherAssignmentResult from "./pages/TeacherAssignmentResult";
import ReadTimetable from "./pages/ReadTimetable";
import TeacherExam from "./pages/TeacherExam";

import StudentMenu from "./pages/StudentMenu";
import ParentMenu from "./pages/ParentMenu";
import ParentAssignment from "./pages/ParentAssignment";
import ParentAssignmentResult from "./pages/ParentAssignmentResult";
import TeacherCalendar from "./pages/TeacherCalendar";
import ParentResultView from "./pages/ParentResultView";
import ReportCard from "./pages/ReportCard";
import IdCard from "./pages/IdCard";
import Certificates from "./pages/Certificates";
import CertificateSettings from "./pages/CertificateSettings";
import DiaryParent from "./pages/DiaryParent";
import ParentFee from "./pages/ParentFee";
import ParentStore from "./pages/ParentStore";
import AttendanceParent from "./pages/AttendanceParent";
import MyChild from "./pages/MyChild";
import ParentStudentCredentials from "./pages/ParentStudentCredentials";
import ParentLibrary from "./pages/ParentLibrary";
import ParentTransport from "./pages/ParentTransport";

import ChangePassword from "./components/ChangePassword";
import AccountSettings from "./pages/AccountSettings";
import NotificationPage from "./pages/NotificationPage";
import SmartNotifications from "./pages/smartNotifications/SmartNotifications";
import Blogs from "./pages/Blogs";
import BlogDetail from "./components/BlogDetail";
import ClassAttendanceMarking from "./pages/ClassAttendanceMarking";
import StudentAttendanceDetail from "./pages/StudentAttendanceDetail";
import StaffManagement from "./pages/StaffManagement";
import StaffAndTeachers from "./pages/StaffAndTeachers";
import AccessControlRbac from "./pages/AccessControlRbac";
import SchoolStaffRoles from "./pages/SchoolStaffRoles";
import SchoolSettings from "./pages/SchoolSettings";
import ParentGatepass from "./pages/ParentGatepass";
import ParentHostelVisit from "./pages/ParentHostelVisit";
import ParentHouse from "./pages/ParentHouse";
import ParentCertificates from "./pages/ParentCertificates";
import TeacherGatepass from "./pages/TeacherGatepass";
import ParentLeaveRequest from "./pages/ParentLeaveRequest";
import ManageLeaveRequests from "./pages/ManageLeaveRequests";
import LeaveTypesAdmin from "./pages/LeaveTypesAdmin";
import StaffLeaveAdmin from "./pages/StaffLeaveAdmin";
import StaffApplyLeave from "./pages/StaffApplyLeave";
import MessagesPage from "./pages/messagesingal/MessagePage";
import NewMessagePage from "./pages/messagesingal/NewMessagePage";
import ChatPage from "./pages/messagesingal/ChatPage";
import HelpSupport from "./pages/HelpSupport";
import MarketingDashboard from "./pages/marketing/MarketingDashboard";
import MarketingSuggestions from "./pages/marketing/MarketingSuggestions";
import MarketingCreate from "./pages/marketing/MarketingCreate";
import MarketingApprovals from "./pages/marketing/MarketingApprovals";
import MarketingAccounts from "./pages/marketing/MarketingAccounts";
import SuperAdminAutopilot from "./pages/marketing/SuperAdminAutopilot";
import OauthCallback from "./pages/marketing/OauthCallback";
import BulkStudentUpload from "./pages/BulkStudentUpload";
import LeadManagement from "./pages/LeadManagement";
import Registrations from "./pages/Registrations";
import AdmissionReports from "./pages/AdmissionReports";
import ReportsHub from "./pages/ReportsHub";
import PublicRegistration from "./pages/PublicRegistration";
import { HomeDashboardPage } from "./components/ReferenceHomeDashboard.jsx";

// message files -


const HomeRedirect = () => {
  const { user } = useAuth();
  const location = useLocation();
  if (!user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }
  return <Navigate to={getMenuPath(user.role, user.loginAs)} replace />;
};

const App = () => {
  return (
    <div className="bg-[rgb(var(--bg))] text-[rgb(var(--text))] min-h-screen">
      <Suspense fallback={null}>
        <Routes>
        {/* Public blog detail — no auth needed */}
        <Route path="/blogs/:id" element={<BlogDetail />} />

        {/* Login */}
        <Route path="/login" element={<Login />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/register/:token" element={<PublicRegistration />} />

        <Route
          path="/change-password"
          element={
            <ProtectedRoute
              allowedRoles={[
                "student_admin",
                "staff_admin",
                "teacher_admin",
                "school_admin",
              ]}
            >
              <ChangePassword />
            </ProtectedRoute>
          }
        />

        {/* Personal account settings — available to every signed-in role */}
        <Route
          path="/settings"
          element={
            <ProtectedRoute
              allowedRoles={[
                "super_admin",
                "student_admin",
                "staff_admin",
                "teacher_admin",
                "school_admin",
              ]}
            >
              <AdminLayout />
            </ProtectedRoute>
          }
        >
          <Route index element={<AccountSettings />} />
        </Route>

        {/* Protected Routes */}
        <Route
          path="/"
          element={
            <ProtectedRoute allowedRoles={["super_admin"]}>
              <AdminLayout />
            </ProtectedRoute>
          }
        >
          <Route
            path="menu"
            element={
              <HomeDashboardPage legacy={SuperAdminMenu} basePath="" />
            }
          />
          <Route path="dashboard" element={<Navigate to="/menu" replace />} />
          <Route path="platform-analytics" element={<PlatformAnalytics />} />
          <Route path="access-control" element={<AccessControl />} />
          <Route path="schools" element={<Schools />} />
          <Route path="add-school" element={<AddSchool />} />
          <Route path="school-view/:id" element={<SchoolDetail />} />
          <Route path="school-edit/:id" element={<AddSchool />} />
          <Route path="subscription-plan" element={<SchoolSubscription />} />
          <Route path="leave-types" element={<LeaveTypesAdmin />} />
          <Route path="syllabus-catalog" element={<SyllabusCatalogAdmin />} />
          <Route path="messages" element={<MessagesPage />} />
          <Route path="messages/:threadId" element={<ChatPage />} />
          <Route path="marketing" element={<SuperAdminAutopilot />} />
          <Route path="marketing/accounts" element={<MarketingAccounts />} />
          <Route path="marketing/oauth/callback" element={<OauthCallback />} />

          <Route path="*" element={<Navigate to="/menu" />} />
        </Route>

        <Route
          path="/school"
          element={
            <ProtectedRoute allowedRoles={["school_admin"]}>
              <AdminLayout />
            </ProtectedRoute>
          }
        >
          <Route
            path="menu"
            element={
              <HomeDashboardPage legacy={SchoolMenu} basePath="/school" />
            }
          />
          <Route path="dashboard" element={<Navigate to="/school/menu" replace />} />
          <Route path="notification" element={<NotificationPage />} />
          <Route path="smart-notifications" element={<SmartNotifications />} />
          <Route path="students" element={<Students />} />
          <Route path="documents" element={<StudentDocuments />} />
          <Route path="leads" element={<LeadManagement />} />
          <Route path="registrations" element={<Registrations />} />
          <Route path="admission-reports" element={<AdmissionReports />} />
          <Route path="reports" element={<ReportsHub />} />
          <Route path="student-manage" element={<StudentManagement />} />
          <Route path="student-manage/:id" element={<StudentManagement />} />
          {/* Admission Form uses the same student form as Add Student. */}
          <Route path="admission-form" element={<StudentManagement />} />
          <Route
            path="admission-form/settings"
            element={<AdmissionFormSettings />}
          />
          <Route path="academic-sessions" element={<AcademicSessions />} />
          <Route path="student-view/:id" element={<StudentView />} />
          <Route path="id-card/student/:id" element={<IdCard />} />
          <Route path="id-card/staff/:id" element={<IdCard />} />
          <Route path="certificates" element={<Certificates />} />
          <Route path="certificates/settings" element={<CertificateSettings />} />
          <Route path="students/bulk-upload" element={<BulkStudentUpload />} />
          <Route path="teachers" element={<Teachers />} />
          <Route path="teacher-manage" element={<TeacherManagement />} />
          <Route path="teacher-manage/:id" element={<TeacherManagement />} />
          <Route path="teacher-view/:id" element={<TeacherView />} />
          <Route path="section" element={<SectionManagement />} />
          <Route path="streams" element={<StreamManagement />} />
          <Route path="class" element={<Class />} />
           <Route path="classes-subjects" element={<ClassesSubjects />} />
           <Route path="compulsory-subjects" element={<CompulsorySubjects />} />
           <Route path="optional-groups" element={<OptionalGroups />} />
           <Route path="teachers-assignment" element={<TeachersAssignment />} />
           <Route path="flow-simulator" element={<FlowSimulator />} />
          <Route path="class-view/:id" element={<ClassView />} />
          <Route path="subject" element={<Subject />} />
           <Route path="subjects-master" element={<SubjectsMaster />} />
          <Route path="syllabus" element={<Syllabus />} />
          <Route path="attendance" element={<ClassAttendanceReportPrincipal />} />
          <Route path="attendance/dashboard" element={<AttendanceDashboard />} />
          <Route path="attendance/student" element={<StudentAttendance />} />
          <Route
            path="attendance/student/:studentId"
            element={<StudentAttendanceDetail />}
          />
          <Route path="staff-attendance" element={<StaffAttendanceHub />} />
          <Route path="transport-attendance" element={<TransportAttendance />} />
          <Route path="hostel-attendance" element={<HostelAttendance />} />
          <Route path="hostel-outing" element={<HostelOuting />} />
          <Route path="access-control" element={<AccessControlRbac />} />
          <Route path="staff-roles" element={<SchoolStaffRoles />} />
          <Route path="settings" element={<SchoolSettings />} />
          <Route path="bulk-upload" element={<BulkUpload />} />
          <Route path="timetable" element={<TimeTable />} />
          {/* Old fee aliases now open Fee Pro (Modified Fee Management). */}
          <Route
            path="fee-management"
            element={<Navigate to="/school/modified-fee-management?tab=overview" replace />}
          />
          <Route
            path="fees"
            element={<Navigate to="/school/modified-fee-management?tab=overview" replace />}
          />
          <Route path="fee-management-new" element={<FeeManagementNew />} />
          <Route
            path="modified-fee-management"
            element={<ModifiedFeeManagement />}
          />
          <Route
            path="fee-structure"
            element={<Navigate to="/school/modified-fee-management?tab=structures" replace />}
          />
          <Route
            path="fee-collection"
            element={<Navigate to="/school/modified-fee-management?tab=collect" replace />}
          />
          <Route
            path="fee-history"
            element={<Navigate to="/school/modified-fee-management?tab=payment-history" replace />}
          />
          <Route path="financial-report" element={<FinancialReport />} />
          <Route path="fees/receipt/:paymentId" element={<FeeReceipt />} />
          <Route path="defaulters" element={<Defaulters />} />
          <Route path="group" element={<Group />} />
          <Route path="diary" element={<DiaryPrincipal />} />
          <Route path="event" element={<Event />} />
          <Route path="event/:id" element={<EventView />} />
          <Route path="notice" element={<Notice />} />
          <Route path="calendar" element={<Calendar />} />
          <Route path="transport" element={<Transport />} />
          <Route path="transport-driver" element={<DriverManagement />} />
          <Route path="transport-bus" element={<BusManagement />} />
          <Route path="transport-gps" element={<BusGpsTracking />} />
          <Route path="transport-route" element={<RouteManagement />} />
          <Route path="transport-stop" element={<TransportStops />} />
          <Route path="transport-attendant" element={<TransportAttendants />} />
          <Route path="transport-vendor" element={<TransportVendors />} />
          <Route path="exam-scheduler" element={<SmartExamScheduler />} />
          <Route path="exam-papers" element={<ExamPapers />} />
          <Route path="class-test" element={<ClassTest />} />
          <Route path="proxy-teacher" element={<ProxyTeacher />} />
          <Route path="exam-marks-entry" element={<TeacherExam />} />
          <Route path="exam-marks" element={<PrincipalResultView />} />
          <Route path="report-card" element={<ReportCard />} />
          <Route path="library" element={<LibraryManagement />} />
          <Route path="hostel" element={<HostelManagement />} />
          <Route path="hostel/buildings" element={<HostelBuildings />} />
          <Route path="hostel/rooms" element={<HostelRooms />} />
          <Route path="hostel/residents" element={<HostelResidents />} />
          <Route path="hostel/visitors" element={<HostelVisitors />} />
          <Route path="house" element={<HouseAllocation />} />
          <Route path="commerce" element={<CommerceSuite />} />
          <Route path="commerce-suite" element={<SchoolCommerce />} />
          <Route path="commerce/store" element={<CommerceStore />} />
          <Route path="commerce/orders" element={<CommerceOrders />} />
          <Route path="commerce/:section" element={<CommerceInventory />} />
          <Route path="blogs" element={<Blogs />} />
          <Route path="staff-and-teachers" element={<StaffAndTeachers />} />
          <Route path="staff" element={<StaffManagement />} />
          <Route path="staff-leave" element={<StaffLeaveAdmin />} />
          <Route path="messages" element={<MessagesPage />} />
          <Route path="messages/new" element={<NewMessagePage />} />
          <Route path="messages/:threadId" element={<ChatPage />} />
          <Route path="help" element={<HelpSupport />} />
          <Route path="/school/gatepass" element={<TeacherGatepass />}  />
          <Route path="leave-request" element={<ManageLeaveRequests pageTitle="Leave Requests" />} />
          <Route path="my-leave" element={<StaffApplyLeave />} />
          <Route path="marketing" element={<MarketingDashboard />} />
          <Route path="marketing/suggestions" element={<MarketingSuggestions />} />
          <Route path="marketing/create" element={<MarketingCreate />} />
          <Route path="marketing/approvals" element={<MarketingApprovals />} />
          <Route path="marketing/accounts" element={<MarketingAccounts />} />
          <Route path="marketing/oauth/callback" element={<OauthCallback />} />
          <Route path="*" element={<Navigate to="/school/menu" />} />
        </Route>

        <Route
          path="/teacher"
          element={
            <ProtectedRoute allowedRoles={["teacher_admin"]}>
              <AdminLayout />
            </ProtectedRoute>
          }
        >
          <Route
            path="menu"
            element={
              <HomeDashboardPage legacy={TeacherMenu} basePath="/teacher" />
            }
          />
          <Route path="dashboard" element={<Navigate to="/teacher/menu" replace />} />
          <Route path="notification" element={<NotificationPage />} />
          <Route path="students" element={<TeacherStudents />} />
          <Route path="student-manage/:id" element={<StudentManagement />} />
          <Route path="student-view/:id" element={<StudentView />} />
          <Route path="id-card/student/:id" element={<IdCard />} />
          <Route path="class" element={<Class />} />
           <Route path="classes-subjects" element={<ClassesSubjects />} />
           <Route path="compulsory-subjects" element={<CompulsorySubjects />} />
           <Route path="optional-groups" element={<OptionalGroups />} />
           <Route path="teachers-assignment" element={<TeachersAssignment />} />
           <Route path="flow-simulator" element={<FlowSimulator />} />
          <Route path="class-view/:id" element={<ClassView />} />
          <Route path="assignment" element={<Assignment />} />
          <Route
            path="assignment/result"
            element={<TeacherAssignmentResult />}
          />
          <Route path="exam" element={<TeacherExam />} />
          <Route path="exam-papers" element={<ExamPapers />} />
          <Route path="class-test" element={<ClassTest />} />
          <Route path="report-card" element={<ReportCard />} />
          <Route path="attendance/mark" element={<ClassAttendanceMarking />} />
          <Route
            path="attendance/my"
            element={<StaffSelfAttendance />}
          />
          <Route
            path="attendance/student/:studentId"
            element={<StudentAttendanceDetail />}
          />
          <Route
            path="attendance/report"
            element={<AttendanceReportTeacher />}
          />
          <Route path="syllabus" element={<Syllabus />} />
          <Route path="subject-content" element={<SyllabusBooksViewer />} />
          <Route path="diary" element={<DiaryTeacher />} />
          <Route path="page-progress" element={<TeacherPageProgress />} />
          <Route path="event" element={<Event />} />
          <Route path="event/:id" element={<EventView />} />
          <Route path="notice" element={<Notice />} />
          <Route path="calendar" element={<TeacherCalendar />} />
          <Route path="group" element={<Group />} />
          <Route path="house" element={<TeacherHouseAllocation />} />
          <Route path="timetable" element={<ReadTimetable />} />
          <Route path="blogs" element={<Blogs />} />
           <Route path="gatepass" element={<TeacherGatepass />} />
           <Route path="leave-request" element={<ManageLeaveRequests pageTitle="Student Leave Requests" />} />
           <Route path="my-leave" element={<StaffApplyLeave />} />
           <Route path="messages" element={<MessagesPage />} />
          <Route path="messages/new" element={<NewMessagePage />} />
          <Route path="messages/:threadId" element={<ChatPage />} />
          <Route path="help" element={<HelpSupport />} />
          <Route path="marketing" element={<MarketingDashboard />} />
          <Route path="marketing/suggestions" element={<MarketingSuggestions />} />
          <Route path="marketing/create" element={<MarketingCreate />} />
          <Route path="marketing/approvals" element={<MarketingApprovals />} />
          <Route path="marketing/accounts" element={<MarketingAccounts />} />
          <Route path="marketing/oauth/callback" element={<OauthCallback />} />
          <Route path="*" element={<Navigate to="/teacher/menu" />} />
        </Route>

        {/* ── PARENT ROUTES (loginAs === "parent") ── */}
        <Route
          path="/parent"
          element={
            <ProtectedRoute
              allowedRoles={["student_admin"]}
              requiredLoginAs="parent"
            >
              <AdminLayout />
            </ProtectedRoute>
          }
        >
          <Route
            path="menu"
            element={
              <HomeDashboardPage legacy={ParentMenu} basePath="/parent" />
            }
          />
          <Route path="dashboard" element={<Navigate to="/parent/menu" replace />} />
          <Route path="notification" element={<NotificationPage />} />
          <Route path="student" element={<MyChild />} /> {/* child profile */}
          <Route path="attendance" element={<AttendanceParent />} />
          <Route path="diary" element={<DiaryParent />} />
          <Route path="credentials" element={<ParentStudentCredentials />} />
          <Route path="fees" element={<ParentFee />} />
          <Route path="fees/receipt/:paymentId" element={<FeeReceipt />} />
          <Route path="store" element={<ParentStore />} />
          <Route path="transport" element={<ParentTransport />} />
          <Route path="exam-result" element={<ParentResultView />} />
          <Route path="report-card" element={<ReportCard />} />
          <Route path="id-card" element={<IdCard />} />
          <Route path="notice" element={<Notice />} />
          <Route path="event" element={<Event />} />
          <Route path="event/:id" element={<EventView />} />
          <Route path="calendar" element={<TeacherCalendar />} />
          <Route path="blogs" element={<Blogs />} />
           <Route path="gatepass" element={<ParentGatepass />} />
           <Route path="group" element={<Group />} />
           <Route path="leave-request" element={<ParentLeaveRequest />} />
           <Route path="hostel-visit" element={<ParentHostelVisit />} />
           <Route path="house" element={<ParentHouse />} />
           <Route path="certificates" element={<ParentCertificates />} />
           <Route path="assignment" element={<ParentAssignment />} />
           <Route
             path="assignment/result"
             element={<ParentAssignmentResult />}
           />
           <Route path="syllabus-books" element={<SyllabusBooksViewer />} />
           <Route path="messages" element={<MessagesPage />} />
          <Route path="messages/new" element={<NewMessagePage />} />
          <Route path="messages/:threadId" element={<ChatPage />} />
          <Route path="help" element={<HelpSupport />} />
          <Route path="*" element={<Navigate to="/parent/menu" />} />
        </Route>

        {/* ── STUDENT ROUTES (loginAs === "student") ── */}
        <Route
          path="/student"
          element={
            <ProtectedRoute
              allowedRoles={["student_admin"]}
              requiredLoginAs="student"
            >
              <AdminLayout />
            </ProtectedRoute>
          }
        >
          <Route
            path="menu"
            element={
              <HomeDashboardPage legacy={StudentMenu} basePath="/student" />
            }
          />
          {/* reuse or make StudentMenu */}
          <Route path="dashboard" element={<Navigate to="/student/menu" replace />} />
          {/* reuse or make StudentDashboard */}
          <Route path="notification" element={<NotificationPage />} />
          <Route path="attendance" element={<AttendanceParent />} />
          <Route path="timetable" element={<ReadTimetable />} />
          <Route path="assignment" element={<ParentAssignment />} />
          <Route
            path="assignment/result"
            element={<ParentAssignmentResult />}
          />
          <Route path="exam-result" element={<ParentResultView />} />
          <Route path="report-card" element={<ReportCard />} />
          <Route path="id-card" element={<IdCard />} />
          <Route path="diary" element={<DiaryParent />} />
          <Route path="syllabus-books" element={<SyllabusBooksViewer />} />
          <Route path="library" element={<ParentLibrary />} />
          <Route path="group" element={<Group />} />
          <Route path="house" element={<ParentHouse />} />
          <Route path="certificates" element={<ParentCertificates />} />
          <Route path="notice" element={<Notice />} />
          <Route path="event" element={<Event />} />
          <Route path="event/:id" element={<EventView />} />
          <Route path="calendar" element={<TeacherCalendar />} />
          <Route path="blogs" element={<Blogs />} />
          <Route path="messages" element={<MessagesPage />} />
          <Route path="messages/new" element={<NewMessagePage />} />
          <Route path="messages/:threadId" element={<ChatPage />} />
          <Route path="help" element={<HelpSupport />} />
          <Route path="*" element={<Navigate to="/student/menu" />} />
        </Route>

        <Route
          path="/staff"
          element={
            <ProtectedRoute allowedRoles={["staff_admin"]}>
              <AdminLayout />
            </ProtectedRoute>
          }
        >
          {/* always accessible */}
          <Route
            path="menu"
            element={
              <HomeDashboardPage legacy={StaffMenu} basePath="/staff" />
            }
          />
          <Route path="dashboard" element={<Navigate to="/staff/menu" replace />} />
          <Route path="notification" element={<NotificationPage />} />
          <Route path="smart-notifications" element={<SmartNotifications />} />
          <Route path="notice" element={<Notice />} />
          <Route path="event" element={<Event />} />
          <Route path="event/:id" element={<EventView />} />
          <Route path="calendar" element={<TeacherCalendar />} />
          <Route path="id-card" element={<IdCard />} />
          <Route path="id-card/student/:id" element={<IdCard />} />
          <Route path="id-card/staff/:id" element={<IdCard />} />

          {/* module gated pages — reuse existing components where possible */}
          <Route path="students" element={<Students />} />
          <Route path="documents" element={<StudentDocuments />} />
          <Route path="student-manage" element={<StudentManagement />} />
          <Route path="student-manage/:id" element={<StudentManagement />} />
          {/* Admission Form uses the same student form as Add Student. */}
          <Route path="admission-form" element={<StudentManagement />} />
          <Route
            path="admission-form/settings"
            element={<AdmissionFormSettings />}
          />
          <Route path="academic-sessions" element={<AcademicSessions />} />
          <Route path="student-view/:id" element={<StudentView />} />
          <Route path="attendance" element={<StaffSelfAttendance />} />
          <Route path="attendance/manage" element={<StaffAttendance />} />
          <Route path="fee-management-new" element={<FeeManagementNew />} />
          <Route
            path="modified-fee-management"
            element={<ModifiedFeeManagement />}
          />
          <Route
            path="fees"
            element={<Navigate to="/staff/modified-fee-management?tab=collect" replace />}
          />
          <Route
            path="fee-history"
            element={<Navigate to="/staff/modified-fee-management?tab=payment-history" replace />}
          />
          <Route path="financial-report" element={<FinancialReport />} />
          <Route path="fees/receipt/:paymentId" element={<FeeReceipt />} />
          <Route path="defaulters" element={<Defaulters />} />
          <Route path="library" element={<LibraryManagement />} />
          <Route path="house" element={<HouseAllocation />} />
          <Route path="transport" element={<Transport />} />
          <Route path="transport-driver" element={<DriverManagement />} />
          <Route path="transport-bus" element={<BusManagement />} />
          <Route path="transport-route" element={<RouteManagement />} />
          <Route path="transport-stop" element={<TransportStops />} />
          <Route path="transport-attendant" element={<TransportAttendants />} />
          <Route path="transport-attendance" element={<TransportAttendance />} />
          <Route path="transport-gps" element={<BusGpsTracking />} />
          <Route path="transport-vendor" element={<TransportVendors />} />
          <Route path="hostel" element={<HostelManagement />} />
          <Route path="hostel/buildings" element={<HostelBuildings />} />
          <Route path="hostel/rooms" element={<HostelRooms />} />
          <Route path="hostel/residents" element={<HostelResidents />} />
          <Route path="hostel/visitors" element={<HostelVisitors />} />
          <Route path="hostel-attendance" element={<HostelAttendance />} />
          <Route path="hostel-outing" element={<HostelOuting />} />
          <Route path="gatepass" element={<TeacherGatepass />} />
          <Route path="leave-request" element={<ManageLeaveRequests pageTitle="Student Leave Requests" />} />
          <Route path="my-leave" element={<StaffApplyLeave />} />
          <Route path="staff-leave" element={<StaffLeaveAdmin />} />
          <Route path="timetable" element={<ReadTimetable />} />
          <Route path="syllabus" element={<Syllabus />} />
          <Route path="diary" element={<DiaryPrincipal />} />
          <Route path="exams" element={<ExamCreate />} />
          <Route path="exam-marks" element={<TeacherExam />} />
          <Route path="report-card" element={<ReportCard />} />
          <Route path="assignments" element={<Assignment />} />
          <Route path="leads" element={<LeadManagement />} />
          <Route path="registrations" element={<Registrations />} />
          <Route path="admission-reports" element={<AdmissionReports />} />
          <Route path="reports" element={<ReportsHub />} />
          <Route path="group" element={<Group />} />
          <Route path="staff" element={<StaffManagement />} />
          <Route path="staff-roles" element={<SchoolStaffRoles />} />
          <Route path="teachers" element={<Teachers />} />
          <Route path="teacher-manage" element={<TeacherManagement />} />
          <Route path="teacher-manage/:id" element={<TeacherManagement />} />
          <Route path="teacher-view/:id" element={<TeacherView />} />
          <Route path="messages" element={<MessagesPage />} />
          <Route path="messages/new" element={<NewMessagePage />} />
          <Route path="messages/:threadId" element={<ChatPage />} />
          <Route path="marketing" element={<MarketingDashboard />} />
          <Route path="marketing/suggestions" element={<MarketingSuggestions />} />
          <Route path="marketing/create" element={<MarketingCreate />} />
          <Route path="marketing/approvals" element={<MarketingApprovals />} />
          <Route path="marketing/accounts" element={<MarketingAccounts />} />
          <Route path="marketing/oauth/callback" element={<OauthCallback />} />

          <Route path="*" element={<Navigate to="/staff/menu" />} />
        </Route>

        {/* Default redirect */}
        <Route path="*" element={<HomeRedirect />} />
        </Routes>
      </Suspense>
    </div>
  );
};

export default App;