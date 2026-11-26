import express from "express";
import {
  saveTimetable,
  getTimetable,
  getClassTimetablePreview,
  markTeacherAbsent,
  getTeacherDaySchedule,
  getDayTeacherBusyMap,
  assignProxyTeacher,
} from "../controllers/timetableController.js";
import {
  downloadTimetableTemplate,
  bulkUploadTimetable,
} from "../controllers/timetableBulkController.js";
import {
  listShifts,
  createShift,
  updateShift,
  deleteShift,
  listSchoolPeriods,
  createSchoolPeriod,
  updateSchoolPeriod,
  deleteSchoolPeriod,
  getClassPeriods,
  saveClassPeriods,
  copyClassPeriods,
  getTimetableBuild,
  getTeacherTimetable,
  getAllocationReport,
  getVacantTeachers,
  getDailyAllotment,
  saveDailyAllotment,
} from "../controllers/timetableMasterController.js";
import { authMiddleware } from "../auth/auth.js";
import uploadSpreadsheet from "../middlewares/uploadSpreadsheet.js";

const router = express.Router();

router.get(
  "/bulk-upload/template",
  authMiddleware,
  downloadTimetableTemplate,
);
router.post(
  "/bulk-upload",
  authMiddleware,
  uploadSpreadsheet.single("file"),
  bulkUploadTimetable,
);

/* Reference timetable masters — registered before the /:classId catch-all. */
router.get("/shifts", authMiddleware, listShifts);
router.post("/shifts", authMiddleware, createShift);
router.put("/shifts/:id", authMiddleware, updateShift);
router.delete("/shifts/:id", authMiddleware, deleteShift);

router.get("/school-periods", authMiddleware, listSchoolPeriods);
router.post("/school-periods", authMiddleware, createSchoolPeriod);
router.put("/school-periods/:id", authMiddleware, updateSchoolPeriod);
router.delete("/school-periods/:id", authMiddleware, deleteSchoolPeriod);

router.get("/class-periods", authMiddleware, getClassPeriods);
router.post("/class-periods", authMiddleware, saveClassPeriods);
router.post("/class-periods/copy", authMiddleware, copyClassPeriods);

router.get("/build", authMiddleware, getTimetableBuild);
router.get("/reports/teacher", authMiddleware, getTeacherTimetable);
router.get("/reports/allocation", authMiddleware, getAllocationReport);
router.get("/reports/vacant", authMiddleware, getVacantTeachers);
router.get("/daily", authMiddleware, getDailyAllotment);
router.post("/daily/assign", authMiddleware, saveDailyAllotment);

router.post("/save", authMiddleware, saveTimetable);
router.get("/teacher-schedule", authMiddleware, getTeacherDaySchedule);
// Registered before the "/:classId" catch-all below.
router.get("/proxy-busy-map", authMiddleware, getDayTeacherBusyMap);
router.post("/proxy-assign", authMiddleware, assignProxyTeacher);
router.get("/preview/:classId", authMiddleware, getClassTimetablePreview);
router.get("/:classId", authMiddleware, getTimetable);
router.post("/teacher-absent", markTeacherAbsent);

export default router;
