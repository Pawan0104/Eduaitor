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
  getLateFeePolicy,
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
  updateLateFeePolicy,
  updatePaymentModes,
  updatePlan,
  updateStructure,
  verifyFeeNewDiscountApproval,
} from "../controllers/feeNewController.js";
import { authMiddleware, requireRoles } from "../auth/auth.js";
import checkModuleAccess from "../middlewares/checkModuleAccess.js";
import { requireFeePermission } from "../middlewares/requireFeePermission.js";

const router = express.Router();

// No super_admin bypass: this module is school/staff only.
router.use(
  authMiddleware,
  requireRoles("school_admin", "staff_admin"),
  checkModuleAccess("fees"),
  requireFeePermission("view"),
);

/** Idempotent sample-data loader (static route, before any :id routes). */
router.post("/demo/seed", requireFeePermission("configure"), seedFeeNewDemoData);

/** Meta / dropdowns (school scoped, sanitized). */
router.get("/meta", getMeta);
router.put("/settings/payment-modes", requireFeePermission("configure"), updatePaymentModes);
router.get("/late-fee-policy", getLateFeePolicy);
router.put("/late-fee-policy", requireFeePermission("configure"), updateLateFeePolicy);

/** Masters: categories. */
router.get("/categories", listCategories);
router.post("/categories", requireFeePermission("configure"), createCategory);
router.put("/categories/:id", requireFeePermission("configure"), updateCategory);
router.delete("/categories/:id", requireFeePermission("configure"), deleteCategory);

/** Masters: school-wide fee groups used as structure targets. */
router.get("/groups", listGroups);
router.post("/groups", requireFeePermission("configure"), createGroup);
router.put("/groups/:id", requireFeePermission("configure"), updateGroup);
router.delete("/groups/:id", requireFeePermission("configure"), deleteGroup);

/** Class-wise student groups + automatic fee automation. */
router.get("/student-groups", listFeeStudentGroups);
router.post("/student-groups/generate", requireFeePermission("configure"), generateFeeStudentGroups);
router.get("/student-groups/settings", getFeeStudentGroupSettings);
router.put("/student-groups/settings", requireFeePermission("configure"), updateFeeStudentGroupSettings);
router.get("/student-groups/students", listFeeStudentGroupStudents);
router.post("/student-groups/assign-bulk", requireFeePermission("assign"), assignFeeStudentGroupsBulk);
router.post("/student-groups/reconcile", requireFeePermission("assign"), reconcileFeeStudentGroups);
router.post(
  "/student-groups/students/:studentId/assign",
  requireFeePermission("assign"),
  assignFeeStudentToGroup,
);
router.put(
  "/student-groups/students/:studentId/preferences",
  requireFeePermission("assign"),
  updateFeeStudentPreferences,
);

/** Masters: heads. */
router.get("/heads", listHeads);
router.post("/heads", requireFeePermission("configure"), createHead);
router.put("/heads/:id", requireFeePermission("configure"), updateHead);
router.delete("/heads/:id", requireFeePermission("configure"), deleteHead);

/** Structure versions: draft creation/edit + immutable publish/revise. */
router.get("/structures", listStructures);
router.post("/structures", requireFeePermission("configure"), createStructure);
router.get("/structures/:id", getStructure);
router.put("/structures/:id", requireFeePermission("configure"), updateStructure);
router.post("/structures/:id/revise", requireFeePermission("configure"), reviseStructure);
router.post("/structures/:id/publish", requireFeePermission("configure"), publishFeeStructure);
router.post("/structures/:id/archive", requireFeePermission("configure"), archiveFeeStructure);
router.post("/structures/:id/restore", requireFeePermission("configure"), restoreFeeStructure);
router.delete("/structures/:id", requireFeePermission("configure"), deleteFeeStructure);

/** Installment plans. */
router.get("/plans", listPlans);
router.post("/plans", requireFeePermission("configure"), createPlan);
router.put("/plans/:id", requireFeePermission("configure"), updatePlan);
router.delete("/plans/:id", requireFeePermission("configure"), deletePlan);

/** Discount rules. */
router.get("/discount-rules", listDiscountRules);
router.post("/discount-rules", requireFeePermission("configure"), createDiscountRule);
router.put("/discount-rules/:id", requireFeePermission("configure"), updateDiscountRule);
router.delete("/discount-rules/:id", requireFeePermission("configure"), deleteDiscountRule);

/** Approval trail for custom / one-off discounts used during collection. */
router.get("/discount-approvals", listFeeNewDiscountApprovals);
router.post("/discount-approvals", requireFeePermission("assign"), createFeeNewDiscountApproval);
router.get("/discount-approvals/:id", getFeeNewDiscountApproval);
router.post("/discount-approvals/:id/approve", requireFeePermission("approve"), approveFeeNewDiscountApproval);
router.post("/discount-approvals/:id/verify", requireFeePermission("approve"), verifyFeeNewDiscountApproval);
router.post("/discount-approvals/:id/reject", requireFeePermission("approve"), rejectFeeNewDiscountApproval);

/** One-off concessions granted to an individual student. */
router.get("/concessions", listConcessions);
router.post("/concessions", requireFeePermission("assign"), createFeeNewConcession);
router.put("/concessions/:id", requireFeePermission("assign"), updateFeeNewConcession);
router.post("/concessions/:id/cancel", requireFeePermission("refund"), cancelFeeNewConcession);

/** Transport / hostel enrollments. */
router.get("/enrollments", listEnrollments);
router.post("/enrollments", requireFeePermission("configure"), createEnrollment);
router.put("/enrollments/:id", requireFeePermission("configure"), updateEnrollment);
router.delete("/enrollments/:id", requireFeePermission("configure"), deleteEnrollment);

/** Fee assignments. */
router.get("/assignments", listAssignments);
router.post("/assignments", requireFeePermission("assign"), createFeeNewAssignment);
router.post("/assignments/bulk", requireFeePermission("assign"), bulkAssignFeeNewAssignments);
router.get("/assignments/:id", getAssignment);
router.post("/assignments/:id/approve", requireFeePermission("approve"), approveFeeNewAssignment);
router.put("/assignments/:id", requireFeePermission("assign"), updateFeeNewAssignment);

/** Dues. */
router.post("/dues/generate", requireFeePermission("assign"), generateFeeNewDues);
router.get("/dues", listDues);

/** Ledger. */
router.get("/ledger/:studentId", getLedger);

/** Collections / receipts. */
router.post("/collections", requireFeePermission("collect"), createCollection);
router.get("/collections", listCollections);
router.get("/receipts/:id", getReceipt);
router.post("/receipts/:id/cancel", requireFeePermission("refund"), cancelFeeNewReceipt);

/** Refunds / reversals. */
router.post("/refunds", requireFeePermission("refund"), createFeeNewRefund);
router.get("/refunds", listRefunds);
router.post("/refunds/:id/approve", requireFeePermission("refund"), approveFeeNewRefund);
router.post("/refunds/:id/reject", requireFeePermission("refund"), rejectFeeNewRefund);

/** Reports / audit. */
router.get("/reports", getReports);
router.get("/audit", requireFeePermission("audit"), getAudit);

export default router;
