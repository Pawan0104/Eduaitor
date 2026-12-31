import Diary from "../models/diary.js";
import Class from "../models/class.js";
import Student from "../models/student.js";
import mongoose from "mongoose";
import Notification from "../models/notification.js";
import { uploadToCloudinary } from "../utils/uploadToCloudinary.js";
import { getSessionContext } from "../utils/sessionContext.js";
/* Include untagged/empty academicYear entries alongside the active session. */
const withSessionInclusive = (req, base = {}) => {
  const filter = { ...base };
  if (!req?.academicYearAll && req?.academicYear) {
    filter.$and = [
      ...(filter.$and || []),
      {
        $or: [
          { academicYear: req.academicYear },
          { academicYear: { $exists: false } },
          { academicYear: null },
          { academicYear: "" },
        ],
      },
    ];
  }
  return filter;
};


export const createDiary = async (req, res) => {
  try {
    if (!req.user?.teacher_id) {
      return res.status(403).json({ error: "Only teachers can create diary entries" });
    }
    if (!req.body.classId || !req.body.sectionId || !req.body.type) {
      return res.status(400).json({ error: "classId, sectionId and type are required" });
    }

    // Enforce due date for homework
    if (req.body.type === "homework" && !req.body.dueDate) {
      return res.status(400).json({ error: "Due date is required for homework" });
    }

    const files = Array.isArray(req.files) ? req.files : [];
    const attachments = [];
    for (const file of files) {
      const resourceType = file.mimetype === "application/pdf" ? "raw" : "auto";
      const uploaded = await uploadToCloudinary(file, "diary", resourceType);
      attachments.push({
        url: uploaded.url,
        public_id: uploaded.public_id,
        name: file.originalname || "Attachment",
        type: file.mimetype || "",
      });
    }

    const data = await Diary.create({
      classId: req.body.classId,
      sectionId: req.body.sectionId,
      subjectId: req.body.subjectId || undefined,
      type: req.body.type,
      content: String(req.body.content ?? ""),
      dueDate: req.body.dueDate || undefined,
      ...(req.body.date ? { date: req.body.date } : {}),
      attachments: attachments.slice(0, 3),
      schoolId: req.user.school_id,
      teacherId: req.user.teacher_id,
      // Multipart requests can lose AsyncLocalStorage, so prefer req.academicYear
      // which is set before multer runs.
      academicYear:
        req.academicYear ||
        getSessionContext()?.academicYear ||
        req.body.academicYear ||
        "",
    });

    // 🔴 NOTIFICATION LOGIC — single notification per teacher/class/section/subject/day
    let teacherName = "";
    try {
      const t = await (await import("../models/teacher.js")).default.findById(req.user.teacher_id).select("fullName name").lean();
      teacherName = t?.fullName || t?.name || "";
    } catch (_) {}
    let subjectName = "";
    try {
      if (data.subjectId) {
        const s = await (await import("../models/subject.js")).default.findById(data.subjectId).select("name").lean();
        subjectName = s?.name || "";
      }
    } catch (_) {}
    const title = "Diary updated";
    const message = `Diary updated by (${teacherName || "Teacher"} - ${subjectName || "Subject"})`;

    const dObj = data.date ? new Date(data.date) : new Date();
    const rawDate = String(req.body.date || "");
    const dayKey = /^\d{4}-\d{2}-\d{2}/.test(rawDate)
      ? rawDate.slice(0, 10)
      : `${dObj.getFullYear()}-${String(dObj.getMonth() + 1).padStart(2, "0")}-${String(dObj.getDate()).padStart(2, "0")}`;
    const diaryBatchKey = `diary:${req.user.school_id}:${req.user.teacher_id}:${data.classId}:${data.sectionId}:${data.subjectId || "nosubject"}:${dayKey}`;

    try {
      await Notification.findOneAndUpdate(
        { systemKey: diaryBatchKey },
        {
          $setOnInsert: {
            title,
            message,
            notificationType: "diary",
            createdBy: req.user._id,
            status: "sent",
            scheduledAt: null,
            readBy: [],
            dismissedBy: [],
            link: "/parent/diary",
            targets: [
              {
                type: "class",
                classId: data.classId,
                sectionId: data.sectionId,
                schoolId: req.user.school_id,
              },
            ],
          },
        },
        { upsert: true, new: true, setDefaultsOnInsert: true },
      );
    } catch (notifyErr) {
      // Concurrent upsert race on unique systemKey is harmless — single notification stays.
      if (notifyErr?.code !== 11000) {
        console.error("diary notification failed:", notifyErr?.message || notifyErr);
      }
    }

    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

export const getDiary = async (req, res) => {
  try {
    if (req.user?.role !== "teacher_admin" || !req.user?.teacher_id) {
      return res.status(403).json({ error: "Access denied" });
    }
    const filter = withSessionInclusive(req, {
      teacherId: req.user.teacher_id,
      ...(req.user.school_id ? { schoolId: req.user.school_id } : {}),
    });
    const data = await Diary.find(filter)
      .setOptions({ skipSession: true })
      .populate("teacherId", "fullName name email")
      .populate("subjectId", "name code")
      .populate("classId", "name")
      .populate("sectionId", "name")
      .sort({ date: -1, createdAt: -1 });

    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

export const updateDiary = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(String(req.params.id || ""))) {
      return res.status(400).json({ error: "Invalid diary id" });
    }
    if (!req.user?.school_id) {
      return res.status(403).json({ error: "Access denied" });
    }
    // Look up the existing document first so we can give a precise error and
    // avoid silent 404s caused by teacherId casting / stale ids.
    const existing = await Diary.findOne({
      _id: req.params.id,
      schoolId: req.user.school_id,
    }).lean();
    if (!existing) {
      console.error(
        "[updateDiary] not found. id=",
        req.params.id,
        "schoolId=",
        req.user.school_id,
        "teacherId=",
        req.user.teacher_id,
      );
      return res.status(404).json({ error: "Diary entry not found" });
    }
    if (
      req.user?.role === "teacher_admin" &&
      String(existing.teacherId) !== String(req.user.teacher_id)
    ) {
      return res.status(403).json({ error: "Access denied" });
    }
    if (
      req.user?.role !== "teacher_admin" &&
      req.user?.role !== "school_admin"
    ) {
      return res.status(403).json({ error: "Access denied" });
    }

    const filter = { _id: req.params.id, schoolId: req.user.school_id };
    // Allowlist editable fields (never trust school/teacher/owner ids from client).
    const allowed = [
      "classId",
      "sectionId",
      "subjectId",
      "type",
      "content",
      "dueDate",
      "date",
    ];
    const update = {};
    for (const key of allowed) {
      if (req.body?.[key] !== undefined) {
        if (key === "dueDate") {
          update.dueDate = req.body.dueDate ? req.body.dueDate : null;
        } else if (key === "content") {
          update.content = String(req.body.content ?? "");
        } else if (key === "date") {
          if (req.body.date) update.date = req.body.date;
        } else {
          update[key] = req.body[key];
        }
      }
    }

    const files = Array.isArray(req.files) ? req.files : [];
    if (files.length > 0) {
      const uploadedList = [];
      for (const file of files.slice(0, 3)) {
        const resourceType =
          file.mimetype === "application/pdf" ? "raw" : "auto";
        const uploaded = await uploadToCloudinary(file, "diary", resourceType);
        uploadedList.push({
          url: uploaded.url,
          public_id: uploaded.public_id,
          name: file.originalname || "Attachment",
          type: file.mimetype || "",
        });
      }
      update.attachments = uploadedList;
    } else if (
      req.body?.removeAttachment === true ||
      req.body?.removeAttachment === "true"
    ) {
      update.attachments = [];
    }

    const data = await Diary.findOneAndUpdate(filter, { $set: update }, {
      new: true,
      runValidators: true,
    });

    if (!data) {
      return res.status(404).json({ error: "Diary entry not found" });
    }
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

export const deleteDiary = async (req, res) => {
  try {
    if (req.user?.role !== "teacher_admin" && req.user?.role !== "school_admin") {
      return res.status(403).json({ error: "Access denied" });
    }
    const filter = {
      _id: req.params.id,
      schoolId: req.user.school_id,
    };
    if (req.user?.role === "teacher_admin") {
      filter.teacherId = req.user.teacher_id;
    }
    const deleted = await Diary.findOneAndDelete(filter);
    if (!deleted) {
      return res.status(404).json({ error: "Diary entry not found" });
    }
    res.json({ message: "Deleted" });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

// ─── GET /api/diary/principal ──────────────────────────────────────────────────
export const getPrincipalDiary = async (req, res) => {
  try {
    const {
      classId,
      sectionId,
      subjectId,
      teacherId,
      type,
      date,
      month,
      year,
      page = 1,
      limit = 30,
    } = req.query;
    console.log("Filters:", req.query);

    const schoolId = req.user?.school_id || req.query.schoolId;

    // ── Build filter for Mongoose .find() (auto-casts strings → ObjectId) ────
    const filter = { schoolId };

    if (classId) filter.classId = classId;
    if (sectionId) filter.sectionId = sectionId;
    if (subjectId) filter.subjectId = subjectId;
    if (teacherId) filter.teacherId = teacherId;
    if (type) filter.type = type;

    // Single date filter
    if (date) {
      const d = new Date(date);
      const next = new Date(d);
      next.setDate(next.getDate() + 1);
      filter.date = { $gte: d, $lt: next };
    }

    // Month + year filter (only when date not set)
    if (!date && ((month !== undefined && month !== "") || year)) {
      const y = parseInt(year) || new Date().getFullYear();
      const m = month !== undefined && month !== "" ? parseInt(month) : null;

      if (m !== null) {
        filter.date = { $gte: new Date(y, m, 1), $lt: new Date(y, m + 1, 1) };
      } else {
        filter.date = { $gte: new Date(y, 0, 1), $lt: new Date(y + 1, 0, 1) };
      }
    }

    const skip = (parseInt(page) - 1) * parseInt(limit);

    const [entries, total] = await Promise.all([
      Diary.find(filter)
        .populate("teacherId", "name email profilePic")
        .populate("classId", "name details")
        .populate("subjectId", "name code")
        .sort({ date: -1, createdAt: -1 })
        .skip(skip)
        .limit(parseInt(limit))
        .lean(),
      Diary.countDocuments(filter),
    ]);

    // Resolve section name + room from class.details
    const enriched = entries.map((entry) => {
      const classDetails = entry.classId?.details || [];
      // Diary.sectionId holds the sectionDetail subdocument's _id, so match on d._id
      const sectionDetail = classDetails.find(
        (d) => d._id?.toString() === entry.sectionId?.toString(),
      );
      return {
        ...entry,
        sectionName: sectionDetail?.sectionId?.name || null,
        roomNumber: sectionDetail?.roomNumber || null,
        classId: entry.classId
          ? { _id: entry.classId._id, name: entry.classId.name }
          : null,
      };
    });

    // ── Aggregate stats — must cast strings to ObjectId; aggregate() does NOT ──
    //    auto-cast the way find() does.
    const toOid = (id) => new mongoose.Types.ObjectId(id);

    const aggFilter = { schoolId: toOid(schoolId) };
    if (classId) aggFilter.classId = toOid(classId);
    if (sectionId) aggFilter.sectionId = toOid(sectionId);
    if (subjectId) aggFilter.subjectId = toOid(subjectId);
    if (teacherId) aggFilter.teacherId = toOid(teacherId);
    if (type) aggFilter.type = type;
    if (filter.date) aggFilter.date = filter.date; // already a $gte/$lt object

    const statsAgg = await Diary.aggregate([
      { $match: aggFilter },
      { $group: { _id: "$type", count: { $sum: 1 } } },
    ]);

    const typeCounts = { homework: 0, classwork: 0, remark: 0 };
    statsAgg.forEach(({ _id, count }) => {
      if (_id in typeCounts) typeCounts[_id] = count;
    });

    return res.status(200).json({
      success: true,
      data: enriched,
      stats: { ...typeCounts, total },
      pagination: {
        total,
        page: parseInt(page),
        limit: parseInt(limit),
        pages: Math.ceil(total / parseInt(limit)),
      },
    });
  } catch (error) {
    console.error("getPrincipalDiary:", error);
    return res
      .status(500)
      .json({ success: false, message: "Server error", error: error.message });
  }
};

// ─── GET /api/diary/principal/filters ─────────────────────────────────────────
export const getPrincipalDiaryFilters = async (req, res) => {
  try {
    const schoolId = req.user?.school_id || req.query.schoolId;

    const [classes, teachers] = await Promise.all([
      Class.find({ schoolId, status: "Active" })
        .select("name details")
        .populate("details.sectionId", "name")
        // ✅ FIX: populate subjects inside each section so the frontend
        //    can build the subject dropdown from class data alone.
        .populate("details.subjectTeachers.subjectId", "name code")
        .lean(),

      Diary.distinct("teacherId", { schoolId }).then((ids) =>
        ids.length
          ? mongoose
            .model("Teacher")
            .find({ _id: { $in: ids } })
            .select("fullName name")
            .lean()
          : [],
      ),
    ]);

    return res.status(200).json({ success: true, classes, teachers });
  } catch (error) {
    console.error("getPrincipalDiaryFilters:", error);
    return res.status(500).json({ success: false, message: "Server error" });
  }
};


export const getStudentDiary = async (req, res) => {
  try {
    const requestedStudentId = req.params.studentId;
    // Parents/students may only read their own linked student's diary.
    if (
      req.user?.role === "student_admin" &&
      String(requestedStudentId) !== String(req.user.student_id)
    ) {
      return res.status(403).json({ error: "Access denied" });
    }
    const studentId =
      req.user?.role === "student_admin"
        ? req.user.student_id
        : requestedStudentId;
    console.log("Fetching diary for student ID:", studentId);

    // Find the class and section of the student
    const studentClass = await Student.findOne({
      _id: studentId,
      schoolId: req.user.school_id,
    })
      .select("classId sectionId")
      .lean();

    if (!studentClass) {
      return res.status(404).json({ error: "Student not found" });
    }

    const { classId, sectionId } = studentClass;
    // Find diary entries for the student's class and section (include untagged
    // legacy entries so entries created around session rollover are not hidden).
    const diaryEntries = await Diary.find(
      withSessionInclusive(req, {
        schoolId: req.user.school_id,
        classId,
        sectionId,
      }),
    )
      .setOptions({ skipSession: true })
      .populate("teacherId", "fullName email")
      .populate("subjectId", "name code")
      .populate("classId", "name")
      .populate("sectionId", "name")
      .sort({ date: -1, createdAt: -1 })
      .lean();
    console.log("Diary entries found:", diaryEntries.length);
    res.json(diaryEntries);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}