// controllers/syllabusController.js
import Topic from "../models/topic.js";
import Chapter from "../models/chapter.js";
import Class from "../models/class.js";
import Subject from "../models/subject.js";
import SyllabusPdf from "../models/syllabusPdf.js";
import { uploadToCloudinary } from "../utils/uploadToCloudinary.js";
import cloudinary from "../middlewares/cloudinary.js";
import Term from "../models/Term.js";
import mongoose from "mongoose";
import {
  resolveChapterPdfUrl,
  streamPdfFromUrl,
} from "../utils/streamChapterPdf.js";

const isValidObjectId = (value) =>
  mongoose.Types.ObjectId.isValid(String(value || ""));

const assertSchoolRefs = async (
  res,
  schoolId,
  { classId, subjectId, termId, chapterId } = {},
) => {
  const idFields = { classId, subjectId, termId, chapterId };
  for (const [key, val] of Object.entries(idFields)) {
    if (val !== undefined && val !== null && val !== "" && !isValidObjectId(val)) {
      res.status(400).json({ success: false, message: `Invalid ${key}` });
      return false;
    }
  }
  if (classId && !(await Class.exists({ _id: classId, schoolId }))) {
    res.status(404).json({ success: false, message: "Class not found in your school" });
    return false;
  }
  if (subjectId && !(await Subject.exists({ _id: subjectId, schoolId }))) {
    res.status(404).json({ success: false, message: "Subject not found in your school" });
    return false;
  }
  if (termId && !(await Term.exists({ _id: termId, schoolId }))) {
    res.status(404).json({ success: false, message: "Term not found in your school" });
    return false;
  }
  if (chapterId && !(await Chapter.exists({ _id: chapterId, schoolId }))) {
    res.status(404).json({ success: false, message: "Chapter not found in your school" });
    return false;
  }
  return true;
};

// ==================== CHAPTER CONTROLLERS ====================

export const createChapter = async (req, res) => {
  try {
    const schoolId = req.user?.school_id;
    const {
      classId,
      subjectId,
      termId,
      name,
      description,
      content,
      learningOutcomes,
    } = req.body;

    if (!schoolId || !classId || !subjectId || !name || !String(name).trim()) {
      return res.status(400).json({
        success: false,
        message: "schoolId, classId, subjectId, and name are required",
      });
    }
    if (!termId) {
      return res.status(400).json({
        success: false,
        message: "termId is required",
      });
    }
    if (!(await assertSchoolRefs(res, schoolId, { classId, subjectId, termId }))) {
      return;
    }

    // Get max order for this subject
    const maxOrder = await Chapter.findOne(
      { schoolId, classId, subjectId, termId },
      { order: 1 },
    ).sort({ order: -1 });

    const newChapter = new Chapter({
      schoolId,
      classId,
      subjectId,
      name,
      termId,
      description: description || "",
      content: content || description || "",
      learningOutcomes: learningOutcomes || [],
      order: (maxOrder?.order || 0) + 1,
    });

    await newChapter.save();

    res.status(201).json({
      success: true,
      message: "Chapter created successfully",
      chapter: newChapter,
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

export const getChapters = async (req, res) => {
  try {
    const schoolId = req.user?.school_id;
    const { classId, subjectId, termId } = req.query;

    if (!schoolId || !classId || !subjectId) {
      return res.status(400).json({
        success: false,
        message: "schoolId, classId, and subjectId are required",
      });
    }
    if (!termId) {
      return res.status(400).json({
        success: false,
        message: "TermId is required",
      });
    }
    if (!isValidObjectId(classId) || !isValidObjectId(subjectId) || !isValidObjectId(termId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid classId, subjectId or termId",
      });
    }

    const chapters = await Chapter.find({
      schoolId,
      classId,
      subjectId,
      termId,
      status: "active",
    }).sort({ order: 1, createdAt: 1 });

    res.json({ success: true, chapters });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

/**
 * GET /syllabus/chapters/:chapterId/pdf-view
 * Streams school chapter PDF (uploaded or NCERT) for in-app viewing.
 */
export const streamSchoolChapterPdf = async (req, res) => {
  try {
    const schoolId = req.user?.school_id;
    const { chapterId } = req.params;
    if (!schoolId || !chapterId || !isValidObjectId(chapterId)) {
      return res.status(400).json({
        success: false,
        message: "Valid chapterId is required",
      });
    }

    const chapter = await Chapter.findOne({
      _id: chapterId,
      schoolId,
    }).lean();
    if (!chapter) {
      return res
        .status(404)
        .json({ success: false, message: "Chapter not found" });
    }

    const pdfUrl = resolveChapterPdfUrl(chapter);
    if (!pdfUrl) {
      return res
        .status(404)
        .json({ success: false, message: "No PDF linked to this chapter" });
    }

    await streamPdfFromUrl(res, pdfUrl, {
      publicId: chapter.pdf?.public_id,
      fileName: chapter.pdf?.name || `${chapter.name || "chapter"}.pdf`,
      download: req.query.download === "1",
    });
  } catch (err) {
    console.error("streamSchoolChapterPdf:", err);
    if (!res.headersSent) {
      res.status(500).json({
        success: false,
        message: err.message || "Failed to load PDF",
      });
    }
  }
};

export const updateChapter = async (req, res) => {
  try {
    const schoolId = req.user?.school_id;
    const { chapterId } = req.params;
    const { name, description, content, learningOutcomes, termId } = req.body;

    if (!schoolId || !chapterId || !isValidObjectId(chapterId)) {
      return res.status(400).json({
        success: false,
        message: "Valid chapterId is required",
      });
    }
    if (termId !== undefined && termId !== null && termId !== "") {
      if (!(await assertSchoolRefs(res, schoolId, { termId }))) return;
    }

    const updates = {};
    if (name !== undefined) {
      if (!String(name).trim()) {
        return res.status(400).json({ success: false, message: "Chapter name cannot be empty" });
      }
      updates.name = String(name).trim();
    }
    if (Array.isArray(learningOutcomes)) {
      updates.learningOutcomes = learningOutcomes.map((x) => String(x)).filter(Boolean);
    }
    if (termId) updates.termId = termId;
    if (description !== undefined) updates.description = description;
    if (content !== undefined) updates.content = content;
    else if (description !== undefined) updates.content = description;

    const chapter = await Chapter.findOneAndUpdate(
      { _id: chapterId, schoolId },
      { $set: updates },
      {
        new: true,
        runValidators: true,
      },
    );

    if (!chapter) {
      return res.status(404).json({
        success: false,
        message: "Chapter not found",
      });
    }

    res.json({
      success: true,
      message: "Chapter updated successfully",
      chapter,
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

export const deleteChapter = async (req, res) => {
  try {
    const schoolId = req.user?.school_id;
    const { chapterId } = req.params;

    if (!schoolId || !chapterId || !isValidObjectId(chapterId)) {
      return res.status(400).json({
        success: false,
        message: "Valid chapterId is required",
      });
    }

    const owned = await Chapter.findOne({ _id: chapterId, schoolId }).select("_id").lean();
    if (!owned) {
      return res.status(404).json({
        success: false,
        message: "Chapter not found",
      });
    }

    // Delete chapter and all associated topics (scoped to school)
    await Topic.deleteMany({ chapterId, schoolId });
    await Chapter.deleteOne({ _id: chapterId, schoolId });

    res.json({
      success: true,
      message: "Chapter deleted successfully",
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

export const reorderChapters = async (req, res) => {
  try {
    const schoolId = req.user?.school_id;
    const { chapters } = req.body; // Array of {id, order}

    if (!schoolId || !Array.isArray(chapters) || chapters.length > 500) {
      return res.status(400).json({
        success: false,
        message: "chapters should be an array (max 500 items)",
      });
    }
    for (const ch of chapters) {
      if (!isValidObjectId(ch?.id) || !Number.isFinite(Number(ch?.order))) {
        return res.status(400).json({ success: false, message: "Each item needs a valid id and numeric order" });
      }
    }

    // Bulk update orders (scoped to school)
    await Promise.all(
      chapters.map((ch) =>
        Chapter.updateOne({ _id: ch.id, schoolId }, { $set: { order: Number(ch.order) } }),
      ),
    );

    res.json({
      success: true,
      message: "Chapters reordered successfully",
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// ==================== TOPIC CONTROLLERS ====================

export const createTopic = async (req, res) => {
  try {
    const schoolId = req.user?.school_id;
    const {
      chapterId,
      subjectId,
      classId,
      name,
      content,
      difficultyLevel,
      keywords,
      pageFrom,
      pageTo,
    } = req.body;

    if (!schoolId || !chapterId || !subjectId || !classId || !name || !String(name).trim()) {
      return res.status(400).json({
        success: false,
        message:
          "schoolId, chapterId, subjectId, classId, and name are required",
      });
    }
    if (!(await assertSchoolRefs(res, schoolId, { chapterId }))) {
      return;
    }
    const parentChapter = await Chapter.findOne({ _id: chapterId, schoolId })
      .select("classId subjectId")
      .lean();
    if (!parentChapter) {
      return res.status(404).json({ success: false, message: "Chapter not found in your school" });
    }

    // Get max order for this chapter
    const maxOrder = await Topic.findOne(
      { schoolId, chapterId },
      { order: 1 },
    ).sort({
      order: -1,
    });

    const parsePage = (value) => {
      if (value === undefined || value === null || value === "") return null;
      const n = Number(value);
      if (!Number.isFinite(n) || n < 1) return null;
      return Math.floor(n);
    };

    const newTopic = new Topic({
      schoolId,
      chapterId,
      subjectId: parentChapter.subjectId || subjectId,
      classId: parentChapter.classId || classId,
      name: String(name).trim(),
      content: content || "",
      pageFrom: parsePage(pageFrom),
      pageTo: parsePage(pageTo),
      difficultyLevel: difficultyLevel || "medium",
      keywords: keywords || [],
    });

    newTopic.order = (maxOrder?.order || 0) + 1;
    await newTopic.save();

    res.status(201).json({
      success: true,
      message: "Topic created successfully",
      topic: newTopic,
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

export const getTopics = async (req, res) => {
  try {
    const schoolId = req.user?.school_id;
    const { chapterId } = req.query;

    if (!schoolId || !chapterId || !isValidObjectId(chapterId)) {
      return res.status(400).json({
        success: false,
        message: "Valid chapterId is required",
      });
    }

    const topics = await Topic.find({
      schoolId,
      chapterId,
      status: "active",
    }).sort({ order: 1 });

    res.json({ success: true, topics });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

export const updateTopic = async (req, res) => {
  try {
    const schoolId = req.user?.school_id;
    const { topicId } = req.params;
    const { name, content, difficultyLevel, keywords, pageFrom, pageTo } =
      req.body;

    if (!schoolId || !topicId || !isValidObjectId(topicId)) {
      return res.status(400).json({
        success: false,
        message: "Valid topicId is required",
      });
    }

    const parsePage = (value) => {
      if (value === undefined || value === null || value === "") return null;
      const n = Number(value);
      if (!Number.isFinite(n) || n < 1) return null;
      return Math.floor(n);
    };

    const updates = {};
    if (name !== undefined) {
      if (!String(name).trim()) {
        return res.status(400).json({ success: false, message: "Topic name cannot be empty" });
      }
      updates.name = String(name).trim();
    }
    if (content !== undefined) updates.content = content;
    if (difficultyLevel !== undefined) updates.difficultyLevel = difficultyLevel;
    if (Array.isArray(keywords)) updates.keywords = keywords.map((x) => String(x)).filter(Boolean);
    if (pageFrom !== undefined) updates.pageFrom = parsePage(pageFrom);
    if (pageTo !== undefined) updates.pageTo = parsePage(pageTo);

    const topic = await Topic.findOneAndUpdate({ _id: topicId, schoolId }, { $set: updates }, {
      new: true,
      runValidators: true,
    });

    if (!topic) {
      return res.status(404).json({
        success: false,
        message: "Topic not found",
      });
    }

    res.json({
      success: true,
      message: "Topic updated successfully",
      topic,
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

export const deleteTopic = async (req, res) => {
  try {
    const schoolId = req.user?.school_id;
    const { topicId } = req.params;

    if (!schoolId || !topicId || !isValidObjectId(topicId)) {
      return res.status(400).json({
        success: false,
        message: "Valid topicId is required",
      });
    }

    const deleted = await Topic.findOneAndDelete({ _id: topicId, schoolId });
    if (!deleted) {
      return res.status(404).json({ success: false, message: "Topic not found" });
    }

    res.json({
      success: true,
      message: "Topic deleted successfully",
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

export const reorderTopics = async (req, res) => {
  try {
    const schoolId = req.user?.school_id;
    const { topics } = req.body; // Array of {id, order}

    if (!schoolId || !Array.isArray(topics) || topics.length > 500) {
      return res.status(400).json({
        success: false,
        message: "topics should be an array (max 500 items)",
      });
    }
    for (const t of topics) {
      if (!isValidObjectId(t?.id) || !Number.isFinite(Number(t?.order))) {
        return res.status(400).json({ success: false, message: "Each item needs a valid id and numeric order" });
      }
    }

    await Promise.all(
      topics.map((t) =>
        Topic.updateOne({ _id: t.id, schoolId }, { $set: { order: Number(t.order) } }),
      ),
    );

    res.json({
      success: true,
      message: "Topics reordered successfully",
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// ==================== BULK FETCH ====================

export const getSyllabusStructure = async (req, res) => {
  try {
    const schoolId = req.user?.role === "super_admin" ? req.query.schoolId : req.user?.school_id;
    const { classId, subjectId } = req.query;

    if (!schoolId || !classId || !subjectId) {
      return res.status(400).json({
        success: false,
        message: "schoolId, classId, and subjectId are required",
      });
    }
    if (!isValidObjectId(classId) || !isValidObjectId(subjectId)) {
      return res.status(400).json({ success: false, message: "Invalid classId or subjectId" });
    }

    const chapters = await Chapter.find({
      schoolId,
      classId,
      subjectId,
      status: "active",
    }).sort({ order: 1, createdAt: 1 });

    const chapterIds = chapters.map((ch) => ch._id);
    const topics = await Topic.find({
      schoolId,
      chapterId: { $in: chapterIds },
      status: "active",
    }).sort({ chapterId: 1, order: 1 });

    // Structure data
    const structure = chapters.map((chapter) => ({
      ...chapter.toObject(),
      topics: topics.filter(
        (t) => t.chapterId.toString() === chapter._id.toString(),
      ),
    }));

    res.json({
      success: true,
      structure,
      totalChapters: chapters.length,
      totalTopics: topics.length,
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// fetch all syllabus data for super admin
export const getCompleteSyllabus = async (req, res) => {
  try {
    if (req.user.role !== "super_admin") {
      return res.status(403).json({
        success: false,
        message: "Access denied",
      });
    }

    const schoolId = req.query.schoolId;

    const classes = await Class.find({ schoolId }).lean();

    const classesWithData = await Promise.all(
      classes.map(async (classItem) => {
        // Step 1: Get unique subject IDs for this class
        const subjectIds = [
          ...new Map(
            classItem.details
              .flatMap((section) =>
                section.subjectTeachers?.map((st) => st.subjectId),
              )
              .filter(Boolean)
              .map((id) => [id.toString(), id]),
          ).values(),
        ];

        // Step 2: Fetch subjects + chapters for this class in parallel
        const [subjects, allChapters] = await Promise.all([
          Subject.find({ _id: { $in: subjectIds } }).lean(),
          Chapter.find({
            classId: classItem._id, // ← scoped to this class
            subjectId: { $in: subjectIds },
          }).lean(),
        ]);

        // Step 3: Fetch all topics for those chapters in one query
        const chapterIds = allChapters.map((c) => c._id);
        const allTopics = await Topic.find({
          classId: classItem._id, // ← scoped to this class
          chapterId: { $in: chapterIds },
        }).lean();

        // Step 4: Group topics by chapterId in memory
        const topicsByChapter = allTopics.reduce((acc, topic) => {
          const key = topic.chapterId.toString();
          if (!acc[key]) acc[key] = [];
          acc[key].push(topic);
          return acc;
        }, {});

        // Step 5: Group chapters by subjectId in memory
        const chaptersBySubject = allChapters.reduce((acc, chapter) => {
          const key = chapter.subjectId.toString();
          const topics = topicsByChapter[chapter._id.toString()] || [];
          const chapterWithTopics = {
            ...chapter,
            topics,
            topicCount: topics.length,
          };
          if (!acc[key]) acc[key] = [];
          acc[key].push(chapterWithTopics);
          return acc;
        }, {});

        // Step 6: Attach chapters to each subject
        const subjectsWithData = subjects.map((subject) => {
          const chapters = chaptersBySubject[subject._id.toString()] || [];
          return {
            ...subject,
            chapters,
            chapterCount: chapters.length,
          };
        });

        return {
          ...classItem,
          subjects: subjectsWithData,
          subjectCount: subjects.length,
        };
      }),
    );

    res.status(200).json({
      success: true,
      data: { classes: classesWithData },
    });
  } catch (error) {
    console.error("Syllabus fetch error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to fetch syllabus",
      error: error.message,
    });
  }
};

// ==================== SYLLABUS PDF UPLOAD ====================

const deleteSyllabusPdfFromCloud = async (publicId) => {
  if (!publicId) return;
  try {
    // PDFs are stored with resource_type "image" (same as notifications)
    await cloudinary.uploader.destroy(publicId, { resource_type: "image" });
  } catch (err) {
    console.error("Syllabus PDF cloud delete:", err.message);
  }
};

/** GET /syllabus/pdf?classId=&subjectId=&termId= */
export const getSyllabusPdf = async (req, res) => {
  try {
    const schoolId = req.user?.school_id;
    const { classId, subjectId, termId } = req.query;

    if (!schoolId || !classId || !subjectId || !termId) {
      return res.status(400).json({
        success: false,
        message: "classId, subjectId and termId are required",
      });
    }
    if (!isValidObjectId(classId) || !isValidObjectId(subjectId) || !isValidObjectId(termId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid classId, subjectId or termId",
      });
    }

    const doc = await SyllabusPdf.findOne({
      schoolId,
      classId,
      subjectId,
      termId,
    }).lean();

    return res.json({
      success: true,
      data: doc || null,
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

/** GET /syllabus/pdf/view?classId=&subjectId=&termId= — streams the PDF inline (never 401s on Cloudinary) */
export const viewSyllabusPdf = async (req, res) => {
  try {
    const schoolId = req.user?.school_id;
    const { classId, subjectId, termId } = req.query;
    if (!schoolId || !classId || !subjectId || !termId) {
      return res.status(400).json({
        success: false,
        message: "classId, subjectId and termId are required",
      });
    }
    if (!isValidObjectId(classId) || !isValidObjectId(subjectId) || !isValidObjectId(termId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid classId, subjectId or termId",
      });
    }
    const doc = await SyllabusPdf.findOne({
      schoolId,
      classId,
      subjectId,
      termId,
    }).lean();
    if (!doc?.pdf?.url) {
      return res.status(404).json({ success: false, message: "Syllabus PDF not found" });
    }
    await streamPdfFromUrl(res, doc.pdf.url, {
      publicId: doc.pdf.public_id,
      fileName: doc.pdf.name || "syllabus.pdf",
      download: req.query.download === "1",
    });
  } catch (err) {
    console.error("viewSyllabusPdf:", err);
    if (!res.headersSent) {
      res.status(500).json({ success: false, message: err.message || "Failed to load syllabus PDF" });
    }
  }
};

/** POST /syllabus/pdf  multipart: pdf + classId, subjectId, termId */
export const uploadSyllabusPdf = async (req, res) => {
  try {
    const schoolId = req.user?.school_id;
    const { classId, subjectId, termId } = req.body;
    const file = req.file;

    if (!schoolId) {
      return res.status(403).json({
        success: false,
        message: "School not identified",
      });
    }
    if (!classId || !subjectId || !termId) {
      return res.status(400).json({
        success: false,
        message: "classId, subjectId and termId are required",
      });
    }
    if (!file) {
      return res.status(400).json({
        success: false,
        message: "PDF file is required",
      });
    }
    if (file.mimetype !== "application/pdf") {
      return res.status(400).json({
        success: false,
        message: "Only PDF files are allowed",
      });
    }
    if (!(await assertSchoolRefs(res, schoolId, { classId, subjectId, termId }))) {
      return;
    }

    const uploaded = await uploadToCloudinary(
      file,
      "syllabus/pdfs",
      "image",
    );

    const existing = await SyllabusPdf.findOne({
      schoolId,
      classId,
      subjectId,
      termId,
    });

    if (existing?.pdf?.public_id) {
      await deleteSyllabusPdfFromCloud(existing.pdf.public_id);
    }

    const pdfPayload = {
      url: uploaded.url,
      public_id: uploaded.public_id,
      name: file.originalname || "syllabus.pdf",
      type: file.mimetype,
    };

    const doc = await SyllabusPdf.findOneAndUpdate(
      { schoolId, classId, subjectId, termId },
      {
        $set: {
          pdf: pdfPayload,
          uploadedBy: req.user?._id || req.user?.teacher_id || null,
          uploadedByRole: req.user?.role || "",
        },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    );

    return res.status(201).json({
      success: true,
      message: existing
        ? "Syllabus PDF replaced successfully"
        : "Syllabus PDF uploaded successfully",
      data: doc,
    });
  } catch (err) {
    console.error("uploadSyllabusPdf:", err);
    return res.status(500).json({
      success: false,
      message: err.message || "Failed to upload syllabus PDF",
    });
  }
};

/** DELETE /syllabus/pdf?classId=&subjectId=&termId= */
export const deleteSyllabusPdf = async (req, res) => {
  try {
    const schoolId = req.user?.school_id;
    const { classId, subjectId, termId } = req.query;

    if (!schoolId || !classId || !subjectId || !termId) {
      return res.status(400).json({
        success: false,
        message: "classId, subjectId and termId are required",
      });
    }
    if (!isValidObjectId(classId) || !isValidObjectId(subjectId) || !isValidObjectId(termId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid classId, subjectId or termId",
      });
    }

    const doc = await SyllabusPdf.findOneAndDelete({
      schoolId,
      classId,
      subjectId,
      termId,
    });

    if (!doc) {
      return res.status(404).json({
        success: false,
        message: "No syllabus PDF found",
      });
    }

    await deleteSyllabusPdfFromCloud(doc.pdf?.public_id);

    return res.json({
      success: true,
      message: "Syllabus PDF deleted",
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};
