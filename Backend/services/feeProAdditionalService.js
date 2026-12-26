/**
 * Additional Fee demands for Fee Pro (mid-session charges such as tour, sports
 * or event fees).
 *
 * A published demand creates one FeeProAssignment (kind "additional") and one
 * FeeProInstallment per student. Collection, receipts, ledger, discounts, the
 * parent view and outstanding reports reuse the regular Fee Pro pipeline.
 * Regular structures, assignments and installments are never modified.
 */
import mongoose from "mongoose";
import Student from "../models/student.js";
import Class from "../models/class.js";
import Section from "../models/section.js";
import {
  FeeProAdditionalFee,
  FeeProAdditionalParticipation,
  FeeProAssignment,
  FeeProAudit,
  FeeProCounter,
  FeeProHead,
  FeeProInstallment,
} from "../models/feeProModels.js";
import {
  actorFromReq,
  addLedger,
  allowed,
  academicYearFromReq,
  audit,
  badRequest,
  conflict,
  lateFeeFor,
  money,
  notFound,
  objectId,
  optionalString,
  requiredString,
  schoolIdFromReq,
  serializeInstallment,
  statusFor,
  withTransaction,
} from "./feeProService.js";

const APPLICABILITY = ["compulsory", "optional", "conditional"];
const LATE_TYPES = ["none", "fixed", "percent", "per_day"];
const SCOPES = ["school", "classes", "sections", "students"];
const STATUSES = ["Draft", "Published", "Cancelled"];
const STUDENT_FIELDS =
  "_id classId sectionId firstName lastName studentId academicYear isActive";
const REPORT_TYPES = [
  "demands",
  "collection",
  "outstanding",
  "class",
  "student",
  "participation",
  "cancelled",
  "breakdown",
];

const idArray = (value, label) => [
  ...new Set(
    (Array.isArray(value) ? value : [])
      .filter((item) => item !== null && item !== undefined && item !== "")
      .map((item) => String(objectId(item, label))),
  ),
].map((item) => new mongoose.Types.ObjectId(item));

const dateValue = (value, label, required = false) => {
  if (value === undefined || value === null || value === "") {
    if (required) throw badRequest(`${label} is required`);
    return null;
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw badRequest(`${label} is invalid`);
  return date;
};

const nameOf = (student) =>
  `${student.firstName || ""} ${student.lastName || ""}`.trim() ||
  student.studentId ||
  String(student._id);

const emptyTotals = () => ({
  assignedPaise: 0,
  collectedPaise: 0,
  outstandingPaise: 0,
  discountedPaise: 0,
  waivedPaise: 0,
  lateFeePaise: 0,
  generatedCount: 0,
});

const loadDemand = async (req, id) => {
  const schoolId = schoolIdFromReq(req);
  const year = academicYearFromReq(req);
  const doc = await FeeProAdditionalFee.findOne({
    _id: objectId(id, "additionalFeeId"),
    schoolId,
    academicYear: year,
  });
  if (!doc) throw notFound("Additional fee not found");
  return doc;
};

async function nextDemandNo(schoolId, session = null) {
  const doc = await FeeProCounter.findOneAndUpdate(
    { _id: `FEEPRO-AF:${String(schoolId)}` },
    { $inc: { seq: 1 }, $setOnInsert: { schoolId } },
    { new: true, upsert: true, ...(session ? { session } : {}) },
  );
  return `AF-${String(doc.seq).padStart(5, "0")}`;
}

/** Validates and normalizes editable demand fields against the school. */
async function normalizeDemand(schoolId, body = {}) {
  const title = requiredString(body.title, "Fee title", 160);
  const head = await FeeProHead.findOne({
    _id: objectId(body.headId, "Fee head"),
    schoolId,
    active: true,
  }).lean();
  if (!head) throw badRequest("Select an active fee head");
  const applicabilityType = allowed(body.applicabilityType, APPLICABILITY, "applicability type", "compulsory");
  const amountPaise = money(body.amountPaise, "Amount");
  if (amountPaise <= 0) throw badRequest("Amount must be greater than zero");
  const dueDate = dateValue(body.dueDate, "Due date", true);
  const applicableDate = dateValue(body.applicableDate, "Applicable date");
  const lateFeeType = allowed(body.lateFeeType, LATE_TYPES, "late fee type", "none");
  const lateFeeValue = lateFeeType === "none" ? 0 : money(body.lateFeeValue ?? 0, "Late fee value");
  if (lateFeeType === "percent" && lateFeeValue > 100) {
    throw badRequest("Late fee percentage cannot exceed 100");
  }
  const lateFeeMaxPaise = lateFeeType === "none" ? 0 : money(body.lateFeeMaxPaise ?? 0, "Late fee cap");
  const graceDays = Math.min(365, money(body.graceDays ?? 0, "Grace days"));

  const sel = body.selection && typeof body.selection === "object" ? body.selection : {};
  const scope = allowed(sel.scope, SCOPES, "selection scope", "students");
  if (applicabilityType === "conditional" && scope !== "students") {
    throw badRequest("Conditional fees need an explicit student list after eligibility checks");
  }
  const classIds = ["classes", "sections"].includes(scope) ? idArray(sel.classIds, "class") : [];
  const sectionIds = scope === "sections" ? idArray(sel.sectionIds, "section") : [];
  const studentIds = scope === "students" ? idArray(sel.studentIds, "student") : [];
  const excludedStudentIds = scope === "students" ? [] : idArray(sel.excludedStudentIds, "student");
  if (scope === "classes" && !classIds.length) throw badRequest("Select at least one class");
  if (scope === "sections" && (!classIds.length || !sectionIds.length)) {
    throw badRequest("Select a class and section");
  }
  if (scope === "students" && !studentIds.length) throw badRequest("Select at least one student");

  if (classIds.length && (await Class.countDocuments({ schoolId, _id: { $in: classIds } })) !== classIds.length) {
    throw badRequest("One or more classes are invalid");
  }
  if (sectionIds.length && (await Section.countDocuments({ schoolId, _id: { $in: sectionIds } })) !== sectionIds.length) {
    throw badRequest("One or more sections are invalid");
  }
  const students = [...studentIds, ...excludedStudentIds];
  if (students.length && (await Student.countDocuments({ schoolId, _id: { $in: students } })) !== students.length) {
    throw badRequest("One or more students do not belong to this school");
  }

  return {
    title,
    headId: head._id,
    headName: head.name,
    description: optionalString(body.description, 1000),
    paymentInstructions: optionalString(body.paymentInstructions, 1000),
    internalNotes: optionalString(body.internalNotes, 1000),
    applicabilityType,
    amountPaise,
    dueDate,
    applicableDate,
    lateFeeType,
    lateFeeValue,
    lateFeeMaxPaise,
    graceDays,
    selection: { scope, classIds, sectionIds, studentIds, excludedStudentIds },
  };
}

function partitionStudents(students, excludedIds = [], year) {
  const excluded = new Set((excludedIds || []).map(String));
  const eligible = [];
  const excludedRows = [];
  const mismatched = [];
  for (const student of students) {
    if (excluded.has(String(student._id))) excludedRows.push(student);
    else if (student.academicYear && student.academicYear !== year) mismatched.push(student);
    else eligible.push(student);
  }
  return { eligible, excluded: excludedRows, mismatched };
}

/** Live candidate pool from the saved selection (used before publication). */
async function resolvePool(schoolId, demand, year) {
  const sel = demand.selection || {};
  const filter = { schoolId, isActive: { $ne: false } };
  if (sel.scope === "classes") filter.classId = { $in: sel.classIds || [] };
  if (sel.scope === "sections") {
    filter.classId = { $in: sel.classIds || [] };
    filter.sectionId = { $in: sel.sectionIds || [] };
  }
  if (sel.scope === "students") filter._id = { $in: sel.studentIds || [] };
  const students = await Student.find(filter).select(STUDENT_FIELDS).lean();
  return partitionStudents(students, sel.excludedStudentIds, year);
}

/** Pool fixed at publication for published demands; live selection for drafts. */
async function resolveCandidates(schoolId, demand, year) {
  if (demand.snapshotAt) {
    const [eligible, excluded] = await Promise.all([
      Student.find({ schoolId, _id: { $in: demand.snapshotStudentIds || [] } }).select(STUDENT_FIELDS).lean(),
      Student.find({ schoolId, _id: { $in: demand.snapshotExcludedIds || [] } }).select(STUDENT_FIELDS).lean(),
    ]);
    return { eligible, excluded, mismatched: [] };
  }
  return resolvePool(schoolId, demand, year);
}

async function buildPreview(schoolId, year, demand) {
  const [pool, assignments, participation, classes, sections] = await Promise.all([
    resolveCandidates(schoolId, demand, year),
    FeeProAssignment.find({ schoolId, additionalFeeId: demand._id, status: "active" }).select("studentId").lean(),
    FeeProAdditionalParticipation.find({ schoolId, additionalFeeId: demand._id }).lean(),
    Class.find({ schoolId }).select("name").lean(),
    Section.find({ schoolId }).select("name").lean(),
  ]);
  const classNames = new Map(classes.map((row) => [String(row._id), row.name]));
  const sectionNames = new Map(sections.map((row) => [String(row._id), row.name]));
  const generated = new Set(assignments.map((row) => String(row.studentId)));
  const participants = new Map(participation.map((row) => [String(row.studentId), row]));
  const isOptional = demand.applicabilityType === "optional";

  const rows = pool.eligible.map((student) => {
    const id = String(student._id);
    const record = participants.get(id);
    let state = "will_generate";
    if (generated.has(id)) state = "generated";
    else if (isOptional) {
      if (record?.status === "confirmed") state = "will_generate";
      else if (record?.status === "declined") state = "declined";
      else if (record?.status === "invited") state = "invited";
      else state = "not_invited";
    }
    return {
      studentId: id,
      name: nameOf(student),
      admissionNumber: student.studentId || "",
      className: classNames.get(String(student.classId)) || "",
      sectionName: sectionNames.get(String(student.sectionId)) || "",
      state,
    };
  });
  const willGenerate = rows.filter((row) => row.state === "will_generate").length;
  const count = (status) => participation.filter((row) => row.status === status).length;
  return {
    eligibleCount: pool.eligible.length,
    excluded: pool.excluded.map((student) => ({ studentId: String(student._id), name: nameOf(student), admissionNumber: student.studentId || "", reason: "excluded" })),
    sessionMismatch: pool.mismatched.map((student) => ({ studentId: String(student._id), name: nameOf(student), admissionNumber: student.studentId || "", reason: "session_mismatch", studentAcademicYear: student.academicYear })),
    students: rows,
    alreadyGenerated: rows.filter((row) => row.state === "generated").length,
    demandsToGenerate: willGenerate,
    totalExpectedPaise: willGenerate * Number(demand.amountPaise || 0),
    participation: {
      invited: count("invited"),
      confirmed: count("confirmed"),
      declined: count("declined"),
      notInvited: Math.max(0, pool.eligible.length - participation.length),
    },
  };
}

/**
 * Creates the per-student assignment, one installment and a ledger charge.
 * Idempotent: a student who already has an active assignment for this demand
 * is skipped, and the unique index blocks races.
 */
async function generateFor(req, demand, students) {
  const schoolId = demand.schoolId;
  const actor = actorFromReq(req);
  let assigned = 0;
  let skipped = 0;
  for (const student of students) {
    const exists = await FeeProAssignment.exists({
      schoolId,
      academicYear: demand.academicYear,
      studentId: student._id,
      additionalFeeId: demand._id,
      status: "active",
    });
    if (exists) {
      skipped += 1;
      continue;
    }
    try {
      await withTransaction(async (session) => {
        const row = new FeeProAssignment({
          schoolId,
          academicYear: demand.academicYear,
          studentId: student._id,
          classId: student.classId,
          sectionId: student.sectionId || null,
          structureId: null,
          kind: "additional",
          additionalFeeId: demand._id,
          structureVersion: 0,
          lines: [
            {
              headId: demand.headId,
              headName: demand.headName,
              serviceType: "none",
              collectionType: "One Time",
              amountPaise: demand.amountPaise,
              frequency: "one_time",
              dueDay: demand.dueDate.getDate(),
              graceDays: demand.graceDays,
              lateFeeType: demand.lateFeeType,
              lateFeeValue: demand.lateFeeValue,
              lateFeeMaxPaise: demand.lateFeeMaxPaise,
            },
          ],
          adjustments: [],
          totalPaise: demand.amountPaise,
          concessionPaise: 0,
          discountPaise: 0,
          payablePaise: demand.amountPaise,
          status: "active",
          assignedBy: actor,
        });
        await row.save({ session });
        await FeeProInstallment.create(
          [
            {
              schoolId,
              academicYear: demand.academicYear,
              assignmentId: row._id,
              additionalFeeId: demand._id,
              studentId: student._id,
              classId: student.classId,
              headId: demand.headId,
              headName: demand.headName,
              label: `${demand.title} · ${demand.demandNo}`,
              periodIndex: 1,
              dueDate: demand.dueDate,
              graceDays: demand.graceDays,
              lateFeeType: demand.lateFeeType,
              lateFeeValue: demand.lateFeeValue,
              lateFeeMaxPaise: demand.lateFeeMaxPaise,
              amountPaise: demand.amountPaise,
              status: "pending",
            },
          ],
          { session },
        );
        await addLedger(
          [
            {
              schoolId,
              academicYear: demand.academicYear,
              studentId: student._id,
              entryDate: new Date(),
              kind: "charge",
              refType: "additional_fee",
              refId: demand._id,
              debitPaise: demand.amountPaise,
              note: `${demand.demandNo} ${demand.title}`,
            },
          ],
          session,
        );
      });
      assigned += 1;
    } catch (error) {
      if (error?.code === 11000) {
        skipped += 1;
        continue;
      }
      throw error;
    }
  }
  return { assigned, skipped };
}

/* ── Draft management ─────────────────────────────────────────────── */
export async function createAdditionalFee(req, body = {}) {
  const schoolId = schoolIdFromReq(req);
  const year = academicYearFromReq(req);
  const fields = await normalizeDemand(schoolId, body);
  const actor = actorFromReq(req);
  const doc = await FeeProAdditionalFee.create({
    schoolId,
    academicYear: year,
    demandNo: await nextDemandNo(schoolId),
    ...fields,
    status: "Draft",
    createdBy: actor,
    updatedBy: actor,
  });
  await audit(req, "additional_fee_created", "FeeProAdditionalFee", doc._id, `${doc.demandNo} ${doc.title}`);
  return doc;
}

export async function updateAdditionalFee(req, id, body = {}) {
  const schoolId = schoolIdFromReq(req);
  const doc = await loadDemand(req, id);
  if (doc.status !== "Draft") {
    throw conflict("Published fees cannot be edited. Cancel this fee and create a corrected one.");
  }
  const fields = await normalizeDemand(schoolId, { ...doc.toObject(), ...body });
  Object.assign(doc, fields);
  doc.updatedBy = actorFromReq(req);
  await doc.save();
  await audit(req, "additional_fee_updated", "FeeProAdditionalFee", doc._id, `${doc.demandNo} ${doc.title}`);
  return doc;
}

export async function deleteAdditionalFee(req, id) {
  const doc = await loadDemand(req, id);
  if (doc.status !== "Draft") throw conflict("Only draft fees can be deleted. Cancel published fees instead.");
  await doc.deleteOne();
  await audit(req, "additional_fee_deleted", "FeeProAdditionalFee", doc._id, `${doc.demandNo} draft deleted`);
  return { deleted: true };
}

/* ── Preview, publish and generation ──────────────────────────────── */
export async function previewAdditionalFee(req, id) {
  const schoolId = schoolIdFromReq(req);
  const year = academicYearFromReq(req);
  const doc = await loadDemand(req, id);
  return buildPreview(schoolId, year, doc);
}

/** Publishing freezes the student list and generates demands for non-optional fees. */
export async function publishAdditionalFee(req, id) {
  const schoolId = schoolIdFromReq(req);
  const year = academicYearFromReq(req);
  const demand = await loadDemand(req, id);
  if (demand.status !== "Draft") throw conflict("Only draft fees can be published");
  const pool = await resolvePool(schoolId, demand.toObject(), year);
  if (!pool.eligible.length) throw badRequest("No eligible students match this selection");

  const now = new Date();
  const claimed = await FeeProAdditionalFee.findOneAndUpdate(
    { _id: demand._id, schoolId, status: "Draft" },
    {
      $set: {
        status: "Published",
        snapshotStudentIds: pool.eligible.map((student) => student._id),
        snapshotExcludedIds: pool.excluded.map((student) => student._id),
        snapshotAt: now,
        publishedAt: now,
        publishedBy: actorFromReq(req),
      },
    },
    { new: true },
  );
  if (!claimed) throw conflict("This fee was already published");

  let generated = { assigned: 0, skipped: 0 };
  if (claimed.applicabilityType !== "optional") {
    generated = await generateFor(req, claimed, pool.eligible);
  }
  await audit(
    req,
    "additional_fee_published",
    "FeeProAdditionalFee",
    claimed._id,
    `${claimed.demandNo} published: ${pool.eligible.length} eligible, ${generated.assigned} demand(s) generated`,
  );
  return { demand: claimed, generated };
}

/** Idempotent catch-up: generates any missing demands (e.g. after a retry). */
export async function generateAdditionalFee(req, id) {
  const schoolId = schoolIdFromReq(req);
  const demand = await loadDemand(req, id);
  if (demand.status !== "Published") throw conflict("Publish the fee before generating demands");
  const snapshot = (demand.snapshotStudentIds || []).map(String);
  let ids = snapshot;
  if (demand.applicabilityType === "optional") {
    const confirmed = await FeeProAdditionalParticipation.find({
      schoolId,
      additionalFeeId: demand._id,
      status: "confirmed",
    })
      .select("studentId")
      .lean();
    const allowedIds = new Set(snapshot);
    ids = confirmed.map((row) => String(row.studentId)).filter((value) => allowedIds.has(value));
  }
  const students = await Student.find({ schoolId, _id: { $in: ids } }).select(STUDENT_FIELDS).lean();
  return generateFor(req, demand, students);
}

/** Records optional-fee participation. Confirmation generates the demand once. */
export async function setAdditionalParticipation(req, id, body = {}) {
  const schoolId = schoolIdFromReq(req);
  const year = academicYearFromReq(req);
  const demand = await loadDemand(req, id);
  if (demand.status !== "Published") throw conflict("Publish the fee before recording participation");
  if (demand.applicabilityType !== "optional") {
    throw badRequest("Participation applies only to optional fees");
  }
  const status = allowed(body.status, ["invited", "confirmed", "declined"], "participation status", "confirmed");
  const studentIds = idArray(body.studentIds, "student");
  if (!studentIds.length) throw badRequest("Select at least one student");
  const snapshot = new Set((demand.snapshotStudentIds || []).map(String));
  if (studentIds.some((value) => !snapshot.has(String(value)))) {
    throw badRequest("Some students are not on this fee's eligible list");
  }
  const students = await Student.find({ schoolId, _id: { $in: studentIds } }).select(STUDENT_FIELDS).lean();
  if (status === "declined") {
    const generated = await FeeProAssignment.countDocuments({
      schoolId,
      additionalFeeId: demand._id,
      studentId: { $in: studentIds },
      status: "active",
    });
    if (generated) {
      throw conflict("A selected student already has this demand; it cannot be declined now");
    }
  }

  const actor = actorFromReq(req);
  const now = new Date();
  const result = { recorded: 0, alreadyConfirmed: 0, generated: 0, skipped: 0 };
  const newlyConfirmed = [];
  for (const student of students) {
    const current = await FeeProAdditionalParticipation.findOne({
      schoolId,
      additionalFeeId: demand._id,
      studentId: student._id,
    }).lean();
    if (current?.status === "confirmed" && status === "confirmed") {
      result.alreadyConfirmed += 1;
      continue;
    }
    if (status === "confirmed") newlyConfirmed.push(student);
    await FeeProAdditionalParticipation.updateOne(
      { schoolId, additionalFeeId: demand._id, studentId: student._id },
      {
        $set: {
          academicYear: year,
          status,
          source: "staff",
          confirmedBy: status === "confirmed" ? actor : null,
          confirmedAt: status === "confirmed" ? now : null,
        },
      },
      { upsert: true },
    );
    result.recorded += 1;
  }
  if (status === "confirmed" && newlyConfirmed.length) {
    const generation = await generateFor(req, demand, newlyConfirmed);
    result.generated = generation.assigned;
    result.skipped = generation.skipped;
  }
  await audit(
    req,
    "additional_fee_participation",
    "FeeProAdditionalFee",
    demand._id,
    `${status}: ${students.length} student(s)`,
  );
  return result;
}

/**
 * Cancels a published demand with an auditable reversal. Unpaid installments
 * are cancelled; partly paid ones keep their receipts and get the remaining
 * charge waived, so any money already collected appears as refund due through
 * the existing refund workflow. Nothing is deleted.
 */
export async function cancelAdditionalFee(req, id, body = {}) {
  const schoolId = schoolIdFromReq(req);
  const reason = requiredString(body.reason, "Cancellation reason", 300);
  const demand = await loadDemand(req, id);
  if (demand.status === "Cancelled") throw conflict("This fee is already cancelled");
  const actor = actorFromReq(req);
  const now = new Date();
  const cancelFields = { status: "Cancelled", cancelledAt: now, cancelledBy: actor, cancelReason: reason };

  if (demand.status === "Draft") {
    await FeeProAdditionalFee.updateOne({ _id: demand._id, schoolId, status: "Draft" }, { $set: cancelFields });
    await audit(req, "additional_fee_cancelled", "FeeProAdditionalFee", demand._id, `${demand.demandNo} draft cancelled: ${reason}`);
    return { status: "Cancelled", installmentsCancelled: 0, reversedPaise: 0, refundDuePaise: 0 };
  }

  return withTransaction(async (session) => {
    const claimed = await FeeProAdditionalFee.findOneAndUpdate(
      { _id: demand._id, schoolId, status: "Published" },
      { $set: cancelFields },
      { new: true, session },
    );
    if (!claimed) throw conflict("This fee changed; refresh and retry");
    const installments = await FeeProInstallment.find({
      schoolId,
      additionalFeeId: demand._id,
      status: { $ne: "cancelled" },
    }).session(session);
    let installmentsCancelled = 0;
    let reversedPaise = 0;
    let refundDuePaise = 0;
    for (const installment of installments) {
      const remaining = Math.max(
        0,
        Number(installment.amountPaise || 0) -
          Number(installment.concessionPaise || 0) -
          Number(installment.discountPaise || 0),
      );
      const touched =
        Number(installment.paidPaise || 0) > 0 ||
        Number(installment.lateFeePaidPaise || 0) > 0 ||
        Number(installment.refundedPaise || 0) > 0;
      if (touched) {
        const lateRemaining = lateFeeFor(installment, now);
        installment.concessionPaise = Number(installment.concessionPaise || 0) + remaining;
        installment.lateFeeWaivedPaise = Number(installment.lateFeeWaivedPaise || 0) + lateRemaining;
        refundDuePaise += Number(installment.paidPaise || 0) + Number(installment.lateFeePaidPaise || 0);
        installment.status = statusFor(installment, now);
      } else {
        installment.status = "cancelled";
        installmentsCancelled += 1;
      }
      await installment.save({ session });
      if (remaining > 0) {
        reversedPaise += remaining;
        await addLedger(
          [
            {
              schoolId,
              academicYear: demand.academicYear,
              studentId: installment.studentId,
              entryDate: now,
              kind: "adjustment",
              refType: "additional_fee_cancel",
              refId: demand._id,
              creditPaise: remaining,
              note: `Cancelled ${demand.demandNo}: ${reason}`,
            },
          ],
          session,
        );
      }
    }
    await FeeProAssignment.updateMany(
      { schoolId, additionalFeeId: demand._id, status: "active" },
      { $set: { status: "cancelled" } },
      { session },
    );
    await audit(
      req,
      "additional_fee_cancelled",
      "FeeProAdditionalFee",
      demand._id,
      `${demand.demandNo} cancelled: ${reason}; ${reversedPaise} paise reversed, ${refundDuePaise} paise collected (refund due)`,
      session,
    );
    return {
      status: "Cancelled",
      installmentsCancelled,
      reversedPaise,
      refundDuePaise,
    };
  });
}

/* ── Lists, detail and history ──────────────────────────────────────── */
async function demandTotals(schoolId, year, demandIds) {
  const [installments, assignments] = await Promise.all([
    FeeProInstallment.find({ schoolId, academicYear: year, additionalFeeId: { $in: demandIds } }).lean(),
    FeeProAssignment.find({ schoolId, academicYear: year, additionalFeeId: { $in: demandIds }, status: "active" })
      .select("additionalFeeId")
      .lean(),
  ]);
  const totals = new Map();
  const bucket = (id) => {
    const key = String(id);
    if (!totals.has(key)) totals.set(key, emptyTotals());
    return totals.get(key);
  };
  for (const row of installments) {
    const t = bucket(row.additionalFeeId);
    const serialized = serializeInstallment(row);
    t.assignedPaise += Number(row.amountPaise || 0);
    t.collectedPaise += Number(row.paidPaise || 0) + Number(row.lateFeePaidPaise || 0);
    t.discountedPaise += Number(row.discountPaise || 0);
    t.waivedPaise += Number(row.lateFeeWaivedPaise || 0);
    if (row.status === "cancelled") {
      t.waivedPaise += Math.max(0, Number(row.amountPaise || 0) - Number(row.concessionPaise || 0) - Number(row.discountPaise || 0));
    } else {
      t.waivedPaise += Number(row.concessionPaise || 0);
      t.outstandingPaise += serialized.outstandingPaise;
      t.lateFeePaise += serialized.lateFeePaise;
    }
  }
  for (const row of assignments) bucket(row.additionalFeeId).generatedCount += 1;
  return totals;
}

const sumTotals = (rows) =>
  rows.reduce(
    (acc, row) => {
      for (const key of Object.keys(emptyTotals())) acc[key] += Number(row[key] || 0);
      return acc;
    },
    emptyTotals(),
  );

export async function listAdditionalFees(req, query = {}) {
  const schoolId = schoolIdFromReq(req);
  const year = academicYearFromReq(req);
  const filter = { schoolId, academicYear: year };
  if (query.status) filter.status = allowed(query.status, STATUSES, "status");
  const demands = await FeeProAdditionalFee.find(filter).sort({ createdAt: -1 }).lean();
  const totals = await demandTotals(schoolId, year, demands.map((row) => row._id));
  return demands.map((row) => ({ ...row, totals: totals.get(String(row._id)) || emptyTotals() }));
}

export async function getAdditionalFee(req, id) {
  const schoolId = schoolIdFromReq(req);
  const year = academicYearFromReq(req);
  const demand = await loadDemand(req, id);
  const [preview, assignments, installments, history, totals] = await Promise.all([
    buildPreview(schoolId, year, demand),
    FeeProAssignment.find({ schoolId, additionalFeeId: demand._id }).sort({ createdAt: -1 }).lean(),
    FeeProInstallment.find({ schoolId, additionalFeeId: demand._id }).lean(),
    FeeProAudit.find({ schoolId, entityType: "FeeProAdditionalFee", entityId: demand._id })
      .sort({ createdAt: -1 })
      .limit(100)
      .lean(),
    demandTotals(schoolId, year, [demand._id]),
  ]);
  const studentIds = [...new Set(assignments.map((row) => String(row.studentId)))];
  const students = await Student.find({ schoolId, _id: { $in: studentIds } }).select(STUDENT_FIELDS).lean();
  const byStudent = new Map(students.map((row) => [String(row._id), row]));
  const installmentByAssignment = new Map(installments.map((row) => [String(row.assignmentId), serializeInstallment(row)]));
  return {
    demand,
    totals: totals.get(String(demand._id)) || emptyTotals(),
    preview,
    assignments: assignments.map((row) => {
      const inst = installmentByAssignment.get(String(row._id)) || {};
      const student = byStudent.get(String(row.studentId));
      return {
        id: row._id,
        studentId: row.studentId,
        name: student ? nameOf(student) : "Student",
        admissionNumber: student?.studentId || "",
        assignmentStatus: row.status,
        amountPaise: Number(row.totalPaise || 0),
        paidPaise: Number(inst.paidPaise || 0) + Number(inst.lateFeePaidPaise || 0),
        discountPaise: Number(inst.discountPaise || 0),
        outstandingPaise: Number(inst.outstandingPaise || 0),
        installmentStatus: inst.status || "",
        createdAt: row.createdAt,
      };
    }),
    history,
  };
}

/* ── Reports ───────────────────────────────────────────────────────── */
export async function getAdditionalFeeReport(req, query = {}) {
  const schoolId = schoolIdFromReq(req);
  const year = academicYearFromReq(req);
  const type = allowed(query.type, REPORT_TYPES, "report type", "demands");
  const demandFilter = { schoolId, academicYear: year, status: { $ne: "Draft" } };
  if (query.additionalFeeId) demandFilter._id = objectId(query.additionalFeeId, "additionalFeeId");
  const demands = await FeeProAdditionalFee.find(demandFilter).sort({ createdAt: -1 }).lean();
  const demandIds = demands.map((row) => row._id);
  const demandById = new Map(demands.map((row) => [String(row._id), row]));

  const installmentFilter = { schoolId, academicYear: year, additionalFeeId: { $in: demandIds } };
  if (type === "student") {
    if (!query.studentId) throw badRequest("Select a student for the statement");
    installmentFilter.studentId = objectId(query.studentId, "studentId");
  }
  const [installments, participation, totals, students, classes] = await Promise.all([
    FeeProInstallment.find(installmentFilter).sort({ dueDate: 1 }).lean(),
    FeeProAdditionalParticipation.find({ schoolId, academicYear: year, additionalFeeId: { $in: demandIds } }).lean(),
    demandTotals(schoolId, year, demandIds),
    Student.find({ schoolId }).select("firstName lastName studentId classId").lean(),
    Class.find({ schoolId }).select("name").lean(),
  ]);
  const studentById = new Map(students.map((row) => [String(row._id), row]));
  const classById = new Map(classes.map((row) => [String(row._id), row.name]));
  const demandRef = (row) => demandById.get(String(row.additionalFeeId)) || {};
  const serialized = installments.map((row) => ({ raw: row, ...serializeInstallment(row) }));
  let rows = [];

  if (type === "demands") {
    rows = demands.map((demand) => ({
      demandNo: demand.demandNo,
      title: demand.title,
      headName: demand.headName,
      applicabilityType: demand.applicabilityType,
      status: demand.status,
      dueDate: demand.dueDate,
      ...(totals.get(String(demand._id)) || emptyTotals()),
    }));
  } else if (type === "collection") {
    rows = demands.map((demand) => {
      const t = totals.get(String(demand._id)) || emptyTotals();
      return {
        demandNo: demand.demandNo,
        title: demand.title,
        status: demand.status,
        assignedPaise: t.assignedPaise,
        collectedPaise: t.collectedPaise,
        outstandingPaise: t.outstandingPaise,
        collectedPct: t.assignedPaise ? Math.round((t.collectedPaise * 100) / t.assignedPaise) : 0,
      };
    });
  } else if (type === "outstanding") {
    rows = serialized
      .filter((row) => row.raw.status !== "cancelled" && row.outstandingPaise > 0)
      .map((row) => {
        const student = studentById.get(String(row.raw.studentId));
        return {
          demandNo: demandRef(row.raw).demandNo || "",
          title: demandRef(row.raw).title || row.raw.headName,
          studentName: student ? nameOf(student) : "Student",
          admissionNumber: student?.studentId || "",
          className: classById.get(String(row.raw.classId)) || "",
          dueDate: row.raw.dueDate,
          outstandingPaise: row.outstandingPaise,
          lateFeePaise: row.lateFeePaise,
          status: row.status,
        };
      });
  } else if (type === "class") {
    const grouped = new Map();
    for (const row of serialized) {
      const key = `${String(row.raw.additionalFeeId)}|${String(row.raw.classId)}`;
      if (!grouped.has(key)) {
        grouped.set(key, {
          demandNo: demandRef(row.raw).demandNo || "",
          title: demandRef(row.raw).title || "",
          className: classById.get(String(row.raw.classId)) || "",
          students: new Set(),
          assignedPaise: 0,
          collectedPaise: 0,
          outstandingPaise: 0,
        });
      }
      const g = grouped.get(key);
      g.students.add(String(row.raw.studentId));
      g.assignedPaise += Number(row.raw.amountPaise || 0);
      g.collectedPaise += Number(row.raw.paidPaise || 0) + Number(row.raw.lateFeePaidPaise || 0);
      if (row.raw.status !== "cancelled") g.outstandingPaise += row.outstandingPaise;
    }
    rows = [...grouped.values()].map((g) => ({ ...g, students: g.students.size }));
  } else if (type === "student") {
    rows = serialized.map((row) => ({
      demandNo: demandRef(row.raw).demandNo || "",
      title: demandRef(row.raw).title || row.raw.headName,
      dueDate: row.raw.dueDate,
      amountPaise: Number(row.raw.amountPaise || 0),
      discountPaise: Number(row.raw.discountPaise || 0),
      concessionPaise: Number(row.raw.concessionPaise || 0),
      paidPaise: Number(row.raw.paidPaise || 0) + Number(row.raw.lateFeePaidPaise || 0),
      lateFeePaise: row.lateFeePaise,
      outstandingPaise: row.outstandingPaise,
      status: row.status,
    }));
  } else if (type === "participation") {
    rows = demands
      .filter((demand) => demand.applicabilityType === "optional")
      .map((demand) => {
        const records = participation.filter((row) => String(row.additionalFeeId) === String(demand._id));
        const count = (status) => records.filter((row) => row.status === status).length;
        return {
          demandNo: demand.demandNo,
          title: demand.title,
          eligible: (demand.snapshotStudentIds || []).length,
          invited: count("invited"),
          confirmed: count("confirmed"),
          declined: count("declined"),
          notResponded: Math.max(0, (demand.snapshotStudentIds || []).length - records.length),
          generated: (totals.get(String(demand._id)) || emptyTotals()).generatedCount,
        };
      });
  } else if (type === "cancelled") {
    rows = demands
      .filter((demand) => demand.status === "Cancelled")
      .map((demand) => {
        const t = totals.get(String(demand._id)) || emptyTotals();
        return {
          demandNo: demand.demandNo,
          title: demand.title,
          cancelledAt: demand.cancelledAt,
          reason: demand.cancelReason,
          assignedPaise: t.assignedPaise,
          reversedPaise: t.waivedPaise,
          refundDuePaise: t.collectedPaise,
        };
      });
  } else if (type === "breakdown") {
    rows = demands.map((demand) => {
      const mine = serialized.filter((row) => String(row.raw.additionalFeeId) === String(demand._id));
      return {
        demandNo: demand.demandNo,
        title: demand.title,
        discountPaise: mine.reduce((sum, row) => sum + Number(row.raw.discountPaise || 0), 0),
        lateFeeCollectedPaise: mine.reduce((sum, row) => sum + Number(row.raw.lateFeePaidPaise || 0), 0),
        lateFeeWaivedPaise: mine.reduce((sum, row) => sum + Number(row.raw.lateFeeWaivedPaise || 0), 0),
        lateFeeOutstandingPaise: mine.reduce((sum, row) => sum + (row.raw.status === "cancelled" ? 0 : row.lateFeePaise), 0),
      };
    });
  }

  const all = [...totals.values()];
  const overall = sumTotals(all);
  overall.participants = participation.filter((row) => row.status === "confirmed").length;
  overall.refundDuePaise = demands
    .filter((demand) => demand.status === "Cancelled")
    .reduce((sum, demand) => sum + (totals.get(String(demand._id))?.collectedPaise || 0), 0);
  return { type, rows, totals: overall };
}
