import mongoose from "mongoose";
import Teacher from "../models/teacher.js";
import Class from "../models/class.js";
import Chapter from "../models/chapter.js";
import Topic from "../models/topic.js";
import Subject from "../models/subject.js";

const isValidObjectId = (value) =>
  mongoose.Types.ObjectId.isValid(String(value || ""));

const isSchoolStaffRole = (role) =>
  role === "school_admin" || role === "staff_admin" || role === "super_admin";

/* ================= GET TEACHER CLASSES ================= */

export const getTeacherClasses = async (req, res) => {
  try {
    const teacherId = req.user?.teacher_id;
    const schoolId = req.user?.school_id;

    if (!teacherId) {
      return res.status(400).json({ message: "teacherId is required" });
    }
    if (schoolId && !isValidObjectId(teacherId)) {
      return res.status(400).json({ message: "Invalid teacherId" });
    }

    const teacher = await Teacher.findOne(
      schoolId ? { _id: teacherId, schoolId } : { _id: teacherId },
    );

    if (!teacher) {
      return res.status(404).json({ message: "Teacher not found" });
    }

    // NOTE: Class schema uses "Active" (capital A) — make sure classes are
    // created with status: "Active". If you see empty results, remove the
    // status filter below temporarily to verify data exists.
    const classes = await Class.find({
      _id: { $in: teacher.assignedClasses || [] },
      schoolId: teacher.schoolId,
      status: "Active",
    }).sort({ name: 1 });

    // Only expose classes where the teacher actually teaches at least one
    // subject (otherwise the assignment wizard dead-ends at "No subjects").
    const teachingClasses = classes.filter((cls) =>
      (cls.details || []).some((d) =>
        (d.subjectTeachers || []).some(
          (st) => String(st.teacherId) === String(teacherId),
        ),
      ),
    );

    res.json({
      success: true,
      data: teachingClasses.length ? teachingClasses : classes,
    });
  } catch (err) {
    console.error("getTeacherClasses:", err);
    res.status(500).json({ success: false, message: err.message });
  }
};

/* ================= GET SUBJECTS BY CLASS ================= */

export const getSubjectsByClass = async (req, res) => {
  try {
    const teacherId = req.user?.teacher_id;
    const schoolId = req.user?.school_id;
    const { classId } = req.query;

    if (!classId) {
      return res.status(400).json({ message: "classId is required" });
    }
    if (!isValidObjectId(classId)) {
      return res.status(400).json({ message: "Invalid classId" });
    }
    if (!schoolId) {
      return res.status(403).json({ message: "School not identified" });
    }

    // Populate subjects inside each detail entry (strictly within caller's school)
    const cls = await Class.findOne({ _id: classId, schoolId }).populate(
      "details.subjectTeachers.subjectId",
      "name status schoolId",
    );

    if (!cls) {
      return res.status(404).json({ message: "Class not found" });
    }

    // Extract unique active subjects across all sections/details
    const subjectMap = new Map();

    (cls.details || []).forEach((d) => {
      (d.subjectTeachers || []).forEach((st) => {
        if (teacherId && st.teacherId && st.teacherId.toString() !== teacherId)
          return;

        const s = st.subjectId;

        if (
          s &&
          s._id &&
          (!s.schoolId || String(s.schoolId) === String(schoolId)) &&
          s.status !== "Inactive"
        ) {
          subjectMap.set(s._id.toString(), {
            _id: s._id,
            name: s.name,
            status: s.status,
          });
        }
      });
    });

    const subjects = Array.from(subjectMap.values());

    res.json({ success: true, data: subjects });
  } catch (err) {
    console.error("getSubjectsByClass:", err);
    res.status(500).json({ success: false, message: err.message });
  }
};

/* ================= GET CHAPTERS ================= */

export const getChaptersBySubject = async (req, res) => {
  try {
    const schoolId = req.user?.school_id;
    const { classId, subjectId, termId } = req.query;
    const teacherId = req.user?.teacher_id;

    if (!classId || !subjectId || !schoolId) {
      return res.status(400).json({
        message: "classId, subjectId, schoolId are required",
      });
    }
    if (!isValidObjectId(classId) || !isValidObjectId(subjectId)) {
      return res.status(400).json({
        message: "Invalid classId or subjectId",
      });
    }
    if (termId && !isValidObjectId(termId)) {
      return res.status(400).json({ message: "Invalid termId" });
    }

    // Both class and subject must belong to the caller's school
    const cls = await Class.findOne({ _id: classId, schoolId }).lean();
    if (!cls) {
      return res.status(404).json({ message: "Class not found" });
    }
    const subjectExists = await Subject.exists({ _id: subjectId, schoolId });
    if (!subjectExists) {
      return res.status(404).json({ message: "Subject not found" });
    }

    if (!isSchoolStaffRole(req.user?.role)) {
      if (!teacherId) {
        return res.status(403).json({ message: "Teacher profile not found" });
      }
      const teacher = await Teacher.findOne({ _id: teacherId, schoolId }).lean();
      if (!teacher) {
        return res.status(403).json({
          message: "Teacher profile not found",
        });
      }

      const assigned = Array.isArray(teacher.assignedClasses)
        ? teacher.assignedClasses
        : [];
      const teachesSubjectInClass = (cls.details || []).some((d) =>
        (d.subjectTeachers || []).some(
          (st) =>
            String(st.subjectId) === String(subjectId) &&
            st.teacherId &&
            String(st.teacherId) === String(teacherId),
        ),
      );
      const isAllowed =
        assigned.some((c) => String(c) === String(classId)) ||
        teachesSubjectInClass;

      if (!isAllowed) {
        return res.status(403).json({
          message: "Unauthorized class access",
        });
      }
    }

    const filter = {
      classId,
      subjectId,
      schoolId,
      status: "active",
    };
    if (termId) filter.termId = termId;

    const chapters = await Chapter.find(filter)
      .sort({ order: 1, createdAt: 1, _id: 1 })
      .lean();

    // Extra safety: never leak another class or subject's chapters
    const scoped = chapters.filter(
      (ch) =>
        String(ch.classId) === String(classId) &&
        String(ch.subjectId) === String(subjectId) &&
        String(ch.schoolId) === String(schoolId),
    );

    res.json({ success: true, data: scoped });
  } catch (err) {
    console.error("getChapters:", err);
    res.status(500).json({ success: false, message: err.message });
  }
};

/* ================= GET TOPICS ================= */

export const getTopicsByChapter = async (req, res) => {
  try {
    const schoolId = req.user?.school_id;
    const { chapterId } = req.query;

    if (!chapterId || !schoolId) {
      return res.status(400).json({
        message: "chapterId and schoolId are required",
      });
    }
    if (!isValidObjectId(chapterId)) {
      return res.status(400).json({ message: "Invalid chapterId" });
    }

    const chapterExists = await Chapter.exists({ _id: chapterId, schoolId });
    if (!chapterExists) {
      return res.status(404).json({ message: "Chapter not found" });
    }

    const topics = await Topic.find({
      chapterId,
      schoolId,
      status: "active",
    }).sort({ order: 1 });

    res.json({ success: true, data: topics });
  } catch (err) {
    console.error("getTopics:", err);
    res.status(500).json({ success: false, message: err.message });
  }
};
