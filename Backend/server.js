import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import cookieParser from "cookie-parser";

import connectDB from "./config/db.js";
import School from "./models/school.js";
import Staff from "./models/staff.js";
import Teacher from "./models/teacher.js";
import Student from "./models/student.js";
import {
  resolveSubscribedModules,
  ensureDefaultSchoolModules,
} from "./utils/schoolModules.js";
import {
  findChildrenByParentUsername,
  findChildrenByParentUsernameAllSchools,
  toChildSummary,
} from "./utils/parentChildren.js";
import {
  clientOrigin,
  isMailConfigured,
  isRelayConfigured,
  isResendConfigured,
  isSmtpConfigured,
  verifySmtpConnection,
} from "./services/mail/mailer.js";


const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
// Load environment variables from Backend/.env (ensure correct path when started from workspace root)
dotenv.config({ path: path.join(__dirname, ".env") });
console.log("Mongo mode:", process.env.USE_ATLAS_DB === "true" ? "Atlas" : "In-memory fallback");

// Development fallback: if OPENAI_API_KEY isn't set, allow using OPENROUTER_API_KEY
if (!process.env.OPENAI_API_KEY && process.env.OPENROUTER_API_KEY) {
  process.env.OPENAI_API_KEY = process.env.OPENROUTER_API_KEY;
}

const app = express();

const normalizeOrigin = (value) => String(value || "").trim().replace(/\/$/, "");

const isEduaitorOrigin = (origin) => {
  try {
    const { protocol, hostname } = new URL(origin);
    if (protocol !== "http:" && protocol !== "https:") return false;
    // eduaitor.com and any subdomain (admin., app., school., …)
    return (
      hostname === "eduaitor.com" ||
      hostname.endsWith(".eduaitor.com")
    );
  } catch {
    return false;
  }
};

const productionAllowedOrigins = () => {
  const fromEnv = [
    process.env.CLIENT_URL,
    ...(process.env.CLIENT_URLS || "").split(","),
  ]
    .map(normalizeOrigin)
    .filter(Boolean);

  return new Set([
    ...fromEnv,
    // Known production frontends (safe defaults if CLIENT_URL unset on Render)
    "https://admineduaitor.netlify.app",
    "https://eduaitorschool.netlify.app",
    "https://eduaitor.com",
    "https://www.eduaitor.com",
    "http://eduaitor.com",
    "http://www.eduaitor.com",
    "capacitor://localhost",
    "http://localhost",
    "https://localhost",
    "http://127.0.0.1",
    "https://127.0.0.1",
    "http://localhost:5173",
    "http://localhost:5174",
    "http://localhost:5175",
    "http://127.0.0.1:5173",
    "http://127.0.0.1:5174",
    "http://127.0.0.1:5175",
    "https://localhost:5173",
    "https://localhost:5174",
    "https://localhost:5175",
    "https://127.0.0.1:5173",
    "https://127.0.0.1:5174",
    "https://127.0.0.1:5175",
    // Vite preview (localhost:4173) — used to smoke-test production builds
    // against the Render API without deploying.
    "http://localhost:4173",
    "http://127.0.0.1:4173",
    "https://localhost:4173",
    "https://127.0.0.1:4173",
    "http://10.0.2.2",
  ]);
};

// Middleware
app.use(
  cors({
    // Always allow local dev origins. Keep a strict allowlist only when we are
    // explicitly in production.
    origin:
      process.env.NODE_ENV === "production"
        ? function (origin, callback) {
            const allowed = productionAllowedOrigins();
            const normalized = normalizeOrigin(origin);
            // Netlify sites/previews (frontend host) — required for cookie/CORS
            const isNetlify =
              /\.netlify\.app$/i.test(normalized) ||
              /\.netlify\.com$/i.test(normalized);
            if (
              !origin ||
              allowed.has(normalized) ||
              isNetlify ||
              isEduaitorOrigin(normalized)
            ) {
              callback(null, true);
            } else {
              // Do not throw — throwing becomes HTTP 500 and the UI shows
              // a misleading "Invalid credentials" on Netlify.
              console.warn("CORS blocked origin:", origin);
              callback(null, false);
            }
          }
        : true,
    credentials: true,
  }),
);

// Development helper: explicitly set CORS headers when running locally
if (process.env.NODE_ENV !== "production") {
  app.use((req, res, next) => {
    const origin = req.headers.origin || "*";
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader(
      "Access-Control-Allow-Headers",
      "Origin, X-Requested-With, Content-Type, Accept, Authorization",
    );
    res.setHeader("Access-Control-Allow-Methods", "GET,POST,PUT,DELETE,OPTIONS");
    res.setHeader("Access-Control-Allow-Credentials", "true");
    if (req.method === "OPTIONS") return res.sendStatus(204);
    next();
  });
}

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

app.set("trust proxy", 1);

// Health check
app.get("/", (req, res) => {
  res.json({ success: true, message: "Admin Backend Running" });
});

// Routes (will wire later)
import authRoutes from "./routes/authRoute.js";
import accountRoutes from "./routes/accountRoute.js";
import AccountProfile from "./models/accountProfile.js";
import { ensureSuperAdminParticipant } from "./models/superAdmin.js";

import accessRoutes from "./routes/accessRoute.js";
import roleRoutes from "./routes/roleRoute.js";
import schoolRoutes from "./routes/schoolRoute.js";
import subscriptionRoutes from "./routes/subscriptionRoute.js";

import studentRoutes from "./routes/studentRoute.js";
import admissionFormRoute, {
  leadFormRoute,
  registrationFormRoute,
} from "./routes/admissionFormRoute.js";
import academicYearRoute from "./routes/academicYearRoute.js";
import registrationRoute from "./routes/registrationRoute.js";
import admissionReportRoute from "./routes/admissionReportRoute.js";
import entranceExamRoute from "./routes/entranceExamRoute.js";
import publicRegistrationRoute from "./routes/publicRegistrationRoute.js";
import { attachAcademicSession } from "./middlewares/academicSession.js";
import teacherRoutes from "./routes/teacherRoute.js";
import sectionRoute from "./routes/sectionRoute.js";
import classRoute from "./routes/classRoute.js";
import subjectRoute from "./routes/subjectRoute.js";
import timetableRoute from "./routes/timetableRoute.js";
import feeRoute from "./routes/feeRoute.js";
import feeNewRoutes from "./routes/feeNewRoute.js";
import feeProRoutes from "./routes/feeProRoute.js";
import eventRoute from "./routes/eventRoute.js";
import noticeRoute from "./routes/noticeRoute.js";
import transportRoute from "./routes/transportRoute.js";
import examRoute from "./routes/examRoute.js";
import classTestRoute from "./routes/classTestRoute.js";
import examScheduleRoute from "./routes/examScheduleRoute.js";
import libraryRoute from "./routes/libraryRoute.js";
import hostelRoute from "./routes/hostelRoute.js";
import houseRoute from "./routes/houseRoute.js";
import streamRoute from "./routes/streamRoute.js";
import idCardRoute from "./routes/idCardRoute.js";
import certificateRoute from "./routes/certificateRoute.js";
import commerceRoute from "./routes/commerceRoute.js";
import syllabusRoute from "./routes/syllabusRoute.js";
import syllabusCatalogRoute from "./routes/syllabusCatalogRoute.js";
import teacherAcademicRoute from "./routes/teacherAcademicRoute.js";
import assignmentRoute from "./routes/assignmentRoute.js";
import termRoute from "./routes/termRoute.js";
import attendanceRoute from "./routes/attendanceRoute.js";
import calendarRoute from "./routes/caledarRoute.js";
import diaryRoute from "./routes/diaryRoute.js";
import homeworkRoute from "./routes/homeworkRoute.js";
import learningProgressRoute from "./routes/learningProgressRoute.js";
import messageRoute from "./routes/messageRoute.js";
import groupRoute from "./routes/groupRoute.js";
import notificationRoute from "./routes/notificationRoute.js";
import smartNotificationRoute from "./routes/smartNotificationRoute.js";
import blogRoute from "./routes/blogRoute.js";
import classAttendanceRoute from "./routes/classAttendanceRoute.js";
import staffRoute from "./routes/staffRoute.js";
import staffAttendanceRoute from "./routes/staffAttendanceRoute.js";
import schoolStaffRoleRoute from "./routes/schoolStaffRoleRoute.js";
import gatepassRoute from "./routes/gatepassRoute.js";
import studentPickupRoute from "./routes/studentPickupRoute.js";
import leaveRequestRoute from "./routes/leaveRequestRoute.js";
import staffLeaveRoute from "./routes/staffLeaveRoute.js";
import leadRoute from "./routes/leadRoute.js";
import messageSingalRoute from "./routes/messageSingalRoute.js";

import { authMiddleware } from "./auth/auth.js";
import { startNotificationCron } from "./cron/notificationCron.js";
import { startEventReminderCron } from "./cron/eventReminderCron.js";
import { startHomeworkReminderCron } from "./cron/homeworkReminderCron.js";
import { startMarketingScheduler, startDailyAutopilotCron } from "./cron/marketingScheduler.js";
import marketingPostRoutes from "./routes/marketingPostRoute.js";
import marketingAccountRoutes from "./routes/marketingAccountRoute.js";
import marketingTemplateRoutes from "./routes/marketingTemplateRoute.js";
import marketingOAuthRoutes from "./routes/marketingOAuthRoute.js";
import examPaperRoute from "./routes/examPaperRoute.js";
import questionBankRoute from "./routes/questionBankRoute.js";
import errorHandler from "./middlewares/errorHandler.js";
startNotificationCron();
startEventReminderCron();
startHomeworkReminderCron();
startMarketingScheduler();
startDailyAutopilotCron();
app.get("/api/auth/me", authMiddleware, async (req, res) => {
  // async added
  try {
    /* ---------- SUPER ADMIN ---------- */
    if (req.user.role === "super_admin") {
      const superDoc = await ensureSuperAdminParticipant();
      return res.json({
        success: true,
        user: {
          email: req.user.email,
          role: req.user.role,
          name: superDoc?.name || "Super Admin",
          photo_url: superDoc?.photo?.url || null,
          subscribed_modules: [], // super admin has no module restriction
        },
      });
    }

    /* ---------- FETCH SCHOOL MODULES (for all school-bound roles) ---------- */
    // school_id is in JWT for all 3 roles below
    let school = await School.findById(req.user.school_id)
      .select(
        "name school_name school_logo subscribed_modules admin_email status",
      )
      .lean();

    const moduleCtx = {
      userEmail: req.user.email,
      role: req.user.role,
    };
    school = await ensureDefaultSchoolModules(school, moduleCtx);

    const subscribed_modules = resolveSubscribedModules(school, moduleCtx);

    /* ---------- SCHOOL ADMIN ---------- */
    if (req.user.role === "school_admin") {
      const schoolDoc = await School.findById(req.user.school_id)
        .select("firstTimeLogin admin_email admin_name")
        .lean();
      const accountPhoto = await AccountProfile.findOne({
        ownerKey: `school:${req.user.school_id}`,
      })
        .select("photo")
        .lean();
      return res.json({
        success: true,
        user: {
          email: schoolDoc?.admin_email || req.user.email,
          role: req.user.role,
          school_id: req.user.school_id,
          name: schoolDoc?.admin_name || req.user.name,
          photo_url: accountPhoto?.photo?.url || null,
          school_name: school?.school_name || school?.name,
          school_logo: school?.school_logo,
          _id: req.user._id,
          subscribed_modules,
          firstTimeLogin: schoolDoc?.firstTimeLogin ?? false,
        },
      });
    }

    /* ---------- TEACHER ADMIN ---------- */
    if (req.user.role === "teacher_admin") {
      const teacherMember = await Teacher.findById(req.user.teacher_id)
        .select("permissions submodulePermissions status customRoleId photo firstTimeLogin fullName email phone qualification department designation")
        .populate("customRoleId", "name");

      if (!teacherMember || teacherMember.status === "Inactive") {
        return res.status(403).json({
          success: false,
          message: "Teacher account inactive or not found.",
        });
      }

      return res.json({
        success: true,
        user: {
          email: req.user.email,
          role: req.user.role,
          school_id: req.user.school_id,
          teacher_id: req.user.teacher_id,
          name: teacherMember.fullName || req.user.name,
          email: teacherMember.email || req.user.email,
          school_name: school?.school_name || school?.name,
          school_logo: school?.school_logo,
          photo_url: teacherMember.photo?.url || null,
          _id: req.user._id,
          customRoleId:
            teacherMember.customRoleId?._id ||
            teacherMember.customRoleId ||
            null,
          customRoleName: teacherMember.customRoleId?.name || null,
          permissions: teacherMember.permissions || [],
          submodulePermissions: teacherMember.submodulePermissions || [],
          phone: teacherMember.phone || "",
          qualification: teacherMember.qualification || "",
          department: teacherMember.department || "",
          designation: teacherMember.designation || "",
          subscribed_modules,
          firstTimeLogin: teacherMember.firstTimeLogin ?? false,
        },
      });
    }

    /* ---------- STAFF ADMIN ---------- */
    // ADDED: staff block
    if (req.user.role === "staff_admin") {
      // fetch fresh permissions from DB — not from JWT
      // so if school admin updates permissions, takes effect on next refresh
      const staffMember = await Staff.findById(req.user.staff_id)
        .select(
          "permissions submodulePermissions status staffRole staffRoleCustom firstTimeLogin customRoleId photo fullName email",
        )
        .populate("customRoleId", "name");

      // staff deleted or deactivated
      if (!staffMember || staffMember.status === "Inactive") {
        return res.status(403).json({
          success: false,
          message: "Account inactive or not found.",
        });
      }

      return res.json({
        success: true,
        user: {
          role: "staff_admin",
          staff_id: req.user.staff_id,
          school_id: req.user.school_id,
          name: staffMember.fullName || req.user.name,
          email: staffMember.email || req.user.email,
          _id: req.user._id,
          staffRole: staffMember.staffRole,
          staffRoleCustom: staffMember.staffRoleCustom,
          customRoleId: staffMember.customRoleId?._id || staffMember.customRoleId || null,
          customRoleName: staffMember.customRoleId?.name || null,
          firstTimeLogin: staffMember.firstTimeLogin,
          permissions: staffMember.permissions, // ← always fresh from DB
          submodulePermissions: staffMember.submodulePermissions || [],
          subscribed_modules, // ← already fetched above
          school_name: school?.school_name,
          school_logo: school?.school_logo,
          photo_url: staffMember.photo?.url || null,
        },
      });
    }

    /* ---------- STUDENT ADMIN ---------- */
    if (req.user.role === "student_admin") {
      const loginAs = req.user.loginAs; // "student" or "parent"

      // Guard: if loginAs missing from old JWT, clear and force re-login
      if (!loginAs) {
        return res.status(401).json({
          success: false,
          message: "Session expired, please login again.",
        });
      }

      // Guard: if student_id missing
      if (!req.user.student_id) {
        return res
          .status(401)
          .json({ success: false, message: "Invalid session." });
      }

      const studentDoc = await Student.findById(req.user.student_id)
        .setOptions({ skipSession: true })
        .populate("classId", "name className")
        .populate("sectionId", "name sectionName")
        .select(
          "studentCredentials parentCredentials schoolId firstName lastName rollNo studentId classId sectionId documents.studentPhoto isActive",
        );

      if (!studentDoc || studentDoc.isActive === false) {
        return res
          .status(403)
          .json({
            success: false,
            message: "Student account is inactive. Login access has been revoked.",
          });
      }

      const creds =
        loginAs === "student"
          ? studentDoc.studentCredentials
          : studentDoc.parentCredentials;

      let children;
      let activeChildId;
      let parent_username;
      if (loginAs === "parent") {
        parent_username =
          req.user.parent_username ||
          req.user.username ||
          studentDoc.parentCredentials?.username;
        const siblingDocs = await findChildrenByParentUsernameAllSchools(
          parent_username,
        );
        const schoolIds = [
          ...new Set(
            siblingDocs
              .map((c) => String(c?.schoolId || ""))
              .filter(Boolean),
          ),
        ];
        const linkedSchools = await School.find({ _id: { $in: schoolIds } })
          .select("school_name")
          .lean();
        const schoolNameById = new Map(
          linkedSchools.map((s) => [String(s._id), s.school_name || ""]),
        );
        children = siblingDocs.map((c) =>
          toChildSummary({
            ...c,
            schoolName: schoolNameById.get(String(c.schoolId || "")) || "",
          }),
        );
        activeChildId = req.user.student_id;
      }

      // school is already fetched above (from req.user.school_id)
      let parentPhotoUrl = null;
      if (loginAs === "parent" && parent_username) {
        const parentProfile = await AccountProfile.findOne({
          ownerKey: `parent:${req.user.school_id}:${parent_username}`,
        })
          .select("photo")
          .lean();
        parentPhotoUrl = parentProfile?.photo?.url || null;
      }
      return res.json({
        success: true,
        user: {
          username: req.user.username,
          parent_username: parent_username || undefined,
          role: req.user.role,
          loginAs,
          school_id: req.user.school_id,
          student_id: req.user.student_id,
          name:
            loginAs === "parent"
              ? `${studentDoc.firstName || ""} ${studentDoc.lastName || ""}`.trim()
              : `${studentDoc.firstName || ""} ${studentDoc.lastName || ""}`.trim() ||
                req.user.name,
          _id: req.user._id,
          firstTimeLogin: creds?.firstTimeLogin ?? false,
          subscribed_modules,
          school_name: school?.school_name || school?.name,
          school_logo: school?.school_logo,
          photo_url:
            loginAs === "parent"
              ? parentPhotoUrl
              : studentDoc.documents?.studentPhoto?.url || null,
          ...(loginAs === "parent"
            ? { children, activeChildId }
            : {}),
        },
      });
    }

    return res.status(401).json({ success: false, message: "Unauthorized" });
  } catch (error) {
    console.error("❌ /auth/me error:", error.message, error.stack); // ← ADD THIS
    return res.status(500).json({ success: false, message: "Server error" });
  }
});
app.post("/api/auth/logout", (req, res) => {
  res.clearCookie("token", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: process.env.NODE_ENV === "production" ? "none" : "lax",
    path: "/",
  });
  // If using sessions
  req.session?.destroy();

  res.status(200).json({ message: "Logged out" });
});

app.use("/api/auth", authRoutes);
app.use("/api/account", accountRoutes);

// Resolve the academic session (x-academic-year header -> active session) for
// every API request before the module routes run.
app.use("/api", attachAcademicSession);
app.use("/api/academic-years", academicYearRoute);

/** Safe mail readiness check (no secrets). */
app.get("/api/health/mail", async (_req, res) => {
  const clientUrlSet = Boolean(clientOrigin());
  let smtpReachable = null;
  let smtpError = null;
  if (isSmtpConfigured()) {
    const result = await verifySmtpConnection(8000);
    smtpReachable = result.ok;
    if (!result.ok) smtpError = result.reason || "unreachable";
  }
  res.json({
    success: true,
    smtpConfigured: isSmtpConfigured(),
    resendConfigured: isResendConfigured(),
    relayConfigured: isRelayConfigured(),
    mailConfigured: isMailConfigured(),
    clientUrlSet,
    smtpReachable,
    ...(smtpError ? { smtpError } : {}),
  });
});

app.use("/api/access", accessRoutes);
app.use("/api/roles", roleRoutes);
app.use("/api/schools", schoolRoutes);
app.use("/api/subscriptions", subscriptionRoutes);

app.use("/api/students", studentRoutes);
app.use("/api/admission-form", admissionFormRoute);
app.use("/api/lead-form", leadFormRoute);
app.use("/api/registration-form", registrationFormRoute);
app.use("/api/teachers", teacherRoutes);
app.use("/api/sections", sectionRoute);
app.use("/api/classes", classRoute);
app.use("/api/subjects", subjectRoute);
app.use("/api/timetable", timetableRoute);
app.use("/api/fee-structure", feeRoute);
app.use("/api/fee-collect", feeRoute);
app.use("/api/fee-history", feeRoute);
app.use("/api/fees", feeRoute);
app.use("/api/fee-new", feeNewRoutes);
app.use("/api/fee-pro", feeProRoutes);
app.use("/api/events", eventRoute);
app.use("/api/notices", noticeRoute);
app.use("/api/transport", transportRoute);
app.use("/api/exam", examRoute);
app.use("/api/classtest", classTestRoute);
app.use("/api/exam-schedule", examScheduleRoute);
app.use("/api/library", libraryRoute);
app.use("/api/hostel", hostelRoute);
app.use("/api/house", houseRoute);
app.use("/api/streams", streamRoute);
app.use("/api/id-card", idCardRoute);
app.use("/api/certificates", certificateRoute);
app.use("/api/commerce", commerceRoute);
app.use("/api/syllabus", syllabusRoute);
app.use("/api/syllabus-catalog", syllabusCatalogRoute);
app.use("/api/teacher-academic", teacherAcademicRoute);
app.use("/api/assignment", assignmentRoute);
app.use("/api/terms", termRoute);
app.use("/api/attendance", attendanceRoute);
app.use("/api/calendar", calendarRoute);
app.use("/api/diary", diaryRoute);
app.use("/api/homework", homeworkRoute);
app.use("/api/learning-progress", learningProgressRoute);
app.use("/api/messages", messageRoute);
app.use("/api/groups", groupRoute);
app.use("/api/notifications", notificationRoute);
app.use("/api/smart-notifications", smartNotificationRoute);
app.use("/api/blogs", blogRoute);
app.use("/api/class-attendance", classAttendanceRoute);
app.use("/api/staff", staffRoute);
app.use("/api/staff-attendance", staffAttendanceRoute);
app.use("/api/school-staff-roles", schoolStaffRoleRoute);
app.use("/api/gatepass", gatepassRoute);
app.use("/api/student-pickup", studentPickupRoute);
app.use("/api/leave-request", leaveRequestRoute);
app.use("/api/staff-leave", staffLeaveRoute);
app.use("/api/leads", leadRoute);
app.use("/api/registrations", registrationRoute);
app.use("/api/admission-reports", admissionReportRoute);
app.use("/api/entrance-exams", entranceExamRoute);
app.use("/api/public", publicRegistrationRoute);
app.use("/api/message-signal", messageSingalRoute);

// ─── Marketing AI ─────────────────────────────────────────────
app.use("/api/marketing", marketingPostRoutes);
app.use("/api/marketing/accounts", marketingAccountRoutes);
app.use("/api/marketing", marketingTemplateRoutes);
app.use("/api/marketing/oauth", marketingOAuthRoutes);
app.use("/api/exam-papers", examPaperRoute);
app.use("/api/question-bank", questionBankRoute);

const frontendDist = path.join(__dirname, "../Frontend/dist");
const serveFrontend = fs.existsSync(path.join(frontendDist, "index.html"));

if (serveFrontend) {
  app.use(express.static(frontendDist));
  // The frontend is built with Vite base "/admin/", so its assets are
  // referenced as /admin/assets/... Map that prefix to the dist root so the
  // SPA loads and deep links can refresh (Express SPA catch-all below).
  app.use("/admin", express.static(frontendDist));
  app.get(/.*/, (req, res) => {
    if (req.path.startsWith("/api/")) {
      return res
        .status(404)
        .json({ success: false, message: "API route not found." });
    }
    res.sendFile(path.join(frontendDist, "index.html"));
  });
} else {
  // API-only host (Render): keep unknown non-API routes as JSON 404
  app.use((req, res) => {
    if (req.path.startsWith("/api/")) {
      return res
        .status(404)
        .json({ success: false, message: "API route not found." });
    }
    res.status(404).json({
      success: false,
      message: "API only. Use the Netlify frontend URL.",
    });
  });
}

// Global JSON error handler — must be the LAST middleware so every thrown /
// passed-on error returns `{ success:false, message }` instead of Express's
// default HTML page (which the SPA reported as a bare "Operation failed").
app.use(errorHandler);

// Server
const PORT = process.env.PORT || 5000;

const startServer = async () => {
  try {
    await connectDB();
    app.listen(PORT, "0.0.0.0", () =>
      console.log(`Server running on port ${PORT}`),
    );
  } catch (error) {
    console.error("Server startup failed:", error.message);
    process.exit(1);
  }
};

startServer();