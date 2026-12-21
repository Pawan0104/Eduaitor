import express from "express";
import upload, { handleUploadError } from "../middlewares/upload.js";import { authMiddleware, requireRoles } from "../auth/auth.js";
import {
  createStudent,
  getStudents,
  getStudentDirectoryStats,
  getStudent,
  updateStudent,
  deleteStudent,
  getAllStudents,
  getStudentsByTeacher,
  getNextRollNo,
  getNextAdmissionNumber,
  getStudentDocuments,
  updateStudentDocumentMeta,
  deleteStudentDocument,
  getStudentsWithoutOptionalSubjects,
  assignOptionalSubjectsBulk,
} from "../controllers/studentController.js";
import uploadSpreadsheet from "../middlewares/uploadSpreadsheet.js";
import {
  bulkUploadStudents,
  downloadStudentTemplate,
  getStudentBulkUploadFields,
} from "../controllers/studentBulkController.js";

const router = express.Router();

const withUpload = (req, res, next) => {
  upload.any()(req, res, (err) => {
    if (err) return handleUploadError(err, req, res, next);
    next();
  });
};

/** Surface multer errors (size/type) as JSON instead of a generic 500. */
const withSpreadsheetUpload = (req, res, next) => {
  uploadSpreadsheet.single("file")(req, res, (err) => {
    if (err) return handleUploadError(err, req, res, next);
    next();
  });
};

/* SUPER ADMIN ROUTES */
router.get("/all/admin", authMiddleware, getAllStudents);

/* BULK UPLOAD ROUTES */
router.get(
  "/bulk-upload/fields",
  authMiddleware,
  getStudentBulkUploadFields,
);
router.get("/bulk-upload/template", authMiddleware, downloadStudentTemplate);
router.post(
  "/bulk-upload",
  authMiddleware,
  withSpreadsheetUpload,
  bulkUploadStudents,
);

/* STUDENT ROUTES */
router.post("/", authMiddleware, withUpload, createStudent);

router.get("/", authMiddleware, getStudents);

router.get("/teacher/my-students", authMiddleware, getStudentsByTeacher);

// Must stay above `/:id` so Express does not treat these as ids.
router.get("/stats", authMiddleware, getStudentDirectoryStats);
router.get("/documents", authMiddleware, getStudentDocuments);
router.get("/next-roll-no", authMiddleware, getNextRollNo);
router.get(
  "/next-admission-number",
  authMiddleware,
  getNextAdmissionNumber,
);

// Optional-subject bulk assignment (Optional Groups page).
router.get(
  "/optional/unassigned",
  authMiddleware,
  requireRoles("school_admin", "staff_admin"),
  getStudentsWithoutOptionalSubjects,
);
router.post(
  "/optional/assign",
  authMiddleware,
  requireRoles("school_admin", "staff_admin"),
  assignOptionalSubjectsBulk,
);

router.put("/:id", authMiddleware, withUpload, updateStudent);

router.put(
  "/:id/documents/:documentKey",
  authMiddleware,
  updateStudentDocumentMeta,
);

router.delete(
  "/:id/documents/:documentKey",
  authMiddleware,
  deleteStudentDocument,
);

router.get("/:id", authMiddleware, getStudent);

router.delete("/:id", authMiddleware, deleteStudent);

export default router;
