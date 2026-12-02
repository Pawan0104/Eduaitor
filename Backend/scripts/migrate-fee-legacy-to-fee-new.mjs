/**
 * Safe, repeatable legacy FeeStructure -> Fee Management (New) conversion.
 *
 * Default is DRY-RUN. Pass `--apply` to write.
 *
 *   node scripts/migrate-fee-legacy-to-fee-new.mjs \
 *     --school-id=<id> --academic-year=2026-27 [--apply] \
 *     [--assign=true] [--reconcile=true]
 *
 * Converts class fee templates + fee heads and published class structures.
 * It does NOT fabricate paid balances, receipts, payment allocations, paid due
 * history, refunds, concessions, or approvals. Classic Payment records require
 * a separate manual reconciliation; no classic payment is marked paid here.
 */
import dotenv from "dotenv";
import mongoose from "mongoose";

import Class from "../models/class.js";
import FeeNewHead from "../models/feeNewHead.js";
import FeeNewStructureVersion from "../models/feeNewStructureVersion.js";
import FeeStructure from "../models/feeStructure.js";
import { normalizeFeeFrequency, feeFrequencyMeta } from "../utils/feeInstallments.js";
import { splitPaise, toPaise } from "../utils/feeNewMoney.js";
import { bulkAssignStructure } from "../services/feeNewService.js";
import { reconcileStudentGroups } from "../services/studentGroupService.js";

dotenv.config({ path: new URL("../.env", import.meta.url) });

const args = {};
for (const entry of process.argv.slice(2)) {
  const match = /^--([\w-]+)(?:=(.*))?$/.exec(entry);
  if (match) args[match[1]] = match[2] ?? "true";
}

const schoolId = args["school-id"];
const academicYear = String(args["academic-year"] || "").trim();
const apply = args.apply === "true" || args.apply === true;
const assign = args.assign === "true";
const reconcile = args.reconcile === "true";

if (!schoolId || !mongoose.Types.ObjectId.isValid(schoolId) || !academicYear) {
  console.error(
    "Usage: node scripts/migrate-fee-legacy-to-fee-new.mjs --school-id=<id> --academic-year=<YYYY-YY> [--apply] [--assign=true] [--reconcile=true]",
  );
  process.exit(1);
}
if (!process.env.MONGO_URI) {
  console.error("MONGO_URI is not set");
  process.exit(1);
}

const schoolObjectId = new mongoose.Types.ObjectId(schoolId);
const summary = {
  dryRun: !apply,
  schoolId,
  academicYear,
  classes: 0,
  headsSeen: 0,
  headsCreated: 0,
  headsUpdated: 0,
  structuresCreated: 0,
  structuresUpdated: 0,
  structuresSkipped: [],
  paymentsNotMigrated:
    "Classic Payment rows are intentionally not converted into FeeNewPayment without verified due allocations.",
};

const serviceTypeFor = (fee = {}) => {
  const category = String(fee.category || "").toLowerCase();
  if (category === "transport" || /transport|bus/i.test(fee.name || "")) return "transport";
  if (category === "hostel" || /hostel/i.test(fee.name || "")) return "hostel";
  return "none";
};

const appliesToFor = (value) => {
  if (value === "New" || value === "Old") return value;
  return "All";
};

const splitTotal = (totalPaise, count) => splitPaise(totalPaise, count);

const frequencyFor = (value) => normalizeFeeFrequency(value || "annually");

async function convertStructure(legacy, klass) {
  const className = klass?.name || klass?.className || "Class";
  const structureName = `Migrated · ${className}`;
  const frequency = frequencyFor(legacy.frequency);
  const lines = [];

  for (const [index, fee] of (legacy.fees || []).entries()) {
    const name = String(fee.name || `Fee ${index + 1}`).trim();
    if (!name) continue;

    const serviceType = serviceTypeFor(fee);
    const appliesTo = appliesToFor(fee.appliesTo);
    let amountPaise;
    try {
      amountPaise = toPaise(fee.amount ?? 0, { field: `fee ${name}` });
    } catch {
      amountPaise = 0;
      summary.structuresSkipped.push(`Invalid amount on ${name}`);
    }

    let head = await FeeNewHead.findOne({
      schoolId: schoolObjectId,
      name,
    }).setOptions({ skipSession: true });
    if (!head) {
      summary.headsCreated += 1;
      head = { name, serviceType, appliesTo, active: true };
      if (apply) {
        head = await FeeNewHead.create({
          schoolId: schoolObjectId,
          name,
          serviceType,
          appliesTo,
          active: true,
          collectionType: "Recurring",
        });
      }
    } else {
      summary.headsUpdated += 1;
      if (apply) {
        await FeeNewHead.updateOne(
          { _id: head._id, schoolId: schoolObjectId },
          { $set: { serviceType, appliesTo, active: true } },
        ).setOptions({ skipSession: true });
      }
    }

    const count = feeFrequencyMeta(frequency).count || 1;
    const installments = splitTotal(amountPaise, count);
    lines.push({
      headId: head._id || new mongoose.Types.ObjectId(),
      headName: name,
      serviceType,
      collectionType: "Recurring",
      appliesTo,
      amountPaise,
      frequency,
      installmentAmountPaise: installments[0] || 0,
      dueDay: 1,
      dueDate: null,
      lateFee: { enabled: false, amountPaise: 0, frequency: "monthly" },
      lineOrder: index,
    });
    summary.headsSeen += 1;
  }

  if (!lines.length) {
    summary.structuresSkipped.push(`No valid lines for class ${className}`);
    return null;
  }

  const filter = {
    schoolId: schoolObjectId,
    academicYear,
    targetType: "class",
    classId: legacy.class,
    name: structureName,
  };
  const existing = await FeeNewStructureVersion.findOne(filter).setOptions({ skipSession: true });
  if (existing) summary.structuresUpdated += 1;
  else summary.structuresCreated += 1;

  if (!apply) return existing || null;

  return FeeNewStructureVersion.findOneAndUpdate(
    filter,
    {
      $set: {
        schoolId: schoolObjectId,
        academicYear,
        targetType: "class",
        classId: legacy.class,
        name: structureName,
        description: `Converted from classic FeeStructure ${String(legacy._id)}`,
        status: "Published",
        version: Number(existing?.version || 0) + 1,
        lines,
        publishedAt: new Date(),
        publishedBy: { name: "migrate-fee-legacy-to-fee-new", role: "script" },
      },
    },
    { new: true, upsert: true, setDefaultsOnInsert: true },
  ).setOptions({ skipSession: true });
}

await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 20000 });
try {
  const legacyStructures = await FeeStructure.find({
    schoolId: schoolObjectId,
    ...(args["class-id"] ? { class: args["class-id"] } : {}),
  }).lean();

  const classes = await Class.find({
    schoolId: schoolObjectId,
    _id: { $in: legacyStructures.map((row) => row.class).filter(Boolean) },
  }).lean();
  const classById = new Map(classes.map((row) => [String(row._id), row]));
  summary.classes = classes.length;

  const req = {
    user: {
      school_id: schoolId,
      role: "school_admin",
      _id: null,
      staff_id: null,
      email: "migration@eduaitor.local",
      name: "Fee Migration",
    },
    academicYear,
  };

  const converted = [];
  for (const legacy of legacyStructures) {
    const structure = await convertStructure(legacy, classById.get(String(legacy.class)));
    if (structure) converted.push(structure);
  }

  if (apply && assign) {
    for (const structure of converted) {
      await bulkAssignStructure(req, {
        structureVersionId: String(structure._id),
        startDate: args["start-date"] || undefined,
      });
    }
  }
  if (apply && reconcile) {
    await reconcileStudentGroups(req, {
      academicYear,
      preview: false,
    });
  }

  console.log(JSON.stringify(summary, null, 2));
} finally {
  await mongoose.disconnect();
}
