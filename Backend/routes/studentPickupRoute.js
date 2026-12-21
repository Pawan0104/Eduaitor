import express from "express";
import { authMiddleware } from "../auth/auth.js";
import checkModuleAccess from "../middlewares/checkModuleAccess.js";
import upload from "../middlewares/upload.js";
import {
  getParentPickupContacts,
  createPickupRequest,
  getMyPickupRequests,
  resendPickupOtp,
  cancelPickupRequest,
  approvePickupRequest,
  getPickupQueue,
  verifyPickupOtp,
  confirmTeacherHandover,
  reportPickupMismatch,
  confirmPickupExit,
  getPickupAdminStudents,
  getPickupAdminContacts,
  upsertPickupContact,
  updatePickupContact,
} from "../controllers/studentPickupController.js";

const router = express.Router();

// Student Pickup is a sub-workflow of Gate Pass, so it follows the same
// school module subscription and personal permissions.
router.use(authMiddleware, checkModuleAccess("gatepass"));

/* ── PARENT ─────────────────────────────────────── */
router.get("/contacts", getParentPickupContacts);
router.get("/my", getMyPickupRequests);
router.post("/", createPickupRequest);
router.post("/:id/resend-otp", resendPickupOtp);
router.patch("/:id/cancel", cancelPickupRequest);

/* ── SECURITY / ADMIN QUEUE ─────────────────────── */
router.get("/security/queue", getPickupQueue);
router.post("/:id/approve", approvePickupRequest);
router.post("/:id/verify-otp", verifyPickupOtp);
router.post("/:id/teacher-handover", confirmTeacherHandover);
router.post("/:id/mismatch", reportPickupMismatch);
router.post("/:id/release", confirmPickupExit);

/* ── ADMIN / RECEPTION MASTER DATA ──────────────── */
router.get("/admin/students", getPickupAdminStudents);
router.get("/admin/contacts", getPickupAdminContacts);
router.post(
  "/admin/contacts",
  upload.single("photo"),
  upsertPickupContact
);
router.patch(
  "/admin/contacts/:id",
  upload.single("photo"),
  updatePickupContact
);

export default router;
