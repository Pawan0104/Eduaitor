/**
 * Independent Fee Management ("Fee Pro") data layer.
 *
 * This module intentionally does not import or reuse any legacy/fee-new model.
 * Collections are prefixed `feepro` so the existing fee system and its records
 * stay untouched.
 */
import mongoose from "mongoose";

const { Schema } = mongoose;
const schoolId = {
  type: Schema.Types.ObjectId,
  ref: "School",
  required: true,
  index: true,
};

const FREQUENCIES = ["one_time", "monthly", "quarterly", "half_yearly", "yearly"];
const STATUS = {
  structure: ["Draft", "Published", "Archived"],
  installment: ["pending", "upcoming", "partial", "paid", "overdue", "cancelled"],
  transaction: ["settled", "cancelled"],
  approval: ["pending", "approved", "rejected", "cancelled"],
};

/* ── Fee head ─────────────────────────────────────────────────────────── */
const feeProHeadSchema = new Schema(
  {
    schoolId,
    name: { type: String, required: true, trim: true },
    code: { type: String, trim: true, default: "" },
    category: { type: String, trim: true, default: "" },
    serviceType: {
      type: String,
      enum: ["none", "transport", "hostel"],
      default: "none",
    },
    collectionType: {
      type: String,
      enum: ["Recurring", "One Time"],
      default: "Recurring",
    },
    compulsory: { type: Boolean, default: true },
    active: { type: Boolean, default: true },
    createdBy: { type: Object, default: null },
    updatedBy: { type: Object, default: null },
  },
  { timestamps: true },
);
feeProHeadSchema.index({ schoolId: 1, name: 1 }, { unique: true });

/* ── Structure (versioned, published snapshots are immutable) ─────────── */
const feeProLineSchema = new Schema(
  {
    headId: { type: Schema.Types.ObjectId, ref: "FeeProHead", required: true },
    headName: { type: String, required: true, trim: true },
    serviceType: {
      type: String,
      enum: ["none", "transport", "hostel"],
      default: "none",
    },
    collectionType: {
      type: String,
      enum: ["Recurring", "One Time"],
      default: "Recurring",
    },
    amountPaise: { type: Number, required: true, min: 0 },
    frequency: { type: String, enum: FREQUENCIES, default: "yearly" },
    dueDay: { type: Number, min: 1, max: 31, default: 10 },
    graceDays: { type: Number, min: 0, default: 0 },
    lateFeeType: {
      type: String,
      enum: ["none", "fixed", "percent", "per_day"],
      default: "none",
    },
    lateFeeValue: { type: Number, min: 0, default: 0 },
    lateFeeMaxPaise: { type: Number, min: 0, default: 0 },
    lateFeeRepeatFrequency: {
      type: String,
      enum: ["none", "daily", "weekly", "monthly"],
      default: "none",
    },
  },
  { _id: true },
);

const feeProStructureSchema = new Schema(
  {
    schoolId,
    academicYear: { type: String, required: true, trim: true, index: true },
    name: { type: String, required: true, trim: true },
    targetType: {
      type: String,
      enum: ["class", "section", "student"],
      default: "class",
    },
    classId: { type: Schema.Types.ObjectId, ref: "Class", default: null },
    /** Multi-class targets: one structure can cover several classes. */
    classIds: [{ type: Schema.Types.ObjectId, ref: "Class" }],
    sectionId: { type: Schema.Types.ObjectId, ref: "Section", default: null },
    studentId: { type: Schema.Types.ObjectId, ref: "Student", default: null },
    lines: { type: [feeProLineSchema], default: [] },
    totalPaise: { type: Number, default: 0, min: 0 },
    status: { type: String, enum: STATUS.structure, default: "Draft" },
    version: { type: Number, default: 0 },
    publishedAt: { type: Date, default: null },
    publishedBy: { type: Object, default: null },
    createdBy: { type: Object, default: null },
    updatedBy: { type: Object, default: null },
  },
  { timestamps: true },
);
feeProStructureSchema.index({
  schoolId: 1,
  academicYear: 1,
  targetType: 1,
  classId: 1,
  sectionId: 1,
  studentId: 1,
  version: 1,
});

/* ── Student assignment (immutable snapshot of the structure) ─────────── */
const feeProAssignmentSchema = new Schema(
  {
    schoolId,
    academicYear: { type: String, required: true, trim: true, index: true },
    studentId: {
      type: Schema.Types.ObjectId,
      ref: "Student",
      required: true,
      index: true,
    },
    classId: { type: Schema.Types.ObjectId, ref: "Class", required: true },
    sectionId: { type: Schema.Types.ObjectId, ref: "Section", default: null },
    structureId: {
      type: Schema.Types.ObjectId,
      ref: "FeeProStructure",
      default: null,
    },
    /** "transport" assignments are created by the Transport Master flow. */
    kind: {
      type: String,
      enum: ["regular", "transport", "additional"],
      default: "regular",
    },
    /** Set for Additional Fee demands; one assignment per student per demand. */
    additionalFeeId: {
      type: Schema.Types.ObjectId,
      ref: "FeeProAdditionalFee",
      default: null,
    },
    /** Per-student deltas applied on top of the structure lines. */
    adjustments: [
      {
        headId: { type: Schema.Types.ObjectId, ref: "FeeProHead", default: null },
        label: { type: String, trim: true, default: "" },
        amountPaise: { type: Number, default: 0 },
        reason: { type: String, trim: true, default: "" },
        _id: false,
      },
    ],
    structureVersion: { type: Number, default: 0 },
    lines: { type: [feeProLineSchema], default: [] },
    totalPaise: { type: Number, required: true, min: 0 },
    concessionPaise: { type: Number, default: 0, min: 0 },
    discountPaise: { type: Number, default: 0, min: 0 },
    payablePaise: { type: Number, required: true, min: 0 },
    status: {
      type: String,
      enum: ["active", "cancelled"],
      default: "active",
    },
    assignedBy: { type: Object, default: null },
  },
  { timestamps: true },
);
feeProAssignmentSchema.index(
  {
    schoolId: 1,
    academicYear: 1,
    studentId: 1,
    structureId: 1,
    additionalFeeId: 1,
    status: 1,
  },
  { unique: true, name: "feepro_assignment_unique_active", partialFilterExpression: { status: "active" } },
);

/* ── Installments ─────────────────────────────────────────────────────── */
const feeProInstallmentSchema = new Schema(
  {
    schoolId,
    academicYear: { type: String, required: true, trim: true, index: true },
    assignmentId: {
      type: Schema.Types.ObjectId,
      ref: "FeeProAssignment",
      required: true,
      index: true,
    },
    additionalFeeId: {
      type: Schema.Types.ObjectId,
      ref: "FeeProAdditionalFee",
      default: null,
      index: true,
    },
    studentId: {
      type: Schema.Types.ObjectId,
      ref: "Student",
      required: true,
      index: true,
    },
    classId: { type: Schema.Types.ObjectId, ref: "Class", required: true },
    headId: { type: Schema.Types.ObjectId, ref: "FeeProHead", required: true },
    headName: { type: String, required: true, trim: true },
    label: { type: String, required: true, trim: true },
    periodIndex: { type: Number, required: true, min: 1 },
    dueDate: { type: Date, required: true, index: true },
    graceDays: { type: Number, default: 0, min: 0 },
    lateFeeType: {
      type: String,
      enum: ["none", "fixed", "percent", "per_day"],
      default: "none",
    },
    lateFeeValue: { type: Number, default: 0, min: 0 },
    lateFeeMaxPaise: { type: Number, default: 0, min: 0 },
    lateFeeRepeatFrequency: {
      type: String,
      enum: ["none", "daily", "weekly", "monthly"],
      default: "none",
    },
    amountPaise: { type: Number, required: true, min: 0 },
    concessionPaise: { type: Number, default: 0, min: 0 },
    discountPaise: { type: Number, default: 0, min: 0 },
    paidPaise: { type: Number, default: 0, min: 0 },
    refundedPaise: { type: Number, default: 0, min: 0 },
    lateFeePaidPaise: { type: Number, default: 0, min: 0 },
    lateFeeWaivedPaise: { type: Number, default: 0, min: 0 },
    /** Late fee assessed by the Late Fee policy (0 = use the line rules). */
    lateFeeAssessedPaise: { type: Number, default: 0, min: 0 },
    status: { type: String, enum: STATUS.installment, default: "pending" },
  },
  { timestamps: true },
);
feeProInstallmentSchema.index(
  {
    schoolId: 1,
    academicYear: 1,
    assignmentId: 1,
    headId: 1,
    periodIndex: 1,
  },
  { unique: true },
);

/* ── Transaction (receipt) + allocations ──────────────────────────────── */
const feeProTransactionSchema = new Schema(
  {
    schoolId,
    academicYear: { type: String, required: true, trim: true, index: true },
    studentId: {
      type: Schema.Types.ObjectId,
      ref: "Student",
      required: true,
      index: true,
    },
    receiptNo: { type: String, required: true, trim: true },
    amountPaise: { type: Number, required: true, min: 0 },
    discountPaise: { type: Number, default: 0, min: 0 },
    discountNote: { type: String, trim: true, default: "" },
    advancePaise: { type: Number, default: 0, min: 0 },
    mode: {
      type: String,
      enum: ["Cash", "UPI", "Bank Transfer", "Cheque", "Online"],
      required: true,
    },
    referenceNo: { type: String, trim: true, default: "" },
    utr: { type: String, trim: true, default: "" },
    chequeNo: { type: String, trim: true, default: "" },
    bankName: { type: String, trim: true, default: "" },
    paymentDate: { type: Date, default: Date.now },
    idempotencyKey: { type: String, required: true, trim: true },
    status: { type: String, enum: STATUS.transaction, default: "settled" },
    remarks: { type: String, trim: true, default: "" },
    collectedBy: { type: Object, default: null },
    cancellation: {
      reason: { type: String, trim: true, default: "" },
      cancelledBy: { type: Object, default: null },
      cancelledAt: { type: Date, default: null },
    },
  },
  { timestamps: true },
);
feeProTransactionSchema.index({ schoolId: 1, receiptNo: 1 }, { unique: true });
feeProTransactionSchema.index(
  { schoolId: 1, idempotencyKey: 1 },
  { unique: true },
);

const feeProAllocationSchema = new Schema(
  {
    schoolId,
    transactionId: {
      type: Schema.Types.ObjectId,
      ref: "FeeProTransaction",
      required: true,
    },
    installmentId: {
      type: Schema.Types.ObjectId,
      ref: "FeeProInstallment",
      required: true,
    },
    studentId: { type: Schema.Types.ObjectId, ref: "Student", required: true },
    amountPaise: { type: Number, required: true, min: 0 },
    /** Split of amountPaise so receipts can show the late fee separately. */
    basePaise: { type: Number, default: 0, min: 0 },
    lateFeePaise: { type: Number, default: 0, min: 0 },
    status: {
      type: String,
      enum: ["active", "reversed"],
      default: "active",
    },
  },
  { timestamps: true },
);
feeProAllocationSchema.index(
  { transactionId: 1, installmentId: 1 },
  { unique: true },
);

/* ── Ledger ───────────────────────────────────────────────────────────── */
const feeProLedgerSchema = new Schema(
  {
    schoolId,
    academicYear: { type: String, required: true, trim: true, index: true },
    studentId: {
      type: Schema.Types.ObjectId,
      ref: "Student",
      required: true,
      index: true,
    },
    entryDate: { type: Date, default: Date.now },
    kind: {
      type: String,
      enum: [
        "charge",
        "concession",
        "payment",
        "advance",
        "refund",
        "adjustment",
      ],
      required: true,
    },
    refType: { type: String, trim: true, default: "" },
    refId: { type: Schema.Types.ObjectId, default: null },
    debitPaise: { type: Number, default: 0, min: 0 },
    creditPaise: { type: Number, default: 0, min: 0 },
    runningBalancePaise: { type: Number, default: 0 },
    note: { type: String, trim: true, default: "" },
  },
  { timestamps: true },
);
feeProLedgerSchema.index({ schoolId: 1, studentId: 1, entryDate: 1 });

/* ── Concession ──────────────────────────────────────────────────────── */
const feeProConcessionSchema = new Schema(
  {
    schoolId,
    academicYear: { type: String, required: true, trim: true },
    studentId: { type: Schema.Types.ObjectId, ref: "Student", required: true },
    headId: { type: Schema.Types.ObjectId, ref: "FeeProHead", default: null },
    type: { type: String, enum: ["fixed", "percent"], required: true },
    value: { type: Number, required: true, min: 0 },
    amountPaise: { type: Number, required: true, min: 0 },
    reason: { type: String, required: true, trim: true },
    status: { type: String, enum: STATUS.approval, default: "pending" },
    requestedBy: { type: Object, default: null },
    approvedBy: { type: Object, default: null },
    approvedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

/* ── Refund / reversal ───────────────────────────────────────────────── */
const feeProRefundSchema = new Schema(
  {
    schoolId,
    academicYear: { type: String, required: true, trim: true },
    transactionId: {
      type: Schema.Types.ObjectId,
      ref: "FeeProTransaction",
      required: true,
    },
    studentId: { type: Schema.Types.ObjectId, ref: "Student", required: true },
    amountPaise: { type: Number, required: true, min: 0 },
    type: { type: String, enum: ["refund", "reversal"], default: "refund" },
    reason: { type: String, required: true, trim: true },
    referenceNo: { type: String, trim: true, default: "" },
    idempotencyKey: { type: String, required: true, trim: true },
    status: { type: String, enum: STATUS.approval, default: "pending" },
    requestedBy: { type: Object, default: null },
    approvedBy: { type: Object, default: null },
    approvedAt: { type: Date, default: null },
  },
  { timestamps: true },
);
feeProRefundSchema.index(
  { schoolId: 1, idempotencyKey: 1 },
  { unique: true },
);

/* ── Additional Fee demand (mid-session charge, separate from structures) ── */
const feeProAdditionalFeeSchema = new Schema(
  {
    schoolId,
    academicYear: { type: String, required: true, trim: true, index: true },
    demandNo: { type: String, required: true, trim: true },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    headId: { type: Schema.Types.ObjectId, ref: "FeeProHead", required: true },
    headName: { type: String, required: true, trim: true },
    description: { type: String, trim: true, default: "", maxlength: 1000 },
    paymentInstructions: { type: String, trim: true, default: "", maxlength: 1000 },
    internalNotes: { type: String, trim: true, default: "", maxlength: 1000 },
    applicabilityType: {
      type: String,
      enum: ["compulsory", "optional", "conditional"],
      default: "compulsory",
    },
    amountPaise: { type: Number, required: true, min: 1 },
    dueDate: { type: Date, required: true },
    applicableDate: { type: Date, default: null },
    lateFeeType: {
      type: String,
      enum: ["none", "fixed", "percent", "per_day"],
      default: "none",
    },
    lateFeeValue: { type: Number, default: 0, min: 0 },
    lateFeeMaxPaise: { type: Number, default: 0, min: 0 },
    graceDays: { type: Number, default: 0, min: 0 },
    selection: {
      scope: {
        type: String,
        enum: ["school", "classes", "sections", "students"],
        default: "students",
      },
      classIds: [{ type: Schema.Types.ObjectId, ref: "Class" }],
      sectionIds: [{ type: Schema.Types.ObjectId, ref: "Section" }],
      studentIds: [{ type: Schema.Types.ObjectId, ref: "Student" }],
      excludedStudentIds: [{ type: Schema.Types.ObjectId, ref: "Student" }],
    },
    /** Student list captured at publication; later class moves do not change it. */
    snapshotStudentIds: [{ type: Schema.Types.ObjectId, ref: "Student" }],
    snapshotExcludedIds: [{ type: Schema.Types.ObjectId, ref: "Student" }],
    snapshotAt: { type: Date, default: null },
    status: {
      type: String,
      enum: ["Draft", "Published", "Cancelled"],
      default: "Draft",
    },
    publishedAt: { type: Date, default: null },
    publishedBy: { type: Object, default: null },
    cancelledAt: { type: Date, default: null },
    cancelledBy: { type: Object, default: null },
    cancelReason: { type: String, trim: true, default: "" },
    createdBy: { type: Object, default: null },
    updatedBy: { type: Object, default: null },
  },
  { timestamps: true },
);
feeProAdditionalFeeSchema.index({ schoolId: 1, academicYear: 1, demandNo: 1 }, { unique: true });

/* Optional-fee participation: who was invited and who confirmed. */
const feeProAdditionalParticipationSchema = new Schema(
  {
    schoolId,
    academicYear: { type: String, required: true, trim: true },
    additionalFeeId: {
      type: Schema.Types.ObjectId,
      ref: "FeeProAdditionalFee",
      required: true,
    },
    studentId: { type: Schema.Types.ObjectId, ref: "Student", required: true },
    status: {
      type: String,
      enum: ["invited", "confirmed", "declined"],
      default: "invited",
    },
    source: { type: String, enum: ["staff"], default: "staff" },
    confirmedBy: { type: Object, default: null },
    confirmedAt: { type: Date, default: null },
  },
  { timestamps: true },
);
feeProAdditionalParticipationSchema.index(
  { schoolId: 1, additionalFeeId: 1, studentId: 1 },
  { unique: true },
);

/* ── Audit + receipt counter ─────────────────────────────────────────── */
const feeProAuditSchema = new Schema(
  {
    schoolId,
    action: { type: String, required: true, trim: true },
    entityType: { type: String, trim: true, default: "" },
    entityId: { type: Schema.Types.ObjectId, default: null },
    summary: { type: String, trim: true, default: "" },
    actor: { type: Object, default: null },
  },
  { timestamps: true },
);
feeProAuditSchema.index({ schoolId: 1, createdAt: -1 });

const feeProCounterSchema = new Schema({
  _id: { type: String, required: true },
  schoolId,
  seq: { type: Number, default: 0 },
});

feeProCounterSchema.statics.nextReceipt = async function (
  schoolIdValue,
  session = null,
) {
  const options = { new: true, upsert: true };
  if (session) options.session = session;
  const doc = await this.findOneAndUpdate(
    { _id: `FEEPRO:${String(schoolIdValue)}` },
    { $inc: { seq: 1 }, $setOnInsert: { schoolId: schoolIdValue } },
    options,
  );
  return doc.seq;
};

const feeProLateFeePolicySchema = new Schema(
  {
    schoolId,
    academicYear: { type: String, required: true, trim: true },
    enabled: { type: Boolean, default: false },
    effectiveFrom: { type: Date, default: Date.now },
    headIds: [{ type: Schema.Types.ObjectId, ref: "FeeProHead" }],
    graceDays: { type: Number, min: 0, max: 365, default: 0 },
    method: {
      type: String,
      enum: ["FIXED_ONCE", "PER_DAY", "PERCENTAGE"],
      default: "FIXED_ONCE",
    },
    fixedPaise: { type: Number, min: 0, default: 0 },
    perDayPaise: { type: Number, min: 0, default: 0 },
    percentageBasisPoints: { type: Number, min: 0, max: 10000, default: 0 },
    maxPaise: { type: Number, min: 0, default: 0 },
    minPaise: { type: Number, min: 0, default: 0 },
    repeatFrequency: {
      type: String,
      enum: ["none", "daily", "weekly", "monthly"],
      default: "none",
    },
    partialEligible: { type: Boolean, default: true },
    transportEligible: { type: Boolean, default: false },
    hostelEligible: { type: Boolean, default: false },
    otherEligible: { type: Boolean, default: true },
    updatedBy: { type: Object, default: null },
  },
  { timestamps: true },
);
feeProLateFeePolicySchema.index(
  { schoolId: 1, academicYear: 1 },
  { unique: true },
);

const feeProLateFeeAssessmentSchema = new Schema(
  {
    schoolId,
    academicYear: { type: String, required: true, trim: true },
    installmentId: {
      type: Schema.Types.ObjectId,
      ref: "FeeProInstallment",
      required: true,
    },
    studentId: { type: Schema.Types.ObjectId, ref: "Student", required: true },
    policyId: {
      type: Schema.Types.ObjectId,
      ref: "FeeProLateFeePolicy",
      required: true,
    },
    amountPaise: { type: Number, default: 0, min: 0 },
    waivedPaise: { type: Number, default: 0, min: 0 },
    collectedPaise: { type: Number, default: 0, min: 0 },
    status: {
      type: String,
      enum: ["assessed", "partially_waived", "waived"],
      default: "assessed",
    },
    assessedAt: { type: Date, default: Date.now },
    lastComputedAt: { type: Date, default: Date.now },
    waivedBy: { type: Object, default: null },
    waiverReason: { type: String, trim: true, default: "" },
  },
  { timestamps: true },
);
feeProLateFeeAssessmentSchema.index(
  { schoolId: 1, academicYear: 1, installmentId: 1, policyId: 1 },
  { unique: true },
);

const feeProDiscountRuleSchema = new Schema(
  {
    schoolId,
    name: { type: String, required: true, trim: true },
    code: { type: String, required: true, trim: true, uppercase: true },
    description: { type: String, trim: true, default: "" },
    internalNotes: { type: String, trim: true, default: "" },
    active: { type: Boolean, default: true },
    discountType: {
      type: String,
      enum: ["percentage", "fixed"],
      default: "percentage",
    },
    percentageBasisPoints: { type: Number, min: 0, max: 10000, default: 0 },
    fixedPaise: { type: Number, min: 0, default: 0 },
    applicationLocation: {
      type: String,
      enum: ["admission", "payment", "both"],
      default: "both",
    },
    headIds: [{ type: Schema.Types.ObjectId, ref: "FeeProHead" }],
    academicYear: { type: String, trim: true, default: "" },
    classIds: [{ type: Schema.Types.ObjectId, ref: "Class" }],
    sectionIds: [{ type: Schema.Types.ObjectId, ref: "Section" }],
    studentIds: [{ type: Schema.Types.ObjectId, ref: "Student" }],
    frequency: {
      type: String,
      enum: ["one_time", "every_installment", "every_session"],
      default: "one_time",
    },
    validFrom: { type: Date, default: null },
    validUntil: { type: Date, default: null },
    maxUses: { type: Number, min: 0, default: 0 },
    maxDiscountPaise: { type: Number, min: 0, default: 0 },
    minFeePaise: { type: Number, min: 0, default: 0 },
    stackable: { type: Boolean, default: false },
    priority: { type: Number, default: 0 },
    requiresApproval: { type: Boolean, default: false },
    transportEligible: { type: Boolean, default: false },
    hostelEligible: { type: Boolean, default: false },
    lateFeeEligible: { type: Boolean, default: false },
    /** Additional Fee demands are excluded from discounts unless opted in. */
    additionalEligible: { type: Boolean, default: false },
    createdBy: { type: Object, default: null },
    updatedBy: { type: Object, default: null },
  },
  { timestamps: true },
);
feeProDiscountRuleSchema.index({ schoolId: 1, code: 1 }, { unique: true });

const feeProDiscountApplicationSchema = new Schema(
  {
    schoolId,
    academicYear: { type: String, required: true, trim: true },
    ruleId: {
      type: Schema.Types.ObjectId,
      ref: "FeeProDiscountRule",
      required: true,
    },
    studentId: { type: Schema.Types.ObjectId, ref: "Student", required: true },
    applicationType: {
      type: String,
      enum: ["admission", "payment"],
      required: true,
    },
    installmentId: {
      type: Schema.Types.ObjectId,
      ref: "FeeProInstallment",
      default: null,
    },
    assignmentId: {
      type: Schema.Types.ObjectId,
      ref: "FeeProAssignment",
      default: null,
    },
    transactionId: {
      type: Schema.Types.ObjectId,
      ref: "FeeProTransaction",
      default: null,
    },
    headId: { type: Schema.Types.ObjectId, ref: "FeeProHead", default: null },
    headName: { type: String, trim: true, default: "" },
    originalPaise: { type: Number, default: 0, min: 0 },
    eligiblePaise: { type: Number, default: 0, min: 0 },
    discountPaise: { type: Number, default: 0, min: 0 },
    lateFeeDiscountPaise: { type: Number, default: 0, min: 0 },
    finalPaise: { type: Number, default: 0, min: 0 },
    status: {
      type: String,
      enum: ["pending", "approved", "applied", "rejected", "reversed"],
      default: "pending",
    },
    reason: { type: String, trim: true, default: "" },
    appliedBy: { type: Object, default: null },
    approvedBy: { type: Object, default: null },
    approvedAt: { type: Date, default: null },
  },
  { timestamps: true },
);
feeProDiscountApplicationSchema.index({
  schoolId: 1,
  studentId: 1,
  ruleId: 1,
  installmentId: 1,
  applicationType: 1,
});

const feeProSettingSchema = new Schema(
  {
    schoolId: { ...schoolId, unique: true },
    /** School-level cap for all discounts combined. 0 = no cap. */
    maxCombinedDiscountPaise: { type: Number, default: 0, min: 0 },
    maxCombinedDiscountBasisPoints: { type: Number, default: 0, min: 0, max: 10000 },
    updatedBy: { type: Object, default: null },
  },
  { timestamps: true },
);

export const FeeProHead =
  mongoose.models.FeeProHead || mongoose.model("FeeProHead", feeProHeadSchema);
export const FeeProDiscountRule =
  mongoose.models.FeeProDiscountRule ||
  mongoose.model("FeeProDiscountRule", feeProDiscountRuleSchema);
export const FeeProDiscountApplication =
  mongoose.models.FeeProDiscountApplication ||
  mongoose.model("FeeProDiscountApplication", feeProDiscountApplicationSchema);
export const FeeProSetting =
  mongoose.models.FeeProSetting ||
  mongoose.model("FeeProSetting", feeProSettingSchema);
export const FeeProLateFeePolicy =
  mongoose.models.FeeProLateFeePolicy ||
  mongoose.model("FeeProLateFeePolicy", feeProLateFeePolicySchema);
export const FeeProLateFeeAssessment =
  mongoose.models.FeeProLateFeeAssessment ||
  mongoose.model("FeeProLateFeeAssessment", feeProLateFeeAssessmentSchema);
export const FeeProStructure =
  mongoose.models.FeeProStructure ||
  mongoose.model("FeeProStructure", feeProStructureSchema);
export const FeeProAssignment =
  mongoose.models.FeeProAssignment ||
  mongoose.model("FeeProAssignment", feeProAssignmentSchema);
export const FeeProInstallment =
  mongoose.models.FeeProInstallment ||
  mongoose.model("FeeProInstallment", feeProInstallmentSchema);
export const FeeProTransaction =
  mongoose.models.FeeProTransaction ||
  mongoose.model("FeeProTransaction", feeProTransactionSchema);
export const FeeProAllocation =
  mongoose.models.FeeProAllocation ||
  mongoose.model("FeeProAllocation", feeProAllocationSchema);
export const FeeProLedger =
  mongoose.models.FeeProLedger ||
  mongoose.model("FeeProLedger", feeProLedgerSchema);
export const FeeProConcession =
  mongoose.models.FeeProConcession ||
  mongoose.model("FeeProConcession", feeProConcessionSchema);
export const FeeProRefund =
  mongoose.models.FeeProRefund ||
  mongoose.model("FeeProRefund", feeProRefundSchema);
export const FeeProAudit =
  mongoose.models.FeeProAudit || mongoose.model("FeeProAudit", feeProAuditSchema);
export const FeeProCounter =
  mongoose.models.FeeProCounter ||
  mongoose.model("FeeProCounter", feeProCounterSchema);
export const FeeProAdditionalFee =
  mongoose.models.FeeProAdditionalFee ||
  mongoose.model("FeeProAdditionalFee", feeProAdditionalFeeSchema);
export const FeeProAdditionalParticipation =
  mongoose.models.FeeProAdditionalParticipation ||
  mongoose.model("FeeProAdditionalParticipation", feeProAdditionalParticipationSchema);
