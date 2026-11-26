import mongoose from "mongoose";
import AcademicYear from "../models/academicYearSchema.js";
import SessionEnrollment from "../models/sessionEnrollment.js";
import Student from "../models/student.js";
import Payment from "../models/payment.js";
import Attendance from "../models/attendance.js";
import ClassAttendance from "../models/classAttendance.js";
import Exam from "../models/exam.js";
import Result from "../models/result.js";
import Timetable from "../models/timetable.js";
import Homework from "../models/homework.js";
import Assignment from "../models/assignment.js";
import Diary from "../models/diary.js";
import Notice from "../models/notice.js";
import Event from "../models/event.js";
import ClassTest from "../models/classTest.js";
import { invalidateSessionCache } from "../middlewares/academicSession.js";
import {
  currentSessionName,
  nextSessionName,
  normalizeSessionName,
  sessionDates,
  SESSION_NAME_RE,
} from "../utils/academicSession.js";

/**
 * Collections that belong to an academic session. Masters (classes, sections,
 * subjects, staff, transport, hostel, library) are intentionally shared.
 */
const SESSION_COLLECTIONS = [
  { key: "students", model: Student, dateField: "admissionDate" },
  { key: "payments", model: Payment, dateField: "paidDate" },
  { key: "attendance", model: Attendance, dateField: "date" },
  { key: "classAttendance", model: ClassAttendance, dateField: "date" },
  { key: "exams", model: Exam, dateField: "examDate" },
  { key: "results", model: Result, dateField: null },
  { key: "timetables", model: Timetable, dateField: null },
  { key: "homework", model: Homework, dateField: "date" },
  { key: "assignments", model: Assignment, dateField: null },
  { key: "diary", model: Diary, dateField: "date" },
  { key: "notices", model: Notice, dateField: "publishDate" },
  { key: "events", model: Event, dateField: "startDate" },
  { key: "classTests", model: ClassTest, dateField: "testDate" },
];

const schoolIdOf = (req) => req.user?.school_id;

const adminRoles = new Set(["school_admin", "staff_admin", "super_admin"]);
const SESSION_STATUSES = new Set(["UPCOMING", "ACTIVE", "CLOSED"]);
const PROMOTION_ACTIONS = new Set([
  "Promote",
  "Detain",
  "Graduate",
  "TC Issued",
]);

/** Legacy rows have no `status`; derive one without inventing data. */
const statusOfSession = (session) => {
  if (SESSION_STATUSES.has(session?.status)) return session.status;
  if (session?.isActive) return "ACTIVE";
  const end = session?.endDate ? new Date(session.endDate).getTime() : 0;
  return end && end < Date.now() ? "CLOSED" : "UPCOMING";
};

const serializeSession = (session) => {
  if (!session) return null;
  const result = {
    _id: session._id,
    name: session.name,
    startDate: session.startDate,
    endDate: session.endDate,
    isActive: Boolean(session.isActive),
    status: statusOfSession(session),
    notes: session.notes || "",
    copiedFromSessionId: session.copiedFromSessionId || "",
    closedAt: session.closedAt || null,
  };
  if (session.stats) result.stats = session.stats;
  return result;
};

/** Registry KPIs read past sessions explicitly, bypassing request scoping. */
const loadSessionStats = async (schoolId, sessions) => {
  const names = (sessions || []).map((session) => session.name).filter(Boolean);
  const empty = {
    enrolledStudents: 0,
    feesCollected: 0,
    pendingDues: 0,
  };
  if (!names.length || !mongoose.Types.ObjectId.isValid(String(schoolId))) {
    return new Map();
  }

  const schoolObjectId = new mongoose.Types.ObjectId(String(schoolId));
  const collect = async (collection, pipeline) => {
    try {
      return await collection.aggregate(pipeline).toArray();
    } catch {
      return [];
    }
  };

  const [studentCounts, paymentTotals, studentDues, enrollmentCounts, enrollmentDues] =
    await Promise.all([
      collect(Student.collection, [
        {
          $match: {
            schoolId: schoolObjectId,
            academicYear: { $in: names },
            $or: [
              { isActive: true },
              { isActive: { $exists: false } },
              { isActive: null },
            ],
          },
        },
        { $group: { _id: "$academicYear", total: { $sum: 1 } } },
      ]),
      collect(Payment.collection, [
        {
          $match: {
            schoolId: schoolObjectId,
            academicYear: { $in: names },
            $or: [{ entryType: "payment" }, { entryType: { $exists: false } }],
            $and: [
              {
                $or: [
                  { status: "settled" },
                  { status: "collected" },
                  { status: { $exists: false } },
                ],
              },
            ],
          },
        },
        { $group: { _id: "$academicYear", total: { $sum: "$amountPaid" } } },
      ]),
      collect(Student.collection, [
        {
          $match: { schoolId: schoolObjectId, academicYear: { $in: names } },
        },
        {
          $group: {
            _id: "$academicYear",
            total: {
              $sum: {
                $max: [{ $ifNull: ["$totalDue", 0] }, 0],
              },
            },
          },
        },
      ]),
      collect(SessionEnrollment.collection, [
        {
          $match: {
            schoolId: schoolObjectId,
            academicYear: { $in: names },
            isEnrolled: { $ne: false },
          },
        },
        { $group: { _id: "$academicYear", total: { $sum: 1 } } },
      ]),
      collect(SessionEnrollment.collection, [
        {
          $match: {
            schoolId: schoolObjectId,
            academicYear: { $in: names },
            isEnrolled: { $ne: false },
          },
        },
        { $group: { _id: "$academicYear", total: { $sum: "$openingDue" } } },
      ]),
    ]);

  const totals = new Map(names.map((name) => [name, { ...empty }]));
  const add = (rows, key) => {
    (rows || []).forEach((row) => {
      const current = totals.get(row._id);
      if (current) current[key] = Number(row.total || 0);
    });
  };
  add(studentCounts, "enrolledStudents");
  add(paymentTotals, "feesCollected");
  add(studentDues, "pendingDues");
  add(enrollmentCounts, "enrolledStudents");
  add(enrollmentDues, "pendingDues");

  return totals;
};

const ensureSessions = async (schoolId) => {
  let sessions = await AcademicYear.find({ schoolId })
    .sort({ startDate: -1, name: -1 })
    .lean();

  if (sessions.length === 0) {
    const name = currentSessionName();
    const { startDate, endDate } = sessionDates(name);
    await AcademicYear.create({ schoolId, name, startDate, endDate, isActive: true });
    sessions = await AcademicYear.find({ schoolId })
      .sort({ startDate: -1, name: -1 })
      .lean();
  } else {
    if (!sessions.some((session) => session.isActive)) {
      const fallback = sessions[0];
      await AcademicYear.updateOne(
        { _id: fallback._id },
        { $set: { isActive: true, status: "ACTIVE", closedAt: null } }
      );
      fallback.isActive = true;
      fallback.status = "ACTIVE";
    }

    // One-time migration for sessions created before lifecycle states existed.
    await Promise.all(
      sessions.map(async (session) => {
        if (session.status) return;
        const status = statusOfSession(session);
        await AcademicYear.updateOne(
          { _id: session._id },
          { $set: { status, closedAt: status === "CLOSED" ? new Date() : null } }
        );
        session.status = status;
      })
    );
  }

  return sessions;
};

const activateExclusively = async (schoolId, sessionId) => {
  const now = new Date();
  // Only a previously ACTIVE session becomes CLOSED. UPCOMING sessions stay
  // upcoming so the registry keeps all four reference lifecycle states.
  await AcademicYear.updateMany(
    {
      schoolId,
      _id: { $ne: sessionId },
      $or: [
        { status: "ACTIVE" },
        { status: { $exists: false }, isActive: true },
      ],
    },
    { $set: { isActive: false, status: "CLOSED", closedAt: now } }
  );
  await AcademicYear.updateMany(
    { schoolId, _id: { $ne: sessionId }, isActive: true },
    { $set: { isActive: false } }
  );
  await AcademicYear.updateOne(
    { _id: sessionId, schoolId },
    { $set: { isActive: true, status: "ACTIVE", closedAt: null } }
  );
};

const usageFor = async (schoolId, name) => {
  const usage = {};
  let total = 0;
  await Promise.all(
    SESSION_COLLECTIONS.map(async ({ key, model }) => {
      try {
        const count = await model
          .countDocuments({ schoolId, academicYear: name })
          .setOptions({ skipSession: true });
        if (count > 0) {
          usage[key] = count;
          total += count;
        }
      } catch {
        /* collection/model may not use the field yet */
      }
    })
  );
  return { total, usage };
};

/* ---------------- LIST (auto-creates the first session) ---------------- */
export const getAcademicYears = async (req, res) => {
  try {
    const schoolId = schoolIdOf(req);
    if (!schoolId) {
      return res.status(403).json({
        success: false,
        message: "School not identified.",
      });
    }

    const sessions = await ensureSessions(schoolId);
    const active = sessions.find((session) => session.isActive) || sessions[0];
    const stats = adminRoles.has(req.user?.role)
      ? await loadSessionStats(schoolId, sessions)
      : new Map();

    const enriched = sessions.map((session) => ({
      ...session,
      stats: stats.get(session.name) || {
        enrolledStudents: 0,
        feesCollected: 0,
        pendingDues: 0,
      },
    }));

    return res.json({
      success: true,
      data: {
        sessions: enriched.map((session) => serializeSession(session)),
        activeSession: active
          ? {
              _id: active._id,
              name: active.name,
              startDate: active.startDate,
              endDate: active.endDate,
              status: statusOfSession(active),
            }
          : null,
        suggestedNext: nextSessionName(active?.name || currentSessionName()),
      },
    });
  } catch (error) {
    console.error("getAcademicYears failed:", error);
    return res.status(500).json({
      success: false,
      message: "Could not load academic sessions.",
    });
  }
};

/* ---------------- CREATE ---------------- */
export const createAcademicYear = async (req, res) => {
  try {
    const schoolId = schoolIdOf(req);
    if (!schoolId) {
      return res.status(403).json({
        success: false,
        message: "School not identified.",
      });
    }
    if (!adminRoles.has(req.user?.role)) {
      return res.status(403).json({ success: false, message: "Access denied" });
    }

    const name = normalizeSessionName(req.body?.name);
    if (!name) {
      return res.status(400).json({
        success: false,
        message: "Session name is required (e.g. 2026-27).",
      });
    }
    if (!SESSION_NAME_RE.test(name)) {
      return res.status(400).json({
        success: false,
        message: "Use the format YYYY-YY, e.g. 2026-27.",
      });
    }

    const existing = await AcademicYear.countDocuments({ schoolId });
    if (existing >= 30) {
      return res.status(400).json({
        success: false,
        message: "Too many sessions. Delete old ones first.",
      });
    }

    const clash = await AcademicYear.findOne({ schoolId, name }).lean();
    if (clash) {
      return res.status(409).json({
        success: false,
        message: `Session ${name} already exists.`,
      });
    }

    const copiedFromSessionId = String(
      req.body?.copiedFromSessionId || ""
    ).trim();
    if (
      copiedFromSessionId &&
      !(await AcademicYear.exists({ schoolId, name: copiedFromSessionId }))
    ) {
      return res.status(400).json({
        success: false,
        message: `Source session ${copiedFromSessionId} was not found.`,
      });
    }

    const defaults = sessionDates(name);
    const startDate = req.body?.startDate || defaults.startDate;
    const endDate = req.body?.endDate || defaults.endDate;
    // New sessions are always UPCOMING in the reference workspace; the very
    // first session for a school becomes ACTIVE so the ERP has a default.
    const makeActive = existing === 0 || Boolean(req.body?.isActive);

    const session = await AcademicYear.create({
      schoolId,
      name,
      startDate,
      endDate,
      isActive: makeActive,
      status: makeActive ? "ACTIVE" : "UPCOMING",
      notes: String(req.body?.notes || "").trim().slice(0, 300),
      copiedFromSessionId,
    });

    if (makeActive) await activateExclusively(schoolId, session._id);
    invalidateSessionCache(schoolId);

    return res.status(201).json({
      success: true,
      message: `Session ${name} created.`,
      data: session,
    });
  } catch (error) {
    if (error?.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "That session already exists.",
      });
    }
    console.error("createAcademicYear failed:", error);
    return res.status(500).json({
      success: false,
      message: "Could not create the session.",
    });
  }
};

/* ---------------- UPDATE ---------------- */
export const updateAcademicYear = async (req, res) => {
  try {
    const schoolId = schoolIdOf(req);
    if (!schoolId) {
      return res.status(403).json({
        success: false,
        message: "School not identified.",
      });
    }
    if (!adminRoles.has(req.user?.role)) {
      return res.status(403).json({ success: false, message: "Access denied" });
    }

    const session = await AcademicYear.findOne({
      _id: req.params.id,
      schoolId,
    });
    if (!session) {
      return res.status(404).json({
        success: false,
        message: "Session not found.",
      });
    }

    const nextName =
      req.body?.name !== undefined
        ? normalizeSessionName(req.body.name)
        : session.name;

    if (!nextName) {
      return res.status(400).json({
        success: false,
        message: "Session name cannot be empty.",
      });
    }
    if (!SESSION_NAME_RE.test(nextName)) {
      return res.status(400).json({
        success: false,
        message: "Use the format YYYY-YY, e.g. 2026-27.",
      });
    }

    const renaming = nextName !== session.name;
    if (renaming) {
      const clash = await AcademicYear.findOne({
        schoolId,
        name: nextName,
        _id: { $ne: session._id },
      }).lean();
      if (clash) {
        return res.status(409).json({
          success: false,
          message: `Session ${nextName} already exists.`,
        });
      }
    }

    const update = { name: nextName };
    if (req.body?.startDate !== undefined) update.startDate = req.body.startDate || null;
    if (req.body?.endDate !== undefined) update.endDate = req.body.endDate || null;

    // Keep dates sensible when only the label changed.
    if (renaming && req.body?.startDate === undefined && req.body?.endDate === undefined) {
      const defaults = sessionDates(nextName);
      update.startDate = defaults.startDate || session.startDate;
      update.endDate = defaults.endDate || session.endDate;
    }

    const oldName = session.name;
    session.set(update);
    await session.save();

    if (renaming) {
      // Move every tagged record to the new label so nothing disappears from
      // the session view after a rename.
      await Promise.all(
        SESSION_COLLECTIONS.map(({ model }) =>
          model
            .updateMany(
              { schoolId, academicYear: oldName },
              { $set: { academicYear: nextName } }
            )
            .setOptions({ skipSession: true })
            .catch(() => null)
        )
      );
    }

    if (req.body?.isActive) {
      await activateExclusively(schoolId, session._id);
      session.isActive = true;
    }

    invalidateSessionCache(schoolId);

    return res.json({
      success: true,
      message: "Session updated.",
      data: session,
    });
  } catch (error) {
    console.error("updateAcademicYear failed:", error);
    return res.status(500).json({
      success: false,
      message: "Could not update the session.",
    });
  }
};

/* ---------------- ACTIVATE ---------------- */
export const activateAcademicYear = async (req, res) => {
  try {
    const schoolId = schoolIdOf(req);
    if (!schoolId) {
      return res.status(403).json({
        success: false,
        message: "School not identified.",
      });
    }
    if (!adminRoles.has(req.user?.role)) {
      return res.status(403).json({ success: false, message: "Access denied" });
    }

    const session = await AcademicYear.findOne({
      _id: req.params.id,
      schoolId,
    });
    if (!session) {
      return res.status(404).json({
        success: false,
        message: "Session not found.",
      });
    }

    await activateExclusively(schoolId, session._id);
    invalidateSessionCache(schoolId);

    return res.json({
      success: true,
      message: `${session.name} is now the active session.`,
      data: { _id: session._id, name: session.name, isActive: true },
    });
  } catch (error) {
    console.error("activateAcademicYear failed:", error);
    return res.status(500).json({
      success: false,
      message: "Could not activate the session.",
    });
  }
};

/* ---------------- STATUS LIFECYCLE ---------------- */
export const setAcademicYearStatus = async (req, res) => {
  try {
    const schoolId = schoolIdOf(req);
    if (!schoolId) {
      return res.status(403).json({
        success: false,
        message: "School not identified.",
      });
    }
    if (!adminRoles.has(req.user?.role)) {
      return res.status(403).json({ success: false, message: "Access denied" });
    }

    const status = String(req.body?.status || "").toUpperCase();
    if (!SESSION_STATUSES.has(status)) {
      return res.status(400).json({
        success: false,
        message: "Status must be UPCOMING, ACTIVE or CLOSED.",
      });
    }

    const session = await AcademicYear.findOne({
      _id: req.params.id,
      schoolId,
    });
    if (!session) {
      return res.status(404).json({
        success: false,
        message: "Session not found.",
      });
    }

    if (status === "ACTIVE") {
      await activateExclusively(schoolId, session._id);
    } else {
      await AcademicYear.updateOne(
        { _id: session._id, schoolId },
        {
          $set: {
            isActive: false,
            status,
            closedAt: status === "CLOSED" ? new Date() : null,
          },
        }
      );
    }

    invalidateSessionCache(schoolId);
    const updated = await AcademicYear.findById(session._id).lean();

    return res.json({
      success: true,
      message: `Session ${session.name} is now ${status}.`,
      data: serializeSession(updated),
    });
  } catch (error) {
    console.error("setAcademicYearStatus failed:", error);
    return res.status(500).json({
      success: false,
      message: "Could not update the session status.",
    });
  }
};

/* ---------------- NON-DESTRUCTIVE BATCH PROMOTION ---------------- */
export const promoteStudentsToSession = async (req, res) => {
  try {
    const schoolId = schoolIdOf(req);
    if (!schoolId) {
      return res.status(403).json({
        success: false,
        message: "School not identified.",
      });
    }
    if (!adminRoles.has(req.user?.role)) {
      return res.status(403).json({ success: false, message: "Access denied" });
    }

    const sourceName = normalizeSessionName(req.body?.sourceSessionId);
    const targetName = normalizeSessionName(req.body?.targetSessionId);
    if (!sourceName || !targetName || sourceName === targetName) {
      return res.status(400).json({
        success: false,
        message: "Choose two different, valid source and target sessions.",
      });
    }

    const sessions = await AcademicYear.find({
      schoolId,
      name: { $in: [sourceName, targetName] },
    }).lean();
    const source = sessions.find((item) => item.name === sourceName);
    const target = sessions.find((item) => item.name === targetName);
    if (!source || !target) {
      return res.status(404).json({
        success: false,
        message: "Source or target session was not found.",
      });
    }
    if (statusOfSession(target) === "CLOSED") {
      return res.status(403).json({
        success: false,
        message: `Session ${targetName} is CLOSED (Read-Only). Choose an Active or Upcoming session.`,
      });
    }

    const decisions = Array.isArray(req.body?.decisions)
      ? req.body.decisions
      : [];
    if (!decisions.length || decisions.length > 500) {
      return res.status(400).json({
        success: false,
        message: "Select at least one student (maximum 500) to promote.",
      });
    }

    const carryForwardDues = req.body?.carryForwardDues !== false;
    const carryForwardFacilities = req.body?.carryForwardFacilities !== false;
    const studentIds = [
      ...new Set(
        decisions
          .map((item) => String(item?.studentId || ""))
          .filter((id) => mongoose.Types.ObjectId.isValid(id))
      ),
    ];
    if (!studentIds.length) {
      return res.status(400).json({
        success: false,
        message: "No valid students were selected.",
      });
    }

    const students = await Student.find({
      schoolId,
      _id: { $in: studentIds },
      academicYear: sourceName,
    })
      .setOptions({ skipSession: true })
      .lean();
    const byId = new Map(students.map((student) => [String(student._id), student]));

    const summary = {
      promoted: 0,
      detained: 0,
      graduated: 0,
      left: 0,
      totalArrearsCarried: 0,
      totalStudents: 0,
    };
    const operations = [];

    decisions.forEach((item) => {
      const id = String(item?.studentId || "");
      const student = byId.get(id);
      if (!student) return;

      const action = PROMOTION_ACTIONS.has(item?.action)
        ? item.action
        : "Promote";
      const isEnrolled = action === "Promote" || action === "Detain";
      const openingDue = carryForwardDues
        ? Math.max(0, Number(student.totalDue) || 0)
        : 0;

      if (action === "Promote") summary.promoted += 1;
      if (action === "Detain") summary.detained += 1;
      if (action === "Graduate") summary.graduated += 1;
      if (action === "TC Issued") summary.left += 1;
      summary.totalArrearsCarried += openingDue;
      summary.totalStudents += 1;

      operations.push({
        updateOne: {
          filter: {
            schoolId,
            academicYear: targetName,
            studentId: student._id,
          },
          update: {
            $set: {
              sourceSessionId: sourceName,
              studentName:
                `${student.firstName || ""} ${student.lastName || ""}`.trim(),
              admissionNo: student.studentId || "",
              className: student.className || "",
              sectionName: student.sectionName || "",
              stream: student.stream || "",
              action,
              targetClassName: String(item?.targetClassName || "").trim(),
              targetSection: String(item?.targetSection || "").trim(),
              targetStream: String(item?.targetStream || "").trim(),
              isEnrolled,
              openingDue,
              carryForwardDues,
              carryForwardFacilities,
              carriedTransportId: carryForwardFacilities
                ? student.transport || null
                : null,
              carriedHouseId: carryForwardFacilities
                ? student.houseId || null
                : null,
              promotedBy: req.user?._id || req.user?.id || null,
            },
          },
          upsert: true,
        },
      });
    });

    if (!operations.length) {
      return res.status(400).json({
        success: false,
        message: "None of the selected students belong to the source session.",
      });
    }

    await SessionEnrollment.bulkWrite(operations, { ordered: false });
    invalidateSessionCache(schoolId);

    return res.json({
      success: true,
      message: `Promotion complete: ${summary.promoted} promoted, ${summary.detained} detained, ${summary.graduated} graduated, ${summary.left} left.`,
      data: { summary },
    });
  } catch (error) {
    console.error("promoteStudentsToSession failed:", error);
    return res.status(500).json({
      success: false,
      message: "Could not complete batch promotion.",
    });
  }
};

/* ---------------- TARGET ENROLLMENTS ---------------- */
export const getAcademicYearEnrollments = async (req, res) => {
  try {
    const schoolId = schoolIdOf(req);
    if (!schoolId) {
      return res.status(403).json({
        success: false,
        message: "School not identified.",
      });
    }

    const session = await AcademicYear.findOne({
      _id: req.params.id,
      schoolId,
    }).lean();
    if (!session) {
      return res.status(404).json({
        success: false,
        message: "Session not found.",
      });
    }

    const enrollments = await SessionEnrollment.find({
      schoolId,
      academicYear: session.name,
    })
      .setOptions({ skipSession: true })
      .sort({ createdAt: -1 })
      .lean();

    return res.json({ success: true, data: enrollments });
  } catch (error) {
    console.error("getAcademicYearEnrollments failed:", error);
    return res.status(500).json({
      success: false,
      message: "Could not load session enrollments.",
    });
  }
};

/* ---------------- USAGE ---------------- */
export const getAcademicYearUsage = async (req, res) => {
  try {
    const schoolId = schoolIdOf(req);
    if (!schoolId) {
      return res.status(403).json({
        success: false,
        message: "School not identified.",
      });
    }

    const session = await AcademicYear.findOne({
      _id: req.params.id,
      schoolId,
    }).lean();
    if (!session) {
      return res.status(404).json({
        success: false,
        message: "Session not found.",
      });
    }

    const usage = await usageFor(schoolId, session.name);
    return res.json({ success: true, data: { ...usage, name: session.name } });
  } catch (error) {
    console.error("getAcademicYearUsage failed:", error);
    return res.status(500).json({
      success: false,
      message: "Could not check session usage.",
    });
  }
};

/* ---------------- DELETE ---------------- */
export const deleteAcademicYear = async (req, res) => {
  try {
    const schoolId = schoolIdOf(req);
    if (!schoolId) {
      return res.status(403).json({
        success: false,
        message: "School not identified.",
      });
    }
    if (!adminRoles.has(req.user?.role)) {
      return res.status(403).json({ success: false, message: "Access denied" });
    }

    const session = await AcademicYear.findOne({
      _id: req.params.id,
      schoolId,
    });
    if (!session) {
      return res.status(404).json({
        success: false,
        message: "Session not found.",
      });
    }

    if (session.isActive) {
      return res.status(400).json({
        success: false,
        message: "Activate another session before deleting this one.",
      });
    }

    const total = await AcademicYear.countDocuments({ schoolId });
    if (total <= 1) {
      return res.status(400).json({
        success: false,
        message: "A school needs at least one session.",
      });
    }

    const { total: used, usage } = await usageFor(schoolId, session.name);
    if (used > 0) {
      return res.status(400).json({
        success: false,
        message: `This session still has ${used} record(s) (${Object.entries(usage)
          .map(([key, count]) => `${count} ${key}`)
          .join(", ")}). Move or delete them first.`,
        data: { usage },
      });
    }

    await AcademicYear.deleteOne({ _id: session._id, schoolId });
    invalidateSessionCache(schoolId);

    return res.json({
      success: true,
      message: `Session ${session.name} deleted.`,
    });
  } catch (error) {
    console.error("deleteAcademicYear failed:", error);
    return res.status(500).json({
      success: false,
      message: "Could not delete the session.",
    });
  }
};

/* ---------------- ASSIGN EXISTING (untagged) RECORDS ---------------- */
export const assignExistingToSession = async (req, res) => {
  try {
    const schoolId = schoolIdOf(req);
    if (!schoolId) {
      return res.status(403).json({
        success: false,
        message: "School not identified.",
      });
    }
    if (!adminRoles.has(req.user?.role)) {
      return res.status(403).json({ success: false, message: "Access denied" });
    }

    const session = await AcademicYear.findOne({
      _id: req.params.id,
      schoolId,
    }).lean();
    if (!session) {
      return res.status(404).json({
        success: false,
        message: "Session not found.",
      });
    }

    const untagged = {
      $or: [
        { academicYear: { $exists: false } },
        { academicYear: null },
        { academicYear: "" },
      ],
    };

    const assigned = {};
    for (const { key, model } of SESSION_COLLECTIONS) {
      try {
        const result = await model
          .updateMany(
            { schoolId, ...untagged },
            { $set: { academicYear: session.name } }
          )
          .setOptions({ skipSession: true });
        if (result.modifiedCount > 0) assigned[key] = result.modifiedCount;
      } catch {
        /* ignore models without the field */
      }
    }

    invalidateSessionCache(schoolId);

    return res.json({
      success: true,
      message: `Existing records assigned to ${session.name}.`,
      data: { assigned },
    });
  } catch (error) {
    console.error("assignExistingToSession failed:", error);
    return res.status(500).json({
      success: false,
      message: "Could not assign existing records.",
    });
  }
};
