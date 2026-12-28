import mongoose from "mongoose";
import StaffAttendance from "../models/staffAttendance.js";
import Staff from "../models/staff.js";
import Teacher from "../models/teacher.js";
import School from "../models/school.js";
import { Driver } from "../models/transport.js";
import StaffAttendanceRequest from "../models/staffAttendanceRequest.js";
import { createNotificationHelper } from "./notificationController.js";

/** Staff in-campus fence: 100–150 m (default 150) */
const STAFF_CAMPUS_RADIUS_MIN = 100;
const STAFF_CAMPUS_RADIUS_MAX = 150;

const haversineMeters = (lat1, lon1, lat2, lon2) => {
  const toRad = (v) => (v * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
};

const resolveCampusRadiusM = (schoolRadius) => {
  const raw = Number(schoolRadius);
  if (!Number.isFinite(raw) || raw <= 0) return STAFF_CAMPUS_RADIUS_MAX;
  return Math.min(
    STAFF_CAMPUS_RADIUS_MAX,
    Math.max(STAFF_CAMPUS_RADIUS_MIN, raw),
  );
};

const resolveSelfPerson = (user) => {
  if (user?.role === "teacher_admin" && user?.teacher_id) {
    return { staffId: user.teacher_id, personType: "teacher" };
  }
  if (user?.role === "staff_admin" && user?.staff_id) {
    return { staffId: user.staff_id, personType: "staff" };
  }
  return null;
};

/**
 * Attendance covers everyone the staff-management screen knows about — Staff,
 * teachers and drivers live in separate collections, so everything here works
 * on a merged, normalised person list.
 */
const getPeople = async (schoolId, { activeOnly = false } = {}) => {
  const staffQuery = { schoolId };
  const teacherQuery = { schoolId };
  const driverQuery = { schoolId };
  if (activeOnly) {
    staffQuery.status = "Active";
    // Teachers store "Present" / "On Leave" / "Inactive" — treat everything
    // except "Inactive" as active, exactly like the staff-management list does.
    teacherQuery.status = { $ne: "Inactive" };
    driverQuery.status = "Active";
  }

  const [staffDocs, teacherDocs, driverDocs] = await Promise.all([
    Staff.find(staffQuery)
      .select("fullName email phone staffRole staffRoleCustom staffId status")
      .lean(),
    Teacher.find(teacherQuery)
      .select("fullName email phone designation status")
      .lean(),
    Driver.find(driverQuery)
      .select("name email phone status")
      .lean(),
  ]);

  return [
    ...staffDocs.map((s) => ({
      _id: s._id,
      fullName: s.fullName,
      email: s.email,
      phone: s.phone,
      staffId: s.staffId,
      status: s.status,
      personType: "staff",
      staffRole: s.staffRole,
      staffRoleCustom: s.staffRoleCustom,
    })),
    ...teacherDocs.map((t) => ({
      _id: t._id,
      fullName: t.fullName,
      email: t.email,
      phone: t.phone,
      status: t.status,
      personType: "teacher",
      // Teachers have no staffRole; surface their designation so the existing
      // role column still renders something meaningful.
      staffRole: "teacher",
      staffRoleCustom: t.designation || "Teacher",
    })),
    ...driverDocs.map((d) => ({
      _id: d._id,
      fullName: d.name,
      email: d.email || "",
      phone: d.phone || "",
      status: d.status,
      personType: "driver",
      staffRole: "driver",
      staffRoleCustom: "Driver",
    })),
  ].sort((a, b) => String(a.fullName).localeCompare(String(b.fullName)));
};

const getDateRange = (date) => {
  const start = new Date(date);
  start.setHours(0, 0, 0, 0);
  const end = new Date(date);
  end.setHours(23, 59, 59, 999);
  return { start, end };
};

const dayStart = (date) => {
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return null;
  d.setHours(0, 0, 0, 0);
  return d;
};

/**
 * Teacher attendance request workflow:
 * a teacher must submit a request for a date before school admin may mark or
 * update that teacher's attendance on that date.
 */
const findAttendanceRequest = async (schoolId, staffId, date, status = "pending") => {
  const start = dayStart(date);
  if (!start) return null;
  return StaffAttendanceRequest.findOne({
    schoolId,
    staffId,
    date: start,
    ...(status ? { requestStatus: status } : {}),
  });
};

const notifyTeacherAttendanceDecision = async ({
  schoolId, staffId, date, status, decision, note, reviewedBy,
}) => {
  try {
    await createNotificationHelper({
      title: decision === "approved" ? "Attendance Approved" : "Attendance Request Rejected",
      message: `Your attendance request for ${dayStart(date)?.toLocaleDateString("en-IN") || "the requested date"} was ${decision}${decision === "approved" ? ` (${status})` : ""}${note ? `. Note: ${note}` : ""}.`,
      notificationType: "attendance",
      createdBy: reviewedBy || null,
      schoolId,
      targets: [{ type: "teacher", teacherId: staffId, schoolId }],
      systemKey: `staff-attendance-request:${staffId}:${dayStart(date)?.toISOString().slice(0, 10)}:${decision}`,
      link: "/teacher/attendance/my",
    });
  } catch (err) {
    console.warn("Teacher attendance notification skipped:", err?.message || err);
  }
};

const getRandomBiometricStatus = () => {
  const rand = Math.random();
  if (rand < 0.78) return "Present";
  if (rand < 0.9) return "Absent";
  if (rand < 0.96) return "Leave";
  return "Half Day";
};

export const getStaffAttendanceMeta = async (req, res, next) => {
  try {
    const schoolId = req.user.school_id;
    const today = new Date();
    const { start, end } = getDateRange(today);

    const staffList = await getPeople(schoolId);

    const todayRecords = await StaffAttendance.find({
      schoolId,
      date: { $gte: start, $lte: end },
    }).lean();

    const attendanceByStaff = todayRecords.reduce((acc, record) => {
      acc[record.staffId.toString()] = record;
      return acc;
    }, {});

    const todayRequests = await StaffAttendanceRequest.find({
      schoolId,
      date: { $gte: start, $lte: end },
    }).lean();
    const requestByStaff = todayRequests.reduce((acc, request) => {
      acc[request.staffId.toString()] = request;
      return acc;
    }, {});

    const staffWithToday = staffList.map((person) => {
      const todayRecord = attendanceByStaff[person._id.toString()];
      const todayRequest = requestByStaff[person._id.toString()];
      return {
        ...person,
        todayStatus: todayRecord?.status || "Not marked",
        todayNote: todayRecord?.note || "",
        todayAttendanceId: todayRecord?._id || null,
        todayRequestStatus: todayRequest?.requestStatus || null,
        todayRequestId: todayRequest?._id || null,
        todayRequestedStatus: todayRequest?.status || null,
      };
    });

    const school = await School.findById(schoolId)
      .select("school_name latitude longitude geofenceRadiusM address")
      .lean();
    const campusRadiusM = resolveCampusRadiusM(school?.geofenceRadiusM);

    return res.json({
      success: true,
      data: {
        staffList: staffWithToday,
        pendingRequests: todayRequests,
        todayDate: start,
        todayStatus: todayRecords.length ? true : false,
        campus: {
          name: school?.school_name || "",
          address: school?.address || "",
          latitude: school?.latitude ?? null,
          longitude: school?.longitude ?? null,
          geofenceRadiusM: campusRadiusM,
          configured:
            school?.latitude != null &&
            school?.longitude != null &&
            Number.isFinite(Number(school.latitude)) &&
            Number.isFinite(Number(school.longitude)),
        },
      },
    });
  } catch (error) {
    next(error);
  }
};

export const getStaffAttendanceDay = async (req, res, next) => {
  try {
    if (!["school_admin", "staff_admin"].includes(req.user?.role)) {
      return res.status(403).json({
        success: false,
        message: "Only school admin can view staff attendance",
      });
    }
    const start = dayStart(req.query.date || new Date());
    if (!start) {
      return res.status(400).json({ success: false, message: "Invalid date" });
    }
    const end = new Date(start);
    end.setHours(23, 59, 59, 999);
    const records = await StaffAttendance.find({
      schoolId: req.user.school_id,
      date: { $gte: start, $lte: end },
    }).lean();
    return res.json({ success: true, data: records });
  } catch (error) {
    next(error);
  }
};

export const getStaffAttendanceRecords = async (req, res, next) => {
  try {
    const schoolId = req.user.school_id;
    const { staffId: requestedStaffId, month, year } = req.query;
    const self = resolveSelfPerson(req.user);
    // Teachers may only inspect their own attendance records.
    const staffId =
      req.user?.role === "teacher_admin" ? self?.staffId : requestedStaffId;

    if (!staffId || !month || !year) {
      return res.status(400).json({
        success: false,
        message: "staffId, month, and year are required",
      });
    }

    if (!mongoose.Types.ObjectId.isValid(staffId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid staffId",
      });
    }

    const records = await StaffAttendance.find({
      schoolId,
      staffId,
      month: Number(month),
      year: Number(year),
    }).sort({ date: 1 });

    return res.json({ success: true, data: records });
  } catch (error) {
    next(error);
  }
};

export const biometricSyncStaffAttendance = async (req, res, next) => {
  try {
    const schoolId = req.user.school_id;
    const today = new Date();
    const { start, end } = getDateRange(today);

    const staffList = await getPeople(schoolId, { activeOnly: true });

    const existingRecords = await StaffAttendance.find({
      schoolId,
      date: { $gte: start, $lte: end },
    }).lean();

    const existingStaffIds = new Set(
      existingRecords.map((record) => record.staffId.toString()),
    );

    const recordsToCreate = staffList
      // Teacher attendance requires a teacher-submitted request + admin review.
      .filter((person) => person.personType !== "teacher")
      .filter((person) => !existingStaffIds.has(person._id.toString()))
      .map((person) => ({
        schoolId,
        staffId: person._id,
        personType: person.personType,
        date: start,
        month: start.getMonth() + 1,
        year: start.getFullYear(),
        status: getRandomBiometricStatus(),
        note: "Synced from biometric device",
        markedBy: req.user._id,
      }));

    const inserted = recordsToCreate.length
      ? await StaffAttendance.insertMany(recordsToCreate)
      : [];

    return res.json({
      success: true,
      data: {
        createdCount: inserted.length,
        alreadyRecorded: existingRecords.length,
      },
    });
  } catch (error) {
    next(error);
  }
};

export const saveStaffAttendance = async (req, res, next) => {
  try {
    const schoolId = req.user.school_id;
    if (!["school_admin", "staff_admin"].includes(req.user?.role)) {
      return res.status(403).json({
        success: false,
        message: "Only school admin can mark staff/teacher attendance",
      });
    }
    const { staffId, date, status, note, personType } = req.body;

    if (!staffId || !date || !status) {
      return res.status(400).json({
        success: false,
        message: "staffId, date, and status are required",
      });
    }

    if (!mongoose.Types.ObjectId.isValid(staffId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid staffId",
      });
    }

    const attendanceDate = new Date(date);
    const month = attendanceDate.getMonth() + 1;
    const year = attendanceDate.getFullYear();

    const attTypes = { teacher: Teacher, driver: Driver };
    const type = Object.prototype.hasOwnProperty.call(attTypes, personType)
      ? personType
      : "staff";
    const typeLabel = type === "teacher" ? "Teacher" : type === "driver" ? "Driver" : "Staff";

    // Confirm the person really is who they claim to be, so a bad id can never
    // silently create an orphan attendance row.
    const Person = attTypes[type] || Staff;
    const person = await Person.findOne({ _id: staffId, schoolId })
      .select("_id")
      .lean();

    if (!person) {
      return res.status(404).json({
        success: false,
        message: `${typeLabel} not found in this school`,
      });
    }

    let approvedRequest = null;
    if (type === "teacher") {
      approvedRequest = await findAttendanceRequest(
        schoolId, staffId, attendanceDate, "pending",
      );
      if (!approvedRequest) {
        return res.status(403).json({
          success: false,
          message:
            "Teacher must submit an attendance request before admin can mark their attendance for this date.",
        });
      }
    }

    const existing = await StaffAttendance.findOne({
      schoolId,
      staffId,
      date: attendanceDate,
    });

    if (existing) {
      return res.status(400).json({
        success: false,
        message: `Attendance already recorded for this ${type} on this date`,
      });
    }

    const record = await StaffAttendance.create({
      schoolId,
      staffId,
      personType: type,
      date: attendanceDate,
      month,
      year,
      status,
      note: note || approvedRequest?.note || "",
      markedBy: req.user._id,
    });

    if (approvedRequest) {
      approvedRequest.requestStatus = "approved";
      approvedRequest.reviewedBy = req.user._id;
      approvedRequest.reviewedAt = new Date();
      approvedRequest.reviewNote = note || "";
      await approvedRequest.save();
      await notifyTeacherAttendanceDecision({
        schoolId, staffId, date: attendanceDate, status,
        decision: "approved", note: "", reviewedBy: req.user._id,
      });
    }

    return res.status(201).json({ success: true, data: record });
  } catch (error) {
    next(error);
  }
};

export const updateStaffAttendance = async (req, res, next) => {
  try {
    const schoolId = req.user.school_id;
    if (!["school_admin", "staff_admin"].includes(req.user?.role)) {
      return res.status(403).json({
        success: false,
        message: "Only school admin can update staff/teacher attendance",
      });
    }
    const { attendanceId, status, note } = req.body;

    if (!attendanceId || !status) {
      return res.status(400).json({
        success: false,
        message: "attendanceId and status are required",
      });
    }

    if (!mongoose.Types.ObjectId.isValid(attendanceId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid attendanceId",
      });
    }

    const record = await StaffAttendance.findOne({
      _id: attendanceId,
      schoolId,
    });

    if (!record) {
      return res.status(404).json({
        success: false,
        message: "Attendance record not found",
      });
    }

    let approvedRequest = null;
    if (record.personType === "teacher") {
      approvedRequest = await findAttendanceRequest(
        schoolId, record.staffId, record.date, "pending",
      );
      if (!approvedRequest) {
        return res.status(403).json({
          success: false,
          message:
            "Teacher must submit an attendance request before admin can update their attendance for this date.",
        });
      }
    }

    record.status = status;
    record.note = note || record.note;
    await record.save();

    if (approvedRequest) {
      approvedRequest.requestStatus = "approved";
      approvedRequest.reviewedBy = req.user._id;
      approvedRequest.reviewedAt = new Date();
      approvedRequest.reviewNote = note || "";
      await approvedRequest.save();
      await notifyTeacherAttendanceDecision({
        schoolId, staffId: record.staffId, date: record.date, status,
        decision: "approved", note: "", reviewedBy: req.user._id,
      });
    }

    return res.json({ success: true, data: record });
  } catch (error) {
    next(error);
  }
};

export const getStaffAttendanceSummary = async (req, res, next) => {
  try {
    const schoolId = req.user.school_id;
    const { staffId, month, year } = req.query;

    if (!staffId || !month || !year) {
      return res.status(400).json({
        success: false,
        message: "staffId, month, and year are required",
      });
    }

    if (!mongoose.Types.ObjectId.isValid(staffId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid staffId",
      });
    }

    const summary = await StaffAttendance.aggregate([
      {
        $match: {
          schoolId: new mongoose.Types.ObjectId(schoolId),
          staffId: new mongoose.Types.ObjectId(staffId),
          month: Number(month),
          year: Number(year),
        },
      },
      {
        $group: {
          _id: "$status",
          count: { $sum: 1 },
        },
      },
    ]);

    const result = {
      Present: 0,
      Absent: 0,
      Leave: 0,
      "Half Day": 0,
    };

    summary.forEach((item) => {
      result[item._id] = item.count;
    });

    return res.json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
};

/* ── Self punch (app): InCampus / OutCampus ─────────────────────────────── */

export const getMyStaffAttendanceToday = async (req, res, next) => {
  try {
    const schoolId = req.user?.school_id;
    const self = resolveSelfPerson(req.user);
    if (!schoolId || !self) {
      return res.status(403).json({
        success: false,
        message: "Only staff or teachers can mark their own attendance.",
      });
    }

    const today = new Date();
    const { start, end } = getDateRange(today);
    const record = await StaffAttendance.findOne({
      schoolId,
      staffId: self.staffId,
      date: { $gte: start, $lte: end },
    }).lean();

    const school = await School.findById(schoolId)
      .select("school_name latitude longitude geofenceRadiusM address")
      .lean();
    const campusRadiusM = resolveCampusRadiusM(school?.geofenceRadiusM);

    return res.json({
      success: true,
      data: {
        person: self,
        record: record || null,
        campus: {
          name: school?.school_name || "",
          address: school?.address || "",
          latitude: school?.latitude ?? null,
          longitude: school?.longitude ?? null,
          geofenceRadiusM: campusRadiusM,
          configured:
            school?.latitude != null &&
            school?.longitude != null &&
            Number.isFinite(Number(school.latitude)) &&
            Number.isFinite(Number(school.longitude)),
        },
      },
    });
  } catch (error) {
    next(error);
  }
};

export const selfPunchStaffAttendance = async (req, res, next) => {
  try {
    const schoolId = req.user?.school_id;
    const self = resolveSelfPerson(req.user);
    if (!schoolId || !self) {
      return res.status(403).json({
        success: false,
        message: "Only staff or teachers can mark their own attendance.",
      });
    }

    const locationMode = String(req.body?.locationMode || "").trim();
    const latitude = Number(req.body?.latitude);
    const longitude = Number(req.body?.longitude);
    const accuracyM =
      req.body?.accuracyM !== undefined && req.body?.accuracyM !== ""
        ? Number(req.body.accuracyM)
        : null;
    const note = String(req.body?.note || "").trim();
    const status = String(req.body?.status || "Present").trim() || "Present";

    if (!["InCampus", "OutCampus"].includes(locationMode)) {
      return res.status(400).json({
        success: false,
        message: "Select In campus or Out campus.",
      });
    }

    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
      return res.status(400).json({
        success: false,
        message: "Location permission is required to mark attendance.",
      });
    }

    if (!["Present", "Absent", "Leave", "Half Day"].includes(status)) {
      return res.status(400).json({
        success: false,
        message: "Invalid attendance status.",
      });
    }

    const Person = self.personType === "teacher" ? Teacher : Staff;
    const person = await Person.findOne({
      _id: self.staffId,
      schoolId,
    })
      .select("_id")
      .lean();
    if (!person) {
      return res.status(404).json({
        success: false,
        message: "Your staff profile was not found for this school.",
      });
    }

    const school = await School.findById(schoolId)
      .select("latitude longitude geofenceRadiusM school_name")
      .lean();
    if (!school) {
      return res.status(404).json({
        success: false,
        message: "School not found.",
      });
    }

    const campusRadiusM = resolveCampusRadiusM(school.geofenceRadiusM);
    let distanceFromSchoolM = null;

    if (locationMode === "InCampus") {
      if (
        school.latitude == null ||
        school.longitude == null ||
        !Number.isFinite(Number(school.latitude)) ||
        !Number.isFinite(Number(school.longitude))
      ) {
        return res.status(400).json({
          success: false,
          message:
            "School campus location is not configured. Ask admin to set campus GPS first.",
        });
      }

      distanceFromSchoolM = Math.round(
        haversineMeters(
          Number(school.latitude),
          Number(school.longitude),
          latitude,
          longitude,
        ),
      );

      if (distanceFromSchoolM > campusRadiusM) {
        return res.status(400).json({
          success: false,
          message: `You are outside the campus radius (${distanceFromSchoolM} m away; allowed ${campusRadiusM} m). Use Out campus or move closer to school.`,
          data: {
            distanceFromSchoolM,
            allowedRadiusM: campusRadiusM,
          },
        });
      }
    } else {
      // Out campus — still compute distance if campus coords exist (for audit)
      if (
        school.latitude != null &&
        school.longitude != null &&
        Number.isFinite(Number(school.latitude)) &&
        Number.isFinite(Number(school.longitude))
      ) {
        distanceFromSchoolM = Math.round(
          haversineMeters(
            Number(school.latitude),
            Number(school.longitude),
            latitude,
            longitude,
          ),
        );
      }
    }

    const today = new Date();
    const { start } = getDateRange(today);
    const month = start.getMonth() + 1;
    const year = start.getFullYear();

    const existing = await StaffAttendance.findOne({
      schoolId,
      staffId: self.staffId,
      date: start,
    });
    if (existing) {
      return res.status(400).json({
        success: false,
        message: "Attendance already marked for today.",
        data: existing,
      });
    }

    // Teachers must submit an attendance request; school admin approves it.
    if (self.personType === "teacher") {
      let request = await findAttendanceRequest(schoolId, self.staffId, start, null);
      if (request && request.requestStatus !== "rejected") {
        return res.status(400).json({
          success: false,
          message: "Attendance request already submitted for today.",
          data: request,
        });
      }
      const payload = {
        schoolId,
        staffId: self.staffId,
        personType: "teacher",
        date: start,
        status,
        note,
        requestStatus: "pending",
        locationMode,
        latitude,
        longitude,
        accuracyM: Number.isFinite(accuracyM) ? accuracyM : null,
        distanceFromSchoolM,
        reviewedBy: null,
        reviewedAt: null,
        reviewNote: "",
      };
      if (request) {
        Object.assign(request, payload);
        await request.save();
      } else {
        request = await StaffAttendanceRequest.create(payload);
      }
      await createNotificationHelper({
        title: "Teacher Attendance Request",
        message: `A new attendance request (${status}) is awaiting your approval.`,
        notificationType: "attendance",
        createdBy: req.user._id,
        schoolId,
        targets: [{ type: "role", roles: ["school_admin"], schoolId }],
        systemKey: `staff-attendance-request:${request._id}:submitted`,
        link: "/school/staff-attendance",
      });
      return res.status(201).json({
        success: true,
        message: "Attendance request submitted for admin approval.",
        data: request,
      });
    }

    const record = await StaffAttendance.create({
      schoolId,
      staffId: self.staffId,
      personType: self.personType,
      date: start,
      month,
      year,
      status,
      note,
      markedBy: req.user._id,
      locationMode,
      latitude,
      longitude,
      accuracyM: Number.isFinite(accuracyM) ? accuracyM : null,
      distanceFromSchoolM,
      markedAt: new Date(),
    });

    return res.status(201).json({
      success: true,
      message:
        locationMode === "InCampus"
          ? "In-campus attendance marked successfully."
          : "Out-campus attendance marked with location.",
      data: record,
    });
  } catch (error) {
    next(error);
  }
};

/* ── Teacher attendance request workflow ───────────────────────────────── */

export const getMyAttendanceRequests = async (req, res, next) => {
  try {
    const schoolId = req.user?.school_id;
    const self = resolveSelfPerson(req.user);
    if (!schoolId || !self) {
      return res.status(403).json({
        success: false,
        message: "Only staff or teachers can view their attendance requests.",
      });
    }
    const requests = await StaffAttendanceRequest.find({ schoolId, staffId: self.staffId })
      .sort({ date: -1, createdAt: -1 })
      .lean();
    return res.json({ success: true, data: requests });
  } catch (error) {
    next(error);
  }
};

export const submitAttendanceRequest = async (req, res, next) => {
  try {
    const schoolId = req.user?.school_id;
    const self = resolveSelfPerson(req.user);
    if (!schoolId || !self) {
      return res.status(403).json({
        success: false,
        message: "Only staff or teachers can submit an attendance request.",
      });
    }
    const { date, status = "Present", note = "" } = req.body || {};
    const start = dayStart(date || new Date());
    if (!start) {
      return res.status(400).json({ success: false, message: "Valid date is required." });
    }
    if (!["Present", "Absent", "Leave", "Half Day"].includes(status)) {
      return res.status(400).json({ success: false, message: "Invalid attendance status." });
    }
    const existingRecord = await StaffAttendance.findOne({
      schoolId, staffId: self.staffId, date: start,
    });
    if (existingRecord) {
      return res.status(400).json({
        success: false,
        message: "Attendance is already recorded for this date.",
      });
    }
    let request = await findAttendanceRequest(schoolId, self.staffId, start, null);
    if (request && request.requestStatus !== "rejected") {
      return res.status(400).json({
        success: false,
        message: "An attendance request already exists for this date.",
        data: request,
      });
    }
    const payload = {
      schoolId,
      staffId: self.staffId,
      personType: self.personType,
      date: start,
      status,
      note: String(note).trim(),
      requestStatus: "pending",
      reviewedBy: null,
      reviewedAt: null,
      reviewNote: "",
    };
    if (request) {
      Object.assign(request, payload);
      await request.save();
    } else {
      request = await StaffAttendanceRequest.create(payload);
    }
    await createNotificationHelper({
      title: "Teacher Attendance Request",
      message: `A new attendance request (${status}) is awaiting your approval.`,
      notificationType: "attendance",
      createdBy: req.user._id,
      schoolId,
      targets: [{ type: "role", roles: ["school_admin"], schoolId }],
      systemKey: `staff-attendance-request:${request._id}:submitted`,
      link: "/school/staff-attendance",
    });
    return res.status(201).json({
      success: true,
      message: "Attendance request submitted for admin approval.",
      data: request,
    });
  } catch (error) {
    next(error);
  }
};

export const listAttendanceRequests = async (req, res, next) => {
  try {
    const schoolId = req.user?.school_id;
    if (!["school_admin", "staff_admin"].includes(req.user?.role)) {
      return res.status(403).json({
        success: false,
        message: "Only school admin can review attendance requests.",
      });
    }
    const { status } = req.query;
    const requests = await StaffAttendanceRequest.find({
      schoolId,
      ...(status && status !== "all" ? { requestStatus: status } : {}),
    })
      .sort({ date: -1, createdAt: -1 })
      .lean();
    const teacherIds = [...new Set(requests.map((r) => String(r.staffId)))];
    const teachers = await Teacher.find({ _id: { $in: teacherIds }, schoolId })
      .select("fullName firstName lastName email teacherId")
      .lean();
    const teacherMap = new Map(teachers.map((t) => [String(t._id), t]));
    const data = requests.map((r) => {
      const t = teacherMap.get(String(r.staffId));
      return {
        ...r,
        personName: t
          ? t.fullName ||
            `${t.firstName || ""} ${t.lastName || ""}`.trim() ||
            t.email ||
            "Teacher"
          : "Teacher",
        personCode: t?.teacherId || "",
      };
    });
    return res.json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

export const actionAttendanceRequest = async (req, res, next) => {
  try {
    const schoolId = req.user?.school_id;
    if (!["school_admin", "staff_admin"].includes(req.user?.role)) {
      return res.status(403).json({
        success: false,
        message: "Only school admin can review attendance requests.",
      });
    }
    const { id } = req.params;
    const { action, status, note = "" } = req.body || {};
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: "Invalid request id." });
    }
    if (!["approve", "reject"].includes(action)) {
      return res.status(400).json({ success: false, message: "action must be approve or reject." });
    }
    const request = await StaffAttendanceRequest.findOne({ _id: id, schoolId });
    if (!request) {
      return res.status(404).json({ success: false, message: "Attendance request not found." });
    }
    if (request.requestStatus !== "pending") {
      return res.status(400).json({ success: false, message: "Request was already reviewed." });
    }
    if (action === "approve") {
      const finalStatus = status || request.status;
      if (!["Present", "Absent", "Leave", "Half Day"].includes(finalStatus)) {
        return res.status(400).json({ success: false, message: "Invalid attendance status." });
      }
      const { start, end } = getDateRange(request.date);
      const existing = await StaffAttendance.findOne({
        schoolId, staffId: request.staffId, date: { $gte: start, $lte: end },
      });
      if (existing) {
        existing.status = finalStatus;
        existing.note = note || existing.note;
        await existing.save();
      } else {
        const d = new Date(request.date);
        await StaffAttendance.create({
          schoolId,
          staffId: request.staffId,
          personType: "teacher",
          date: start,
          month: d.getMonth() + 1,
          year: d.getFullYear(),
          status: finalStatus,
          note: note || request.note || "",
          markedBy: req.user._id,
          locationMode: request.locationMode || null,
          latitude: request.latitude ?? null,
          longitude: request.longitude ?? null,
          accuracyM: request.accuracyM ?? null,
          distanceFromSchoolM: request.distanceFromSchoolM ?? null,
          markedAt: new Date(),
        });
      }
      request.status = finalStatus;
      request.requestStatus = "approved";
    } else {
      request.requestStatus = "rejected";
    }
    request.reviewedBy = req.user._id;
    request.reviewedAt = new Date();
    request.reviewNote = String(note).trim();
    await request.save();
    await notifyTeacherAttendanceDecision({
      schoolId,
      staffId: request.staffId,
      date: request.date,
      status: request.status,
      decision: request.requestStatus,
      note: request.reviewNote,
      reviewedBy: req.user._id,
    });
    return res.json({ success: true, data: request });
  } catch (error) {
    next(error);
  }
};
