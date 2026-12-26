import express from "express";
import { authMiddleware } from "../auth/auth.js";
import upload, { handleUploadError } from "../middlewares/upload.js";
import {
  getAccountSettings,
  updateAccountSettings,
} from "../controllers/accountSettingsController.js";

const router = express.Router();

router.get("/settings", authMiddleware, getAccountSettings);
router.put(
  "/settings",
  authMiddleware,
  upload.single("photo"),
  handleUploadError,
  updateAccountSettings,
);

export default router;
