import express from "express";

import {
  createSchool,
  getSchools,
  getSchool,
  updateSchool,
  deleteSchool,
  getMySchoolBranding,
  getMySchoolRazorpay,
  updateMySchoolProfile,
  updateMySchoolRazorpay,
  testMySchoolRazorpay,
} from "../controllers/schoolController.js";
import { importSchoolData } from "../controllers/schoolImportController.js";
import upload from "../middlewares/upload.js";
import { authMiddleware, requireRoles } from "../auth/auth.js";

const router = express.Router();

const superAdminOnly = [authMiddleware, requireRoles("super_admin")];

/* ROUTES — platform school management is Super Admin only */

router.post(
  "/",
  ...superAdminOnly,
  upload.single("school_logo"),
  createSchool,
);

router.get("/", ...superAdminOnly, getSchools);

router.get("/me/branding", authMiddleware, getMySchoolBranding);
router.put(
  "/me/profile",
  authMiddleware,
  requireRoles("school_admin"),
  upload.single("school_logo"),
  updateMySchoolProfile,
);
router.get("/me/razorpay", authMiddleware, getMySchoolRazorpay);
router.put("/me/razorpay", authMiddleware, updateMySchoolRazorpay);
router.post("/me/razorpay/test", authMiddleware, testMySchoolRazorpay);

router.get("/:id", ...superAdminOnly, getSchool);

router.put(
  "/:id",
  ...superAdminOnly,
  upload.single("school_logo"),
  updateSchool,
);

router.delete("/:id", ...superAdminOnly, deleteSchool);

const canImportSchoolData = (req, res, next) => {
  if (req.user?.role === "super_admin") return next();
  if (
    req.user?.role === "school_admin" &&
    String(req.user.school_id) === String(req.params.id)
  ) {
    return next();
  }
  return res.status(403).json({
    success: false,
    message: "You can import data only for your own school.",
  });
};

router.post("/:id/import", authMiddleware, canImportSchoolData, importSchoolData);

export default router;
