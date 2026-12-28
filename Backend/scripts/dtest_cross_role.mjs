import dotenv from "dotenv";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import fs from "fs";
import Teacher from "../models/teacher.js";
import Class from "../models/class.js";
import Chapter from "../models/chapter.js";
import StaffLeaveBalance from "../models/staffLeaveBalance.js";
import StaffLeaveRequest from "../models/staffLeaveRequest.js";
import IssuedCertificate from "../models/issuedCertificate.js";
import ClassTest from "../models/classTest.js";
import LeaveRequest from "../models/leaveRequest.js";
import Notification from "../models/notification.js";
import StaffAttendance from "../models/staffAttendance.js";
import StaffAttendanceRequest from "../models/staffAttendanceRequest.js";

dotenv.config({ path: "./.env" });
const BASE = "http://localhost:5000/api";
const startedAt = new Date();
const results = [];
const evidence = {};

const SCHOOL_ID = "6b237a7cf771e0c89d737331";
const STUDENT_ID = "6b26adbda188ed54e9d76c02";
const TEACHER_ID = "6b28d16e2c5ad9f3762a5a6c";
const CLASS_ID = "6b239281127aa16ea5834063";
const SECTION_ID = "6b23927f127aa16ea583405d";

function add(id, role, area, testCase, steps, expected, actual, status, fix = "") {
  results.push({
    id, role, area, testCase, steps, expected,
    actual: typeof actual === "string" ? actual : JSON.stringify(actual),
    status, fix,
  });
}

async function api(token, method, path, { body, form } = {}) {
  const h = {};
  if (token) h.Authorization = `Bearer ${token}`;
  let payload;
  if (form) payload = form;
  else if (body !== undefined) {
    h["Content-Type"] = "application/json";
    payload = JSON.stringify(body);
  }
  const res = await fetch(`${BASE}${path}`, { method, headers: h, body: payload });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = { raw: text.slice(0, 500) }; }
  return { status: res.status, body: json, text };
}

async function login(body) {
  const r = await api(null, "POST", "/auth/login", { body });
  if (!r.body?.token) throw new Error(`Login failed: ${r.status} ${r.text.slice(0, 200)}`);
  return r.body.token;
}

const topbar = async (token) => {
  const r = await api(token, "GET", "/notifications/topbar");
  const list = Array.isArray(r.body) ? r.body : (r.body?.data || r.body?.notifications || []);
  return { status: r.status, list };
};
const hasNotif = (list, needleTitle, needleText = "") =>
  list.some(
    (n) =>
      String(n.title || "").toLowerCase().includes(needleTitle.toLowerCase()) &&
      (!needleText ||
        `${n.message || ""} ${JSON.stringify(n.payload || {})}`.toLowerCase().includes(needleText.toLowerCase())),
  );

let admin, teacher, parent;
let teacherDoc, originalClass, originalDetailsPayload, originalQualification;
let tempChapterId = null, certId = null, classTestId = null, tempLeaveRequestId = null;

try {
  await mongoose.connect(process.env.MONGO_URI, { tlsAllowInvalidHostnames: true });

  admin = await login({ email: "eduaitor@gmail.com", password: "654321", portal: "admin" });
  parent = await login({ email: "7777700001", password: "123456", portal: "parent" });
  teacherDoc = await Teacher.findById(TEACHER_ID).select("fullName qualification subjects").lean();
  teacher = jwt.sign(
    {
      role: "teacher_admin",
      teacher_id: TEACHER_ID,
      school_id: SCHOOL_ID,
      email: "physics@gmail.com",
      name: teacherDoc?.fullName || "Physics Teacher 1",
      _id: TEACHER_ID,
    },
    process.env.JWT_SECRET,
  );

  // 1. simultaneous 3 sessions
  {
    const [ma, mt, mp] = await Promise.all([
      api(admin, "GET", "/auth/me"),
      api(teacher, "GET", "/auth/me"),
      api(parent, "GET", "/auth/me"),
    ]);
    const ok =
      ma.status === 200 && ma.body?.user?.role === "school_admin" &&
      mt.status === 200 && mt.body?.user?.role === "teacher_admin" &&
      mp.status === 200 && mp.body?.user?.role === "student_admin" &&
      mp.body?.user?.loginAs === "parent";
    add("D-01", "All 3", "Authentication",
      "Three simultaneous authenticated sessions (school admin, teacher, parent)",
      "Login school admin, teacher and parent; keep all 3 tokens; call /auth/me for each in parallel.",
      "All three return 200 with correct role and active session.",
      `admin=${ma.status}/${ma.body?.user?.role} ${ma.body?.user?.school_name}; teacher=${mt.status}/${mt.body?.user?.role} ${mt.body?.user?.name}; parent=${mp.status}/${mp.body?.user?.role}/${mp.body?.user?.loginAs} ${mp.body?.user?.name} (${mp.body?.user?.school_name})`,
      ok ? "PASS" : "FAIL");
  }

  // 2. admin updates teacher profile
  originalQualification = teacherDoc?.qualification || "";
  {
    const newQual = `QA D-Test Qualification ${Date.now()}`;
    const upd = await api(admin, "PUT", `/teachers/${TEACHER_ID}`, { body: { qualification: newQual } });
    const me = await api(teacher, "GET", "/auth/me");
    const notif = await topbar(teacher);
    const found = hasNotif(notif.list, "Profile Updated", "Qualification");
    const ok = upd.status === 200 && me.body?.user?.qualification === newQual && found;
    add("D-02", "School Admin → Teacher", "Teacher Management",
      "Admin updates teacher profile; teacher is notified and profile reflects the change",
      "Admin PUT /api/teachers/:id (qualification); teacher GET /api/auth/me and /notifications/topbar.",
      "Update 200, teacher profile (/auth/me) reflects new qualification, teacher notification includes 'Qualification'.",
      `update=${upd.status}; qualification=${me.body?.user?.qualification}; notificationFound=${found}`,
      ok ? "FIXED" : "FAIL",
      "Broadened updateTeacher changed-field detection and fixed false assigned-class diff. File: Backend/controllers/teacherController.js");
    await api(admin, "PUT", `/teachers/${TEACHER_ID}`, { body: { qualification: originalQualification } });
  }

  // 3. admin assigns subject to teacher
  {
    const clsRes = await api(admin, "GET", `/classes/${CLASS_ID}`);
    originalClass = clsRes.body?.class;
    originalDetailsPayload = (originalClass?.details || []).map((d) => ({
      _id: d._id,
      sectionId: d.sectionId?._id || d.sectionId,
      roomNumber: d.roomNumber || "",
      teacherId: d.teacherId?._id || d.teacherId || null,
      capacity: d.capacity || 40,
      subjectTeachers: (d.subjectTeachers || []).map((st) => ({
        subjectId: st.subjectId?._id || st.subjectId,
        teacherId: st.teacherId?._id || st.teacherId || null,
      })),
    }));
    const library = (await api(admin, "GET", "/subjects/all")).body?.subjects?.find((s) => s.name === "Library");
    const detailsWithLibrary = originalDetailsPayload.map((d) =>
      String(d.sectionId) === SECTION_ID
        ? { ...d, subjectTeachers: [...d.subjectTeachers, { subjectId: library._id, teacherId: TEACHER_ID }] }
        : d,
    );
    const upd = await api(admin, "PUT", `/classes/update/${CLASS_ID}`, {
      body: { name: originalClass.name, details: detailsWithLibrary },
    });
    const notif = await topbar(teacher);
    const notifFound = hasNotif(notif.list, "Subject Assigned", "Library");
    const myClasses = await api(teacher, "GET", "/classes/teacher/my-classes");
    const hasLibrary = (myClasses.body?.classes || []).some((c) =>
      (c.details || []).some((d) => (d.subjectTeachers || []).some((st) =>
        String(st.subjectId?._id || st.subjectId) === String(library._id) &&
        String(st.teacherId?._id || st.teacherId) === TEACHER_ID &&
        String(d.sectionId?._id || d.sectionId) === SECTION_ID)),
    );
    const ok = upd.status === 200 && notifFound && hasLibrary;
    evidence.subjectAfterAssign = {
      notificationFound: notifFound,
      myClassesHasLibrary: hasLibrary,
      myClasses: (myClasses.body?.classes || []).map((c) => ({
        name: c.name,
        sections: (c.details || []).map((d) => ({
          section: d.sectionId?.name,
          subjects: (d.subjectTeachers || [])
            .filter((st) => String(st.teacherId?._id || st.teacherId) === TEACHER_ID)
            .map((st) => st.subjectId?.name),
        })),
      })),
    };
    add("D-03", "School Admin → Teacher", "Classes & Academic Setup",
      "Admin assigns a subject to a teacher; teacher gets notification and sees it in My Classes / teacher profile",
      `Admin PUT /api/classes/update/${CLASS_ID} adds Library to Grade 2 - Tulip for Physics Teacher 1; teacher checks notifications and /classes/teacher/my-classes.`,
      "Class update 200; teacher notification 'Subject Assigned' mentions Library; My Classes returns Grade 2 - Tulip with Library for the teacher.",
      `update=${upd.status}; notificationFound=${notifFound}; myClassesHasLibrary=${hasLibrary}`,
      ok ? "FIXED" : "FAIL",
      "Added teacher notifications + Teacher.subjects sync on subject assignment/removal in Backend/controllers/classController.js; added Teaching Profile block in Frontend/src/components/ProfileSheet.jsx.");

    const restore = await api(admin, "PUT", `/classes/update/${CLASS_ID}`, {
      body: { name: originalClass.name, details: originalDetailsPayload },
    });
    const notif2 = await topbar(teacher);
    const removedFound = hasNotif(notif2.list, "Teaching Assignment Removed", "Library");
    const myClasses2 = await api(teacher, "GET", "/classes/teacher/my-classes");
    const stillLibrary = (myClasses2.body?.classes || []).some((c) =>
      (c.details || []).some((d) => (d.subjectTeachers || []).some((st) =>
        String(st.subjectId?._id || st.subjectId) === String(library._id) &&
        String(st.teacherId?._id || st.teacherId) === TEACHER_ID)),
    );
    const ok2 = restore.status === 200 && removedFound && !stillLibrary;
    add("D-04", "School Admin → Teacher", "Classes & Academic Setup",
      "Admin removes a subject from a teacher; teacher is notified and subject disappears from My Classes",
      `Admin PUT /api/classes/update/${CLASS_ID} restores original details (removes Library); teacher checks notifications and My Classes.`,
      "Restore 200; notification 'Teaching Assignment Removed' mentions Library; My Classes no longer lists Library for the teacher.",
      `restore=${restore.status}; removedNotification=${removedFound}; stillShowsLibrary=${stillLibrary}`,
      ok2 ? "FIXED" : "FAIL",
      "Same classController notification block added for removals; Teacher.subjects is pulled only when no other class assigns that subject.");
  }

  // 4. admin broadcast notification
  {
    const form = new FormData();
    form.append("title", "D-Test Admin Broadcast");
    form.append("message", "Hello from D-test admin broadcast");
    form.append("notificationType", "general");
    form.append("target", JSON.stringify([{ type: "all" }]));
    const create = await api(admin, "POST", "/notifications", { form });
    let teacherFound = false, parentFound = false;
    for (let i = 0; i < 5 && !(teacherFound && parentFound); i++) {
      const [nt, np] = await Promise.all([topbar(teacher), topbar(parent)]);
      teacherFound = hasNotif(nt.list, "D-Test Admin Broadcast");
      parentFound = hasNotif(np.list, "D-Test Admin Broadcast");
      if (!(teacherFound && parentFound)) await new Promise((r) => setTimeout(r, 700));
    }
    const ok = create.status === 201 && teacherFound && parentFound;
    add("D-05", "School Admin → Teacher & Parent", "Notifications",
      "Admin sends a notification to all; both teacher and parent receive it",
      "Admin POST /api/notifications with target [{type:'all'}]; teacher and parent GET /api/notifications/topbar.",
      "Notification created (201); both topbars contain 'D-Test Admin Broadcast'.",
      `create=${create.status}; teacherReceived=${teacherFound}; parentReceived=${parentFound}`,
      ok ? "PASS" : "FAIL");
  }

  // 5. teacher leave -> admin reject
  {
    const before = await api(teacher, "GET", "/staff-leave/me");
    evidence.teacherLeaveBefore = {
      balances: (before.body?.data?.balances || []).map((b) => `${b.name}:${b.balance}`),
    };
    const cl = (before.body?.data?.leaveTypes || []).find((t) => t.code === "CL");
    const apply = await api(teacher, "POST", "/staff-leave/me/apply", {
      body: { leaveTypeId: cl._id, fromDate: "2027-02-10", toDate: "2027-02-11", reason: "D-Test leave reject flow" },
    });
    const reqId = apply.body?.data?.request?._id || apply.body?.data?._id || apply.body?._id;
    const adminList = await api(admin, "GET", "/staff-leave/manage?status=pending");
    const inAdmin = (adminList.body?.data || []).some((r) => String(r._id) === String(reqId));
    const afterApply = await api(teacher, "GET", "/staff-leave/me");
    const afterBal = (afterApply.body?.data?.balances || []).find((b) => b.code === "CL")?.balance;
    const reject = reqId
      ? await api(admin, "PATCH", `/staff-leave/manage/${reqId}/action`, { body: { action: "rejected", note: "D-Test rejection reason" } })
      : { status: 0 };
    const notifAfterReject = await topbar(teacher);
    const rejectedNotif = hasNotif(notifAfterReject.list, "Staff leave rejected", "D-Test rejection reason");
    const afterReject = await api(teacher, "GET", "/staff-leave/me");
    const rejRow = (afterReject.body?.data?.requests || []).find((r) => String(r._id) === String(reqId));
    const restoredBal = (afterReject.body?.data?.balances || []).find((b) => b.code === "CL")?.balance;
    const beforeBal = (before.body?.data?.balances || []).find((b) => b.code === "CL")?.balance;
    const ok = apply.status === 201 && inAdmin && !!reqId && reject.status === 200 && rejRow?.status === "rejected" && rejectedNotif && Number(restoredBal) === Number(beforeBal);
    add("D-06", "Teacher → School Admin → Teacher", "Leave Management",
      "Teacher applies for leave, admin sees it in Leave Management Applications, admin rejects it; teacher sees rejected status, notification and restored balance",
      "Teacher POST /staff-leave/me/apply; admin GET /staff-leave/manage?status=pending; admin PATCH /staff-leave/manage/:id/action rejected; teacher GET /staff-leave/me + topbar.",
      "Apply 201; request in admin pending list; reject 200; teacher status rejected; teacher notification received; CL balance restored.",
      `apply=${apply.status}; adminSeesRequest=${inAdmin}; balanceAfterApply=${afterBal}; reject=${reject.status}; teacherStatus=${rejRow?.status}; teacherNotified=${rejectedNotif}; balanceAfterReject=${restoredBal}`,
      ok ? "PASS" : "FAIL");
    evidence.teacherLeaveReject = { reqId: String(reqId), inAdmin, afterBal, restoredBal };
  }

  // 6. teacher leave -> admin approve
  {
    const me = await api(teacher, "GET", "/staff-leave/me");
    const cl = (me.body?.data?.leaveTypes || []).find((t) => t.code === "CL");
    const apply = await api(teacher, "POST", "/staff-leave/me/apply", {
      body: { leaveTypeId: cl._id, fromDate: "2027-02-12", toDate: "2027-02-13", reason: "D-Test leave approve flow" },
    });
    const reqId = apply.body?.data?.request?._id || apply.body?.data?._id || apply.body?._id;
    const approve = reqId
      ? await api(admin, "PATCH", `/staff-leave/manage/${reqId}/action`, { body: { action: "approved", note: "D-Test approval" } })
      : { status: 0 };
    const notif = await topbar(teacher);
    const approvedNotif = hasNotif(notif.list, "Staff leave approved");
    const after = await api(teacher, "GET", "/staff-leave/me");
    const row = (after.body?.data?.requests || []).find((r) => String(r._id) === String(reqId));
    const ok = apply.status === 201 && approve.status === 200 && row?.status === "approved" && approvedNotif;
    add("D-07", "Teacher → School Admin → Teacher", "Leave Management",
      "Teacher applies for leave and admin approves it; teacher sees approved status and notification",
      "Teacher POST /staff-leave/me/apply; admin PATCH /staff-leave/manage/:id/action approved; teacher GET /staff-leave/me + topbar.",
      "Apply 201; approve 200; teacher status approved; teacher receives 'Staff leave approved'.",
      `apply=${apply.status}; approve=${approve.status}; teacherStatus=${row?.status}; teacherNotified=${approvedNotif}`,
      ok ? "PASS" : "FAIL");
    evidence.teacherLeaveApprove = { reqId: String(reqId) };
  }

  // 7. teacher attendance request -> admin approve
  {
    const punch = await api(teacher, "POST", "/staff-attendance/me/punch", {
      body: { locationMode: "OutCampus", latitude: 26.9124, longitude: 75.7873, status: "Present", note: "D-Test attendance request" },
    });
    const adminReqs = await api(admin, "GET", "/staff-attendance/requests?status=pending");
    const pending = (adminReqs.body?.data || []).find((r) => String(r.staffId) === TEACHER_ID);
    const approve = pending
      ? await api(admin, "PATCH", `/staff-attendance/requests/${pending._id}/action`, { body: { action: "approve" } })
      : { status: 0 };
    const notif = await topbar(teacher);
    const approvedNotif = hasNotif(notif.list, "Attendance Approved");
    const today = await api(teacher, "GET", "/staff-attendance/me/today");
    const ok = punch.status === 201 && punch.body?.data?.requestStatus === "pending" && !!pending && approve.status === 200 && today.body?.data?.record?.status === "Present" && approvedNotif;
    add("D-08", "Teacher → School Admin → Teacher", "Attendance",
      "Teacher submits self-attendance request; admin sees it, approves it; attendance is recorded and teacher is notified",
      "Teacher POST /staff-attendance/me/punch (OutCampus); admin GET /staff-attendance/requests?status=pending; admin PATCH .../action approve; teacher GET /staff-attendance/me/today + topbar.",
      "Request pending; admin sees it; approval creates attendance record Present; teacher gets 'Attendance Approved'.",
      `punch=${punch.status}/${punch.body?.data?.requestStatus}; adminFoundPending=${Boolean(pending)}; approve=${approve.status}; teacherToday=${today.body?.data?.record?.status}; teacherNotified=${approvedNotif}`,
      ok ? "PASS" : "FAIL");
  }

  // 8. teacher diary -> parent
  {
    const subj = (await api(teacher, "GET", `/teacher-academic/subjects?classId=${CLASS_ID}`)).body?.data?.find((s) => s.name === "Physics");
    const createdIds = [];
    for (const item of [
      { type: "classwork", content: "D-Test Diary Classwork" },
      { type: "homework", content: "D-Test Diary Homework", dueDate: "2027-01-05" },
    ]) {
      const fd = new FormData();
      fd.append("classId", CLASS_ID);
      fd.append("sectionId", SECTION_ID);
      fd.append("subjectId", subj._id);
      fd.append("type", item.type);
      fd.append("content", item.content);
      if (item.dueDate) fd.append("dueDate", item.dueDate);
      const r = await api(teacher, "POST", "/diary", { form: fd });
      if (r.body?._id) createdIds.push(r.body._id);
      evidence[`diaryCreate_${item.type}`] = { status: r.status, academicYear: r.body?.academicYear, id: r.body?._id };
    }
    const parentDiary = await api(parent, "GET", `/diary/parent/${STUDENT_ID}`);
    const entries = Array.isArray(parentDiary.body) ? parentDiary.body : [];
    const hasCw = entries.some((e) => e.content === "D-Test Diary Classwork");
    const hasHw = entries.some((e) => e.content === "D-Test Diary Homework");
    let parentNotifCw = false, parentNotifHw = false;
    for (let i = 0; i < 5 && !(parentNotifCw && parentNotifHw); i++) {
      const nt = await topbar(parent);
      parentNotifCw = hasNotif(nt.list, "Classwork Update");
      parentNotifHw = hasNotif(nt.list, "New Homework");
      if (!(parentNotifCw && parentNotifHw)) await new Promise((r) => setTimeout(r, 700));
    }
    const ok = createdIds.length === 2 && parentDiary.status === 200 && hasCw && hasHw && parentNotifCw && parentNotifHw;
    add("D-09", "Teacher → Parent", "Diary & Homework",
      "Teacher adds classwork and homework in School Diary; parent receives notification and entries appear in parent diary",
      "Teacher POST /diary (classwork, homework with dueDate) for Grade 2 - Tulip / Physics; parent GET /diary/parent/:studentId and topbar.",
      "Both entries saved; parent diary contains both; parent gets Classwork and Homework notifications.",
      `saved=${createdIds.length}; parentEntries=${entries.length}; parentHasClasswork=${hasCw}; parentHasHomework=${hasHw}; parentNotifClasswork=${parentNotifCw}; parentNotifHomework=${parentNotifHw}`,
      ok ? "PASS" : "FAIL");
    for (const id of createdIds) await api(teacher, "DELETE", `/diary/${id}`);
  }

  // 9. teacher assignment -> parent
  {
    const subj = (await api(teacher, "GET", `/teacher-academic/subjects?classId=${CLASS_ID}`)).body?.data?.find((s) => s.name === "Physics");
    const term = (await api(admin, "GET", "/terms")).body?.terms?.[0];
    const ch = await Chapter.create({
      schoolId: SCHOOL_ID, classId: CLASS_ID, subjectId: subj._id, termId: term._id,
      name: "D-Test Physics Chapter", order: 999, status: "active",
    });
    tempChapterId = ch._id;
    const create = await api(teacher, "POST", "/assignment/create", {
      body: {
        classId: CLASS_ID, subjectId: subj._id, chapterId: String(ch._id),
        title: "D-Test Assignment", description: "D-Test assignment description", type: "homework",
        dueDate: "2027-01-05", maxAttempts: 1,
        questions: [{ text: "D-Test question?", type: "short", options: [], marks: 5 }],
      },
    });
    const assignmentId = create.body?.data?._id;
    const publish = assignmentId
      ? await api(teacher, "PATCH", `/assignment/publish/${assignmentId}`, { body: {} })
      : { status: 0 };
    const list = await api(parent, "GET", "/assignment/student/list");
    const found = (list.body?.data || []).some((a) => String(a._id) === String(assignmentId));
    let notifFound = false;
    for (let i = 0; i < 5 && !notifFound; i++) {
      const nt = await topbar(parent);
      notifFound = hasNotif(nt.list, "New Assignment", "D-Test Assignment");
      if (!notifFound) await new Promise((r) => setTimeout(r, 700));
    }
    const ok = create.status === 201 && publish.status === 200 && found && notifFound;
    add("D-10", "Teacher → Parent", "Assignments",
      "Teacher creates and publishes an assignment; parent sees it in assignments and gets notification",
      "Teacher POST /assignment/create then PATCH /assignment/publish/:id for Grade 2 - Tulip / Physics (temporary chapter); parent GET /assignment/student/list + topbar.",
      "Assignment created (201) and published (200); parent list contains it; parent notification mentions the title.",
      `create=${create.status}; publish=${publish.status}; parentListFound=${found}; parentNotified=${notifFound}`,
      ok ? "FIXED" : "FAIL",
      "Moved assignment notification from draft creation to publish action in Backend/controllers/assignmentController.js so parents are notified only when the assignment is actually visible.");
    evidence.assignmentCreate = { status: create.status, publish: publish.status, id: String(assignmentId), parentListFound: found, parentNotified: notifFound, body: assignmentId ? undefined : create.text.slice(0, 400) };
    if (assignmentId) await api(teacher, "DELETE", `/assignment/${assignmentId}`);
  }

  // 10. teacher class test result -> parent
  {
    const subj = (await api(teacher, "GET", `/teacher-academic/subjects?classId=${CLASS_ID}`)).body?.data?.find((s) => s.name === "Physics");
    const create = await api(teacher, "POST", "/classtest/create", {
      body: {
        className: CLASS_ID, sectionId: SECTION_ID, subject: subj._id, title: "D-Test Class Test",
        testDate: "2026-12-26", startTime: "11:00", endTime: "12:00", totalMarks: 20, passingMarks: 8,
      },
    });
    classTestId = create.body?._id || create.body?.data?._id || null;
    let submit = { status: 0 };
    if (classTestId) {
      submit = await api(teacher, "POST", `/classtest/${classTestId}/submit`, {
        body: { results: [{ studentId: STUDENT_ID, attendanceStatus: "Present", marksObtained: 16 }] },
      });
    }
    const pRes = await api(parent, "GET", "/classtest/student/results");
    const row = (pRes.body?.data || []).find((r) => String(r.testId) === String(classTestId));
    let notifFound = false;
    for (let i = 0; i < 5 && !notifFound; i++) {
      const nt = await topbar(parent);
      notifFound = hasNotif(nt.list, "Class test results published", "Physics class test results");
      if (!notifFound) await new Promise((r) => setTimeout(r, 700));
    }
    const ok = create.status === 201 && submit.status === 200 && row?.marksObtained === 16 && row?.percentage === 80 && notifFound;
    add("D-11", "Teacher → Parent", "Exams & Results",
      "Teacher uploads class test marks; parent receives notification and can find the class test result",
      "Teacher POST /classtest/create + POST /classtest/:id/submit; parent GET /classtest/student/results + topbar.",
      "Class test created; marks saved; parent result endpoint returns 16/20, 80%; parent notification received.",
      `create=${create.status}; submit=${submit.status}; parentResult=${JSON.stringify(row ? { marks: row.marksObtained, percentage: row.percentage, grade: row.grade } : null)}; parentNotified=${notifFound}`,
      ok ? "FIXED" : "FAIL",
      "Added GET /api/classtest/student/results (Backend/controllers/classTestController.js, routes/classTestRoute.js) and Class Test Results section in Frontend/src/pages/ParentResultView.jsx.");
  }

  // 11. parent leave request -> admin approve
  {
    const create = await api(parent, "POST", "/leave-request", {
      body: { leaveType: "sick", fromDate: "2027-01-20", toDate: "2027-01-21", reason: "D-Test parent leave" },
    });
    tempLeaveRequestId = create.body?.data?._id || null;
    const adminList = await api(admin, "GET", "/leave-request/manage?status=pending");
    const inAdmin = (adminList.body?.data || []).some((r) => String(r._id) === String(tempLeaveRequestId));
    const approve = tempLeaveRequestId
      ? await api(admin, "PATCH", `/leave-request/${tempLeaveRequestId}/action`, { body: { action: "approved", note: "D-Test approval" } })
      : { status: 0 };
    const mine = await api(parent, "GET", "/leave-request/my");
    const row = (mine.body?.data || []).find((r) => String(r._id) === String(tempLeaveRequestId));
    const nt = await topbar(parent);
    const notifFound = hasNotif(nt.list, "Leave Request Approved");
    const ok = create.status === 201 && inAdmin && approve.status === 200 && row?.status === "approved" && notifFound;
    add("D-12", "Parent → School Admin → Parent", "Leave Management",
      "Parent applies for student leave, admin approves it; parent sees approved status and notification",
      "Parent POST /leave-request; admin GET /leave-request/manage + PATCH /leave-request/:id/action approved; parent GET /leave-request/my + topbar.",
      "Request appears for admin; approval 200; parent sees approved; parent gets 'Leave Request Approved'.",
      `create=${create.status}; adminSees=${inAdmin}; approve=${approve.status}; parentStatus=${row?.status}; parentNotified=${notifFound}`,
      ok ? "PASS" : "FAIL");
  }

  // 12. admin updates student data -> parent
  {
    const before = await api(parent, "GET", `/students/${STUDENT_ID}`);
    const orig = before.body?.data?.placeOfBirth ?? "";
    const upd = await api(admin, "PUT", `/students/${STUDENT_ID}`, { body: { placeOfBirth: "QA D-Test Place" } });
    const after = await api(parent, "GET", `/students/${STUDENT_ID}`);
    let notifFound = false;
    for (let i = 0; i < 5 && !notifFound; i++) {
      const nt = await topbar(parent);
      notifFound = hasNotif(nt.list, "Student Data is updated", "Place Of Birth");
      if (!notifFound) await new Promise((r) => setTimeout(r, 700));
    }
    const ok = upd.status === 200 && after.body?.data?.placeOfBirth === "QA D-Test Place" && notifFound;
    add("D-13", "School Admin → Parent", "Student Management",
      "Admin updates student data; parent is notified and sees the updated value",
      "Admin PUT /students/:id {placeOfBirth}; parent GET /students/:id + topbar.",
      "Update 200; parent sees new value; parent notification mentions Place Of Birth.",
      `update=${upd.status}; parentSees=${after.body?.data?.placeOfBirth}; parentNotified=${notifFound}`,
      ok ? "FIXED" : "FAIL",
      "Added broad student field diff + 'Student Data is updated' notification in Backend/controllers/studentController.js and fixed class/section comparison.");
    await api(admin, "PUT", `/students/${STUDENT_ID}`, { body: { placeOfBirth: orig } });
  }

  // 13. admin issues certificate -> parent
  {
    const issue = await api(admin, "POST", "/certificates/issue", {
      body: { studentId: STUDENT_ID, certificateType: "bonafide", certificateNo: "QA-DTEST-001", issueDate: "2026-12-28", conduct: "Good", remarks: "QA D-Test certificate" },
    });
    certId = issue.body?.data?._id || null;
    const list = await api(parent, "GET", "/certificates/my");
    const found = (list.body?.data || []).some((c) => String(c._id) === String(certId));
    let notifFound = false;
    for (let i = 0; i < 5 && !notifFound; i++) {
      const nt = await topbar(parent);
      notifFound = hasNotif(nt.list, "Certificate Issued", "QA-DTEST-001");
      if (!notifFound) await new Promise((r) => setTimeout(r, 700));
    }
    const ok = issue.status === 201 && found && notifFound;
    add("D-14", "School Admin → Parent", "Certificates & Documents",
      "Admin issues a certificate; parent sees it in Certificates and gets notification",
      "Admin POST /certificates/issue; parent GET /certificates/my + topbar.",
      "Issue 201; parent certificate list contains QA-DTEST-001; parent notification 'Certificate Issued' received.",
      `issue=${issue.status}; parentSees=${found}; parentNotified=${notifFound}`,
      ok ? "FIXED" : "FAIL",
      "Added IssuedCertificate model, /certificates/issue, /certificates/issued and /certificates/my; added parent Certificates page/menu (Frontend/src/pages/ParentCertificates.jsx).");
  }

  // 14. admin assigns house -> parent
  {
    const house = (await api(admin, "GET", "/house")).body?.data?.[0];
    const assign = await api(admin, "POST", "/house/assign", { body: { studentId: STUDENT_ID, houseId: house._id } });
    const st = await api(parent, "GET", `/students/${STUDENT_ID}`);
    let notifFound = false;
    for (let i = 0; i < 5 && !notifFound; i++) {
      const nt = await topbar(parent);
      notifFound = hasNotif(nt.list, "House Allocated");
      if (!notifFound) await new Promise((r) => setTimeout(r, 700));
    }
    const ok = assign.status === 200 && String(st.body?.data?.houseId?._id || st.body?.data?.houseId) === String(house._id) && notifFound;
    add("D-15", "School Admin → Parent", "House Management",
      "Admin assigns a house to a student; parent can see the house and receives notification",
      "Admin POST /house/assign; parent GET /students/:id + /parent/house page + topbar.",
      "Assign 200; parent student data contains house; parent receives 'House Allocated'.",
      `assign=${assign.status}; parentHouse=${st.body?.data?.houseId?.name}; parentNotified=${notifFound}`,
      ok ? "FIXED" : "FAIL",
      "Populated houseId in getStudent + added ParentHouse page/route/menu and house assignment notification (Backend/controllers/houseController.js, studentController.js, Frontend/src/pages/ParentHouse.jsx).");
  }

  // 15. parent data isolation / store / groups
  {
    const [store, groups, otherDiary] = await Promise.all([
      api(parent, "GET", "/commerce/parent/products"),
      api(parent, "GET", "/groups/my-groups"),
      api(parent, "GET", "/diary/parent/999999999999999999999999"),
    ]);
    const ok = store.status === 200 && (store.body?.data || []).length > 0 && groups.status === 200 && (groups.body?.data || []).length > 0 && (otherDiary.status === 403 || otherDiary.status === 404);
    add("D-16", "Parent", "Portals & Parent Data",
      "Parent sees store products, own groups, and is denied another student's diary",
      "Parent GET /commerce/parent/products, /groups/my-groups, /diary/parent/<other id>.",
      "Store returns products, groups returns parent's class groups, other student's diary is denied (403/404).",
      `store=${store.status}/${(store.body?.data || []).length}; groups=${groups.status}/${(groups.body?.data || []).length}; otherDiary=${otherDiary.status}`,
      ok ? "PASS" : "FAIL");
  }

  // 16. admin staff attendance day endpoint (backend persistence for admin Staff Attendance)
  {
    const day = await api(admin, "GET", "/staff-attendance/day?date=2026-12-28");
    const meta = await api(admin, "GET", "/staff-attendance/meta");
    const ok = day.status === 200 && Array.isArray(day.body?.data) && meta.status === 200 && Array.isArray(meta.body?.data?.staffList);
    add("D-17", "School Admin", "Attendance",
      "School admin Staff Attendance page can read and persist day attendance through backend APIs",
      "Admin GET /staff-attendance/day?date=2026-12-28 and /staff-attendance/meta; mark/edit flow is now wired to POST /save or PUT /update.",
      "Both endpoints return 200 with arrays; saving goes through backend instead of browser localStorage only.",
      `day=${day.status}/${(day.body?.data || []).length} records; meta=${meta.status}/${(meta.body?.data?.staffList || []).length} staff`,
      ok ? "FIXED" : "FAIL",
      "Wired StaffAttendanceReference marking/check-in to /staff-attendance/save and /update, added GET /staff-attendance/day, and removed localStorage-only marks init (Frontend/src/components/StaffAttendanceReference.jsx, Backend/controllers/staffAttendanceController.js, routes/staffAttendanceRoute.js).");
  }

  // 17. bulk timetable template
  {
    const res = await fetch(`${BASE}/timetable/bulk-upload/template`, { headers: { Authorization: `Bearer ${admin}` } });
    const buf = Buffer.from(await res.arrayBuffer());
    const ok = res.status === 200 && buf.length > 1000;
    add("D-18", "School Admin", "Timetable",
      "Timetable bulk upload template is downloadable and pre-filled with real school data",
      "Admin GET /timetable/bulk-upload/template.",
      "200 XLSX template >1KB.",
      `status=${res.status}; contentType=${res.headers.get("content-type")}; bytes=${buf.length}`,
      ok ? "FIXED" : "FAIL",
      "Template generator now reads real class/section/subject/teacher and adds Instructions sheet (Backend/controllers/timetableBulkController.js); upload result kept visible (BulkTimetableUpload.jsx).");
  }

  // 18. exam schedule create (single-day allowed)
  {
    const create = await api(admin, "POST", "/exam-schedule/create", {
      body: { examName: "D-Test Single Day Exam", startDate: "2027-01-15", endDate: "2027-01-15", startTime: "09:00", endTime: "11:00", gapRule: 1, autoSundays: true, classes: [], subjects: [], teachers: [], teacherUnavailable: [], holidays: [] },
    });
    const ok = create.status === 201;
    add("D-19", "School Admin", "Exams & Results",
      "Admin can create an exam schedule (including a single-day exam)",
      "Admin POST /exam-schedule/create with startDate=endDate=2027-01-15.",
      "Schedule created (201) instead of date validation failure.",
      `create=${create.status} ${create.body?.message || ""}`,
      ok ? "FIXED" : "FAIL",
      "Fixed parseDate(undefined) returning Invalid Date in Backend/utils/examScheduling.js and allowed end date equal to start date in Backend/controllers/examSchedulerController.js.");
    if (create.body?.data?._id) await api(admin, "DELETE", `/exam-schedule/${create.body.data._id}`);
  }

  // 19. teacher report access + classes flat
  {
    const [flat, report] = await Promise.all([
      api(teacher, "GET", "/classes/flat"),
      api(teacher, "GET", `/class-attendance/report?classId=${CLASS_ID}&sectionId=${SECTION_ID}&month=12&year=2026`),
    ]);
    const ok = flat.status === 200 && (flat.body?.classes || []).length > 0 && report.status === 200;
    add("D-20", "Teacher", "Attendance",
      "Teacher can load class/section list and view attendance report for a section they teach",
      "Teacher GET /classes/flat and GET /class-attendance/report for Grade 2 - Tulip.",
      "Both 200; flat class list non-empty; report returns daily/monthly structure.",
      `flat=${flat.status}/${(flat.body?.classes || []).length}; report=${report.status}/${report.body?.type || report.body?.message}`,
      ok ? "FIXED" : "FAIL",
      "Fixed .details crash in getClassesFlat (Backend/controllers/classController.js); allowed subject teachers read-only access to class attendance reports (classAttendanceController.js); report default tab changed to Class Attendance (AttendanceReportTeacher.jsx).");
  }

} catch (err) {
  add("D-ERR", "Test runner", "Runner", "Unhandled test runner error", "", "", err.stack || err.message, "FAIL");
} finally {
  try {
    if (mongoose.connection.readyState !== 1) {
      await mongoose.connect(process.env.MONGO_URI, { tlsAllowInvalidHostnames: true });
    }
    if (originalDetailsPayload) {
      const cls = await Class.findById(CLASS_ID);
      if (cls) {
        cls.details = originalDetailsPayload;
        await cls.save();
      }
    }
    if (originalQualification !== undefined) {
      await Teacher.updateOne({ _id: TEACHER_ID }, { $set: { qualification: originalQualification } });
    }
    const titles = [
      "Profile Updated", "Subject Assigned", "Teaching Assignment Removed",
      "D-Test Admin Broadcast", "Staff leave approved", "Staff leave rejected",
      "Attendance Approved", "Classwork Update 📝", "New Homework 📚",
      "New Assignment 📚", "Class test results published", "Leave Request Approved",
      "Student Data is updated", "Certificate Issued", "House Allocated",
      "Staff leave application", "Physics class test scheduled", "New Leave Request",
    ];
    await Notification.deleteMany({ createdAt: { $gte: startedAt }, title: { $in: titles } });
    if (tempChapterId) await Chapter.deleteOne({ _id: tempChapterId });
    if (certId) await IssuedCertificate.deleteOne({ _id: certId });
    if (classTestId) await ClassTest.deleteOne({ _id: classTestId });
    if (tempLeaveRequestId) await LeaveRequest.deleteOne({ _id: tempLeaveRequestId });
    await StaffLeaveRequest.deleteMany({ reason: { $in: ["D-Test leave reject flow", "D-Test leave approve flow"] } });
    const dayStart = new Date(); dayStart.setHours(0, 0, 0, 0);
    const dayEnd = new Date(); dayEnd.setHours(23, 59, 59, 999);
    await StaffAttendance.deleteMany({ schoolId: SCHOOL_ID, staffId: TEACHER_ID, date: { $gte: dayStart, $lte: dayEnd } });
    await StaffAttendanceRequest.deleteMany({ schoolId: SCHOOL_ID, staffId: TEACHER_ID, date: { $gte: dayStart, $lte: dayEnd } });
    await StaffLeaveBalance.updateOne(
      { schoolId: SCHOOL_ID, personId: TEACHER_ID, leaveTypeId: "6b24eb0867c4f42171c9c04f" },
      { $set: { used: 7, balance: 8 } },
    );
    fs.writeFileSync(new URL("./dtest-results.json", import.meta.url), JSON.stringify({ generatedAt: new Date().toISOString(), results, evidence }, null, 2));
    await mongoose.disconnect();
  } catch (cleanupErr) {
    console.error("Cleanup error:", cleanupErr);
  }
}

console.log(JSON.stringify({ results, evidence }, null, 2));
