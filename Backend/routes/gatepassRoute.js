import express from "express";
import { authMiddleware, requireRoles } from "../auth/auth.js";
import checkModuleAccess from "../middlewares/checkModuleAccess.js";
import upload from "../middlewares/upload.js";
import {
  createGatePass,
  getMyGatePasses,
  getManageGatePasses,
  verifyGatePassCode,
  actionGatePass,
  cancelGatePass,
  regenerateGatePassOtp,
} from "../controllers/gatepassController.js";

const router = express.Router();

// ── PARENT ROUTES ─────────────────────────────────
// parent creates a gatepass request
router.post(
  "/",
  authMiddleware,
  upload.single("photo"),
  createGatePass
);

// parent sees their own gatepasses
router.get(
  "/my",
  authMiddleware,

  getMyGatePasses
);

// parent regenerates OTP for an approved gatepass (cooldown enforced)
router.post(
  "/my/:id/otp",
  authMiddleware,
  regenerateGatePassOtp
);

// school scans the barcode or enters the unique pickup code
router.post(
  "/verify",
  authMiddleware,
  requireRoles("school_admin", "staff_admin", "teacher_admin"),
  verifyGatePassCode
);

// parent cancels a pending gatepass
router.patch(
  "/:id/cancel",
  authMiddleware,
  cancelGatePass
);

// ── TEACHER / ADMIN / STAFF ROUTES ───────────────
// manage view — teacher sees their class, admin sees all
router.get(
  "/manage",
  authMiddleware,
  requireRoles("school_admin", "staff_admin", "teacher_admin"),
  getManageGatePasses
);

// approve or reject a gatepass
router.patch(
  "/:id/action",
  authMiddleware,
  requireRoles("school_admin", "staff_admin"),
  actionGatePass
);

export default router;