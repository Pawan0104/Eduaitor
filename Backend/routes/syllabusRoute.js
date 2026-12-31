// routes/syllabusRoutes.js
import express from "express";
import {
  // Chapter routes
  createChapter,
  getChapters,
  streamSchoolChapterPdf,
  updateChapter,
  deleteChapter,
  reorderChapters,
  // Topic routes
  createTopic,
  getTopics,
  updateTopic,
  deleteTopic,
  reorderTopics,
  // Bulk fetch
  getSyllabusStructure,
  getCompleteSyllabus,
  // PDF syllabus
  getSyllabusPdf,
  viewSyllabusPdf,
  uploadSyllabusPdf,
  deleteSyllabusPdf,
} from "../controllers/syllabusController.js";
import { authMiddleware } from "../auth/auth.js";
import upload from "../middlewares/upload.js";

const router = express.Router();

// Staff-side syllabus roles only (never allow students/parents to mutate syllabus)
const requireSyllabusWrite = (req, res, next) => {
  const role = req.user?.role;
  if (["school_admin", "teacher_admin", "staff_admin", "super_admin"].includes(role)) {
    return next();
  }
  return res.status(403).json({
    success: false,
    message: "You are not allowed to modify syllabus",
  });
};

// ==================== SUPER ADMIN SYLLABUS ROUTES ====================
router.get("/complete/", authMiddleware, getCompleteSyllabus);

// ==================== SYLLABUS PDF (teacher / school / staff) ====================
router.get("/pdf", authMiddleware, getSyllabusPdf);
router.get("/pdf/view", authMiddleware, viewSyllabusPdf);
router.post(
  "/pdf",
  authMiddleware,
  requireSyllabusWrite,
  upload.single("pdf"),
  uploadSyllabusPdf,
);
router.delete("/pdf", authMiddleware, requireSyllabusWrite, deleteSyllabusPdf);

// ==================== CHAPTER ROUTES ====================
router.post("/chapters", authMiddleware, requireSyllabusWrite, createChapter);
router.get("/chapters", authMiddleware, getChapters);
router.get(
  "/chapters/:chapterId/pdf-view",
  authMiddleware,
  streamSchoolChapterPdf,
);
router.put("/chapters/:chapterId", authMiddleware, requireSyllabusWrite, updateChapter);
router.delete("/chapters/:chapterId", authMiddleware, requireSyllabusWrite, deleteChapter);
router.post("/chapters/reorder", authMiddleware, requireSyllabusWrite, reorderChapters);

// ==================== TOPIC ROUTES ====================
router.post("/topics", authMiddleware, requireSyllabusWrite, createTopic);
router.get("/topics", authMiddleware, getTopics);
router.put("/topics/:topicId", authMiddleware, requireSyllabusWrite, updateTopic);
router.delete("/topics/:topicId", authMiddleware, requireSyllabusWrite, deleteTopic);
router.post("/topics/reorder", authMiddleware, requireSyllabusWrite, reorderTopics);

// ==================== BULK ROUTES ====================
router.get("/structure", authMiddleware, getSyllabusStructure);

export default router;
