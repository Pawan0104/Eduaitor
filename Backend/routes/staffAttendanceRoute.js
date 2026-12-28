import express from "express";
import { authMiddleware } from "../auth/auth.js";
import checkModuleAccess from "../middlewares/checkModuleAccess.js";
import {
  getStaffAttendanceMeta,
  getStaffAttendanceDay,
  getStaffAttendanceRecords,
  biometricSyncStaffAttendance,
  saveStaffAttendance,
  updateStaffAttendance,
  getStaffAttendanceSummary,
  getMyStaffAttendanceToday,
  selfPunchStaffAttendance,
  getMyAttendanceRequests,
  submitAttendanceRequest,
  listAttendanceRequests,
  actionAttendanceRequest,
} from "../controllers/staffAttendanceController.js";

const router = express.Router();

router.get(
  "/meta",
  authMiddleware,
  checkModuleAccess("attendance"),
  getStaffAttendanceMeta,
);
router.get(
  "/day",
  authMiddleware,
  checkModuleAccess("attendance"),
  getStaffAttendanceDay,
);
router.get(
  "/records",
  authMiddleware,
  checkModuleAccess("attendance"),
  getStaffAttendanceRecords,
);
router.get(
  "/summary",
  authMiddleware,
  checkModuleAccess("attendance"),
  getStaffAttendanceSummary,
);
router.get(
  "/me/today",
  authMiddleware,
  checkModuleAccess("attendance"),
  getMyStaffAttendanceToday,
);
router.post(
  "/me/punch",
  authMiddleware,
  checkModuleAccess("attendance"),
  selfPunchStaffAttendance,
);
router.post(
  "/save",
  authMiddleware,
  checkModuleAccess("attendance"),
  saveStaffAttendance,
);
router.put(
  "/update",
  authMiddleware,
  checkModuleAccess("attendance"),
  updateStaffAttendance,
);
router.post(
  "/biometric-sync",
  authMiddleware,
  checkModuleAccess("attendance"),
  biometricSyncStaffAttendance,
);
router.get(
  "/requests",
  authMiddleware,
  checkModuleAccess("attendance"),
  listAttendanceRequests,
);
router.patch(
  "/requests/:id/action",
  authMiddleware,
  checkModuleAccess("attendance"),
  actionAttendanceRequest,
);
router.get(
  "/me/attendance-requests",
  authMiddleware,
  checkModuleAccess("attendance"),
  getMyAttendanceRequests,
);
router.post(
  "/me/attendance-request",
  authMiddleware,
  checkModuleAccess("attendance"),
  submitAttendanceRequest,
);

export default router;
