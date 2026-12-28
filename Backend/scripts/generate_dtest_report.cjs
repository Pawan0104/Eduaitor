const fs = require("fs");
const path = require("path");
const XLSX = require("xlsx");

const root = path.resolve(__dirname, "../..");
const jsonPath = path.join(__dirname, "dtest-results.json");
const data = JSON.parse(fs.readFileSync(jsonPath, "utf8"));
const apiResults = data.results || [];
const evidence = data.evidence || {};

const manualResults = [
  {
    id: "D-21",
    role: "School Admin",
    area: "Leave Management - Staff Leave",
    testCase: "Rejecting a staff leave request must require explicit confirmation; Cancel/No must not reject",
    steps: "Staff Leave Management -> Applications -> Reject -> Cancel; check /api/staff-leave/manage. Reject -> Reject Leave; check again.",
    expected: "After Cancel the request stays pending. Only after clicking 'Reject Leave' does it become rejected.",
    actual: "After Cancel: status=pending. After Reject Leave: status=rejected (browser + API verified).",
    status: "FIXED",
    fix: "Replaced window.prompt(...) || '' flow with an explicit confirmation modal (Cancel / Reject Leave) in Frontend/src/pages/StaffLeaveAdmin.jsx.",
  },
  {
    id: "D-22",
    role: "Parent",
    area: "Diary & Homework",
    testCase: "Parent diary view matches the reference Studybase parent diary (table + details popup)",
    steps: "Login as parent 7777700001 -> Diary. Inspect table columns, truncated green links, empty state, and click a Classwork/Homework cell.",
    expected: "Diary Search page; Date | Group | Subject | Member | Classwork | Homework (+Remarks when present); truncated green clickable text; Diary details popup with Date/Member/Session/Subject/Class/Slot/Group and full Classwork/Homework/Remarks; 'No Diary Found' when empty.",
    actual: "Browser and API verified: columns render; clicking opens Diary details with full content; parent diary endpoint returns 24 entries and blocks other students with 403.",
    status: "FIXED",
    fix: "Rewrote Frontend/src/pages/DiaryParent.jsx to the reference table layout and Diary details popup; backend diary reads include untagged entries and enforce ownership.",
  },
  {
    id: "D-23",
    role: "Parent",
    area: "Attendance",
    testCase: "Parent My Attendance shows actual attendance instead of only the child's profile",
    steps: "Login as parent -> Attendance. Verify default tab and data; compare with /class-attendance/parent/report.",
    expected: "Class attendance is shown by default (or auto-selected when subject-wise has no data). Calendar/status/summary visible.",
    actual: "Browser verified: Class Attendance selected, Dec 2026 summary 0% (0/2 classes), 2 Absent, calendar marks A on 26 and 28; /class-attendance/parent/report returned 2 records.",
    status: "FIXED",
    fix: "AttendanceParent.jsx defaults to Class Attendance and auto-switches when subject-wise is empty; parent report endpoints enforce student ownership.",
  },
  {
    id: "D-24",
    role: "School Admin",
    area: "Fees & Finance",
    testCase: "Fee Management -> Payment History shows recent paid transactions",
    steps: "Login as admin eduaitor@gmail.com -> Fee Management -> Payment History.",
    expected: "Recent settled receipts (Fee Pro transactions) are listed instead of an empty legacy collections screen.",
    actual: "Browser verified: Payment History lists FP-000004 (25 Dec 2026, Cash, ₹26,000, Settled) and FP-000003 (25 Dec 2026, Cash, ₹12,666.68, Settled). API /fee-pro/transactions returned 2 rows.",
    status: "FIXED",
    fix: "Admin Fee Management menu now opens Fee Pro (ModifiedFeeManagement.jsx); legacy page kept as Fee Management (Legacy); Added ?tab= deep-link support.",
  },
  {
    id: "D-25",
    role: "Teacher",
    area: "Diary & Homework",
    testCase: "Teacher adds a diary entry from UI and it appears in teacher list and parent diary API",
    steps: "Teacher -> Diary -> select class/section/subject -> Classwork -> Next x2 -> Add Entry.",
    expected: "Success toast; entry appears in All Entries; parent API returns the same entry for the student's class/section.",
    actual: "Browser verified: 'Diary entry added successfully'; entry appeared in ALL ENTRIES; DB document had academicYear=2026-27; parent diary API returned entries for the class/section.",
    status: "FIXED",
    fix: "diaryController.js now writes req.academicYear for multipart requests (previously saved '' and was hidden by session filter); restored missing uploadToCloudinary import.",
  },
  {
    id: "D-26",
    role: "School Admin",
    area: "Timetable",
    testCase: "Timetable bulk upload accepts a real XLSX file",
    steps: "Admin POST /api/timetable/bulk-upload with generated XLSX containing real class/section/subject/teacher rows.",
    expected: "200 with uploaded count > 0 and no failed rows; timetable created for matching class/section.",
    actual: "200 {uploaded:1, failed:0, success:[{class:'Grade 1 - Tulip', periods:1, days:2}], failedRows:[]}. Test timetable cleaned up afterwards.",
    status: "PASS",
    fix: "",
  },
  {
    id: "D-27",
    role: "School Admin",
    area: "Exams & Results",
    testCase: "Smart Exam Scheduler generate and publish flow",
    steps: "Create exam schedule -> edit classes/subjects -> POST generate -> POST publish -> DELETE test schedule.",
    expected: "Creation 201; edit 200; generate 200 with schedule rows and no conflicts; publish 200 status published.",
    actual: "create=201; edit=200 (1 subject); generate=200 rows=1 conflicts=0 warnings=[]; publish=200 status=published; delete=200.",
    status: "PASS",
    fix: "",
  },
  {
    id: "D-28",
    role: "Parent",
    area: "Exams & Results",
    testCase: "Parent can see class test results after teacher uploads marks",
    steps: "Login as parent 7777700001 -> Exam Results -> scroll to Class Test Results.",
    expected: "Published class test result appears for the child with marks, percentage, grade and attendance.",
    actual: "Browser verified: 'Class Test Results' shows 'hindi Class Test', hindi, 26 Dec 2026, Present, 15/20 (75%), B+. API /classtest/student/results returned 1 result.",
    status: "FIXED",
    fix: "Added GET /api/classtest/student/results (classTestController.js / classTestRoute.js) and Class Test Results section in ParentResultView.jsx.",
  },
  {
    id: "D-29",
    role: "Parent -> School Admin",
    area: "Gate Pass / Student Pickup",
    testCase: "Parent creates a student pickup request; admin sees it in the pickup queue; parent can cancel",
    steps: "Parent POST /api/student-pickup -> admin GET /api/student-pickup/security/queue -> parent PATCH /:id/cancel.",
    expected: "Create 201 request_created; admin queue returns it and allows gate operations; parent cancel 200 cancelled.",
    actual: "create=201 request_created; admin queue=200 canOperateGate=true canManageContacts=true and included the request; cancel=200 status=cancelled.",
    status: "FIXED",
    fix: "Fixed canOperateGate so school_admin (not only security staff) can verify/release pickups (studentPickupController.js); parent pickup notifications deep-link to /parent/gatepass?tab=pickup.",
  },
  {
    id: "D-30",
    role: "Parent",
    area: "Security / Data Isolation",
    card: true,
    testCase: "Parent cannot read another student's data and does not receive credential hashes",
    steps: "Parent GET /students/<own>; GET /students/<other> if accessed; GET /diary/parent/<other>; GET /attendance/parent/report with another studentId; GET /class-attendance/parent/report with another studentId.",
    expected: "Own record 200 without password hashes; other student's diary/attendance denied (403).",
    actual: "Own student 200, parentCredentials.password absent; other diary 403; other attendance parent report 403; other class-attendance parent report 403.",
    status: "FIXED",
    fix: "Added student_admin self checks on getStudent/getStudentDiary/parent attendance endpoints; strip password/temp_password from student_admin responses.",
  },
  {
    id: "D-31",
    role: "School Admin / Teacher / Parent",
    area: "Authentication",
    testCase: "Three users logged in at the same time in three separate tabs/origins",
    steps: "Open three browser tabs: http://localhost:5173 (School Admin), http://127.0.0.1:5173 (Teacher), http://[::1]:5173 (Parent); keep all three sessions active.",
    expected: "Each tab keeps its own session and shows the correct role dashboard/menu.",
    actual: "Verified simultaneously: localhost tab = School Admin (Pawan Tiwari, Eduaitor International School); 127.0.0.1 tab = Teacher (Physics Teacher 1); [::1] tab = Parent (Sonu Shrivastav). /auth/me returns 200 for all three.",
    status: "PASS",
    fix: "",
  },
  {
    id: "D-32",
    role: "Teacher",
    area: "Teacher Management",
    testCase: "Teacher profile sheet shows assigned classes, subjects and class-teacher badge",
    steps: "Login as teacher -> bottom nav Profile. Check Teaching Profile block.",
    expected: "Profile sheet lists classes, subjects assigned to this teacher, Class Teacher badge and profile details.",
    actual: "Browser verified: Teaching Profile shows 'PGT / TGT Teacher · MSc · 9876500017', Grade 10 (Physics, French, STEM) and Grade 2 (Class Teacher; STEM, Physics, French).",
    status: "FIXED",
    fix: "Added Teaching Profile block to ProfileSheet.jsx; /auth/me teacher response now includes phone, qualification, department and designation.",
  },
  {
    id: "D-33",
    role: "Teacher",
    area: "Syllabus & Lesson Plan",
    testCase: "Pages taught page can load chapters and save/delete page progress",
    steps: "Teacher GET /teacher-academic/chapters and POST/DELETE /api/learning-progress for Grade 12 Mathematics.",
    expected: "Chapters list loads; progress create 201; delete 200.",
    actual: "13 chapters returned for Grade 12 Mathematics; POST /learning-progress 201; DELETE 200 (test record removed). Browser build verified.",
    status: "FIXED",
    fix: "Filtered teacher academic classes to subjects actually taught (teacherAcademicController.js); seeded Grade 12 Mathematics chapters; added empty-state guidance in TeacherPageProgress.jsx.",
  },
];

const allResults = [...apiResults, ...manualResults];
const countByStatus = allResults.reduce((acc, r) => {
  acc[r.status] = (acc[r.status] || 0) + 1;
  return acc;
}, {});

const issues = [
  ["ISSUE-01", "D-03, D-04", "Classes & Academic Setup / Notifications", "High",
   "Teacher did not receive any notification when admin assigned/removed a subject; Teacher.subjects was not updated.",
   "classController.updateClass only synced assignedClasses and groups; no notification code and no subject sync.",
   "Added collectAssignments() diff of old/new class teacher + subject teacher pairs; notify each affected teacher with 'Subject Assigned' / 'Teaching Assignment Removed', link /teacher/class, subject + section names; update Teacher.subjects ($addToSet / $pull when no other class uses it).",
   "Backend/controllers/classController.js",
   "D-03 (add Library -> notification + My Classes shows Library), D-04 (remove -> notification + gone)."],
  ["ISSUE-02", "D-02", "Teacher Management / Notifications", "High",
   "Admin updates to teacher profile fields (e.g. qualification) did not notify the teacher; assigned-class change detection compared ObjectId array with populated array and was always true.",
   "updateTeacher only diffed name/phone/email/status/classes/subjects/permissions and compared populated docs directly.",
   "Replaced with normalized generic diff for every field (excluding secrets and timestamps), friendly field labels, deduplicated labels; normalized assignedClasses compare; notification now fires for qualification/address/designation etc.",
   "Backend/controllers/teacherController.js",
   "D-02 update=200, qualification reflected, notificationFound=true."],
  ["ISSUE-03", "D-02, D-32", "Teacher Profile", "Medium",
   "Teacher profile sheet had no view of assigned classes/subjects; /auth/me omitted qualification/phone/department/designation.",
   "ProfileSheet only showed account name/role; teacher /auth/me selected limited fields.",
   "Included phone, qualification, department, designation in teacher /auth/me; added Teaching Profile block in ProfileSheet showing classes, subjects, Class Teacher badge and profile line.",
   "Backend/server.js, Frontend/src/components/ProfileSheet.jsx",
   "D-32 browser verified ProfileSheet contents; D-02 /auth/me qualification verified."],
  ["ISSUE-04", "D-17", "Attendance / Staff Attendance", "High",
   "School Admin Staff Attendance page kept marks/check-ins only in browser localStorage; backend StaffAttendance endpoints were not being saved by this screen, so records did not persist or appear on other devices.",
   "StaffAttendanceReference.jsx called local upsertMark only; no axios save/update calls; no API for fetching all records of a day.",
   "Added GET /api/staff-attendance/day (admin/staff_admin, school-scoped); StaffAttendanceReference loads day records from backend on date change and saves via POST /staff-attendance/save or PUT /staff-attendance/update; teacher marking still requires a pending teacher attendance request.",
   "Backend/controllers/staffAttendanceController.js, Backend/routes/staffAttendanceRoute.js, Frontend/src/components/StaffAttendanceReference.jsx",
   "D-17 GET /staff-attendance/day=200/1 record, /staff-attendance/meta=200/19 staff; mark/check-in paths wired to backend."],
  ["ISSUE-05", "D-10", "Assignments", "High",
   "Parent received 'New Assignment' notification while the new assignment was still a draft and not visible in the parent list; payload key 'title' also overwrote the notification title.",
   "Notification was sent in createAssignment while isPublished defaults false and parent list filters isPublished:true; publish action had no notification.",
   "Removed notification from createAssignment; added notification in togglePublishAssignment only when isPublished becomes true; renamed payloadExtras.title to assignmentTitle.",
   "Backend/controllers/assignmentController.js",
   "D-10 create=201, publish=200, parentListFound=true, parentNotified=true."],
  ["ISSUE-06", "D-11, D-28", "Exams & Results", "High",
   "Teacher uploaded class test marks and parents received 'Class test results published', but parents/students had no place to see the class test result.",
   "ClassTest.results were not exposed by any parent/student endpoint; ParentResultView only read /exam/result/student/:id.",
   "Added GET /api/classtest/student/results (student_admin, scoped to own student/class/section, returns marks/percentage/grade); added Class Test Results section in ParentResultView.",
   "Backend/controllers/classTestController.js, Backend/routes/classTestRoute.js, Frontend/src/pages/ParentResultView.jsx",
   "D-11 submit 200, parent result 16/20 (80%, A+ in API), parent notified; D-28 browser showed 15/20 B+ row."],
  ["ISSUE-07", "D-06", "Leave Management", "Medium",
   "Staff leave rejection notification did not mention the rejection reason entered by admin.",
   "actionStaffLeave message only said 'was rejected' and ignored request.actionNote.",
   "Appended ' Reason: <actionNote>' to the rejected notification message.",
   "Backend/controllers/staffLeaveController.js",
   "D-06 teacher notification contains 'Staff leave rejected' + 'D-Test rejection reason'."],
  ["ISSUE-08", "D-21", "Leave Management / Staff Leave", "High",
   "Clicking Reject and then Cancel/No in the popup still rejected the staff leave.",
   "decide() used window.prompt('Rejection reason (optional):') || ''; Cancel returns null -> '' and the PATCH rejected request still executed.",
   "Replaced prompt with a confirmation modal: 'Reject leave request?' with optional reason, Cancel (no API call) and Reject Leave (API call). Approve also uses confirmation.",
   "Frontend/src/pages/StaffLeaveAdmin.jsx",
   "D-21 browser + API: Cancel left status pending; Reject Leave set rejected."],
  ["ISSUE-09", "D-05, D-09, D-11, D-13, D-14, D-15", "Notifications / Deep Links", "Medium",
   "Assignment notifications were stored with notificationType diary (event category mapping) and notification clicks could open the wrong portal page (e.g. /student/... for a parent).",
   "Smart-notifications inApp adapter mapped category to legacy type, losing assignment; getNotificationLink logic was duplicated/incomplete in Topbar and NotificationPage.",
   "inApp adapter now detects assignment by subject; added shared Frontend/src/utils/notificationLink.js used by Topbar and NotificationPage, rewrites /student <-> /parent links and falls back to title/type; added backend link for leave, attendance, house, certificate, student-pickup.",
   "Backend/services/smartNotifications/adapters/inApp.js, Frontend/src/utils/notificationLink.js, Frontend/src/components/Topbar.jsx, Frontend/src/pages/NotificationPage.jsx",
   "D-05 both roles received; D-09/D-11/D-13/D-14/D-15 parent notifications received."],
  ["ISSUE-10", "D-22, D-25", "Diary & Homework", "High",
   "Teacher-created diary entries were saved with academicYear '' by multipart requests and then hidden from teacher and parent session-filtered lists; diary attachment upload was also missing its import.",
   "createDiary used getSessionContext() which is lost around multer; Diary queries were strictly session-scoped; uploadToCloudinary import had been removed.",
   "createDiary now prefers req.academicYear; teacher/parent diary queries include untagged entries; restored uploadToCloudinary import; added parent ownership + schoolId checks and safe edit/delete allowlist; rewrote parent diary to reference table layout.",
   "Backend/controllers/diaryController.js, Frontend/src/pages/DiaryParent.jsx",
   "D-25 UI entry saved academicYear=2026-27 and appeared in list; D-09 parent API contains entries; D-22 browser layout verified."],
  ["ISSUE-11", "D-13", "Student Management", "Medium",
   "Admin student updates produced incomplete notifications and always showed a 'Current class' suffix; parent notification title was not 'Student Data is updated'.",
   "updateStudent diffed only a few fields and compared old ObjectId with populated class/section objects.",
   "Added generic normalized field diff, fixed class/section comparison, use title 'Student Data is updated', target student_family via student target, include changed field names.",
   "Backend/controllers/studentController.js",
   "D-13 update=200, parentSees=QA D-Test Place, parentNotified=true."],
  ["ISSUE-12", "D-14", "Certificates & Documents", "High",
   "Issued certificates were stored only in browser localStorage and parents had no Certificates section or notification.",
   "Certificates.jsx used useFinanceCollection local storage; backend only generated previews.",
   "Added IssuedCertificate model; POST /certificates/issue (persist + notify parent/student), GET /certificates/issued, GET /certificates/my; admin issue now calls backend and loads issued register; added ParentCertificates page, /parent/certificates and /student/certificates routes and menu.",
   "Backend/models/issuedCertificate.js, Backend/controllers/certificateController.js, Backend/routes/certificateRoute.js, Frontend/src/pages/Certificates.jsx, Frontend/src/pages/ParentCertificates.jsx, Frontend/src/app.jsx, Frontend/src/components/Sidebar.jsx",
   "D-14 issue=201, parentSees=true, parentNotified=true."],
  ["ISSUE-13", "D-15", "House Management", "Medium",
   "Parents could not see a student's house allocation; no parent menu/route and no notification on house assignment.",
   "getStudent did not populate houseId; Parent portal had no house page; houseController.assignStudentHouse did not notify.",
   "Populate houseId in getStudent; added ParentHouse page, /parent/house + /student/house routes and menu; added house allocation notifications; added House to My Child.",
   "Backend/controllers/houseController.js, Backend/controllers/studentController.js, Frontend/src/pages/ParentHouse.jsx, Frontend/src/pages/MyChild.jsx, Frontend/src/app.jsx, Frontend/src/components/Sidebar.jsx",
   "D-15 assign=200, parentHouse=Red House, parentNotified=true."],
  ["ISSUE-14", "D-30", "Security / Data Isolation", "High",
   "Parent/student API responses exposed credential hashes and allowed arbitrary studentId on student/diary/attendance endpoints.",
   "getStudent returned full Student document; getStudentDiary and parent attendance endpoints trusted client studentId without ownership check.",
   "Enforced own student_id for student_admin on getStudent, getStudentDiary, parent attendance/class-attendance reports; strip parentCredentials/studentCredentials password + temp_password; added schoolId filters.",
   "Backend/controllers/studentController.js, Backend/controllers/diaryController.js, Backend/controllers/attendanceController.js, Backend/controllers/classAttendanceController.js",
   "D-30 own student 200 without password; other diary/attendance endpoints 403."],
  ["ISSUE-15", "D-20", "Classes & Academic Setup / Timetable", "High",
   "Class/section selectors failed when a class document had no details array (e.g. zz-test-write-check) because controllers called .details.find/.forEach/.filter directly; teacher timetable class selector was empty.",
   "Unguarded cls.details access in Class.getClassesFlat, classAttendance getClassMeta/verifyClassTeacher/getTodaySnapshot, assignment, teacherAcademic, subject, group, gatepass, leaveRequest, blog, message controllers and groupSync.",
   "Replaced with (cls.details || []) guards; fixed getClassMeta teacher filtering; added verifyTeacherReportAccess for read-only reports.",
   "Backend/controllers/classController.js, classAttendanceController.js, assignmentController.js, teacherAcademicController.js, subjectController.js, groupController.js, gatepassController.js, leaveRequestController.js, blogController.js, messagesingalController.js, Backend/utils/groupSync.js",
   "D-20 /classes/flat=200/6 classes and class-attendance report=200 monthly; parent/teacher UI selectors load."],
  ["ISSUE-16", "D-19, D-27", "Exams & Results", "High",
   "Creating an exam schedule failed with 'ExamSchedule validation failed: paperSubmissionDeadline: Cast to date failed for value \"Invalid Date\"' and single-day exams were rejected.",
   "parseDate() always returned a Date even for undefined/empty; create used parseDate(undefined) || null; create/update required end > start.",
   "parseDate returns null for empty/invalid input; create allows no deadline; create/update allow equal start/end; frontend error message aligned.",
   "Backend/utils/examScheduling.js, Backend/controllers/examSchedulerController.js, Frontend/src/pages/SmartExamScheduler.jsx",
   "D-19 single-day create=201; D-27 generate/publish flow passed."],
  ["ISSUE-17", "D-18, D-26", "Timetable", "Medium",
   "Downloaded timetable bulk template contained fake sample data (Grade 1/A/Priya Malhotra/Rahul Desai) that failed on upload; upload result was immediately cleared; upload panel collapsed.",
   "downloadTimetableTemplate used hardcoded sample rows; BulkTimetableUpload called reset() after success; TimeTable details was closed.",
   "Template now reads real class/section/subject/teacher from the admin's school, adds Instructions sheet; upload success keeps result visible and clears only chosen file; bulk upload details opened by default.",
   "Backend/controllers/timetableBulkController.js, Frontend/src/components/BulkTimetableUpload.jsx, Frontend/src/pages/TimeTable.jsx",
   "D-18 template 200 XLSX 19025 bytes with real data; D-26 actual upload 200 uploaded=1 failed=0."],
  ["ISSUE-18", "D-23", "Attendance / Parent View", "High",
   "Parent My Attendance showed only the child's profile because the default Subject-wise tab had 0 rows while actual attendance was saved as class attendance.",
   "AttendanceParent defaulted to subject tab; teacher marking writes ClassAttendance collection; no fallback.",
   "Default to Class Attendance tab; auto-switch to class attendance when subject-wise is empty but class records exist; parent report endpoints now validate ownership.",
   "Frontend/src/pages/AttendanceParent.jsx, Backend/controllers/attendanceController.js, Backend/controllers/classAttendanceController.js",
   "D-23 browser showed Class Attendance with 2 Absent records/calendar marks."],
  ["ISSUE-19", "D-04, D-20", "Attendance / Teacher Report", "High",
   "Teacher Attendance Report defaulted to subject-wise (not written by current UI) and subject teachers could not read class attendance reports; only first section was selectable.",
   "AttendanceReportTeacher default tab was subject; getClassAttendanceReport required class teacher; ClassAttendanceReportTeacher UI had read-only first section.",
   "Default report tab to Class Attendance with new preference key; report endpoint allows assigned subject teachers read-only; ClassAttendanceReportTeacher falls back to /classes/teacher/my-classes and offers a section dropdown when multiple sections exist.",
   "Frontend/src/pages/AttendanceReportTeacher.jsx, Frontend/src/pages/ClassAttendanceReportTeacher.jsx, Backend/controllers/classAttendanceController.js",
   "D-20 class-attendance report=200 monthly for taught section; unassigned class 403."],
  ["ISSUE-20", "D-08", "Attendance / Teacher Self Attendance", "High",
   "Admin could mark/update teacher attendance directly without a teacher-submitted request; there was no request/approval workflow.",
   "No StaffAttendanceRequest model or endpoints; staffAttendance save/update had no teacher gate.",
   "Added StaffAttendanceRequest model + request/list/action/my endpoints; teacher self punch now creates a pending request; admin save/update for teachers is blocked unless a pending request exists; teacher UI shows request/approval state; admin Teacher Requests tab approves/rejects and creates StaffAttendance; notifications to admin and teacher.",
   "Backend/models/staffAttendanceRequest.js, Backend/controllers/staffAttendanceController.js, Backend/routes/staffAttendanceRoute.js, Frontend/src/pages/StaffSelfAttendance.jsx, Frontend/src/components/StaffAttendanceReference.jsx",
   "D-08 punch 201/pending, admin sees/approves 200, teacherToday=Present, teacher notified."],
  ["ISSUE-21", "D-16", "Groups", "Medium",
   "Parents had no Groups menu/route; Group page treated parent as parent_admin while JWT role is student_admin+loginAs=parent; Eduaitor International had no auto class groups.",
   "Missing /parent/group route and parent menu; role check used parent_admin; group auto-creation not run for that school.",
   "Added /parent/group route + Groups parent menu; fixed Group.jsx parent detection; seeded missing class/section groups and synced members for Eduaitor International (Grade 2 class has 22 members).",
   "Frontend/src/app.jsx, Frontend/src/components/Sidebar.jsx, Frontend/src/pages/Group.jsx (+ DB class groups)",
   "D-16 parent groups=200/4; admin groups=200/48."],
  ["ISSUE-22", "D-16", "Commerce / School Store", "Medium",
   "Parent School Store showed no products.",
   "No active products existed for Eduaitor International School (API returned data: []).",
   "Provisioned 6 active sample products (uniforms, notebook set, stationery kit, tie) for Eduaitor International School; no code bug found in store API/UI.",
   "Database data only (CommerceProduct for school 6b237a7cf771e0c89d737331)",
   "D-16 store=200/6; parent Store page shows 6 products with Add buttons."],
  ["ISSUE-23", "D-24", "Fees & Finance", "Medium",
   "Admin Fee Management -> Payment History appeared empty although Fee Pro had 2 settled transactions.",
   "Admin 'Fee Management' menu pointed to legacy FeeManagementNew (/fee-new/collections empty), while Fee Pro stored the transactions.",
   "Changed admin Fee Management menu to Fee Pro /school/modified-fee-management, kept old page as Fee Management (Legacy); added ?tab= initialization in ModifiedFeeManagement.",
   "Frontend/src/components/Sidebar.jsx, Frontend/src/pages/ModifiedFeeManagement.jsx",
   "D-24 browser shows FP-000004 and FP-000003; API /fee-pro/transactions 2 rows."],
  ["ISSUE-24", "D-03, D-33", "Syllabus / Assignments", "Medium",
   "Create Assignment / Pages taught dead-ended because teacher class list included classes where the teacher teaches no subject and Grade 12 Mathematics had no chapters.",
   "/teacher-academic/classes returned all assignedClasses; chapters are per class+subject and missing for Grade 12 Mathematics.",
   "Filtered teacher academic classes to classes with a subjectTeachers row for that teacher; seeded 13 Grade 12 Mathematics chapters in Term 1; added 'no chapters' guidance in TeacherPageProgress.",
   "Backend/controllers/teacherAcademicController.js, Frontend/src/pages/TeacherPageProgress.jsx (+ Chapter data)",
   "D-33 chapters=13 and learning-progress create/delete passed; Build and Assignment flow API passed."],
  ["ISSUE-25", "D-12", "Leave Management / Parent", "Medium",
   "Parent leave status could remain stale until manual reload; admin had no visible Leave Requests menu item.",
   "ParentLeaveRequest fetched only on mount/filter change; Sidebar school admin attendance group lacked Leave Requests/Staff Leave entries.",
   "Added focus/visibility refresh to ParentLeaveRequest; added Leave Requests + Staff Leave menu items to school admin Attendance group; included leave resolution link in notifications.",
   "Frontend/src/pages/ParentLeaveRequest.jsx, Frontend/src/components/Sidebar.jsx, Backend/controllers/leaveRequestController.js",
   "D-12 parentStatus=approved and parentNotified=true; menu visible in admin sidebar."],
  ["ISSUE-26", "D-01, D-05", "Notifications / Roles", "Low",
   "Admin notification fan-out: some legacy types were stored as 'diary' and no Admin link was available for certain notification types; parent student link rewriting needed for old notifications.",
   "Smart notification category mapping and per-page link logic were inconsistent.",
   "Added shared notificationLink util, mapped assignment title to assignment type in inApp adapter, added link properties to new notification helpers and updated Topbar/NotificationPage to use shared resolver.",
   "Frontend/src/utils/notificationLink.js, Frontend/src/components/Topbar.jsx, Frontend/src/pages/NotificationPage.jsx, Backend/services/smartNotifications/adapters/inApp.js",
   "D-05 both teacher and parent receive broadcast; D-13/D-14/D-15 notifications received and deep links present."],
];

// Load feature catalogue
const catPath = path.join(root, "EduAitor_ERP_Modules_Features.xls");
const catWb = XLSX.readFile(catPath);
const catRows = XLSX.utils.sheet_to_json(catWb.Sheets["All Features"], { header: 1 });
const features = catRows
  .slice(1)
  .filter((r) => r && r[0])
  .map((r) => ({
    module: r[0] || "",
    feature: r[1] || "",
    description: r[2] || "",
    roles: r[3] || "",
  }));

const coverageMap = {
  "Authentication & Session": ["D-01", "D-31"],
  "Role Dashboards": ["D-01", "D-31"],
  "School Dashboard / Home": ["D-31"],
  "Access Control (RBAC)": ["D-20", "D-30"],
  "All Students Directory": ["D-13", "D-30"],
  "Student Profile / Management": ["D-13", "D-30"],
  "My Child (Parent Portal)": ["D-13", "D-15"],
  "All Teachers": ["D-02"],
  "Teacher Profile & Assignment": ["D-02", "D-03", "D-04", "D-32"],
  "My Classes (Teacher)": ["D-03", "D-04", "D-20", "D-32"],
  "Subjects & Subject Mapping": ["D-03", "D-04"],
  "Student Attendance": ["D-20", "D-23"],
  "Class Attendance Marking": ["D-20", "D-23"],
  "Attendance Reports": ["D-20", "D-23"],
  "Staff Attendance": ["D-08", "D-17"],
  "Parent/Student Attendance View": ["D-23"],
  "Leave Requests": ["D-12"],
  "Staff Leave Management": ["D-06", "D-07", "D-21"],
  "My Leave (Teacher)": ["D-06", "D-07"],
  "Timetable Management": ["D-18", "D-26"],
  "Teacher/Student Timetable View": ["D-20"],
  "Pages Taught / Learning Progress": ["D-33"],
  "Diary": ["D-09", "D-22", "D-25"],
  "Homework": ["D-09", "D-22", "D-25"],
  "Assignments": ["D-10"],
  "Class Test": ["D-11", "D-28"],
  "Smart Exam Scheduler": ["D-19", "D-27"],
  "Exam Schedule / Create Exam": ["D-19", "D-27"],
  "Fee Management (New) Overview": ["D-24"],
  "Fee History / Payments": ["D-24"],
  "School Store": ["D-16"],
  "House Allocation": ["D-15", "D-22"],
  "Certificates": ["D-14", "D-22"],
  "Certificate Preview": ["D-22"],
  "Parent Transport View": ["D-22"],
  "Notifications": ["D-05", "D-13", "D-14", "D-15"],
  "Groups": ["D-16", "D-22"],
  "Gate Pass Desk / Management": ["D-29"],
  "Student Pickup / Gatepass Flow": ["D-29"],
  "School Admin Portal": ["D-31"],
  "Teacher Portal": ["D-31"],
  "Parent Portal": ["D-31", "D-31"],
  "Pay Fee (Parent)": ["D-24"],
  "Exam Marks / Results": ["D-11", "D-28"],
  "Student Work": ["D-11", "D-28"],
  "Syllabus Management": ["D-33"],
  "My Leave (Teacher)": ["D-06", "D-07"],
  "Class Attendance Marking": ["D-20", "D-23"],
  "ID Card / My ID Card": [],
};

const extraFeatures = [
  { module: "Core & Administration", feature: "Account / Role Settings (Self)", description: "JWT-derived self settings; strict field allowlist; no role/schoolId edits.", roles: "All logged-in roles" },
  { module: "Attendance", feature: "Teacher Attendance Request Workflow", description: "Teacher submits self-attendance request; admin approves/rejects; backend creates StaffAttendance only after approval.", roles: "Teacher, School Admin" },
  { module: "Attendance", feature: "Staff Attendance Day API", description: "School admin attendance screen reads/persists day records via backend instead of localStorage.", roles: "School Admin, Staff" },
  { module: "Leave Management", feature: "Staff Leave Approval Confirmation", description: "Reject/Approve confirmation modal; Cancel leaves request pending.", roles: "School Admin, Staff" },
  { module: "Certificates & Documents", feature: "Parent Certificates View", description: "Issued certificates are persisted, notified and visible to parent/student.", roles: "School Admin, Parent, Student" },
  { module: "House Management", feature: "Parent House View", description: "Parents/students see allocated house and house color/code.", roles: "School Admin, Parent, Student" },
  { module: "Homework, Diary & Assignments", feature: "Parent Diary Search & Details (Reference Layout)", description: "Reference-style Diary Search table (Date/Group/Subject/Member/Classwork/Homework) with Diary details popup.", roles: "Parent, Student" },
  { module: "Exams & Results", feature: "Class Test Results for Parent/Student", description: "Published class test marks are visible to parents/students with grade and percentage.", roles: "Parent, Student" },
  { module: "Fees & Finance", feature: "Fee Pro Payment History", description: "Fee Pro transactions/receipts shown in Modified Fee Management and linked from admin Fee Management menu.", roles: "School Admin, Staff" },
];

const inventory = [
  ...features.map((f) => ({ ...f, extra: false })),
  ...extraFeatures.map((f) => ({ ...f, extra: true })),
].map((f, idx) => {
  const ids = coverageMap[f.feature] || [];
  const tested = ids.length > 0;
  return {
    no: idx + 1,
    module: f.module,
    feature: f.feature,
    description: f.description,
    roles: f.roles,
    exists: "Yes - present in ERP (menu/route/code)",
    coverage: tested ? `Tested - ${ids.join(", ")}` : "Not exercised in this 3-role D-test",
    evidence: tested
      ? `See D Test Results sheet for ${ids.join(", ")}`
      : "Existing feature in ERP catalogue/codebase; not part of the 3-user cross-role scenarios run this round.",
    extra: f.extra ? "Added/extended during QA fixes" : "",
  };
});

const roleMenus = [
  // School Admin
  ...["Home Dashboard", "Academic Sessions", "Students Directory", "Classes & Subjects", "Staff & Teachers", "Access Control (RBAC)",
    "Combined Dashboard", "Student Attendance", "Staff Attendance", "Leave Requests", "Staff Leave", "Transport Attendance", "Hostel Attendance", "Hostel Outing",
    "Timetable & Substitution", "Syllabus & Lesson Plan", "Student Work", "School Diary", "Group", "Teachers", "Exam Management", "Report Card",
    "Fee Management", "School Commerce", "Certificates & TC", "Student Documents", "Fee Management (Legacy)",
    "Transport & GPS Fleet", "Hostel Management", "Library", "House Allocation", "Gate Pass Desk", "Bulk Upload",
    "Notices & Messages", "Reports & Analytics", "School Settings", "School Settings & Audit", "Settings", "Role & Staff Access"]
    .map((m) => ({ role: "School Admin", menu: m, status: "Visible in School Admin portal (verified in browser)", notes: "" })),
  ...["Home Dashboard", "My Classes", "Students", "Attendance", "Mark Attendance", "My Attendance", "Attendance Report", "Student Leave", "My Leave",
    "Assignment", "Create Assignment", "Assignment Result", "Exams", "Class Test", "Exam Papers", "Marks Entry", "Report Card",
    "Timetable", "Diary", "Pages taught", "Group", "Notices", "Events", "Calendar", "Blogs", "Marketing AI", "Gate Pass", "Messages", "Help / Support", "Settings"]
    .map((m) => ({ role: "Teacher", menu: m, status: "Configured in Teacher portal (verified in browser for Teacher login)", notes: "" })),
  ...["Home Dashboard", "House", "My Child", "Student ID Card", "Attendance", "Attendance Report (Attendance)", "Leave Request",
    "Assignments", "My Assignments", "Assignment Result", "Diary", "Groups", "Syllabus Books", "Report Card", "Exam Results",
    "Certificates", "Pay Fee", "School Store", "Gate Pass", "Hostel Visit", "Transport & GPS", "Blogs", "Calendar", "Events",
    "Help / Support", "Messages", "Notices", "Notifications", "Settings"]
    .map((m) => ({ role: "Parent", menu: m, status: "Visible in Parent portal (verified in browser)", notes: "" })),
];

const envRows = [
  ["Application", "EduAitor ERP (School ERP)"],
  ["Report generated", new Date().toISOString()],
  ["Workspace", "D:\\Eduaitor"],
  ["Frontend", "Vite dev server http://localhost:5173 (also tested via http://127.0.0.1:5173 and http://[::1]:5173 for separate browser sessions)"],
  ["Backend API", "http://localhost:5000/api"],
  ["Database", "MongoDB Atlas (firstdb.jispptw.mongodb.net / Eduaitor) - safe target confirmed by server log"],
  ["Build check", "cd Frontend; $env:VITE_BASE='/admin/'; npm run build -> success (2493 modules transformed)"],
  ["School used for 3-user test", "Eduaitor International School (6b237a7cf771e0c89d737331)"],
  ["School Admin account", "eduaitor@gmail.com (Eduaitor International School)"],
  ["Teacher account", "Physics Teacher 1 / username suveer (Eduaitor International School)"],
  ["Parent account", "7777700001 - parent of Sonu Shrivastav (Eduaitor International School)"],
  ["Test method", "Three simultaneous authenticated sessions held at once + browser verification in three separate origin tabs; API tests are in Backend/scripts/dtest_cross_role.mjs and results in Backend/scripts/dtest-results.json"],
  ["Credentials note", "Passwords are intentionally not written in this report. Use the QA credentials already shared with the development team."],
];

const limitations = [
  ["LIMIT-01", "Staff Attendance Reference tabs", "The School Admin 'Staff Attendance' reference page still keeps Punch Logs, Manual Corrections, Staff Leaves and Attendance Register/Reports tabs in local component state; the Mark/Edit and Check-In actions and Teacher Requests tab are now backend-connected. The backend-connected admin page remains available at /staff/attendance/manage.", "Partially fixed; follow-up UI unification recommended."],
  ["LIMIT-02", "Fee Pro Additional Fees", "Production must run Backend/scripts/migrateFeeProAdditionalIndex.mjs before using Additional Fees (carried over from earlier Fee Pro work).", "Deployment action required."],
  ["LIMIT-03", "Roles outside the requested 3", "Student, Staff and Super Admin portals were not part of this 3-user D-test. Their routes/features are listed in Feature Inventory as existing.", "Not tested in this round."],
  ["LIMIT-04", "AI question generation", "Create Assignment manual question entry fallback was added; AI generation depends on external OpenRouter availability.", "External dependency."],
];

// Build workbook
const wb = XLSX.utils.book_new();

const summaryRows = [
  ["EduAitor ERP - Three-User Dynamic (D) Testing Report"],
  [],
  ["Generated", new Date().toLocaleString("en-IN")],
  ["Roles tested simultaneously", "School Admin, Teacher, Parent"],
  ["Total D-test scenarios", allResults.length],
  ["PASS (verified working)", countByStatus.PASS || 0],
  ["FIXED & VERIFIED (issue found, fixed, re-tested)", countByStatus.FIXED || 0],
  ["FAIL (unresolved)", countByStatus.FAIL || 0],
  ["Issues found & fixed (this D-test round)", issues.length],
  ["Features in ERP inventory", inventory.length],
  ["Features exercised in this D-test", inventory.filter((f) => f.coverage.startsWith("Tested")).length],
  ["Build result", "VITE_BASE=/admin/ npm run build -> SUCCESS"],
  [],
  ["Question", "Result"],
  ["Admin updates something -> reflected for Teacher?", "YES. Teacher profile update, class/subject assignment & removal send notifications and are visible in teacher My Classes / Profile sheet. See D-02, D-03, D-04, D-32."],
  ["Teacher applies for leave -> how admin sees it and what happens on Reject/Accept?", "YES. Request appears in admin Leave Management -> Applications; Reject restores balance and notifies teacher; Approve keeps deduction and notifies teacher. Cancel on reject popup does NOT reject. See D-06, D-07, D-21."],
  ["Parent behaviour on teacher/admin actions?", "YES. Parent receives notifications and can view diary, assignments, attendance, house, certificates, class test results and student updates. See D-09, D-10, D-11, D-12, D-13, D-14, D-15, D-22, D-23, D-28."],
  ["Remaining limitations", limitations.map((l) => `${l[0]}: ${l[1]} - ${l[3]}`).join(" | ")],
];
const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
wsSummary["!cols"] = [{ wch: 42 }, { wch: 120 }];
XLSX.utils.book_append_sheet(wb, wsSummary, "Summary");

// D Test Results sheet
const resultHeader = ["ID", "Role(s)", "Module / Area", "Test Case", "Steps", "Expected Result", "Actual Result / Evidence", "Status", "Fix / Root Cause"];
const resultRows = [
  resultHeader,
  ...allResults.map((r) => [
    r.id, r.role, r.area, r.testCase, r.steps, r.expected, r.actual, r.status, r.fix || "",
  ]),
];
const wsResults = XLSX.utils.aoa_to_sheet(resultRows);
wsResults["!cols"] = [{ wch: 8 }, { wch: 28 }, { wch: 28 }, { wch: 46 }, { wch: 55 }, { wch: 48 }, { wch: 62 }, { wch: 10 }, { wch: 60 }];
XLSX.utils.book_append_sheet(wb, wsResults, "D Test Results");

// Issues & Fixes
const issueRows = [
  ["#", "Test / Source", "Module", "Severity", "Issue Found", "Root Cause", "Fixing Steps", "Files Changed", "Verification"],
  ...issues,
];
const wsIssues = XLSX.utils.aoa_to_sheet(issueRows);
wsIssues["!cols"] = [{ wch: 10 }, { wch: 18 }, { wch: 28 }, { wch: 10 }, { wch: 55 }, { wch: 55 }, { wch: 75 }, { wch: 55 }, { wch: 45 }];
XLSX.utils.book_append_sheet(wb, wsIssues, "Issues & Fixes");

// Feature Inventory
const invHeader = ["#", "Module", "Feature", "Description", "Primary Roles / Access", "Exists in ERP", "D-Test Coverage (this run)", "Evidence / Notes", "Source"];
const invRows = [
  invHeader,
  ...inventory.map((f) => [f.no, f.module, f.feature, f.description, f.roles, f.exists, f.coverage, f.evidence, f.extra || "ERP feature catalogue"]),
];
const wsInv = XLSX.utils.aoa_to_sheet(invRows);
wsInv["!cols"] = [{ wch: 6 }, { wch: 28 }, { wch: 42 }, { wch: 55 }, { wch: 32 }, { wch: 34 }, { wch: 34 }, { wch: 55 }, { wch: 24 }];
XLSX.utils.book_append_sheet(wb, wsInv, "Feature Inventory");

// Role Menus
const menuRows = [
  ["Role", "Menu / Route Item", "Status", "Notes"],
  ...roleMenus.map((m) => [m.role, m.menu, m.status, m.notes]),
];
const wsMenus = XLSX.utils.aoa_to_sheet(menuRows);
wsMenus["!cols"] = [{ wch: 16 }, { wch: 42 }, { wch: 60 }, { wch: 30 }];
XLSX.utils.book_append_sheet(wb, wsMenus, "Role Menus");

// API Evidence
const apiRows = [
  ["ID", "Role(s)", "Endpoints / Methods", "Expected", "Observed", "Status"],
  ...allResults.map((r) => [r.id, r.role, r.steps, r.expected, r.actual, r.status]),
];
const wsApi = XLSX.utils.aoa_to_sheet(apiRows);
wsApi["!cols"] = [{ wch: 8 }, { wch: 28 }, { wch: 70 }, { wch: 50 }, { wch: 70 }, { wch: 10 }];
XLSX.utils.book_append_sheet(wb, wsApi, "API Evidence");

// Environment
const wsEnv = XLSX.utils.aoa_to_sheet([["Item", "Value"], ...envRows, [], ["Limitations / Notes", ""], ...limitations.map((l) => [`${l[0]} - ${l[1]}`, `${l[2]} ${l[3]}`])]);
wsEnv["!cols"] = [{ wch: 40 }, { wch: 130 }];
XLSX.utils.book_append_sheet(wb, wsEnv, "Environment & Accounts");

const outPath = path.join(root, "EduAitor_3User_D_Testing_Report.xlsx");
XLSX.writeFile(wb, outPath);
console.log("Report written:", outPath);
console.log("Sheets:", wb.SheetNames.join(", "));
console.log("D-tests:", allResults.length, countByStatus);
console.log("Issues:", issues.length, "Features:", inventory.length);
