import express from "express";
import {
  createGroup,
  getMyGroups,
  getAllSchoolGroups,
  getGroupById,
  updateGroup,
  deleteGroup,
  addMembers,
  removeMembers,
  changeMemberRole,
} from "../controllers/groupController.js";

import {
  getGroupMembersResolved,
  getGroupSubjects,
  getGroupEvents,
  getGroupSyllabusTerms,
  getGroupSyllabusChapters,
  getGroupSyllabusTopics,
  getGroupSyllabusPdf,
  viewGroupSyllabusPdf,
  streamGroupChapterPdf,
  streamGroupMessageFile,
} from "../controllers/groupExtraController.js";

import { authMiddleware } from "../auth/auth.js";

const router = express.Router();

// All routes require authentication
router.use(authMiddleware);

// ─── Group routes ─────────────────────────────────────────────────────────────

// Create a new group (admin or teacher)
router.post("/", createGroup);

// My groups (all authenticated users)
router.get("/my-groups", getMyGroups);

// All school groups (admin only)
router.get("/school-groups", getAllSchoolGroups);

// Group details, members, subjects, events, files & embedded syllabus (members/admin)
router.get("/:id/members", getGroupMembersResolved);
router.get("/:id/subjects", getGroupSubjects);
router.get("/:id/events", getGroupEvents);
router.get("/:id/file-view", streamGroupMessageFile);
router.get("/:id/syllabus/terms", getGroupSyllabusTerms);
router.get("/:id/syllabus/chapters", getGroupSyllabusChapters);
router.get("/:id/syllabus/topics", getGroupSyllabusTopics);
router.get("/:id/syllabus/pdf", getGroupSyllabusPdf);
router.get("/:id/syllabus/pdf/view", viewGroupSyllabusPdf);
router.get(
  "/:id/syllabus/chapters/:chapterId/pdf-view",
  streamGroupChapterPdf,
);

// Single group
router.get("/:id", getGroupById);

// Update group
router.put("/:id", updateGroup);

// Archive / delete group
router.delete("/:id", deleteGroup);

// ─── Member management ────────────────────────────────────────────────────────

// Add members
router.post("/:id/members", addMembers);

// Remove members
router.delete("/:id/members", removeMembers);

// Change member role
router.patch('/:id/members/role', changeMemberRole);

export default router;
