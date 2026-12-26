/**
 * Independent Fee Management ("Fee Pro") router.
 * Mounted at /api/fee-pro and kept separate from /api/fees and /api/fee-new.
 */
import express from "express";
import { authMiddleware, requireRoles } from "../auth/auth.js";
import checkModuleAccess from "../middlewares/checkModuleAccess.js";
import {
  additionalFeesCancel,
  additionalFeesCreate,
  additionalFeesDelete,
  additionalFeesGenerate,
  additionalFeesGet,
  additionalFeesList,
  additionalFeesParticipation,
  additionalFeesPreview,
  additionalFeesPublish,
  additionalFeesReport,
  additionalFeesUpdate,
  advanceApply,
  admissionSettingGet,
  admissionSettingSet,
  assignmentsAssign,
  assignmentsList,
  collectionsCreate,
  concessionsCreate,
  concessionsList,
  concessionsReview,
  dashboard,
  discountApplicationRequest,
  discountApplicationReview,
  discountApplicationsList,
  discountQuote,
  discountRulesCreate,
  discountRulesList,
  discountRulesUpdate,
  discountSettingsGet,
  discountSettingsSet,
  structuresDelete,
  headsCreate,
  headsDelete,
  headsList,
  headsUpdate,
  installmentsList,
  lateFeeAssess,
  lateFeeAssessmentsList,
  lateFeePolicyGet,
  lateFeePolicySet,
  lateFeeWaive,
  ledgerList,
  meta,
  structuresReactivate,
  receiptsGet,
  refundsCreate,
  refundsList,
  refundsReview,
  reportsGet,
  structuresArchive,
  structuresCreate,
  structuresList,
  structuresPublish,
  structuresUpdate,
  structureForClass,
  studentSummary,
  transactionsList,
} from "../controllers/feeProController.js";
import {
  transportAssign,
  transportAssignmentsList,
  transportBusesCreate,
  transportBusesUpdate,
  transportChange,
  transportDiscontinue,
  transportImport,
  transportRatesList,
  transportRoutesCreate,
  transportRoutesList,
  transportRoutesUpdate,
  transportStopsCreate,
  transportStopsUpdate,
  transportStudentGet,
} from "../controllers/feeProTransportController.js";

const router = express.Router();

router.use(
  authMiddleware,
  requireRoles("school_admin", "staff_admin"),
  checkModuleAccess("fees"),
);

router.get("/meta", meta);
router.get("/dashboard", dashboard);
router.get("/admission-setting", admissionSettingGet);
router.put("/admission-setting", admissionSettingSet);
router.get("/structure-for-class", structureForClass);

router.get("/heads", headsList);
router.post("/heads", headsCreate);
router.put("/heads/:id", headsUpdate);
router.delete("/heads/:id", headsDelete);

router.get("/structures", structuresList);
router.post("/structures", structuresCreate);
router.put("/structures/:id", structuresUpdate);
router.post("/structures/:id/publish", structuresPublish);
router.post("/structures/:id/archive", structuresArchive);
router.post("/structures/:id/reactivate", structuresReactivate);
router.delete("/structures/:id", structuresDelete);

router.post("/assignments/assign", assignmentsAssign);
router.get("/assignments", assignmentsList);
router.get("/installments", installmentsList);
router.get("/students/:studentId/summary", studentSummary);

router.post("/collections", collectionsCreate);
router.get("/transactions", transactionsList);
router.get("/receipts/:id", receiptsGet);
router.get("/ledger", ledgerList);
router.post("/advance/apply", advanceApply);

router.get("/concessions", concessionsList);
router.post("/concessions", concessionsCreate);
router.post("/concessions/:id/review", concessionsReview);

router.get("/refunds", refundsList);
router.post("/refunds", refundsCreate);
router.post("/refunds/:id/review", refundsReview);

router.get("/reports", reportsGet);

/* Additional Fee demands (mid-session charges) */
router.get("/additional-fees", additionalFeesList);
router.post("/additional-fees", additionalFeesCreate);
router.get("/additional-fees/report", additionalFeesReport);
router.get("/additional-fees/:id", additionalFeesGet);
router.put("/additional-fees/:id", additionalFeesUpdate);
router.delete("/additional-fees/:id", additionalFeesDelete);
router.get("/additional-fees/:id/preview", additionalFeesPreview);
router.post("/additional-fees/:id/publish", additionalFeesPublish);
router.post("/additional-fees/:id/generate", additionalFeesGenerate);
router.post("/additional-fees/:id/participation", additionalFeesParticipation);
router.post("/additional-fees/:id/cancel", additionalFeesCancel);

/* Centralized Discount Master */
router.get("/discount-rules", discountRulesList);
router.post("/discount-rules", discountRulesCreate);
router.put("/discount-rules/:id", discountRulesUpdate);
router.post("/discounts/quote", discountQuote);
router.get("/discount-settings", discountSettingsGet);
router.put("/discount-settings", discountSettingsSet);
router.get("/discount-applications", discountApplicationsList);
router.post("/discount-applications", discountApplicationRequest);
router.post("/discount-applications/:id/review", discountApplicationReview);

/* Late fee policy, assessment and waiver */
router.get("/late-fee-policy", lateFeePolicyGet);
router.put("/late-fee-policy", lateFeePolicySet);
router.post("/late-fee/assess", lateFeeAssess);
router.get("/late-fee/assessments", lateFeeAssessmentsList);
router.post("/late-fee/assessments/:id/waive", lateFeeWaive);

/* Transport Master + student transport assignment */
router.get("/transport/routes", transportRoutesList);
router.post("/transport/import", transportImport);
router.post("/transport/routes", transportRoutesCreate);
router.put("/transport/routes/:id", transportRoutesUpdate);
router.post("/transport/buses", transportBusesCreate);
router.put("/transport/buses/:id", transportBusesUpdate);
router.post("/transport/stops", transportStopsCreate);
router.put("/transport/stops/:id", transportStopsUpdate);
router.get("/transport/stops/:id/rates", transportRatesList);
router.get("/transport/assignments", transportAssignmentsList);
router.get("/transport/students/:studentId", transportStudentGet);
router.post("/transport/assign", transportAssign);
router.post("/transport/change", transportChange);
router.post("/transport/discontinue", transportDiscontinue);

export default router;
