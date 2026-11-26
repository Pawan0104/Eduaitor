import mongoose from "mongoose";
import Class from "../models/class.js";
import Teacher from "../models/teacher.js";
import Subject from "../models/subject.js";
import Timetable from "../models/timetable.js";
import TimetableShift from "../models/timetableShift.js";
import SchoolPeriod from "../models/schoolPeriod.js";
import ClassPeriod from "../models/classPeriod.js";
import StaffAttendance from "../models/staffAttendance.js";
import { findProxyConflicts } from "../utils/timetableValidation.js";

const DISPLAY_DAYS = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];
const WEEKDAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];
const HALVES = ["First Half", "Second Half"];

const escapeRegex = (value) =>
  String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const isValidId = (value) =>
  Boolean(value) && mongoose.Types.ObjectId.isValid(String(value));

const idOrNull = (value) => {
  if (value == null || value === "" || !isValidId(value)) return null;
  return String(value);
};

/** Accepts `08:20`, `8:20 AM` or `13:30` and returns a 24h `HH:mm` string. */
const to24Hour = (value) => {
  const raw = String(value || "").trim();
  if (!raw) return "";
  const match = raw.match(/^(\d{1,2}):(\d{2})(?:\s*(AM|PM))?$/i);
  if (!match) return "";
  let hour = Number(match[1]);
  const minute = Number(match[2]);
  if (minute < 0 || minute > 59) return "";
  const suffix = (match[3] || "").toUpperCase();
  if (suffix === "AM" && hour === 12) hour = 0;
  if (suffix === "PM" && hour < 12) hour += 12;
  if (hour < 0 || hour > 23) return "";
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
};

const toMinutes = (value) => {
  const match = String(value || "").match(/^(\d{2}):(\d{2})$/);
  if (!match) return -1;
  return Number(match[1]) * 60 + Number(match[2]);
};

const overlaps = (aStart, aEnd, bStart, bEnd) => {
  const a0 = toMinutes(aStart);
  const a1 = toMinutes(aEnd);
  const b0 = toMinutes(bStart);
  const b1 = toMinutes(bEnd);
  if ([a0, a1, b0, b1].includes(-1)) return false;
  return a0 < b1 && b0 < a1;
};

const badRequest = (res, message) =>
  res.status(400).json({ success: false, message });

const getSchoolId = (req) => req.user?.school_id;

const periodLabel = (order) => `Period - ${order}`;

const mapSchoolPeriod = (period, index) => ({
  id: String(period.schoolPeriodId || period._id || index + 1),
  name: periodLabel(index + 1),
  start: period.startTime,
  end: period.endTime,
  schoolPeriodId: period.schoolPeriodId || period._id || null,
  half: period.half || "",
  order: Number(period.order || index + 1),
});

const buildAssignmentsFromSchedule = (schedule = []) => {
  const assignments = {};
  schedule.forEach((day) => {
    assignments[day.day] = {};
    (day.periods || []).forEach((p) => {
      assignments[day.day][String(p.periodId)] = {
        subjectId:
          p.subjectId?._id?.toString() || p.subjectId?.toString() || "",
        teacherId:
          p.teacherId?._id?.toString() || p.teacherId?.toString() || "",
        substituteTeacherId: p.substituteTeacherId?.toString() || "",
        customName: p.customName || "",
        type: p.type || "lecture",
        status: p.status || "normal",
      };
    });
  });
  return assignments;
};

const periodConfigsForShift = async (schoolId, shiftId) => {
  const schoolPeriods = shiftId
    ? await SchoolPeriod.find({ schoolId, shiftId }).sort({ order: 1 }).lean()
    : [];
  if (schoolPeriods.length) {
    return schoolPeriods.map((p, index) => ({
      id: String(p._id),
      name: periodLabel(index + 1),
      start: p.startTime,
      end: p.endTime,
      schoolPeriodId: String(p._id),
      half: p.half || "",
      order: Number(p.order || index + 1),
    }));
  }
  const firstTimetable = await Timetable.findOne({ schoolId })
    .select("periodConfigs")
    .lean();
  return firstTimetable?.periodConfigs || [];
};

const classLabelParts = async (schoolId, classId, detailId) => {
  const cls = await Class.findOne({ _id: classId, schoolId })
    .populate("details.sectionId", "name")
    .select("name details")
    .lean();
  if (!cls) return { className: "Class", sectionName: "" };
  const detail = detailId
    ? (cls.details || []).find((d) => String(d._id) === String(detailId))
    : (cls.details || [])[0];
  return {
    className: cls.name || "Class",
    sectionName: detail?.sectionId?.name || "",
  };
};

/* ─────────────────────────── SHIFTS ─────────────────────────── */

export const listShifts = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    if (!schoolId) return badRequest(res, "schoolId is required");
    const shifts = await TimetableShift.find({ schoolId }).lean();
    shifts.sort(
      (a, b) =>
        toMinutes(a.startTime) - toMinutes(b.startTime) ||
        String(a.name).localeCompare(String(b.name)),
    );
    res.json({ success: true, data: shifts });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

export const createShift = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    if (!schoolId) return badRequest(res, "schoolId is required");
    const name = String(req.body.name || "").trim();
    if (!name) return badRequest(res, "Shift name is required");
    const startTime = to24Hour(req.body.startTime);
    const endTime = to24Hour(req.body.endTime);
    if (!startTime || !endTime)
      return badRequest(res, "Valid start and end times are required");
    if (toMinutes(startTime) >= toMinutes(endTime))
      return badRequest(res, "End time must be after start time");

    const duplicate = await TimetableShift.findOne({
      schoolId,
      name: { $regex: `^${escapeRegex(name)}$`, $options: "i" },
    });
    if (duplicate)
      return res
        .status(409)
        .json({ success: false, message: "A shift with this name already exists" });

    const shift = await TimetableShift.create({
      schoolId,
      name,
      startTime,
      endTime,
      notes: String(req.body.notes || "").trim(),
      showTimings: req.body.showTimings !== false,
    });
    res.status(201).json({ success: true, data: shift });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

export const updateShift = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    if (!schoolId) return badRequest(res, "schoolId is required");
    const shift = await TimetableShift.findOne({
      _id: req.params.id,
      schoolId,
    });
    if (!shift)
      return res.status(404).json({ success: false, message: "Shift not found" });

    const name = String(req.body.name || "").trim();
    if (!name) return badRequest(res, "Shift name is required");
    const startTime = to24Hour(req.body.startTime);
    const endTime = to24Hour(req.body.endTime);
    if (!startTime || !endTime)
      return badRequest(res, "Valid start and end times are required");
    if (toMinutes(startTime) >= toMinutes(endTime))
      return badRequest(res, "End time must be after start time");

    const duplicate = await TimetableShift.findOne({
      schoolId,
      _id: { $ne: shift._id },
      name: { $regex: `^${escapeRegex(name)}$`, $options: "i" },
    });
    if (duplicate)
      return res
        .status(409)
        .json({ success: false, message: "A shift with this name already exists" });

    shift.name = name;
    shift.startTime = startTime;
    shift.endTime = endTime;
    shift.notes = String(req.body.notes || "").trim();
    shift.showTimings = req.body.showTimings !== false;
    await shift.save();
    res.json({ success: true, data: shift });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

export const deleteShift = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    if (!schoolId) return badRequest(res, "schoolId is required");
    const shift = await TimetableShift.findOne({
      _id: req.params.id,
      schoolId,
    });
    if (!shift)
      return res.status(404).json({ success: false, message: "Shift not found" });

    await Promise.all([
      SchoolPeriod.deleteMany({ schoolId, shiftId: shift._id }),
      ClassPeriod.deleteMany({ schoolId, shiftId: shift._id }),
      Timetable.updateMany({ schoolId, shiftId: shift._id }, { $set: { shiftId: null } }),
    ]);
    await TimetableShift.deleteOne({ _id: shift._id, schoolId });
    res.json({ success: true, message: "Shift deleted" });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

/* ─────────────────────── SCHOOL PERIODS ─────────────────────── */

export const listSchoolPeriods = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    if (!schoolId) return badRequest(res, "schoolId is required");
    const filter = { schoolId };
    if (req.query.shiftId) filter.shiftId = req.query.shiftId;
    const periods = await SchoolPeriod.find(filter).lean();
    const shifts = await TimetableShift.find({ schoolId }).lean();
    const shiftById = new Map(shifts.map((s) => [String(s._id), s]));
    const rows = periods.map((p) => ({
      ...p,
      shiftName: shiftById.get(String(p.shiftId))?.name || "",
    }));
    rows.sort(
      (a, b) =>
        toMinutes(shiftById.get(String(a.shiftId))?.startTime) -
          toMinutes(shiftById.get(String(b.shiftId))?.startTime) ||
        String(a.half).localeCompare(String(b.half)) ||
        Number(a.order || 0) - Number(b.order || 0),
    );
    res.json({ success: true, data: rows });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

const validateSchoolPeriod = async (schoolId, shiftId, startTime, endTime, half, excludeId) => {
  const shift = await TimetableShift.findOne({ _id: shiftId, schoolId });
  if (!shift) return "Shift not found";
  if (!startTime || !endTime) return "Valid start and end times are required";
  if (toMinutes(startTime) >= toMinutes(endTime))
    return "End time must be after start time";
  if (!HALVES.includes(half)) return "Select a valid half";

  const existing = await SchoolPeriod.find({
    schoolId,
    shiftId,
    ...(excludeId ? { _id: { $ne: excludeId } } : {}),
  }).lean();
  const conflict = existing.find((p) =>
    overlaps(startTime, endTime, p.startTime, p.endTime),
  );
  if (conflict)
    return `This period overlaps ${conflict.startTime}–${conflict.endTime} in the same shift`;
  return null;
};

export const createSchoolPeriod = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    if (!schoolId) return badRequest(res, "schoolId is required");
    const shiftId = idOrNull(req.body.shiftId);
    const startTime = to24Hour(req.body.startTime);
    const endTime = to24Hour(req.body.endTime);
    const half = HALVES.includes(req.body.half) ? req.body.half : "First Half";
    const error = await validateSchoolPeriod(schoolId, shiftId, startTime, endTime, half);
    if (error) return badRequest(res, error);

    const last = await SchoolPeriod.findOne({ schoolId, shiftId })
      .sort({ order: -1 })
      .select("order")
      .lean();
    const order = Number(last?.order || 0) + 1;
    const period = await SchoolPeriod.create({
      schoolId,
      shiftId,
      startTime,
      endTime,
      half,
      order,
    });
    res.status(201).json({ success: true, data: period });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

export const updateSchoolPeriod = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    if (!schoolId) return badRequest(res, "schoolId is required");
    const period = await SchoolPeriod.findOne({ _id: req.params.id, schoolId });
    if (!period)
      return res.status(404).json({ success: false, message: "Period not found" });

    const shiftId = idOrNull(req.body.shiftId) || String(period.shiftId);
    const startTime = to24Hour(req.body.startTime);
    const endTime = to24Hour(req.body.endTime);
    const half = HALVES.includes(req.body.half) ? req.body.half : period.half;
    const error = await validateSchoolPeriod(
      schoolId,
      shiftId,
      startTime,
      endTime,
      half,
      period._id,
    );
    if (error) return badRequest(res, error);

    period.shiftId = shiftId;
    period.startTime = startTime;
    period.endTime = endTime;
    period.half = half;
    await period.save();
    res.json({ success: true, data: period });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

export const deleteSchoolPeriod = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    if (!schoolId) return badRequest(res, "schoolId is required");
    const period = await SchoolPeriod.findOne({ _id: req.params.id, schoolId });
    if (!period)
      return res.status(404).json({ success: false, message: "Period not found" });

    await Promise.all([
      SchoolPeriod.deleteOne({ _id: period._id }),
      ClassPeriod.updateMany(
        { schoolId, "periods.schoolPeriodId": period._id },
        { $pull: { periods: { schoolPeriodId: period._id } } },
      ),
    ]);
    res.json({ success: true, message: "Period deleted" });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

/* ─────────────────────── CLASS PERIODS ──────────────────────── */

export const getClassPeriods = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    if (!schoolId) return badRequest(res, "schoolId is required");
    const { classId, shiftId } = req.query;
    const detailId = idOrNull(req.query.detailId);
    if (!isValidId(classId) || !isValidId(shiftId))
      return badRequest(res, "classId and shiftId are required");

    const saved = await ClassPeriod.findOne({
      schoolId,
      classId,
      detailId,
      shiftId,
    }).lean();
    const schoolPeriods = await SchoolPeriod.find({ schoolId, shiftId })
      .sort({ order: 1 })
      .lean();

    res.json({
      success: true,
      saved: Boolean(saved),
      periods: saved?.periods || schoolPeriods.map(mapSchoolPeriod),
      availablePeriods: schoolPeriods.map((p, index) => mapSchoolPeriod(p, index)),
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

export const saveClassPeriods = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    if (!schoolId) return badRequest(res, "schoolId is required");
    const { classId, detailId, shiftId, periodIds } = req.body;
    if (!isValidId(classId) || !isValidId(shiftId))
      return badRequest(res, "classId and shiftId are required");
    const cls = await Class.findOne({ _id: classId, schoolId });
    if (!cls) return badRequest(res, "Class not found");
    const shift = await TimetableShift.findOne({ _id: shiftId, schoolId });
    if (!shift) return badRequest(res, "Shift not found");

    const ids = [...new Set((Array.isArray(periodIds) ? periodIds : []).map(idOrNull).filter(Boolean))];
    const schoolPeriods = await SchoolPeriod.find({
      schoolId,
      shiftId,
      _id: { $in: ids },
    })
      .sort({ order: 1 })
      .lean();
    if (schoolPeriods.length !== ids.length)
      return badRequest(res, "One or more selected periods are invalid for this shift");

    const periods = schoolPeriods.map((p, index) => ({
      schoolPeriodId: p._id,
      startTime: p.startTime,
      endTime: p.endTime,
      half: p.half,
      order: index + 1,
    }));
    const filter = { schoolId, classId, detailId: idOrNull(detailId), shiftId };
    const doc = await ClassPeriod.findOneAndUpdate(
      filter,
      { $set: { periods } },
      { new: true, upsert: true, runValidators: true },
    );
    res.json({ success: true, data: doc, message: "Class periods saved" });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

export const copyClassPeriods = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    if (!schoolId) return badRequest(res, "schoolId is required");
    const source = req.body.source || {};
    const targets = Array.isArray(req.body.targets) ? req.body.targets : [];
    const removeOldTimetable = Boolean(req.body.removeOldTimetable);
    if (!isValidId(source.classId) || !isValidId(source.shiftId))
      return badRequest(res, "Source class and shift are required");
    if (!targets.length) return badRequest(res, "Select at least one target class");

    const sourceDetailId = idOrNull(source.detailId);
    let sourceDoc = await ClassPeriod.findOne({
      schoolId,
      classId: source.classId,
      detailId: sourceDetailId,
      shiftId: source.shiftId,
    }).lean();
    if (!sourceDoc) {
      const inherited = await SchoolPeriod.find({
        schoolId,
        shiftId: source.shiftId,
      })
        .sort({ order: 1 })
        .lean();
      sourceDoc = {
        periods: inherited.map((p, index) => ({
          schoolPeriodId: p._id,
          startTime: p.startTime,
          endTime: p.endTime,
          half: p.half,
          order: index + 1,
        })),
      };
    }

    let copied = 0;
    for (const target of targets) {
      const classId = idOrNull(target.classId);
      if (!isValidId(classId)) continue;
      const detailId = idOrNull(target.detailId);
      await ClassPeriod.findOneAndUpdate(
        { schoolId, classId, detailId, shiftId: source.shiftId },
        { $set: { periods: sourceDoc.periods || [] } },
        { upsert: true, runValidators: true },
      );
      if (removeOldTimetable) {
        await Timetable.deleteMany({ schoolId, classId, detailId });
      }
      copied += 1;
    }

    res.json({
      success: true,
      copied,
      message: `Class periods copied to ${copied} class${copied === 1 ? "" : "es"}`,
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

/* ───────────────────── TIMETABLE BUILDER ────────────────────── */

export const getTimetableBuild = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    if (!schoolId) return badRequest(res, "schoolId is required");
    const { classId, shiftId } = req.query;
    const detailId = idOrNull(req.query.detailId);
    if (!isValidId(classId))
      return badRequest(res, "classId is required");

    const [cls, shift, existing, allSubjects] = await Promise.all([
      Class.findOne({ _id: classId, schoolId })
        .populate("details.sectionId", "name")
        .populate("details.subjectTeachers.subjectId", "name")
        .populate("details.subjectTeachers.teacherId", "fullName")
        .lean(),
      isValidId(shiftId)
        ? TimetableShift.findOne({ _id: shiftId, schoolId }).lean()
        : Promise.resolve(null),
      Timetable.findOne({ schoolId, classId, detailId })
        .populate("schedule.periods.subjectId", "name")
        .populate("schedule.periods.teacherId", "fullName")
        .populate("schedule.periods.substituteTeacherId", "fullName")
        .lean(),
      Subject.find({ schoolId }).select("name").lean(),
    ]);
    if (!cls) return badRequest(res, "Class not found");

    const detail = detailId
      ? (cls.details || []).find((d) => String(d._id) === String(detailId))
      : (cls.details || [])[0];
    const classSubjects = [];
    const bySubject = new Map();
    (detail?.subjectTeachers || []).forEach((st) => {
      if (!st?.subjectId) return;
      const key = String(st.subjectId._id || st.subjectId);
      if (!bySubject.has(key)) {
        bySubject.set(key, {
          subjectId: key,
          subjectName: st.subjectId.name || "",
          assignedTeachers: [],
        });
        classSubjects.push(bySubject.get(key));
      }
      if (st.teacherId) {
        const teacherKey = String(st.teacherId._id || st.teacherId);
        const row = bySubject.get(key);
        if (!row.assignedTeachers.some((t) => t.teacherId === teacherKey)) {
          row.assignedTeachers.push({
            teacherId: teacherKey,
            teacherName: st.teacherId.fullName || "",
            subjectId: key,
            subjectName: st.subjectId.name || "",
          });
        }
      }
    });
    if (!classSubjects.length) {
      allSubjects.forEach((s) =>
        classSubjects.push({
          subjectId: String(s._id),
          subjectName: s.name,
          assignedTeachers: [],
        }),
      );
    }

    const classPeriod = isValidId(shiftId)
      ? await ClassPeriod.findOne({
          schoolId,
          classId,
          detailId,
          shiftId,
        }).lean()
      : null;
    const periodConfigs = classPeriod?.periods?.length
      ? classPeriod.periods.map(mapSchoolPeriod)
      : await periodConfigsForShift(schoolId, shiftId);

    res.json({
      success: true,
      data: {
        shift: shift || null,
        className: cls.name,
        sectionName: detail?.sectionId?.name || "",
        periodConfigs,
        classSubjects,
        assignments: existing ? buildAssignmentsFromSchedule(existing.schedule) : {},
        hasTimetable: Boolean(existing),
        savedShiftId: existing?.shiftId || null,
      },
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

/* ───────────────────── REPORTS ──────────────────────────────── */

const buildTeacherTimeSheet = async (schoolId, teacherId, shiftId) => {
  const [timetables, classes, periodConfigs] = await Promise.all([
    Timetable.find({ schoolId })
      .populate("schedule.periods.subjectId", "name")
      .populate("schedule.periods.teacherId", "fullName")
      .populate("schedule.periods.substituteTeacherId", "fullName")
      .lean(),
    Class.find({ schoolId })
      .populate("details.sectionId", "name")
      .select("name details")
      .lean(),
    periodConfigsForShift(schoolId, shiftId),
  ]);

  const classById = new Map(classes.map((c) => [String(c._id), c]));
  const cfgByKey = new Map();
  timetables.forEach((tt) => {
    (tt.periodConfigs || []).forEach((p) => {
      cfgByKey.set(`${String(tt.classId)}|${String(tt.detailId || "")}|${String(p.id)}`, p);
    });
  });

  const timeSheet = DISPLAY_DAYS.map((day) => ({ day, periods: [], total: 0 }));
  const dayRows = new Map(DISPLAY_DAYS.map((day) => [day, timeSheet.find((d) => d.day === day)]));

  timetables.forEach((tt) => {
    const cls = classById.get(String(tt.classId));
    const detail = tt.detailId
      ? (cls?.details || []).find((d) => String(d._id) === String(tt.detailId))
      : (cls?.details || [])[0];
    (tt.schedule || []).forEach((dayData) => {
      (dayData.periods || []).forEach((p) => {
        const isMain =
          p.teacherId && String(p.teacherId._id || p.teacherId) === String(teacherId);
        const isSubstitute =
          p.substituteTeacherId &&
          String(p.substituteTeacherId._id || p.substituteTeacherId) === String(teacherId);
        if (!isMain && !isSubstitute) return;

        const cfg =
          cfgByKey.get(`${String(tt.classId)}|${String(tt.detailId || "")}|${String(p.periodId)}`) ||
          periodConfigs.find((c) => String(c.id) === String(p.periodId)) ||
          {};
        dayRows.get(dayData.day)?.periods.push({
          periodId: String(p.periodId),
          periodName: cfg.name || periodLabel(Number(cfg.order || 0) + 1),
          start: cfg.start || "",
          end: cfg.end || "",
          classId: tt.classId,
          detailId: tt.detailId,
          className: cls?.name || "Class",
          sectionName: detail?.sectionId?.name || "",
          subjectId: p.subjectId?._id || p.subjectId || null,
          subjectName: p.subjectId?.name || p.customName || "—",
          teacherId: p.teacherId?._id || p.teacherId || null,
          teacherName: p.teacherId?.fullName || "",
          substituteTeacherId: p.substituteTeacherId?._id || p.substituteTeacherId || null,
          substituteName: p.substituteTeacherId?.fullName || "",
          isProxy: Boolean(isSubstitute),
          status: p.status || "normal",
        });
      });
    });
  });

  timeSheet.forEach((day) => {
    day.periods.sort(
      (a, b) => Number(a.periodName.match(/\d+/)?.[0] || 0) - Number(b.periodName.match(/\d+/)?.[0] || 0),
    );
    day.total = day.periods.length;
  });
  return { periodConfigs, timeSheet, totalPeriod: timeSheet.reduce((n, d) => n + d.total, 0) };
};

export const getTeacherTimetable = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    if (!schoolId) return badRequest(res, "schoolId is required");
    const { teacherId, shiftId } = req.query;
    if (!isValidId(teacherId))
      return badRequest(res, "teacherId is required");
    const teacher = await Teacher.findOne({ _id: teacherId, schoolId })
      .select("fullName")
      .lean();
    if (!teacher)
      return res.status(404).json({ success: false, message: "Teacher not found" });
    const report = await buildTeacherTimeSheet(schoolId, teacherId, shiftId);
    res.json({ success: true, data: { ...report, teacher } });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

export const getAllocationReport = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    if (!schoolId) return badRequest(res, "schoolId is required");
    const { shiftId, teacherId } = req.query;
    const [teachers, timetables, classes] = await Promise.all([
      Teacher.find({ schoolId }).select("fullName").lean(),
      Timetable.find({ schoolId })
        .populate("schedule.periods.teacherId", "fullName")
        .populate("schedule.periods.substituteTeacherId", "fullName")
        .lean(),
      Class.find({ schoolId }).select("name").lean(),
    ]);
    const classById = new Map(classes.map((c) => [String(c._id), c.name || "Class"]));
    const teacherById = new Map(teachers.map((t) => [String(t._id), t.fullName || ""]));
    const rows = teachers.map((t) => ({
      teacherId: String(t._id),
      teacherName: t.fullName || "",
      total: 0,
      byDay: Object.fromEntries(DISPLAY_DAYS.map((d) => [d, 0])),
      classes: new Set(),
    }));
    const rowById = new Map(rows.map((r) => [r.teacherId, r]));

    timetables.forEach((tt) => {
      (tt.schedule || []).forEach((day) => {
        (day.periods || []).forEach((p) => {
          const ids = [p.teacherId, p.substituteTeacherId]
            .map((v) => v?._id?.toString() || v?.toString() || "")
            .filter(Boolean);
          ids.forEach((id) => {
            const row = rowById.get(id);
            if (!row) return;
            row.total += 1;
            row.byDay[day.day] = (row.byDay[day.day] || 0) + 1;
            row.classes.add(classById.get(String(tt.classId)) || "Class");
          });
        });
      });
    });
    const summary = rows.map((r) => ({
      ...r,
      classes: [...r.classes].sort().join(", "),
    }));

    const teacherReport = isValidId(teacherId)
      ? await buildTeacherTimeSheet(schoolId, teacherId, shiftId)
      : null;
    res.json({
      success: true,
      data: {
        summary,
        periodConfigs: teacherReport?.periodConfigs || (await periodConfigsForShift(schoolId, shiftId)),
        timeSheet: teacherReport?.timeSheet || null,
        totalPeriod: teacherReport?.totalPeriod || 0,
        teacher: teacherId ? teacherById.get(String(teacherId)) || null : null,
      },
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

export const getVacantTeachers = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    if (!schoolId) return badRequest(res, "schoolId is required");
    const { shiftId } = req.query;
    const [teachers, timetables, periodConfigs] = await Promise.all([
      Teacher.find({ schoolId }).select("fullName").sort({ fullName: 1 }).lean(),
      Timetable.find({ schoolId })
        .populate("schedule.periods.teacherId", "fullName")
        .populate("schedule.periods.substituteTeacherId", "fullName")
        .lean(),
      periodConfigsForShift(schoolId, shiftId),
    ]);

    // Match by clock time, not period id: older timetables may use different
    // period ids for the same bell slot.
    const busySlots = [];
    timetables.forEach((tt) => {
      const ttConfigs = tt.periodConfigs || [];
      (tt.schedule || []).forEach((day) => {
        (day.periods || []).forEach((p) => {
          const teacherIds = [p.teacherId, p.substituteTeacherId]
            .map((v) => v?._id?.toString() || v?.toString() || "")
            .filter(Boolean);
          if (!teacherIds.length) return;
          const cfg =
            ttConfigs.find((c) => String(c.id) === String(p.periodId)) ||
            periodConfigs.find((c) => String(c.id) === String(p.periodId));
          if (!cfg?.start || !cfg?.end) return;
          busySlots.push({
            day: day.day,
            start: cfg.start,
            end: cfg.end,
            teacherIds: new Set(teacherIds),
          });
        });
      });
    });

    const rows = teachers.map((t) => ({
      teacherId: String(t._id),
      teacherName: t.fullName || "",
    }));
    const matrix = {};
    DISPLAY_DAYS.forEach((day) => {
      matrix[day] = {};
      periodConfigs.forEach((p) => {
        matrix[day][String(p.id)] = rows.filter(
          (t) =>
            !busySlots.some(
              (slot) =>
                slot.day === day &&
                slot.teacherIds.has(t.teacherId) &&
                overlaps(p.start, p.end, slot.start, slot.end),
            ),
        );
      });
    });

    res.json({ success: true, data: { periodConfigs, teachers: rows, matrix } });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

/* ───────────────────── TODAY ALLOTMENT ──────────────────────── */

export const getDailyAllotment = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    if (!schoolId) return badRequest(res, "schoolId is required");
    const { date, shiftId } = req.query;
    if (!date) return badRequest(res, "date is required");
    const dateObj = new Date(`${date}T00:00:00`);
    if (Number.isNaN(dateObj.getTime())) return badRequest(res, "Invalid date");
    const day = WEEKDAYS[dateObj.getDay()];
    if (day === "Sunday")
      return res.json({ success: true, data: { day, date, periodConfigs: [], rows: [], teachers: [] } });

    const classId = idOrNull(req.query.classId);
    const detailId = idOrNull(req.query.detailId);
    const timetableFilter = { schoolId };
    if (classId) timetableFilter.classId = classId;
    if (detailId) timetableFilter.detailId = detailId;

    const [timetables, classes, periodConfigs, teacherAttendance, teachers] =
      await Promise.all([
        Timetable.find(timetableFilter)
          .populate("schedule.periods.subjectId", "name")
          .populate("schedule.periods.teacherId", "fullName")
          .populate("schedule.periods.substituteTeacherId", "fullName")
          .lean(),
        Class.find({ schoolId })
          .populate("details.sectionId", "name")
          .select("name details")
          .lean(),
        periodConfigsForShift(schoolId, shiftId),
        StaffAttendance.find({
          schoolId,
          personType: "teacher",
          date: { $gte: dateObj, $lt: new Date(dateObj.getTime() + 86400000) },
        })
          .select("staffId status")
          .lean(),
        Teacher.find({ schoolId }).select("fullName").sort({ fullName: 1 }).lean(),
      ]);

    const attendanceByTeacher = new Map(
      teacherAttendance.map((a) => [String(a.staffId), a.status]),
    );
    const classById = new Map(classes.map((c) => [String(c._id), c]));
    const rows = [];

    timetables.forEach((tt) => {
      const cls = classById.get(String(tt.classId));
      const detail = tt.detailId
        ? (cls?.details || []).find((d) => String(d._id) === String(tt.detailId))
        : (cls?.details || [])[0];
      const cfgById = new Map((tt.periodConfigs || []).map((p) => [String(p.id), p]));
      const dayData = (tt.schedule || []).find((s) => s.day === day);
      if (!dayData) return;
      (dayData.periods || []).forEach((p) => {
        const cfg =
          cfgById.get(String(p.periodId)) ||
          periodConfigs.find((c) => String(c.id) === String(p.periodId)) ||
          {};
        const mainId = p.teacherId?._id?.toString() || p.teacherId?.toString() || "";
        const subId =
          p.substituteTeacherId?._id?.toString() ||
          p.substituteTeacherId?.toString() ||
          "";
        rows.push({
          classId: String(tt.classId),
          detailId: tt.detailId ? String(tt.detailId) : null,
          className: cls?.name || "Class",
          sectionName: detail?.sectionId?.name || "",
          periodId: String(p.periodId),
          periodName: cfg.name || periodLabel(Number(cfg.order || 0) + 1),
          start: cfg.start || "",
          end: cfg.end || "",
          subjectId: p.subjectId?._id?.toString() || p.subjectId?.toString() || "",
          subjectName: p.subjectId?.name || p.customName || "—",
          teacherId: mainId,
          teacherName: p.teacherId?.fullName || "",
          teacherAttendance: attendanceByTeacher.get(mainId) || "",
          substituteTeacherId: subId,
          substituteName: p.substituteTeacherId?.fullName || "",
          status: p.status || "normal",
        });
      });
    });

    rows.sort(
      (a, b) =>
        a.className.localeCompare(b.className) ||
        Number(a.periodName.match(/\d+/)?.[0] || 0) -
          Number(b.periodName.match(/\d+/)?.[0] || 0),
    );

    res.json({
      success: true,
      data: {
        day,
        date,
        periodConfigs,
        rows,
        teachers: teachers.map((t) => ({
          teacherId: String(t._id),
          teacherName: t.fullName || "",
        })),
      },
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

export const saveDailyAllotment = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    if (!schoolId) return badRequest(res, "schoolId is required");
    const { date, assignments } = req.body;
    if (!date || !Array.isArray(assignments) || !assignments.length)
      return badRequest(res, "date and assignments are required");
    const dateObj = new Date(`${date}T00:00:00`);
    if (Number.isNaN(dateObj.getTime())) return badRequest(res, "Invalid date");
    const day = WEEKDAYS[dateObj.getDay()];

    const plans = [];
    for (const item of assignments) {
      const { classId, detailId, periodId, status, substituteTeacherId } = item;
      if (!isValidId(classId) || !periodId) continue;
      const tt = await Timetable.findOne({
        schoolId,
        classId,
        detailId: idOrNull(detailId),
      });
      if (!tt) continue;
      const dayData = (tt.schedule || []).find((s) => s.day === day);
      const period = dayData?.periods?.find((p) => String(p.periodId) === String(periodId));
      if (!period) continue;
      const mainTeacherId =
        period.teacherId?._id?.toString() || period.teacherId?.toString() || "";
      if (
        substituteTeacherId &&
        String(substituteTeacherId) === String(mainTeacherId)
      ) {
        return badRequest(res, "Substitute teacher must be different from the regular teacher");
      }
      const cfg = (tt.periodConfigs || []).find(
        (p) => String(p.id) === String(periodId),
      );
      plans.push({
        tt,
        period,
        status: status === "teacher-absent" ? "teacher-absent" : "normal",
        substituteTeacherId: idOrNull(substituteTeacherId),
        periodTimes: cfg ? { start: cfg.start, end: cfg.end } : null,
        excludeKey: `${String(classId)}|${detailId ? String(detailId) : ""}|${String(periodId)}`,
      });
    }
    if (!plans.length)
      return badRequest(res, "No matching periods found for this date");

    for (const plan of plans) {
      if (!plan.substituteTeacherId || !plan.periodTimes) continue;
      const conflicts = await findProxyConflicts({
        schoolId,
        day,
        proxyTeacherId: plan.substituteTeacherId,
        periodTimes: plan.periodTimes,
        excludeKey: plan.excludeKey,
      });
      if (conflicts.length) {
        return res.status(409).json({
          success: false,
          message: `Substitute teacher is already teaching on ${day} at ${conflicts[0].timeLabel} in ${conflicts[0].label}`,
        });
      }
    }

    const timetablesById = new Map();
    for (const plan of plans) {
      const key = String(plan.tt._id);
      const tt = timetablesById.get(key) || (await Timetable.findById(plan.tt._id));
      timetablesById.set(key, tt);
      const dayData = (tt.schedule || []).find((s) => s.day === day);
      const period = dayData?.periods?.find(
        (p) => String(p.periodId) === String(plan.period.periodId),
      );
      if (!period) continue;
      period.status = plan.status;
      period.substituteTeacherId = plan.substituteTeacherId || null;
    }
    for (const tt of timetablesById.values()) await tt.save();

    res.json({
      success: true,
      message: "Daily allotment saved",
      updated: timetablesById.size,
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};
