import Subject from "../models/subject.js";
import Class from "../models/class.js";

/* ── SUBJECT CODE HELPERS ── */
const cleanCode = (value) =>
  String(value || "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");

const baseCodeFromName = (name) => {
  const words = String(name || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!words.length) return "SUB";
  const raw = words.length > 1
    ? words.map((word) => word[0]).join("")
    : words[0].slice(0, 3);
  return cleanCode(raw) || "SUB";
};

const codeExists = async (schoolId, code, excludeId) => {
  const filter = { schoolId, code };
  if (excludeId) filter._id = { $ne: excludeId };
  return Subject.exists(filter);
};

const uniqueCodeFor = async (schoolId, name, excludeId) => {
  const base = baseCodeFromName(name);
  let candidate = base;
  let suffix = 1;
  while (await codeExists(schoolId, candidate, excludeId)) {
    candidate = `${base}${suffix}`;
    suffix += 1;
  }
  return candidate;
};

/* ── CREATE ── */
export const createSubject = async (req, res) => {
  try {
    const schoolId = req.user?.school_id;
    let { name, status, code } = req.body;

    if (!schoolId)
      return res.status(400).json({
        success: false,
        message: "schoolId is required",
      });

    name = name.trim();

    // Case-insensitive duplicate check
    const existing = await Subject.findOne({
      schoolId,
      name: { $regex: `^${name}$`, $options: "i" },
    });

    if (existing)
      return res.status(400).json({
        success: false,
        message: "Subject already exists in this school",
      });

    const requestedCode = cleanCode(code);
    if (requestedCode && (await codeExists(schoolId, requestedCode))) {
      return res.status(400).json({
        success: false,
        message: "Subject code already exists in this school",
      });
    }
    const finalCode = requestedCode || (await uniqueCodeFor(schoolId, name));

    const subject = await Subject.create({
      schoolId,
      name,
      status,
      code: finalCode,
    });

    res.status(201).json({
      success: true,
      message: "Subject created successfully",
      subject,
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};
/* ── GET ALL ── */
export const getSubjects = async (req, res) => {
  try {
    const schoolId = req.user?.school_id;

    if (!schoolId)
      return res
        .status(400)
        .json({ success: false, message: "schoolId is required" });

    // Only fetch subjects for this school
    const subjects = await Subject.find({ schoolId }).sort({ createdAt: -1 });

    const classes = await Class.find({ schoolId }) // ← filter by schoolId
      .populate("details.sectionId", "name")
      .select("name details");

    const result = subjects.map((sub) => {
      const subId = sub._id.toString();

      /*
        For each class, check each detail entry's subjects array.
        Collect unique class+section combos that use this subject.
      */
      const usedIn = [];

      classes.forEach((cls) => {
        (cls.details || []).forEach((detail) => {
          const hasSubject = detail.subjectTeachers?.some(
            (st) =>
              (typeof st.subjectId === "object"
                ? st.subjectId._id.toString()
                : st.subjectId.toString()) === subId,
          );

          if (hasSubject) {
            usedIn.push({
              _id: `${cls._id}_${detail._id}`,
              classId: cls._id,
              name: cls.name,
              section: detail.sectionId?.name || null,
              // display label e.g. "Class 1 - A" or "Class 1"
              label: detail.sectionId
                ? `${cls.name} - ${detail.sectionId.name}`
                : cls.name,
            });
          }
        });
      });

      return {
        _id: sub._id,
        name: sub.name,
        code: sub.code || "",
        status: sub.status,
        classCount: usedIn.length,
        classes: usedIn,
      };
    });

    res.status(200).json({ success: true, subjects: result });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

/* ── UPDATE ── */
export const updateSubject = async (req, res) => {
  try {
    const schoolId = req.user?.school_id;
    let { name, status, code } = req.body;

    if (!schoolId)
      return res.status(400).json({
        success: false,
        message: "schoolId is required",
      });

    const subject = await Subject.findOne({
      _id: req.params.id,
      schoolId,
    });

    if (!subject)
      return res.status(404).json({
        success: false,
        message: "Subject not found",
      });

    const finalName = name !== undefined ? String(name).trim() : subject.name;
    if (!finalName) {
      return res.status(400).json({
        success: false,
        message: "Subject name is required",
      });
    }

    const existing = await Subject.findOne({
      schoolId,
      name: { $regex: `^${finalName}$`, $options: "i" },
      _id: { $ne: subject._id },
    });

    if (existing)
      return res.status(400).json({
        success: false,
        message: "Subject name already exists in this school",
      });

    if (code !== undefined) {
      const requestedCode = cleanCode(code);
      if (requestedCode && (await codeExists(schoolId, requestedCode, subject._id))) {
        return res.status(400).json({
          success: false,
          message: "Subject code already exists in this school",
        });
      }
      subject.code = requestedCode || (await uniqueCodeFor(schoolId, finalName, subject._id));
    } else if (!subject.code) {
      subject.code = await uniqueCodeFor(schoolId, finalName, subject._id);
    }

    subject.name = finalName;
    subject.status = status || subject.status;

    await subject.save();

    res.status(200).json({
      success: true,
      message: "Subject updated successfully",
      subject,
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

/* ── DELETE ── */
export const deleteSubject = async (req, res) => {
  try {
    const schoolId = req.user?.school_id;

    if (!schoolId)
      return res.status(400).json({
        success: false,
        message: "schoolId is required",
      });

    const subject = await Subject.findOne({
      _id: req.params.id,
      schoolId,
    });

    if (!subject)
      return res.status(404).json({
        success: false,
        message: "Subject not found",
      });

    // Check usage in classes
    const isUsed = await Class.findOne({
      schoolId,
      "details.subjectTeachers.subjectId": subject._id,
    });

    if (isUsed) {
      return res.status(400).json({
        success: false,
        message: "Subject is used in classes and cannot be deleted",
      });
    }

    await subject.deleteOne();

    res.status(200).json({
      success: true,
      message: "Subject deleted successfully",
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

/* ── GET ALL FOR SUPER ADMIN ── */
export const getAllSubjects = async (req, res) => {
  try {
    if (req.user.role !== "super_admin") {
      return res.status(403).json({
        success: false,
        message: "Access denied",
      });
    }

    const schoolId = req.query.schoolId;

    if (!schoolId)
      return res
        .status(400)
        .json({ success: false, message: "schoolId is required" });

    // Only fetch subjects for this school
    const subjects = await Subject.find({ schoolId }).sort({ createdAt: -1 });

    const classes = await Class.find({ schoolId }) // ← filter by schoolId
      .populate("details.sectionId", "name")
      .select("name details");

    const result = subjects.map((sub) => {
      const subId = sub._id.toString();

      /*
        For each class, check each detail entry's subjects array.
        Collect unique class+section combos that use this subject.
      */
      const usedIn = [];

      classes.forEach((cls) => {
        (cls.details || []).forEach((detail) => {
          const hasSubject = detail.subjectTeachers?.some(
            (st) =>
              (typeof st.subjectId === "object"
                ? st.subjectId._id.toString()
                : st.subjectId.toString()) === subId,
          );

          if (hasSubject) {
            usedIn.push({
              _id: `${cls._id}_${detail._id}`,
              classId: cls._id,
              name: cls.name,
              section: detail.sectionId?.name || null,
              // display label e.g. "Class 1 - A" or "Class 1"
              label: detail.sectionId
                ? `${cls.name} - ${detail.sectionId.name}`
                : cls.name,
            });
          }
        });
      });

      return {
        _id: sub._id,
        name: sub.name,
        code: sub.code || "",
        status: sub.status,
        classCount: usedIn.length,
        classes: usedIn,
      };
    });

    res.status(200).json({ success: true, subjects: result });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};
