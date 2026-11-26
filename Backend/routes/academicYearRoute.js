import express from "express";
import { authMiddleware, requireRoles } from "../auth/auth.js";
import {
  getAcademicYears,
  createAcademicYear,
  updateAcademicYear,
  activateAcademicYear,
  getAcademicYearUsage,
  getAcademicYearEnrollments,
  deleteAcademicYear,
  assignExistingToSession,
  setAcademicYearStatus,
  promoteStudentsToSession,
} from "../controllers/academicYearController.js";

const router = express.Router();

const admins = requireRoles("school_admin", "staff_admin", "super_admin");

router.get("/", authMiddleware, getAcademicYears);

router.post(
  "/promote",
  authMiddleware,
  admins,
  promoteStudentsToSession
);

router.post("/", authMiddleware, admins, createAcademicYear);

router.put("/:id", authMiddleware, admins, updateAcademicYear);

router.post("/:id/activate", authMiddleware, admins, activateAcademicYear);

router.post("/:id/status", authMiddleware, admins, setAcademicYearStatus);

router.get("/:id/usage", authMiddleware, admins, getAcademicYearUsage);

router.get(
  "/:id/enrollments",
  authMiddleware,
  admins,
  getAcademicYearEnrollments
);

router.post(
  "/:id/assign-existing",
  authMiddleware,
  admins,
  assignExistingToSession
);

router.delete("/:id", authMiddleware, admins, deleteAcademicYear);

export default router;
