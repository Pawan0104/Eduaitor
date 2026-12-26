/**
 * HTTP layer for the independent Fee Management ("Fee Pro") module.
 * All business rules live in feeProService.js.
 */
import {
  FeeProError,
  applyAdvance,
  archiveStructure,
  assessLateFees,
  assignStudents,
  collectFee,
  createConcession,
  createDiscountRule,
  createHead,
  createRefund,
  createStructure,
  deleteHead,
  deleteStructure,
  getDashboard,
  getDiscountSettings,
  getLedger,
  getLateFeePolicy,
  getMeta,
  getParentFeeProSummary,
  getAdmissionFeeSetting,
  getStructureForClass,
  setAdmissionFeeSetting,
  setDiscountSettings,
  setLateFeePolicy,
  getReceipt,
  getReport,
  getStudentFeeSummary,
  listAssignments,
  listConcessions,
  listDiscountApplications,
  listDiscountRules,
  listHeads,
  listInstallments,
  listLateFeeAssessments,
  listRefunds,
  listStructures,
  listTransactions,
  publishStructure,
  quoteDiscounts,
  reactivateStructure,
  requestDiscountApplication,
  reviewConcession,
  reviewDiscountApplication,
  reviewRefund,
  updateHead,
  updateDiscountRule,
  updateStructure,
  waiveLateFee,
} from "../services/feeProService.js";
import {
  cancelAdditionalFee,
  createAdditionalFee,
  deleteAdditionalFee,
  generateAdditionalFee,
  getAdditionalFee,
  getAdditionalFeeReport,
  listAdditionalFees,
  previewAdditionalFee,
  publishAdditionalFee,
  setAdditionalParticipation,
  updateAdditionalFee,
} from "../services/feeProAdditionalService.js";

const asyncHandler = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch((error) => {
    if (error instanceof FeeProError) {
      return res.status(error.status).json({ success: false, message: error.message });
    }
    if (error?.code === 11000) {
      return res.status(409).json({ success: false, message: "A record with these values already exists." });
    }
    if (error?.name === "ValidationError" || error?.name === "CastError") {
      return res.status(400).json({ success: false, message: "Invalid input." });
    }
    console.error("[fee-pro] unhandled error:", { name: error?.name, message: error?.message });
    return res.status(500).json({ success: false, message: "Fee request failed." });
  });

const ok = (res, data, message = "Success", status = 200) =>
  res.status(status).json({ success: true, message, data });

export const meta = asyncHandler(async (req, res) => ok(res, await getMeta(req)));
export const dashboard = asyncHandler(async (req, res) => ok(res, await getDashboard(req)));
export const admissionSettingGet = asyncHandler(async (req, res) => ok(res, await getAdmissionFeeSetting(req)));
export const admissionSettingSet = asyncHandler(async (req, res) => ok(res, await setAdmissionFeeSetting(req, req.body || {}), "Admission fee source updated"));
export const structureForClass = asyncHandler(async (req, res) => ok(res, await getStructureForClass(req, req.query)));

export const headsList = asyncHandler(async (req, res) => ok(res, await listHeads(req, req.query)));
export const headsCreate = asyncHandler(async (req, res) => ok(res, await createHead(req, req.body || {}), "Fee head created", 201));
export const headsUpdate = asyncHandler(async (req, res) => ok(res, await updateHead(req, req.params.id, req.body || {}), "Fee head updated"));
export const headsDelete = asyncHandler(async (req, res) => ok(res, await deleteHead(req, req.params.id), "Fee head deleted"));

export const structuresList = asyncHandler(async (req, res) => ok(res, await listStructures(req, req.query)));
export const structuresCreate = asyncHandler(async (req, res) => ok(res, await createStructure(req, req.body || {}), "Fee structure created", 201));
export const structuresUpdate = asyncHandler(async (req, res) => ok(res, await updateStructure(req, req.params.id, req.body || {}), "Fee structure updated"));
export const structuresPublish = asyncHandler(async (req, res) => ok(res, await publishStructure(req, req.params.id), "Fee structure published"));
export const structuresArchive = asyncHandler(async (req, res) => ok(res, await archiveStructure(req, req.params.id), "Fee structure archived"));
export const structuresReactivate = asyncHandler(async (req, res) => ok(res, await reactivateStructure(req, req.params.id), "Fee structure reactivated as draft"));
export const structuresDelete = asyncHandler(async (req, res) => ok(res, await deleteStructure(req, req.params.id), "Fee structure deleted"));

export const assignmentsAssign = asyncHandler(async (req, res) => ok(res, await assignStudents(req, req.body || {}), "Fees assigned"));
export const assignmentsList = asyncHandler(async (req, res) => ok(res, await listAssignments(req, req.query)));
export const installmentsList = asyncHandler(async (req, res) => ok(res, await listInstallments(req, req.query)));
export const studentSummary = asyncHandler(async (req, res) => ok(res, await getStudentFeeSummary(req, req.params.studentId)));

export const collectionsCreate = asyncHandler(async (req, res) => ok(res, await collectFee(req, req.body || {}), "Fee collected", 201));
export const transactionsList = asyncHandler(async (req, res) => ok(res, await listTransactions(req, req.query)));
export const receiptsGet = asyncHandler(async (req, res) => ok(res, await getReceipt(req, req.params.id)));
export const ledgerList = asyncHandler(async (req, res) => ok(res, await getLedger(req, req.query)));

export const concessionsCreate = asyncHandler(async (req, res) => ok(res, await createConcession(req, req.body || {}), "Concession requested", 201));
export const concessionsReview = asyncHandler(async (req, res) => ok(res, await reviewConcession(req, req.params.id, req.body || {}), "Concession reviewed"));
export const concessionsList = asyncHandler(async (req, res) => ok(res, await listConcessions(req, req.query)));

export const refundsCreate = asyncHandler(async (req, res) => ok(res, await createRefund(req, req.body || {}), "Refund requested", 201));
export const refundsReview = asyncHandler(async (req, res) => ok(res, await reviewRefund(req, req.params.id, req.body || {}), "Refund reviewed"));
export const refundsList = asyncHandler(async (req, res) => ok(res, await listRefunds(req, req.query)));

export const reportsGet = asyncHandler(async (req, res) => ok(res, await getReport(req, req.query)));
export const advanceApply = asyncHandler(async (req, res) => ok(res, await applyAdvance(req, req.body || {}), "Advance applied"));
export const parentFeeProSummaryGet = asyncHandler(async (req, res) => ok(res, await getParentFeeProSummary(req)));

export const lateFeePolicyGet = asyncHandler(async (req, res) => ok(res, await getLateFeePolicy(req)));
export const lateFeePolicySet = asyncHandler(async (req, res) => ok(res, await setLateFeePolicy(req, req.body || {}), "Late fee policy saved"));
export const lateFeeAssess = asyncHandler(async (req, res) => ok(res, await assessLateFees(req, req.body || {}), "Late fees assessed"));
export const lateFeeAssessmentsList = asyncHandler(async (req, res) => ok(res, await listLateFeeAssessments(req, req.query)));
export const lateFeeWaive = asyncHandler(async (req, res) => ok(res, await waiveLateFee(req, req.params.id, req.body || {}), "Late fee waived"));

export const discountRulesList = asyncHandler(async (req, res) => ok(res, await listDiscountRules(req, req.query)));
export const discountSettingsGet = asyncHandler(async (req, res) => ok(res, await getDiscountSettings(req)));
export const discountSettingsSet = asyncHandler(async (req, res) => ok(res, await setDiscountSettings(req, req.body || {}), "Discount limits saved"));
export const discountRulesCreate = asyncHandler(async (req, res) => ok(res, await createDiscountRule(req, req.body || {}), "Discount rule created", 201));
export const discountRulesUpdate = asyncHandler(async (req, res) => ok(res, await updateDiscountRule(req, req.params.id, req.body || {}), "Discount rule updated"));
export const discountQuote = asyncHandler(async (req, res) => ok(res, await quoteDiscounts(req, req.body || {})));
export const discountApplicationsList = asyncHandler(async (req, res) => ok(res, await listDiscountApplications(req, req.query)));
export const discountApplicationRequest = asyncHandler(async (req, res) => ok(res, await requestDiscountApplication(req, req.body || {}), "Discount requested", 201));
export const discountApplicationReview = asyncHandler(async (req, res) => ok(res, await reviewDiscountApplication(req, req.params.id, req.body || {}), "Discount application reviewed"));

export const additionalFeesList = asyncHandler(async (req, res) => ok(res, await listAdditionalFees(req, req.query || {})));
export const additionalFeesCreate = asyncHandler(async (req, res) => ok(res, await createAdditionalFee(req, req.body || {}), "Additional fee saved as draft", 201));
export const additionalFeesGet = asyncHandler(async (req, res) => ok(res, await getAdditionalFee(req, req.params.id)));
export const additionalFeesUpdate = asyncHandler(async (req, res) => ok(res, await updateAdditionalFee(req, req.params.id, req.body || {}), "Draft updated"));
export const additionalFeesDelete = asyncHandler(async (req, res) => ok(res, await deleteAdditionalFee(req, req.params.id), "Draft deleted"));
export const additionalFeesPreview = asyncHandler(async (req, res) => ok(res, await previewAdditionalFee(req, req.params.id)));
export const additionalFeesPublish = asyncHandler(async (req, res) => ok(res, await publishAdditionalFee(req, req.params.id), "Additional fee published"));
export const additionalFeesGenerate = asyncHandler(async (req, res) => ok(res, await generateAdditionalFee(req, req.params.id), "Demands generated"));
export const additionalFeesParticipation = asyncHandler(async (req, res) => ok(res, await setAdditionalParticipation(req, req.params.id, req.body || {}), "Participation recorded"));
export const additionalFeesCancel = asyncHandler(async (req, res) => ok(res, await cancelAdditionalFee(req, req.params.id, req.body || {}), "Additional fee cancelled"));
export const additionalFeesReport = asyncHandler(async (req, res) => ok(res, await getAdditionalFeeReport(req, req.query || {})));
