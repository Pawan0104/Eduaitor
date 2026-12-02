/**
 * Isolated Fee Management (New) router. Legacy fee routes are untouched.
 * All routes require school/staff admin and the "fees" module subscription.
 */
import express from "express";

import {
  approveFeeNewAssignment,
  approveFeeNewDiscountApproval,
  approveFeeNewRefund,
  bulkAssignFeeNewAssignments,
  assignFeeStudentGroupsBulk,
  assignFeeStudentToGroup,
  cancelFeeNewConcession,
  cancelFeeNewReceipt,
  createCategory,
  createFeeNewConcession,
  createFeeNewDiscountApproval,
  createCollection,
  createDiscountRule,
  createEnrollment,
  createFeeNewAssignment,
  createFeeNewRefund,
  createGroup,
  createHead,
  createPlan,
  archiveFeeStructure,
  createStructure,
  deleteCategory,
  deleteDiscountRule,
  deleteEnrollment,
  deleteFeeStructure,
  deleteGroup,
  deleteHead,
  deletePlan,
  generateFeeNewDues,
  generateFeeStudentGroups,
  getAssignment,
  getAudit,
  getFeeNewDiscountApproval,
  getFeeStudentGroupSettings,
  getLedger,
  getMeta,
  getReceipt,
  getReports,
  getStructure,
  listAssignments,
  listCategories,
  listCollections,
  listConcessions,
  listFeeNewDiscountApprovals,
  listDiscountRules,
  listDues,
  listEnrollments,
  listFeeStudentGroupStudents,
  listFeeStudentGroups,
  listGroups,
  listHeads,
  listPlans,
  listRefunds,
  listStructures,
  publishFeeStructure,
  reconcileFeeStudentGroups,
  rejectFeeNewDiscountApproval,
  rejectFeeNewRefund,
  restoreFeeStructure,
  reviseStructure,
  seedFeeNewDemoData,
  updateFeeStudentGroupSettings,
  updateFeeStudentPreferences,
  updateFeeNewAssignment,
  updateFeeNewConcession,
  updateCategory,
  updateDiscountRule,
  updateEnrollment,
  updateGroup,
  updateHead,
  updatePaymentModes,
  updatePlan,
  updateStructure,
  verifyFeeNewDiscountApproval,
} from "../controllers/feeNewController.js";
import { authMiddleware, requireRoles } from "../auth/auth.js";
import checkModuleAccess from "../middlewares/checkModuleAccess.js";

const router = express.Router();

// No super_admin bypass: this module is school/staff only.
router.use(
  authMiddleware,
  requireRoles("school_admin", "staff_admin"),
  checkModuleAccess("fees"),
);

/** Idempotent sample-data loader (static route, before any :id routes). */
router.post("/demo/seed", seedFeeNewDemoData);

/** Meta / dropdowns (school scoped, sanitized). */
router.get("/meta", getMeta);
router.put("/settings/payment-modes", updatePaymentModes);

/** Masters: categories. */
router.get("/categories", listCategories);
router.post("/categories", createCategory);
router.put("/categories/:id", updateCategory);
router.delete("/categories/:id", deleteCategory);

/** Masters: school-wide fee groups used as structure targets. */
router.get("/groups", listGroups);
router.post("/groups", createGroup);
router.put("/groups/:id", updateGroup);
router.delete("/groups/:id", deleteGroup);

/** Class-wise student groups + automatic fee automation. */
router.get("/student-groups", listFeeStudentGroups);
router.post("/student-groups/generate", generateFeeStudentGroups);
router.get("/student-groups/settings", getFeeStudentGroupSettings);
router.put("/student-groups/settings", updateFeeStudentGroupSettings);
router.get("/student-groups/students", listFeeStudentGroupStudents);
router.post("/student-groups/assign-bulk", assignFeeStudentGroupsBulk);
router.post("/student-groups/reconcile", reconcileFeeStudentGroups);
router.post(
  "/student-groups/students/:studentId/assign",
  assignFeeStudentToGroup,
);
router.put(
  "/student-groups/students/:studentId/preferences",
  updateFeeStudentPreferences,
);

/** Masters: heads. */
router.get("/heads", listHeads);
router.post("/heads", createHead);
router.put("/heads/:id", updateHead);
router.delete("/heads/:id", deleteHead);

/** Structure versions: draft creation/edit + immutable publish/revise. */
router.get("/structures", listStructures);
router.post("/structures", createStructure);
router.get("/structures/:id", getStructure);
router.put("/structures/:id", updateStructure);
router.post("/structures/:id/revise", reviseStructure);
router.post("/structures/:id/publish", publishFeeStructure);
router.post("/structures/:id/archive", archiveFeeStructure);
router.post("/structures/:id/restore", restoreFeeStructure);
router.delete("/structures/:id", deleteFeeStructure);

/** Installment plans. */
router.get("/plans", listPlans);
router.post("/plans", createPlan);
router.put("/plans/:id", updatePlan);
router.delete("/plans/:id", deletePlan);

/** Discount rules. */
router.get("/discount-rules", listDiscountRules);
router.post("/discount-rules", createDiscountRule);
router.put("/discount-rules/:id", updateDiscountRule);
router.delete("/discount-rules/:id", deleteDiscountRule);

/** Approval trail for custom / one-off discounts used during collection. */
router.get("/discount-approvals", listFeeNewDiscountApprovals);
router.post("/discount-approvals", createFeeNewDiscountApproval);
router.get("/discount-approvals/:id", getFeeNewDiscountApproval);
router.post("/discount-approvals/:id/approve", approveFeeNewDiscountApproval);
router.post("/discount-approvals/:id/verify", verifyFeeNewDiscountApproval);
router.post("/discount-approvals/:id/reject", rejectFeeNewDiscountApproval);

/** One-off concessions granted to an individual student. */
router.get("/concessions", listConcessions);
router.post("/concessions", createFeeNewConcession);
router.put("/concessions/:id", updateFeeNewConcession);
router.post("/concessions/:id/cancel", cancelFeeNewConcession);

/** Transport / hostel enrollments. */
router.get("/enrollments", listEnrollments);
router.post("/enrollments", createEnrollment);
router.put("/enrollments/:id", updateEnrollment);
router.delete("/enrollments/:id", deleteEnrollment);

/** Fee assignments. */
router.get("/assignments", listAssignments);
router.post("/assignments", createFeeNewAssignment);
router.post("/assignments/bulk", bulkAssignFeeNewAssignments);
router.get("/assignments/:id", getAssignment);
router.post("/assignments/:id/approve", approveFeeNewAssignment);
router.put("/assignments/:id", updateFeeNewAssignment);

/** Dues. */
router.post("/dues/generate", generateFeeNewDues);
router.get("/dues", listDues);

/** Ledger. */
router.get("/ledger/:studentId", getLedger);

/** Collections / receipts. */
router.post("/collections", createCollection);
router.get("/collections", listCollections);
router.get("/receipts/:id", getReceipt);
router.post("/receipts/:id/cancel", cancelFeeNewReceipt);

/** Refunds / reversals. */
router.post("/refunds", createFeeNewRefund);
router.get("/refunds", listRefunds);
router.post("/refunds/:id/approve", approveFeeNewRefund);
router.post("/refunds/:id/reject", rejectFeeNewRefund);

/** Reports / audit. */
router.get("/reports", getReports);
router.get("/audit", getAudit);

export default router;
