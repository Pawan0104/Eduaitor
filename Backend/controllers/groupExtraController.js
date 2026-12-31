import mongoose from "mongoose";
import Group from "../models/group.js";
import Message from "../models/message.js";
import Student from "../models/student.js";
import Teacher from "../models/teacher.js";
import Staff from "../models/staff.js";
import School from "../models/school.js";
import Class from "../models/class.js";
import Subject from "../models/subject.js";
import Chapter from "../models/chapter.js";
import Topic from "../models/topic.js";
import Term from "../models/Term.js";
import SyllabusPdf from "../models/syllabusPdf.js";
import Event from "../models/event.js";
import {
  resolveChapterPdfUrl,
  streamPdfFromUrl,
} from "../utils/streamChapterPdf.js";

const isValidObjectId = (value) =>
  mongoose.Types.ObjectId.isValid(String(value || ""));

const normalizeUser = (jwtUser = {}) => {
  if (jwtUser.role === "teacher_admin") {
    return { userId: jwtUser.teacher_id, userType: "teacher", schoolId: jwtUser.school_id };
  }
  if (jwtUser.role === "school_admin") {
    return { userId: jwtUser.school_id, userType: "admin", schoolId: jwtUser.school_id };
  }
  if (jwtUser.role === "student_admin" || jwtUser.role === "parent_admin") {
    return { userId: jwtUser.student_id, userType: "student", schoolId: jwtUser.school_id };
  }
  if (jwtUser.role === "staff_admin") {
    return { userId: jwtUser.staff_id, userType: "staff", schoolId: jwtUser.school_id };
  }
  return { userId: null, userType: null, schoolId: jwtUser.school_id };
};

/**
 * Load a group scoped to caller's school and verify membership (or school admin).
 * Responds directly and returns null when access is denied / not found.
 */
const loadAccessibleGroup = async (req, res) => {
  const { userId, userType, schoolId } = normalizeUser(req.user);
  if (!schoolId) {
    res.status(403).json({ success: false, message: "School context required" });
    return null;
  }
  if (!isValidObjectId(req.params.id)) {
    res.status(400).json({ success: false, message: "Invalid group id" });
    return null;
  }

  const group = await Group.findOne({ _id: req.params.id, schoolId }).lean();
  if (!group) {
    res.status(404).json({ success: false, message: "Group not found" });
    return null;
  }

  const member = (group.members || []).find(
    (m) => m.userId && userId && String(m.userId) === String(userId),
  );
  if (!member && userType !== "admin") {
    res.status(403).json({ success: false, message: "Not a member of this group" });
    return null;
  }

  return { group, member, userId, userType, schoolId };
};

const resolveGroupClass = async (group, schoolId) => {
  const classId = group.classId?._id || group.classId;
  if (!classId) return null;
  return Class.findOne({ _id: classId, schoolId }).select("name details").lean();
};

/**
 * GET /groups/:id/members
 * Returns resolved names, photos and role info (works for parents/teachers
 * who cannot call admin-only /students or /teachers endpoints).
 */
export const getGroupMembersResolved = async (req, res) => {
  try {
    const ctx = await loadAccessibleGroup(req, res);
    if (!ctx) return;
    const { group, schoolId } = ctx;

    const byType = { teacher: [], student: [], staff: [], admin: [] };
    const seen = new Set();
    for (const m of group.members || []) {
      const uid = m.userId ? String(m.userId) : "";
      if (!uid) continue;
      const key = `${m.userType}:${uid}`;
      if (seen.has(key)) continue;
      seen.add(key);
      if (byType[m.userType]) byType[m.userType].push(m);
      else byType.staff.push(m);
    }

    const [teachers, students, staffs, schoolDoc] = await Promise.all([
      byType.teacher.length
        ? Teacher.find({ _id: { $in: byType.teacher.map((m) => m.userId) }, schoolId })
            .select("fullName photo designation")
            .lean()
        : [],
      byType.student.length
        ? Student.find({ _id: { $in: byType.student.map((m) => m.userId) }, schoolId })
            .select("firstName lastName rollNo studentId documents.studentPhoto")
            .lean()
        : [],
      byType.staff.length
        ? Staff.find({ _id: { $in: byType.staff.map((m) => m.userId) }, schoolId })
            .select("fullName photo")
            .lean()
        : [],
      School.findById(schoolId).select("school_name name").lean(),
    ]);

    const teacherMap = new Map(teachers.map((t) => [String(t._id), t]));
    const studentMap = new Map(students.map((s) => [String(s._id), s]));
    const staffMap = new Map(staffs.map((s) => [String(s._id), s]));
    const schoolName = schoolDoc?.school_name || schoolDoc?.name || "School Admin";

    const result = [];
    for (const m of group.members || []) {
      const uid = m.userId ? String(m.userId) : "";
      if (!uid) continue;
      let name = "";
      let photo = null;
      let subtitle = "";

      if (m.userType === "teacher") {
        const t = teacherMap.get(uid);
        if (!t) continue;
        name = t.fullName || "Teacher";
        photo = t.photo?.url || null;
        subtitle = t.designation || "Teacher";
      } else if (m.userType === "student") {
        const s = studentMap.get(uid);
        if (!s) continue;
        name = `${s.firstName || ""} ${s.lastName || ""}`.trim() || "Student";
        photo = s.documents?.studentPhoto?.url || null;
        subtitle = s.rollNo ? `Roll No: ${s.rollNo}` : s.studentId || "Student";
      } else if (m.userType === "staff") {
        const st = staffMap.get(uid);
        if (!st) continue;
        name = st.fullName || "Staff";
        photo = st.photo?.url || null;
        subtitle = "Staff";
      } else {
        name =
          uid === String(schoolId)
            ? schoolName
            : teacherMap.get(uid)?.fullName || staffMap.get(uid)?.fullName || "Admin";
        photo =
          teacherMap.get(uid)?.photo?.url || staffMap.get(uid)?.photo?.url || null;
        subtitle = "Admin";
      }

      result.push({
        userId: m.userId,
        userType: m.userType,
        role: m.role || "member",
        name,
        photo,
        subtitle,
        rollNo: studentMap.get(uid)?.rollNo || "",
        joinedAt: m.joinedAt || null,
      });
    }

    const roleRank = { admin: 0, teacher: 1, staff: 2, student: 3 };
    result.sort((a, b) => {
      const r = (roleRank[a.userType] ?? 4) - (roleRank[b.userType] ?? 4);
      return r !== 0 ? r : a.name.localeCompare(b.name);
    });

    res.json({ success: true, data: result, total: result.length });
  } catch (err) {
    console.error("getGroupMembersResolved:", err);
    res.status(500).json({ success: false, message: err.message });
  }
};

/**
 * GET /groups/:id/subjects?classId= (optional override restricted to group's class)
 * Returns { subjectId, name, code, teachers: [names], teacherIds } for the group's class.
 */
export const getGroupSubjects = async (req, res) => {
  try {
    const ctx = await loadAccessibleGroup(req, res);
    if (!ctx) return;
    const { group, schoolId } = ctx;

    const groupClassId = group.classId?._id || group.classId;
    let classId = groupClassId || req.query.classId;
    if (!classId || !isValidObjectId(classId)) {
      return res.json({ success: true, data: [] });
    }
    if (groupClassId && String(classId) !== String(groupClassId)) {
      classId = groupClassId;
    }

    const cls = await Class.findOne({ _id: classId, schoolId })
      .populate("details.subjectTeachers.subjectId", "name code schoolId")
      .lean();
    if (!cls) {
      return res.status(404).json({ success: false, message: "Class not found" });
    }

    let details = Array.isArray(cls.details) ? cls.details : [];
    const groupSectionId = group.sectionId?._id || group.sectionId;
    if (groupSectionId) {
      const secDetails = details.filter(
        (d) => String(d.sectionId || "") === String(groupSectionId),
      );
      if (secDetails.length) details = secDetails;
    }

    const map = new Map();
    for (const d of details) {
      for (const st of d.subjectTeachers || []) {
        const s = st.subjectId;
        if (!s || typeof s !== "object" || !s._id) continue;
        if (s.schoolId && String(s.schoolId) !== String(schoolId)) continue;
        const key = String(s._id);
        if (!map.has(key)) {
          map.set(key, {
            subjectId: s._id,
            name: s.name,
            code: s.code || "",
            teacherIds: new Set(),
          });
        }
        if (st.teacherId) map.get(key).teacherIds.add(String(st.teacherId));
      }
    }

    const allTeacherIds = Array.from(
      new Set(Array.from(map.values()).flatMap((v) => Array.from(v.teacherIds))),
    );
    const teacherDocs = allTeacherIds.length
      ? await Teacher.find({ _id: { $in: allTeacherIds }, schoolId })
          .select("fullName")
          .lean()
      : [];
    const tNames = new Map(teacherDocs.map((t) => [String(t._id), t.fullName]));

    const groupSubjectId = group.subjectId?._id || group.subjectId;
    const list = Array.from(map.values()).map((item) => {
      const tIds = Array.from(item.teacherIds);
      return {
        subjectId: item.subjectId,
        name: item.name,
        code: item.code,
        teacherIds: tIds,
        teachers: tIds.map((id) => tNames.get(id) || "Assigned Teacher"),
        isGroupSubject: groupSubjectId
          ? String(item.subjectId) === String(groupSubjectId)
          : false,
      };
    });

    // Also include group's own subject if set and valid even when missing from details
    if (groupSubjectId && !list.some((x) => String(x.subjectId) === String(groupSubjectId))) {
      const gs = await Subject.findOne({ _id: groupSubjectId, schoolId })
        .select("name code")
        .lean();
      if (gs) {
        list.push({
          subjectId: gs._id,
          name: gs.name,
          code: gs.code || "",
          teacherIds: [],
          teachers: [],
          isGroupSubject: true,
        });
      }
    }

    list.sort((a, b) => {
      if (a.isGroupSubject !== b.isGroupSubject) return a.isGroupSubject ? -1 : 1;
      return String(a.name || "").localeCompare(String(b.name || ""));
    });

    res.json({ success: true, data: list });
  } catch (err) {
    console.error("getGroupSubjects:", err);
    res.status(500).json({ success: false, message: err.message });
  }
};

/**
 * GET /groups/:id/events — school-wide + group class events (read-only).
 */
export const getGroupEvents = async (req, res) => {
  try {
    const ctx = await loadAccessibleGroup(req, res);
    if (!ctx) return;
    const { group, schoolId } = ctx;

    const cls = await resolveGroupClass(group, schoolId);
    const query = { schoolId };
    if (cls?.name) {
      query.$or = [{ assignClass: "All Classes" }, { assignClass: cls.name }];
    } else {
      query.assignClass = "All Classes";
    }

    const raw = await Event.find(query).lean();
    const now = Date.now();
    const events = raw.sort((a, b) => {
      const aEnd = new Date(a.endDate || a.startDate || 0).getTime();
      const bEnd = new Date(b.endDate || b.startDate || 0).getTime();
      const aUp = aEnd >= now;
      const bUp = bEnd >= now;
      if (aUp !== bUp) return aUp ? -1 : 1;
      const aStart = new Date(a.startDate || 0).getTime();
      const bStart = new Date(b.startDate || 0).getTime();
      return aUp ? aStart - bStart : bStart - aStart;
    });

    res.json({ success: true, events, className: cls?.name || null });
  } catch (err) {
    console.error("getGroupEvents:", err);
    res.status(500).json({ success: false, message: err.message });
  }
};

// ─── Group-scoped read-only syllabus ─────────────────────────────────────────

const assertGroupClassScope = async (res, group, schoolId, classId, subjectId) => {
  if (!isValidObjectId(classId) || !isValidObjectId(subjectId)) {
    res.status(400).json({ success: false, message: "Valid classId and subjectId required" });
    return false;
  }
  const groupClassId = group.classId?._id || group.classId;
  if (groupClassId && String(groupClassId) !== String(classId)) {
    res.status(403).json({ success: false, message: "Class does not belong to this group" });
    return false;
  }
  const [clsOk, subOk] = await Promise.all([
    Class.exists({ _id: classId, schoolId }),
    Subject.exists({ _id: subjectId, schoolId }),
  ]);
  if (!clsOk || !subOk) {
    res.status(404).json({ success: false, message: "Class or subject not found in school" });
    return false;
  }
  return true;
};

export const getGroupSyllabusTerms = async (req, res) => {
  try {
    const ctx = await loadAccessibleGroup(req, res);
    if (!ctx) return;
    // Strictly read-only (never auto-seed terms like /terms does)
    const terms = await Term.find({ schoolId: ctx.schoolId })
      .sort({ order: 1, createdAt: 1 })
      .lean();
    res.json({ success: true, terms });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

export const getGroupSyllabusChapters = async (req, res) => {
  try {
    const ctx = await loadAccessibleGroup(req, res);
    if (!ctx) return;
    const { classId, subjectId, termId } = req.query;
    if (!(await assertGroupClassScope(res, ctx.group, ctx.schoolId, classId, subjectId))) {
      return;
    }
    if (termId && !isValidObjectId(termId)) {
      return res.status(400).json({ success: false, message: "Invalid termId" });
    }
    const filter = { schoolId: ctx.schoolId, classId, subjectId, status: "active" };
    if (termId) filter.termId = termId;
    const chapters = await Chapter.find(filter).sort({ order: 1, createdAt: 1 }).lean();
    res.json({ success: true, chapters });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

export const getGroupSyllabusTopics = async (req, res) => {
  try {
    const ctx = await loadAccessibleGroup(req, res);
    if (!ctx) return;
    const { chapterId } = req.query;
    if (!isValidObjectId(chapterId)) {
      return res.status(400).json({ success: false, message: "Valid chapterId required" });
    }
    const chapter = await Chapter.findOne({ _id: chapterId, schoolId: ctx.schoolId })
      .select("classId")
      .lean();
    const groupClassId = ctx.group.classId?._id || ctx.group.classId;
    if (!chapter || (groupClassId && String(chapter.classId) !== String(groupClassId))) {
      return res.status(404).json({ success: false, message: "Chapter not found" });
    }
    const topics = await Topic.find({
      schoolId: ctx.schoolId,
      chapterId,
      status: "active",
    }).sort({ order: 1 }).lean();
    res.json({ success: true, topics });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

const findGroupSyllabusPdfDoc = async (group, schoolId, query) => {
  const { classId, subjectId, termId } = query || {};
  if (!isValidObjectId(classId) || !isValidObjectId(subjectId)) return { invalid: true };
  const groupClassId = group.classId?._id || group.classId;
  if (groupClassId && String(groupClassId) !== String(classId)) return { forbidden: true };

  if (termId && isValidObjectId(termId)) {
    const exact = await SyllabusPdf.findOne({ schoolId, classId, subjectId, termId }).lean();
    if (exact) return { doc: exact };
  }
  // Fallback to latest syllabus PDF for this class + subject (any term)
  const doc = await SyllabusPdf.findOne({ schoolId, classId, subjectId })
    .sort({ updatedAt: -1 })
    .lean();
  return { doc };
};

export const getGroupSyllabusPdf = async (req, res) => {
  try {
    const ctx = await loadAccessibleGroup(req, res);
    if (!ctx) return;
    const result = await findGroupSyllabusPdfDoc(ctx.group, ctx.schoolId, req.query);
    if (result.invalid) return res.status(400).json({ success: false, message: "Valid classId and subjectId required" });
    if (result.forbidden) return res.status(403).json({ success: false, message: "Class does not belong to this group" });
    res.json({ success: true, data: result.doc || null });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

export const viewGroupSyllabusPdf = async (req, res) => {
  try {
    const ctx = await loadAccessibleGroup(req, res);
    if (!ctx) return;
    const result = await findGroupSyllabusPdfDoc(ctx.group, ctx.schoolId, req.query);
    if (result.invalid) return res.status(400).json({ success: false, message: "Valid classId and subjectId required" });
    if (result.forbidden) return res.status(403).json({ success: false, message: "Class does not belong to this group" });
    if (!result.doc?.pdf?.url) {
      return res.status(404).json({ success: false, message: "Syllabus PDF not found" });
    }
    await streamPdfFromUrl(res, result.doc.pdf.url, {
      publicId: result.doc.pdf.public_id,
      fileName: result.doc.pdf.name || "syllabus.pdf",
      download: req.query.download === "1",
    });
  } catch (err) {
    console.error("viewGroupSyllabusPdf:", err);
    if (!res.headersSent) {
      res.status(500).json({ success: false, message: err.message || "Failed to load syllabus PDF" });
    }
  }
};

export const streamGroupChapterPdf = async (req, res) => {
  try {
    const ctx = await loadAccessibleGroup(req, res);
    if (!ctx) return;
    const { chapterId } = req.params;
    if (!isValidObjectId(chapterId)) {
      return res.status(400).json({ success: false, message: "Valid chapterId required" });
    }
    const chapter = await Chapter.findOne({ _id: chapterId, schoolId: ctx.schoolId }).lean();
    const groupClassId = ctx.group.classId?._id || ctx.group.classId;
    if (!chapter || (groupClassId && String(chapter.classId) !== String(groupClassId))) {
      return res.status(404).json({ success: false, message: "Chapter not found" });
    }
    const pdfUrl = resolveChapterPdfUrl(chapter);
    if (!pdfUrl) {
      return res.status(404).json({ success: false, message: "No PDF linked to this chapter" });
    }
    await streamPdfFromUrl(res, pdfUrl, {
      publicId: chapter.pdf?.public_id,
      fileName: chapter.pdf?.name || `${chapter.name || "chapter"}.pdf`,
      download: req.query.download === "1",
    });
  } catch (err) {
    console.error("streamGroupChapterPdf:", err);
    if (!res.headersSent) {
      res.status(500).json({ success: false, message: err.message || "Failed to load PDF" });
    }
  }
};

/**
 * GET /groups/:id/file-view?messageId=...&download=1
 * Streams PDF attachments shared in the group chat through the server so
 * Cloudinary image/upload PDF links do not fail with 401.
 */
export const streamGroupMessageFile = async (req, res) => {
  try {
    const ctx = await loadAccessibleGroup(req, res);
    if (!ctx) return;
    const { messageId } = req.query;
    if (!isValidObjectId(messageId)) {
      return res.status(400).json({ success: false, message: "Valid messageId required" });
    }
    const msg = await Message.findOne({
      _id: messageId,
      groupId: ctx.group._id,
      schoolId: ctx.schoolId,
      isDeleted: false,
    }).lean();
    if (!msg?.file?.url) {
      return res.status(404).json({ success: false, message: "File not found in this group" });
    }
    const isPdf =
      /\.pdf(\?|$)/i.test(msg.file.name || "") ||
      /\.pdf(\?|$)/i.test(msg.file.url || "");
    if (!isPdf) {
      return res.status(400).json({ success: false, message: "Only PDF files can be streamed here" });
    }
    await streamPdfFromUrl(res, msg.file.url, {
      publicId: msg.file.public_id,
      fileName: msg.file.name || "document.pdf",
      download: req.query.download === "1",
    });
  } catch (err) {
    console.error("streamGroupMessageFile:", err);
    if (!res.headersSent) {
      res.status(500).json({ success: false, message: err.message || "Failed to load file" });
    }
  }
};
