import mongoose from "mongoose";
import AssignmentSubmission from "../models/assignmentSubmission.js";
import Assignment from "../models/assignment.js";
import Student from "../models/student.js";

const isValidObjectId = (value) =>
  mongoose.Types.ObjectId.isValid(String(value || ""));

const isTeacherOrAdmin = (user) =>
  (user?.role === "teacher_admin" && user?.teacher_id) ||
  (user?.role === "school_admin" && user?.school_id);

const teacherAssignmentFilter = (user, assignmentId) => {
  const base = { _id: assignmentId, schoolId: user.school_id };
  if (user.role === "teacher_admin") {
    base.teacherId = user.teacher_id;
  }
  return base;
};

const buildEnrichedAnswers = (subAnswers, questions = []) => {
  const list = Array.isArray(questions) ? questions : [];
  const raw = Array.isArray(subAnswers) ? subAnswers : [];
  if (!list.length) {
    return raw.map((a) => {
      const obj = typeof a?.toObject === "function" ? a.toObject() : { ...a };
      return { ...obj, options: obj.options || [] };
    });
  }
  const byIdx = new Map();
  raw.forEach((a) => {
    const obj = typeof a?.toObject === "function" ? a.toObject() : { ...a };
    byIdx.set(Number(obj.questionIndex), obj);
  });
  return list.map((q, idx) => {
    const qType = q.type || "short";
    const maxMarks = q.marks ?? 1;
    const existing = byIdx.get(idx);
    const base = existing || {
      questionIndex: idx,
      questionText: q.text,
      questionType: qType,
      selectedOptionIndex: null,
      textAnswer: "",
      isCorrect: qType === "mcq" ? false : null,
      marksAwarded: 0,
      maxMarks,
    };
    return {
      ...base,
      questionIndex: idx,
      questionText: base.questionText || q.text,
      questionType: base.questionType || qType,
      maxMarks: base.maxMarks ?? maxMarks,
      marksAwarded: Number(base.marksAwarded || 0),
      isCorrect: base.isCorrect === undefined ? null : base.isCorrect,
      options: (q.options || []).map((o) => ({
        _id: o._id,
        text: o.text,
        isCorrect: o.isCorrect,
      })),
    };
  });
};

const serializeSubmission = (submissionDoc, questions) => {
  const report =
    typeof submissionDoc?.toObject === "function"
      ? submissionDoc.toObject()
      : { ...submissionDoc };
  report.answers = buildEnrichedAnswers(report.answers, questions);
  report.percentage = Number(report.percentage || 0);
  report.totalMarksAwarded = Number(report.totalMarksAwarded || 0);
  return report;
};

/* ── GET ASSIGNMENTS FOR STUDENT ── */
export const getStudentAssignments = async (req, res) => {
  try {
    const { student_id, school_id } = req.user;
    if (!student_id || !school_id || !isValidObjectId(student_id)) {
      return res
        .status(400)
        .json({ success: false, message: "student_id and school_id are required" });
    }

    const student = await Student.findOne({ _id: student_id, schoolId: school_id });

    if (!student) {
      return res.status(404).json({
        success: false,
        message: "Student not found",
      });
    }

    const assignments = await Assignment.find({
      classId: student.classId,
      schoolId: school_id,
      isPublished: true,
    })
      .populate("subjectId", "name")
      .populate("chapterId", "name")
      .populate("topicId", "name")
      .sort({ dueDate: 1 });

    // Attach submission status for this student
    const ids = assignments.map((a) => a._id);
    const submissions = await AssignmentSubmission.find({
      assignmentId: { $in: ids },
      studentId: student_id,
      schoolId: school_id,
    });

    const subMap = {};
    submissions.forEach((s) => {
      subMap[s.assignmentId.toString()] = s;
    });

    const data = assignments.map((a) => ({
      ...a.toObject(),
      mySubmission: subMap[a._id.toString()] || null,
    }));

    res.json({ success: true, data });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

/* ── GET SINGLE ASSIGNMENT (no answers revealed) ── */
export const getAssignmentForStudent = async (req, res) => {
  try {
    const { school_id } = req.user;

    const assignment = await Assignment.findOne({
      _id: req.params.id,
      schoolId: school_id,
      isPublished: true,
    })
      .populate("subjectId", "name")
      .populate("chapterId", "name")
      .populate("topicId", "name");

    if (!assignment) {
      return res
        .status(404)
        .json({ success: false, message: "Assignment not found" });
    }

    // Strip correct answers from MCQ before sending
    const safe = assignment.toObject();
    safe.questions = safe.questions.map((q) => ({
      ...q,
      options: q.options?.map((o) => ({ text: o.text, _id: o._id })),
    }));

    res.json({ success: true, data: safe });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

/* ── SUBMIT ASSIGNMENT ── */
export const submitAssignment = async (req, res) => {
  try {
    const { student_id, school_id } = req.user;
    const { answers, timeTakenSeconds } = req.body;

    if (!student_id || !school_id || !isValidObjectId(req.params.id)) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid submission request" });
    }
    if (!Array.isArray(answers)) {
      return res
        .status(400)
        .json({ success: false, message: "answers must be an array" });
    }

    const assignment = await Assignment.findOne({
      _id: req.params.id,
      schoolId: school_id,
      isPublished: true,
    });

    if (!assignment) {
      return res
        .status(404)
        .json({ success: false, message: "Assignment not found" });
    }

    const student = await Student.findOne({ _id: student_id, schoolId: school_id })
      .select("classId")
      .lean();
    if (!student) {
      return res
        .status(404)
        .json({ success: false, message: "Student not found" });
    }
    if (
      student.classId &&
      assignment.classId &&
      String(student.classId) !== String(assignment.classId)
    ) {
      return res.status(403).json({
        success: false,
        message: "This assignment is for a different class",
      });
    }

    // Check attempt limit
    const existingCount = await AssignmentSubmission.countDocuments({
      assignmentId: assignment._id,
      studentId: student_id,
      schoolId: school_id,
    });

    if (existingCount >= assignment.maxAttempts) {
      return res.status(400).json({
        success: false,
        message: `Max attempts (${assignment.maxAttempts}) reached`,
      });
    }

    // Deduplicate client answers by questionIndex and validate bounds so marks cannot be inflated
    const answersByIndex = new Map();
    for (const raw of answers) {
      const idx = Number(raw?.questionIndex);
      if (!Number.isInteger(idx) || idx < 0 || idx >= assignment.questions.length) {
        return res.status(400).json({
          success: false,
          message: "Invalid questionIndex in answers",
        });
      }
      if (!answersByIndex.has(idx)) answersByIndex.set(idx, raw);
    }

    // Auto-grade MCQ, build answer records (include every question in assignment order)
    let totalMarksAwarded = 0;
    let hasWrittenQuestions = false;
    const gradedAnswers = assignment.questions.map((question, idx) => {
      const ans = answersByIndex.get(idx) || {};
      const maxMarks = question.marks || 1;
      let isCorrect = null;
      let marksAwarded = 0;

      if (question.type === "mcq") {
        const correctIdx = (question.options || []).findIndex((o) => o.isCorrect);
        isCorrect =
          ans.selectedOptionIndex !== undefined &&
          ans.selectedOptionIndex !== null &&
          Number(ans.selectedOptionIndex) === correctIdx;
        marksAwarded = isCorrect ? maxMarks : 0;
      } else {
        hasWrittenQuestions = true;
      }

      totalMarksAwarded += marksAwarded;

      return {
        questionIndex: idx,
        questionText: question.text,
        questionType: question.type,
        selectedOptionIndex:
          question.type === "mcq" && ans.selectedOptionIndex !== undefined
            ? ans.selectedOptionIndex
            : null,
        textAnswer:
          question.type !== "mcq" && ans.textAnswer != null
            ? String(ans.textAnswer).slice(0, 20000)
            : "",
        isCorrect,
        marksAwarded,
        maxMarks,
      };
    });

    const totalMarks =
      assignment.totalMarks ||
      assignment.questions.reduce((s, q) => s + (q.marks || 1), 0);
    const percentage = totalMarks
      ? Math.round((totalMarksAwarded / totalMarks) * 100)
      : 0;

    const submission = await AssignmentSubmission.create({
      assignmentId: assignment._id,
      studentId: student_id,
      schoolId: school_id,
      answers: gradedAnswers,
      totalMarksAwarded,
      totalMarks,
      percentage,
      attemptNumber: existingCount + 1,
      timeTakenSeconds: timeTakenSeconds || null,
      status: hasWrittenQuestions ? "submitted" : "graded",
    });

    res.status(201).json({ success: true, data: submission });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

/* ── GET MY SUBMISSION REPORT ── */
export const getMySubmission = async (req, res) => {
  try {
    const { student_id, school_id } = req.user;
    if (!student_id || !school_id || !isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: "Invalid request" });
    }

    const submission = await AssignmentSubmission.findOne({
      assignmentId: req.params.id,
      studentId: student_id,
      schoolId: school_id,
    }).populate("assignmentId");

    if (!submission) {
      return res
        .status(404)
        .json({ success: false, message: "No submission found" });
    }

    // Re-attach correct answers for report
    const assignment = submission.assignmentId;
    const report = serializeSubmission(submission, assignment?.questions || []);

    res.json({ success: true, data: report });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

/* ── TEACHER: GET ALL SUBMISSIONS FOR AN ASSIGNMENT ── */
export const getAssignmentSubmissions = async (req, res) => {
  try {
    const user = req.user || {};
    if (!isTeacherOrAdmin(user) || !isValidObjectId(req.params.id)) {
      return res.status(403).json({ success: false, message: "Not authorized" });
    }

    const assignment = await Assignment.findOne(
      teacherAssignmentFilter(user, req.params.id),
    );

    if (!assignment) {
      return res
        .status(404)
        .json({ success: false, message: "Assignment not found" });
    }

    const submissions = await AssignmentSubmission.find({
      assignmentId: req.params.id,
      schoolId: user.school_id,
    }).populate("studentId", "firstName lastName rollNo studentId");

    const mappedSubmissions = submissions.map((doc) =>
      serializeSubmission(doc, assignment.questions || []),
    );
    // Preserve populated studentId object after serializeSubmission
    submissions.forEach((doc, i) => {
      mappedSubmissions[i].studentId = doc.studentId;
    });

    const totalStudents = submissions.length;
    const avgScore = totalStudents
      ? Math.round(
          submissions.reduce((s, r) => s + (r.percentage || 0), 0) /
            totalStudents,
        )
      : 0;
    const highest = totalStudents
      ? Math.max(...submissions.map((s) => s.percentage || 0))
      : 0;
    const lowest = totalStudents
      ? Math.min(...submissions.map((s) => s.percentage || 0))
      : 0;

    res.json({
      success: true,
      data: {
        assignment,
        submissions: mappedSubmissions,
        stats: { totalStudents, avgScore, highest, lowest },
      },
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

/* ── TEACHER: GET SINGLE STUDENT SUBMISSION DETAIL ── */
export const getStudentSubmissionDetail = async (req, res) => {
  try {
    const user = req.user || {};
    const { assignmentId, studentId } = req.params;

    if (
      !isTeacherOrAdmin(user) ||
      !isValidObjectId(assignmentId) ||
      !isValidObjectId(studentId)
    ) {
      return res.status(403).json({ success: false, message: "Not authorized" });
    }

    const assignment = await Assignment.findOne(
      teacherAssignmentFilter(user, assignmentId),
    );

    if (!assignment) {
      return res.status(404).json({ success: false, message: "Not found" });
    }

    const submission = await AssignmentSubmission.findOne({
      assignmentId,
      studentId,
      schoolId: user.school_id,
    }).populate("studentId", "firstName lastName rollNo studentId documents");

    if (!submission) {
      return res.status(404).json({ success: false, message: "No submission" });
    }

    const report = serializeSubmission(submission, assignment.questions || []);
    report.studentId = submission.studentId;

    res.json({ success: true, data: { assignment, submission: report } });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

/* ── TEACHER: GRADE SHORT / LONG ANSWER QUESTIONS ── */
export const gradeStudentSubmission = async (req, res) => {
  try {
    const user = req.user || {};
    const { assignmentId, studentId } = req.params;
    const { grades } = req.body || {};

    if (
      !isTeacherOrAdmin(user) ||
      !isValidObjectId(assignmentId) ||
      !isValidObjectId(studentId)
    ) {
      return res.status(403).json({ success: false, message: "Not authorized" });
    }
    if (!Array.isArray(grades) || !grades.length) {
      return res.status(400).json({
        success: false,
        message: "grades must be a non-empty array",
      });
    }

    const assignment = await Assignment.findOne(
      teacherAssignmentFilter(user, assignmentId),
    );
    if (!assignment) {
      return res
        .status(404)
        .json({ success: false, message: "Assignment not found" });
    }

    const submission = await AssignmentSubmission.findOne({
      assignmentId,
      studentId,
      schoolId: user.school_id,
    });
    if (!submission) {
      return res
        .status(404)
        .json({ success: false, message: "Submission not found" });
    }

    const questions = assignment.questions || [];
    const baseAnswers = buildEnrichedAnswers(submission.answers, questions);
    const seen = new Set();

    for (const entry of grades) {
      const idx = Number(entry?.questionIndex);
      if (!Number.isInteger(idx) || idx < 0 || idx >= questions.length) {
        return res.status(400).json({
          success: false,
          message: `Invalid questionIndex: ${entry?.questionIndex}`,
        });
      }
      if (seen.has(idx)) {
        return res.status(400).json({
          success: false,
          message: `Duplicate grade for questionIndex ${idx}`,
        });
      }
      seen.add(idx);

      const q = questions[idx];
      if (q.type === "mcq") {
        return res.status(400).json({
          success: false,
          message: "MCQ questions are auto-graded and cannot be manually graded",
        });
      }

      const rawMarks = entry?.marksAwarded;
      if (
        rawMarks === null ||
        rawMarks === undefined ||
        rawMarks === "" ||
        typeof rawMarks === "boolean"
      ) {
        return res.status(400).json({
          success: false,
          message: `marksAwarded is required for question ${idx + 1}`,
        });
      }
      const marks = Number(rawMarks);
      const maxMarks = q.marks || 1;
      if (!Number.isFinite(marks) || marks < 0 || marks > maxMarks) {
        return res.status(400).json({
          success: false,
          message: `marksAwarded for question ${idx + 1} must be between 0 and ${maxMarks}`,
        });
      }
      if (
        entry.isCorrect !== undefined &&
        typeof entry.isCorrect !== "boolean"
      ) {
        return res.status(400).json({
          success: false,
          message: `isCorrect must be a boolean for question ${idx + 1}`,
        });
      }

      const roundedMarks = Math.round(marks * 100) / 100;
      const target = baseAnswers[idx];
      target.marksAwarded = roundedMarks;
      target.isCorrect =
        typeof entry.isCorrect === "boolean" ? entry.isCorrect : roundedMarks > 0;
      target.maxMarks = maxMarks;
    }

    // Ensure any non-MCQ answer fields are normalized
    const normalizedAnswers = baseAnswers.map((ans, idx) => {
      const q = questions[idx];
      return {
        questionIndex: idx,
        questionText: ans.questionText || q.text,
        questionType: q.type,
        selectedOptionIndex:
          q.type === "mcq" ? (ans.selectedOptionIndex ?? null) : undefined,
        textAnswer: q.type !== "mcq" ? ans.textAnswer || "" : undefined,
        isCorrect:
          q.type === "mcq"
            ? Boolean(ans.isCorrect)
            : typeof ans.isCorrect === "boolean"
              ? ans.isCorrect
              : null,
        marksAwarded: Number(ans.marksAwarded || 0),
        maxMarks: q.marks || 1,
      };
    });

    const totalMarksAwarded =
      Math.round(
        normalizedAnswers.reduce((s, a) => s + (a.marksAwarded || 0), 0) * 100,
      ) / 100;
    const totalMarks =
      assignment.totalMarks ||
      questions.reduce((s, q) => s + (q.marks || 1), 0);
    const percentage = totalMarks
      ? Math.round((totalMarksAwarded / totalMarks) * 100)
      : 0;

    const allWrittenGraded = questions.every(
      (q, idx) =>
        q.type === "mcq" ||
        typeof normalizedAnswers[idx]?.isCorrect === "boolean",
    );

    submission.answers = normalizedAnswers;
    submission.totalMarksAwarded = totalMarksAwarded;
    submission.totalMarks = totalMarks;
    submission.percentage = percentage;
    submission.status = allWrittenGraded ? "graded" : "submitted";
    await submission.save();

    const saved = await AssignmentSubmission.findById(submission._id).populate(
      "studentId",
      "firstName lastName rollNo studentId documents",
    );
    const report = serializeSubmission(saved, questions);
    report.studentId = saved.studentId;

    res.json({
      success: true,
      message: allWrittenGraded
        ? "Submission graded successfully"
        : "Grades saved (some questions still pending review)",
      data: { assignment, submission: report },
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

/* ── TEACHER: GET ALL ASSIGNMENTS WITH SUBMISSION SUMMARY ── */
export const getTeacherAssignmentResults = async (req, res) => {
  try {
    const user = req.user || {};
    if (!isTeacherOrAdmin(user)) {
      return res.status(403).json({ success: false, message: "Not authorized" });
    }

    const query =
      user.role === "teacher_admin"
        ? { teacherId: user.teacher_id, schoolId: user.school_id }
        : { schoolId: user.school_id };
    const assignments = await Assignment.find(query)
      .populate("classId", "name")
      .populate("subjectId", "name")
      .sort({ createdAt: -1 });

    const withStats = await Promise.all(
      assignments.map(async (a) => {
        const subs = await AssignmentSubmission.find({
          assignmentId: a._id,
          schoolId: user.school_id,
        });
        const count = subs.length;
        const avg = count
          ? Math.round(subs.reduce((s, r) => s + (r.percentage || 0), 0) / count)
          : null;
        const pendingCount = subs.filter(
          (s) => s.status !== "graded",
        ).length;
        return {
          ...a.toObject(),
          submissionCount: count,
          avgScore: avg,
          pendingCount,
        };
      }),
    );

    res.json({ success: true, data: withStats });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

/* ── PARENT: GET ALL MY SUBMISSION HISTORY ── */
export const getMySubmissionHistory = async (req, res) => {
  try {
    const student_id = req.user?.student_id;

    if (!student_id) {
      return res
        .status(400)
        .json({ success: false, message: "student_id not found in token" });
    }

    if (!isValidObjectId(student_id)) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid student_id" });
    }

    const filter = { studentId: student_id };
    if (req.user?.school_id) filter.schoolId = req.user.school_id;

    const submissions = await AssignmentSubmission.find(filter)
      .populate({
        path: "assignmentId",
        select:
          "title totalMarks dueDate type subjectId chapterId classId questions",
        populate: [
          { path: "subjectId", select: "name" },
          { path: "chapterId", select: "name" },
          { path: "classId", select: "name" },
        ],
      })
      .sort({ submittedAt: -1 });

    const data = submissions.map((sub) => {
      const subObj = serializeSubmission(
        sub,
        sub.assignmentId?.questions || [],
      );
      return subObj;
    });

    res.json({ success: true, data });
  } catch (err) {
    console.error("getMySubmissionHistory error:", err);
    res.status(500).json({ success: false, message: err.message });
  }
};
