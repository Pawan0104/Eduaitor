import mongoose from "mongoose";
import Class from "../models/class.js";
import Teacher from "../models/teacher.js";
import Student from "../models/student.js";
import Stream from "../models/stream.js";
import Subject from "../models/subject.js";
import Section from "../models/section.js";
import { createNotificationHelper } from "./notificationController.js";
import {
  autoCreateClassGroups,
  syncClassGroupsMembers,
  removeTeacherFromClassGroups,
} from "../utils/groupSync.js";

/** Link/unlink streams for a class. Empty streamIds clears explicit links only. */
const syncClassStreams = async (schoolId, classId, streamIds = []) => {
  if (!schoolId || !classId) return;
  const classOid = new mongoose.Types.ObjectId(classId);
  const selected = [
    ...new Set(
      (Array.isArray(streamIds) ? streamIds : [])
        .map((id) => String(id || "").trim())
        .filter((id) => mongoose.Types.ObjectId.isValid(id)),
    ),
  ].map((id) => new mongoose.Types.ObjectId(id));

  await Stream.updateMany(
    {
      schoolId,
      classIds: classOid,
      ...(selected.length ? { _id: { $nin: selected } } : {}),
    },
    { $pull: { classIds: classOid } },
  );

  if (selected.length) {
    await Stream.updateMany(
      { schoolId, _id: { $in: selected } },
      { $addToSet: { classIds: classOid } },
    );
  }
};

const streamIdsForClass = async (schoolId, classId) => {
  if (!schoolId || !classId) return [];
  const rows = await Stream.find({
    schoolId,
    classIds: classId,
  })
    .select("_id")
    .lean();
  return rows.map((row) => String(row._id));
};

/** Add the derived streamIds list to class list responses. */
const attachStreamIdsToClasses = async (classes = [], schoolId) => {
  const classIds = classes.map((cls) => cls?._id).filter(Boolean);
  if (!classIds.length) return classes;

  const rows = await Stream.find({
    schoolId,
    classIds: { $in: classIds },
  })
    .select("_id classIds")
    .lean();

  const byClass = new Map(classIds.map((id) => [String(id), []]));
  rows.forEach((row) => {
    (row.classIds || []).forEach((classId) => {
      const key = String(classId);
      if (byClass.has(key)) byClass.get(key).push(String(row._id));
    });
  });

  classes.forEach((cls) => {
    cls.streamIds = byClass.get(String(cls?._id)) || [];
  });
  return classes;
};

/** Convert form values to ObjectId or null (never pass "" to mongoose). */
const toIdOrNull = (value) => {
  if (value == null || value === "") return null;
  if (typeof value === "object") {
    const id = value._id ?? value.id;
    return toIdOrNull(id);
  }
  const str = String(value).trim();
  if (!str || str === "null" || str === "undefined") return null;
  if (!mongoose.Types.ObjectId.isValid(str)) return null;
  return str;
};

const sanitizeDetails = (details = []) =>
  (Array.isArray(details) ? details : []).map((d) => {
    const subjectTeachers = (d.subjectTeachers || [])
      .map((st) => ({
        subjectId: toIdOrNull(st?.subjectId),
        teacherId: toIdOrNull(st?.teacherId),
      }))
      .filter((st) => st.subjectId); // drop incomplete rows

    const cleaned = {
      sectionId: toIdOrNull(d.sectionId),
      roomNumber: String(d.roomNumber || "").trim(),
      teacherId: toIdOrNull(d.teacherId),
      capacity: Number(d.capacity) > 0 ? Number(d.capacity) : 40,
      // Never trust client studentCount — live counts are attached on read
      subjectTeachers,
    };

    const detailId = toIdOrNull(d._id);
    if (detailId) cleaned._id = detailId;
    return cleaned;
  });

/** Sanitize optional groups so malformed/legacy client payloads cannot corrupt the class. */
const sanitizeOptionalGroups = (groups = []) =>
  (Array.isArray(groups) ? groups : [])
    .map((group) => {
      const scope = group?.scope === "Stream" ? "Stream" : "Common";
      const streamRef = group?.streamId ?? group?.stream?._id ?? group?.stream;
      const min = Math.max(1, Number(group?.min) || 1);
      const max = Math.max(min, Number(group?.max) || min);
      const subjectIds = [
        ...new Set(
          (Array.isArray(group?.subjectIds) ? group.subjectIds : [])
            .map(toIdOrNull)
            .filter(Boolean),
        ),
      ];

      const cleaned = {
        name: String(group?.name || "").trim(),
        scope,
        streamId: scope === "Stream" ? toIdOrNull(streamRef) : null,
        streamName: String(group?.streamName || "").trim(),
        subjectIds,
        min,
        max,
      };

      const groupId = toIdOrNull(group?._id);
      if (groupId) cleaned._id = groupId;
      return cleaned;
    })
    .filter((group) => group.name && group.subjectIds.length);

const escapeRegex = (value) =>
  String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Find the first room already in use by ANOTHER class in the same school
 * (case-insensitive, trimmed). Returns { room, className } or null.
 */
const findRoomConflict = async (schoolId, rooms, excludeClassId = null) => {
  const trimmed = [
    ...new Set(
      (rooms || [])
        .map((r) => String(r || "").trim())
        .filter(Boolean),
    ),
  ];
  if (trimmed.length === 0) return null;

  const filter = {
    schoolId,
    $or: trimmed.map((room) => ({
      "details.roomNumber": {
        $regex: `^${escapeRegex(room)}$`,
        $options: "i",
      },
    })),
  };
  if (excludeClassId) filter._id = { $ne: excludeClassId };

  const conflicted = await Class.findOne(filter).select("name details");
  if (!conflicted) return null;

  for (const room of trimmed) {
    const hit = (conflicted.details || []).find(
      (d) =>
        String(d.roomNumber || "").trim().toLowerCase() === room.toLowerCase(),
    );
    if (hit) return { room: hit.roomNumber, className: conflicted.name };
  }
  return null;
};

/** Validate that every detail has a room and no room repeats in the form. */
const validateRooms = (details) => {
  const rooms = (details || []).map((d) => String(d.roomNumber || "").trim());
  const nonEmpty = rooms.filter(Boolean);
  const seen = new Map();
  for (const room of nonEmpty) {
    const key = room.toLowerCase();
    if (seen.has(key)) {
      return { error: `Room "${seen.get(key)}" cannot be used more than once` };
    }
    seen.set(key, room);
  }
  return { error: null };
};

/**
 * Fill details[].studentCount from live Student rows (classId + sectionId).
 * Stored studentCount on Class is often stale/0 after admissions.
 */
const attachLiveStudentCounts = async (classes, schoolId) => {
  if (!Array.isArray(classes) || classes.length === 0) return classes;
  if (!schoolId) return classes;

  const schoolObjId = new mongoose.Types.ObjectId(String(schoolId));
  const classObjIds = classes
    .map((c) => c?._id)
    .filter(Boolean)
    .map((id) => new mongoose.Types.ObjectId(String(id)));

  if (!classObjIds.length) return classes;

  const rows = await Student.aggregate([
    {
      $match: {
        schoolId: schoolObjId,
        classId: { $in: classObjIds },
      },
    },
    {
      $group: {
        _id: {
          classId: "$classId",
          sectionId: { $ifNull: ["$sectionId", null] },
        },
        count: { $sum: 1 },
      },
    },
  ]);

  // classId -> list of { sectionId|null, count }
  const byClass = new Map();
  for (const row of rows) {
    const classKey = String(row._id.classId);
    const list = byClass.get(classKey) || [];
    list.push({
      sectionId: row._id.sectionId ? String(row._id.sectionId) : null,
      count: row.count,
    });
    byClass.set(classKey, list);
  }

  for (const cls of classes) {
    const classKey = String(cls._id);
    const buckets = byClass.get(classKey) || [];
    const details = cls.details || [];

    for (const detail of details) {
      detail.studentCount = 0;
    }

    // Students whose section is missing or not linked to this class must not
    // be attributed to the first section (that made section A look occupied
    // while its roster was empty).
    let unassignedCount = 0;
    for (const bucket of buckets) {
      if (!bucket.sectionId) {
        const target = details.find((d) => !(d.sectionId?._id || d.sectionId));
        if (target) target.studentCount = (target.studentCount || 0) + bucket.count;
        else unassignedCount += bucket.count;
        continue;
      }
      const target = details.find((d) => {
        const ref = d.sectionId?._id || d.sectionId || null;
        return ref && String(ref) === bucket.sectionId;
      });
      if (target) target.studentCount = (target.studentCount || 0) + bucket.count;
      else unassignedCount += bucket.count;
    }

    cls.unassignedStudentCount = unassignedCount;
  }

  return classes;
};

/**
 * Classes a teacher may access: assignedClasses ∪ class-teacher ∪ subject-teacher.
 */
export const resolveTeacherAccessibleClassIds = async (schoolId, teacherId) => {
  if (!schoolId || !teacherId) return [];

  const teacherObjId = new mongoose.Types.ObjectId(teacherId);
  const schoolObjId = new mongoose.Types.ObjectId(schoolId);

  const teacher = await Teacher.findById(teacherObjId).select("assignedClasses");
  if (!teacher) return [];

  const classesFromDetails = await Class.find({
    schoolId: schoolObjId,
    $or: [
      { "details.teacherId": teacherObjId },
      { "details.subjectTeachers.teacherId": teacherObjId },
    ],
  }).select("_id");

  return [
    ...new Set([
      ...(teacher.assignedClasses || []).map((id) => id.toString()),
      ...classesFromDetails.map((c) => c._id.toString()),
    ]),
  ];
};

const teacherScopedClassFilter = async (req) => {
  const schoolId = req.user?.school_id;
  const filter = { schoolId };

  if (req.user?.role === "teacher_admin" && req.user?.teacher_id) {
    const ids = await resolveTeacherAccessibleClassIds(
      schoolId,
      req.user.teacher_id,
    );
    filter._id = { $in: ids };
  }

  return filter;
};

/* ── CREATE CLASS ── */
export const createClass = async (req, res) => {
  try {
    const schoolId = req.user?.school_id;
    let { name, details, status, streamIds, optionalGroups } = req.body;

    if (!schoolId)
      return res.status(400).json({
        success: false,
        message: "schoolId is required",
      });

    if (!name)
      return res.status(400).json({
        success: false,
        message: "Class name is required",
      });

    if (!details || details.length === 0)
      return res.status(400).json({
        success: false,
        message: "At least one detail entry is required",
      });

    name = name.trim();

    const exists = await Class.findOne({
      schoolId,
      name: { $regex: `^${escapeRegex(name)}$`, $options: "i" },
    });

    if (exists)
      return res.status(400).json({
        success: false,
        message: `"${name}" already exists`,
      });

    const roomCheck = validateRooms(details);
    if (roomCheck.error) {
      return res.status(400).json({
        success: false,
        message: roomCheck.error,
      });
    }

    const roomConflict = await findRoomConflict(
      schoolId,
      details.map((d) => d.roomNumber),
    );
    if (roomConflict) {
      return res.status(400).json({
        success: false,
        message: `Room "${roomConflict.room}" is already assigned to Class "${roomConflict.className}"`,
      });
    }

    const sanitized = sanitizeDetails(details);

    const newClass = await Class.create({
      name,
      schoolId,
      details: sanitized,
      optionalGroups: sanitizeOptionalGroups(optionalGroups),
      status: status === "Inactive" ? "Inactive" : "Active",
    });

    // ✅ SYNC TEACHERS (MULTI CLASS SUPPORT)
    const teacherIds = [
      ...new Map(
        sanitized
          .flatMap((d) => [
            d.teacherId,
            ...(d.subjectTeachers || []).map((st) => st.teacherId),
          ])
          .filter(Boolean)
          .map((id) => {
            const oid = new mongoose.Types.ObjectId(id);
            return [oid.toString(), oid];
          }),
      ).values(),
    ];

    if (teacherIds.length > 0) {
      await Teacher.updateMany(
        { _id: { $in: teacherIds } },
        { $addToSet: { assignedClasses: newClass._id } },
      );
    }

    // ✅ AUTO-CREATE THE CLASS / SECTION / SUBJECT GROUPS FOR THIS CLASS
    // (and immediately populate them with any students/teachers already
    // tied to it). Wrapped in try/catch so a group-sync hiccup never blocks
    // class creation itself.
    try {
      await autoCreateClassGroups(newClass, {
        userId: schoolId,
        userType: "admin",
      });
      await syncClassGroupsMembers(newClass);
    } catch (groupErr) {
      console.error("Group auto-create/sync failed for new class:", groupErr);
    }

    try {
      await syncClassStreams(schoolId, newClass._id, streamIds);
    } catch (streamErr) {
      console.error("Stream sync failed for new class:", streamErr);
    }

    const populated = await Class.findById(newClass._id)
      .populate("details.sectionId", "name status")
      .populate("details.teacherId", "fullName")
      .populate("details.subjectTeachers.teacherId", "fullName")
      .populate("details.subjectTeachers.subjectId", "name");

    const linkedStreamIds = await streamIdsForClass(schoolId, newClass._id);

    res.status(201).json({
      success: true,
      message: "Class created successfully",
      class: { ...populated.toObject(), streamIds: linkedStreamIds },
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

/* ── GET ALL CLASSES ── */
export const getClasses = async (req, res) => {
  try {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized",
      });
    }

    const schoolId = req.user.school_id;

    if (!schoolId) {
      return res.status(400).json({
        success: false,
        message: "schoolId is required",
      });
    }

    const filter = await teacherScopedClassFilter(req);

    const classes = await Class.find(filter)
      .populate({
        path: "details.sectionId",
        select: "name status",
      })
      .populate({
        path: "details.teacherId",
        select: "fullName",
      })
      .populate("details.subjectTeachers.subjectId", "name")
      .populate("details.subjectTeachers.teacherId", "fullName")
      .sort({ name: 1 })
      .lean();

    await attachLiveStudentCounts(classes, schoolId);
    await attachStreamIdsToClasses(classes, schoolId);

    res.json({ success: true, classes });
  } catch (err) {
    console.error(err);
    res.status(500).json({
      success: false,
      message: err.message,
    });
  }
};

/* ── GET SINGLE CLASS ── */
export const getClassById = async (req, res) => {
  try {
    const schoolId = req.user?.school_id;

    if (!schoolId)
      return res.status(400).json({
        success: false,
        message: "schoolId is required",
      });

    const cls = await Class.findOne({
      _id: req.params.id,
      schoolId,
    })
      .populate("details.sectionId", "name status")
      .populate("details.teacherId", "fullName")
      .populate("details.subjectTeachers.teacherId", "fullName")
      .populate("details.subjectTeachers.subjectId", "name")
      .lean();

    if (!cls)
      return res.status(404).json({
        success: false,
        message: "Class not found",
      });

    if (req.user?.role === "teacher_admin" && req.user?.teacher_id) {
      const allowed = await resolveTeacherAccessibleClassIds(
        schoolId,
        req.user.teacher_id,
      );
      if (!allowed.includes(String(cls._id))) {
        return res.status(403).json({
          success: false,
          message: "You are not assigned to this class",
        });
      }
    }

    await attachLiveStudentCounts([cls], schoolId);

    res.json({ success: true, class: cls });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

/* ── GET FLAT — for dropdowns ──
   returns one entry per detail:
   "Class 1"       (sectionId: null)
   "Class 1 - A"   (sectionId: populated)
   "Class 1 - B"
*/
export const getClassesFlat = async (req, res) => {
  try {
    const schoolId = req.user?.school_id;

    if (!schoolId)
      return res.status(400).json({
        success: false,
        message: "schoolId is required",
      });

    const filter = await teacherScopedClassFilter(req);
    filter.status = "Active";

    if (req.user?.role === "student_admin" && req.user?.student_id) {
      const student = await Student.findById(req.user.student_id).select("classId");
      if (student?.classId) {
        filter._id = student.classId;
      }
    }

    const classes = await Class.find(filter)
      .populate("details.sectionId", "name status")
      .sort({ name: 1 });

    const result = [];

    classes.forEach((cls) => {
      (cls.details || []).forEach((d) => {
        result.push({
          _id: `${cls._id}_${d._id}`,
          displayName: d.sectionId
            ? `${cls.name} - ${d.sectionId.name}`
            : cls.name,
          classId: cls._id,
          className: cls.name,
          detailId: d._id,
          sectionId: d.sectionId?._id || null,
          sectionName: d.sectionId?.name || null,
        });
      });
    });

    res.json({ success: true, classes: result });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

/* ── Assignment helpers for teacher notifications ── */
const collectAssignments = (details = []) => {
  const byTeacher = new Map(); // teacherId -> Map(key -> { sectionId, subjectId, isClassTeacher })
  const add = (teacherId, key, value) => {
    if (!teacherId) return;
    const tid = String(teacherId);
    if (!byTeacher.has(tid)) byTeacher.set(tid, new Map());
    byTeacher.get(tid).set(key, value);
  };
  for (const d of details || []) {
    const sectionId = d.sectionId ? String(d.sectionId) : "";
    if (d.teacherId) {
      add(d.teacherId, `${sectionId}|classTeacher`, {
        sectionId,
        subjectId: "",
        isClassTeacher: true,
      });
    }
    for (const st of d.subjectTeachers || []) {
      if (!st.teacherId || !st.subjectId) continue;
      add(st.teacherId, `${sectionId}|subject|${st.subjectId}`, {
        sectionId,
        subjectId: String(st.subjectId),
        isClassTeacher: false,
      });
    }
  }
  return byTeacher;
};

/* ── UPDATE CLASS ── */
export const updateClass = async (req, res) => {
  try {
    const schoolId = req.user?.school_id;
    const { name, details, status, streamIds, optionalGroups } = req.body;

    if (!schoolId)
      return res.status(400).json({
        success: false,
        message: "schoolId is required",
      });

    const cls = await Class.findOne({
      _id: req.params.id,
      schoolId,
    });

    if (!cls)
      return res.status(404).json({
        success: false,
        message: "Class not found",
      });

    if (name && name.trim() !== cls.name) {
      const exists = await Class.findOne({
        schoolId,
        name: { $regex: `^${escapeRegex(name.trim())}$`, $options: "i" },
        _id: { $ne: cls._id },
      });

      if (exists)
        return res.status(400).json({
          success: false,
          message: "Class name already exists",
        });
    }

    if (!details || !Array.isArray(details) || details.length === 0) {
      return res.status(400).json({
        success: false,
        message: "At least one detail entry is required",
      });
    }

    const roomCheck = validateRooms(details);
    if (roomCheck.error) {
      return res.status(400).json({
        success: false,
        message: roomCheck.error,
      });
    }

    const roomConflict = await findRoomConflict(
      schoolId,
      details.map((d) => d.roomNumber),
      cls._id,
    );
    if (roomConflict) {
      return res.status(400).json({
        success: false,
        message: `Room "${roomConflict.room}" is already assigned to Class "${roomConflict.className}"`,
      });
    }

    // 🔥 OLD TEACHERS
    const oldTeacherIds = cls.details
      .flatMap((d) => [
        d.teacherId,
        ...(d.subjectTeachers || []).map((st) => st.teacherId),
      ])
      .filter(Boolean)
      .map((id) => id.toString());

    const sanitized = sanitizeDetails(details);

    // Snapshot old vs new teaching assignments before saving so newly assigned
    // teachers get notified and their subject profile stays in sync.
    const oldAssignments = collectAssignments(cls.details || []);
    const newAssignments = collectAssignments(sanitized);

    // 🔥 NEW TEACHERS
    const newTeacherIds = sanitized
      .flatMap((d) => [
        d.teacherId,
        ...(d.subjectTeachers || []).map((st) => st.teacherId),
      ])
      .filter(Boolean)
      .map((id) => id.toString());

    // 🔥 FIND DIFF
    const removedTeachers = [
      ...new Set(oldTeacherIds.filter((id) => !newTeacherIds.includes(id))),
    ];
    const addedTeachers = [
      ...new Set(newTeacherIds.filter((id) => !oldTeacherIds.includes(id))),
    ];

    // 🔥 REMOVE CLASS FROM OLD TEACHERS
    if (removedTeachers.length) {
      await Teacher.updateMany(
        { _id: { $in: removedTeachers } },
        { $pull: { assignedClasses: cls._id } },
      );
    }

    // 🔥 ADD CLASS TO NEW TEACHERS
    if (addedTeachers.length) {
      await Teacher.updateMany(
        { _id: { $in: addedTeachers } },
        { $addToSet: { assignedClasses: cls._id } },
      );
    }

    // 🔥 UPDATE CLASS
    cls.name = name?.trim() || cls.name;
    cls.details = sanitized;
    cls.status = status === "Inactive" ? "Inactive" : status || cls.status;
    if (optionalGroups !== undefined) {
      cls.optionalGroups = sanitizeOptionalGroups(optionalGroups);
    }

    await cls.save();

    // ✅ KEEP GROUPS IN SYNC WITH THE UPDATED CLASS STRUCTURE
    // - creates any new section/subject groups that didn't exist before
    // - refreshes membership for every student/teacher tied to this class
    // - un-assigned teachers are removed only from THIS class's auto groups
    //   (they may still teach elsewhere, so we don't touch other groups)
    try {
      await autoCreateClassGroups(cls, { userId: schoolId, userType: "admin" });
      await syncClassGroupsMembers(cls);

      for (const teacherId of removedTeachers) {
        await removeTeacherFromClassGroups(teacherId, cls._id);
      }
    } catch (groupErr) {
      console.error("Group sync failed for updated class:", groupErr);
    }

    if (streamIds !== undefined) {
      try {
        await syncClassStreams(schoolId, cls._id, streamIds);
      } catch (streamErr) {
        console.error("Stream sync failed for updated class:", streamErr);
      }
    }

    // Notify teachers about newly assigned / removed subjects or class-teacher roles.
    try {
      const subjectIds = new Set();
      const sectionIds = new Set();
      const collectNames = (map) => {
        for (const teacherMap of map.values()) {
          for (const item of teacherMap.values()) {
            if (item.subjectId) subjectIds.add(item.subjectId);
            if (item.sectionId) sectionIds.add(item.sectionId);
          }
        }
      };
      collectNames(oldAssignments);
      collectNames(newAssignments);

      const [subjectDocs, sectionDocs] = await Promise.all([
        subjectIds.size
          ? Subject.find({ _id: { $in: [...subjectIds] } }).select("name").lean()
          : [],
        sectionIds.size
          ? Section.find({ _id: { $in: [...sectionIds] } }).select("name").lean()
          : [],
      ]);
      const subjectMap = new Map(subjectDocs.map((s) => [String(s._id), s.name]));
      const sectionMap = new Map(sectionDocs.map((s) => [String(s._id), s.name]));

      const teacherIds = new Set([...oldAssignments.keys(), ...newAssignments.keys()]);
      for (const teacherId of teacherIds) {
        const oldMap = oldAssignments.get(teacherId) || new Map();
        const newMap = newAssignments.get(teacherId) || new Map();

        const added = [...newMap.entries()].filter(([k]) => !oldMap.has(k)).map(([, v]) => v);
        const removed = [...oldMap.entries()].filter(([k]) => !newMap.has(k)).map(([, v]) => v);

        const fmt = (v) => {
          const sec = sectionMap.get(String(v.sectionId));
          const label = v.isClassTeacher
            ? "Class Teacher"
            : subjectMap.get(String(v.subjectId)) || "Subject";
          return sec ? `${label} (${sec})` : label;
        };

        // Keep Teacher.subjects aligned with class subject assignments.
        const addedSubjectIds = added.filter((v) => !v.isClassTeacher && v.subjectId).map((v) => v.subjectId);
        if (addedSubjectIds.length) {
          await Teacher.updateOne(
            { _id: teacherId, schoolId },
            { $addToSet: { subjects: { $each: addedSubjectIds } } },
          );
        }
        for (const v of removed) {
          if (v.isClassTeacher || !v.subjectId) continue;
          const stillAssigned = await Class.exists({
            schoolId,
            details: {
              $elemMatch: {
                subjectTeachers: {
                  $elemMatch: { teacherId, subjectId: v.subjectId },
                },
              },
            },
          });
          if (!stillAssigned) {
            await Teacher.updateOne(
              { _id: teacherId, schoolId },
              { $pull: { subjects: v.subjectId } },
            );
          }
        }

        try {
          if (added.length) {
            await createNotificationHelper({
              title: "Subject Assigned",
              message: `You have been assigned to ${cls.name}: ${added.map(fmt).join(", ")}.`,
              notificationType: "general",
              createdBy: req.user?._id || null,
              schoolId,
              targets: [{ type: "teacher", teacherId }],
              systemKey: `class-assign:${cls._id}:${teacherId}:${Date.now()}`,
              link: "/teacher/class",
              payloadExtras: {
                classId: cls._id,
                className: cls.name,
                assignments: added,
              },
            });
          }
          if (removed.length) {
            await createNotificationHelper({
              title: "Teaching Assignment Removed",
              message: `Your assignment was removed from ${cls.name}: ${removed.map(fmt).join(", ")}.`,
              notificationType: "general",
              createdBy: req.user?._id || null,
              schoolId,
              targets: [{ type: "teacher", teacherId }],
              systemKey: `class-unassign:${cls._id}:${teacherId}:${Date.now()}`,
              link: "/teacher/class",
              payloadExtras: {
                classId: cls._id,
                className: cls.name,
                assignments: removed,
              },
            });
          }
        } catch (notifErr) {
          console.warn("Class assignment notification skipped:", notifErr?.message || notifErr);
        }
      }
    } catch (syncErr) {
      console.warn("Class assignment teacher sync skipped:", syncErr?.message || syncErr);
    }

    const populated = await Class.findById(cls._id)
      .populate("details.sectionId", "name status")
      .populate("details.teacherId", "fullName")
      .populate("details.subjectTeachers.subjectId", "name")
      .populate("details.subjectTeachers.teacherId", "fullName");

    const linkedStreamIds = await streamIdsForClass(schoolId, cls._id);

    res.json({
      success: true,
      message: "Class updated successfully",
      class: { ...populated.toObject(), streamIds: linkedStreamIds },
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

/* ── DELETE CLASS ── */
export const deleteClass = async (req, res) => {
  try {
    const schoolId = req.user?.school_id;

    const cls = await Class.findOne({
      _id: req.params.id,
      schoolId,
    });

    if (!cls)
      return res.status(404).json({
        success: false,
        message: "Class not found",
      });

    await Stream.updateMany(
      { schoolId, classIds: cls._id },
      { $pull: { classIds: cls._id } },
    );

    await cls.deleteOne();

    res.json({
      success: true,
      message: "Class deleted successfully",
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

/* ── DELETE A SECTION FROM A CLASS ── */
export const deleteClassSection = async (req, res) => {
  try {
    const schoolId = req.user?.school_id;
    if (!schoolId)
      return res
        .status(400)
        .json({ success: false, message: "School ID is required" });

    const cls = await Class.findOne({ _id: req.params.id, schoolId });
    if (!cls)
      return res
        .status(404)
        .json({ success: false, message: "Class not found" });

    const details = cls.details || [];
    const sectionId = String(req.params.sectionId || "");
    const index = details.findIndex(
      (d) => String(d.sectionId?._id || d.sectionId) === sectionId,
    );
    if (index === -1)
      return res.status(404).json({
        success: false,
        message: "Section not found in this class",
      });

    if (details.length <= 1)
      return res.status(400).json({
        success: false,
        message: "A class must keep at least one section",
      });

    // A section with students cannot be deleted; they must be shifted first.
    const assignedCount = await Student.countDocuments({
      schoolId,
      classId: cls._id,
      sectionId: details[index].sectionId,
    }).setOptions({ skipSession: true });
    if (assignedCount > 0)
      return res.status(400).json({
        success: false,
        message: `Cannot delete this section: ${assignedCount} student(s) are assigned. Shift them to another section first.`,
      });

    details.splice(index, 1);
    cls.details = details;
    await cls.save();

    res.json({ success: true, message: "Section deleted successfully" });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

/* ── GET ALL CLASSES (ADMIN) ── */
export const getAllClasses = async (req, res) => {
  try {
    if (req.user.role !== "super_admin") {
      return res.status(403).json({
        success: false,
        message: "Access denied",
      });
    }

    const schoolId = req.query.schoolId;

    if (!schoolId) {
      return res.status(400).json({
        success: false,
        message: "schoolId is required",
      });
    }

    const classes = await Class.find({ schoolId })
      .populate({
        path: "details.sectionId",
        select: "name status",
      })
      .populate({
        path: "details.teacherId",
        select: "fullName",
      })
      .populate("details.subjectTeachers.subjectId", "name")
      .populate("details.subjectTeachers.teacherId", "fullName")
      .sort({ name: 1 })
      .lean();

    await attachLiveStudentCounts(classes, schoolId);

    res.json({ success: true, classes });
  } catch (err) {
    console.error(err);
    res.status(500).json({
      success: false,
      message: err.message,
    });
  }
};

/* ── GET CLASSES FOR TEACHER ── */
export const getTeacherClasses = async (req, res) => {
  try {
    const schoolId = req.user?.school_id;
    const rawTeacherId = req.user?.teacher_id;

    if (!schoolId || !rawTeacherId) {
      return res
        .status(400)
        .json({ success: false, message: "Missing credentials" });
    }

    const allClassIds = await resolveTeacherAccessibleClassIds(
      schoolId,
      rawTeacherId,
    );

    const classes = await Class.find({
      _id: { $in: allClassIds },
      schoolId,
    })
      .populate("details.sectionId", "name status")
      .populate("details.teacherId", "fullName")
      .populate("details.subjectTeachers.subjectId", "name")
      .populate("details.subjectTeachers.teacherId", "fullName")
      .sort({ name: 1 })
      .lean();

    // A teacher may only see the sections they actually teach: class-teacher
    // slot or one of the subject-teacher rows. Other sections of the same
    // class must not appear (e.g. diary/homework dropdowns).
    const teacherKey = String(rawTeacherId);
    const teacherClasses = classes
      .map((cls) => ({
        ...cls,
        details: (cls.details || []).filter(
          (d) =>
            String(d.teacherId?._id || d.teacherId || "") === teacherKey ||
            (d.subjectTeachers || []).some(
              (st) =>
                String(st.teacherId?._id || st.teacherId || "") === teacherKey,
            ),
        ),
      }))
      .filter((cls) => cls.details.length > 0);

    await attachLiveStudentCounts(teacherClasses, schoolId);
    await attachStreamIdsToClasses(teacherClasses, schoolId);

    res.json({ success: true, classes: teacherClasses });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};