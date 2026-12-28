import jwt from "jsonwebtoken";
import Student from "../models/student.js";
import { enforceSubmoduleAccess } from "../utils/submoduleAccess.js";

export const authMiddleware = async (req, res, next) => {
  // The browser client always sends the current Bearer token. A stale httpOnly
  // cookie from a previous login must never override it.
  const token =
    req.headers.authorization?.split(" ")[1] || req.cookies?.token || "";

  if (!token) {
    return res.status(401).json({ message: "Not authenticated" });
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.user = decoded; // contains role, school_id etc

    // Immediately revoke access for students who have been marked inactive
    // (or deleted), rather than waiting for the 7-day JWT to expire.
    if (decoded?.role === "student_admin" && decoded?.student_id) {
      const studentStatus = await Student.findById(decoded.student_id)
        .setOptions({ skipSession: true })
        .select("isActive")
        .lean();
      if (!studentStatus || studentStatus.isActive === false) {
        return res.status(403).json({
          success: false,
          message: "Student account is inactive. Login access has been revoked.",
        });
      }
    }

    // Sub-module checks run after auth so every protected API route inherits
    // them without needing a separate guard on each router.
    return enforceSubmoduleAccess(req, res, next);
  } catch (err) {
    return res.status(401).json({ message: "Invalid token" });
  }
};

/** Require one of the given JWT roles (after authMiddleware). */
export const requireRoles =
  (...roles) =>
  (req, res, next) => {
    const role = req.user?.role;
    if (!role || !roles.includes(role)) {
      return res.status(403).json({
        success: false,
        message: "Access denied",
      });
    }
    next();
  };
