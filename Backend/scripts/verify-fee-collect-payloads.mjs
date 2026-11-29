/**
 * Regression check for fee-new collection payload compatibility.
 *
 * Verifies that the collection endpoint accepts both the current integer-paise
 * payload and the legacy numeric-rupee payload, including floating-point
 * artefacts such as 0.1 + 0.2. Malformed decimal input must return HTTP 400
 * rather than an opaque HTTP 500.
 */
import assert from "node:assert/strict";

import { MongoMemoryReplSet } from "mongodb-memory-server";
import mongoose from "mongoose";

import Student from "../models/student.js";
import FeeNewAssignment from "../models/feeNewAssignment.js";
import FeeNewDue from "../models/feeNewDue.js";
import { collectFee } from "../services/feeNewService.js";
import { feeNewAsyncHandler } from "../utils/feeNewUtils.js";

const replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
await replSet.waitUntilRunning();
await mongoose.connect(replSet.getUri());

let failed = false;

try {
  const schoolId = new mongoose.Types.ObjectId();
  const studentId = new mongoose.Types.ObjectId();
  const classId = new mongoose.Types.ObjectId();
  const headId = new mongoose.Types.ObjectId();
  const structureVersionId = new mongoose.Types.ObjectId();

  await Student.create({
    _id: studentId,
    schoolId,
    firstName: "Verify",
    lastName: "Student",
    category: "General",
  });

  await FeeNewAssignment.create({
    schoolId,
    academicYear: "2026-27",
    studentId,
    classId,
    structureVersionId,
    snapshot: { structureVersionId, lines: [] },
    originalPaise: 10000,
    netPaise: 10000,
  });

  const req = {
    user: {
      school_id: String(schoolId),
      role: "school_admin",
      name: "Verify User",
      email: "verify@example.com",
    },
    academicYear: "2026-27",
  };

  const floatArtifact = 0.1 + 0.2;
  const scenarios = [
    {
      name: "integer paise payload",
      netPaise: 10000,
      body: {
        amountPaise: 10000,
        allocation: [{ amountPaise: 10000 }],
      },
      expectedPaise: 10000,
    },
    {
      name: "legacy numeric rupee payload",
      netPaise: 5000,
      body: {
        amount: 50,
        allocation: [{ amount: 50 }],
      },
      expectedPaise: 5000,
    },
    {
      name: "bank transfer paise payload",
      netPaise: 7000,
      body: {
        mode: "Bank Transfer",
        referenceNo: "BNK-VERIFY-1",
        amountPaise: 7000,
        allocation: [{ amountPaise: 7000 }],
      },
      expectedPaise: 7000,
    },
    {
      name: "legacy float artefact payload",
      netPaise: 30,
      body: {
        amount: floatArtifact,
        allocation: [{ amount: floatArtifact }],
      },
      expectedPaise: 30,
    },
    {
      name: "malformed decimal string rejected",
      netPaise: 10000,
      body: {
        amount: "100.005",
        allocation: [{ amount: "100.005" }],
      },
      expectStatus: 400,
    },
    {
      name: "float paise rejected with HTTP 400",
      netPaise: 10000,
      body: {
        amountPaise: 10000.5,
        allocation: [{ amountPaise: 10000.5 }],
      },
      expectStatus: 400,
    },
  ];

  for (const [index, scenario] of scenarios.entries()) {
    const due = await FeeNewDue.create({
      schoolId,
      academicYear: "2026-27",
      assignmentId: new mongoose.Types.ObjectId(),
      planLineId: new mongoose.Types.ObjectId(),
      studentId,
      classId,
      headId,
      headName: "Verify Head",
      label: `Verify Head · Installment ${index + 1}`,
      originalPaise: scenario.netPaise,
      netPaise: scenario.netPaise,
      dueDate: new Date("2026-04-10T00:00:00.000Z"),
      outstandingPaise: scenario.netPaise,
    });

    const body = {
      studentId: String(studentId),
      idempotencyKey: `verify-fee-collect-${index + 1}`,
      mode: "Cash",
      paymentDate: "2026-11-29",
      ...scenario.body,
      allocation: scenario.body.allocation.map((item) => ({
        ...item,
        dueId: String(due._id),
      })),
    };

    try {
      const receipt = await collectFee(req, body);
      if (scenario.expectStatus) {
        throw new Error(`Expected HTTP ${scenario.expectStatus}`);
      }
      assert.equal(receipt.amountPaise, scenario.expectedPaise);
      console.log(`PASS ${scenario.name}: ${receipt.receiptNo}`);
    } catch (error) {
      if (
        scenario.expectStatus &&
        error?.status === scenario.expectStatus
      ) {
        console.log(`PASS ${scenario.name}: HTTP ${error.status}`);
        continue;
      }
      failed = true;
      console.error(`FAIL ${scenario.name}:`, error?.stack || error);
    }
  }

  const invoke = async (thrown) => {
    const res = {
      statusCode: null,
      body: null,
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(body) {
        this.body = body;
        return this;
      },
    };
    await feeNewAsyncHandler(async () => {
      throw thrown;
    })({}, res);
    return res;
  };

  try {
    const validation = await invoke(
      new Error("amountPaise must be an integer paise value"),
    );
    assert.equal(validation.statusCode, 400);
    assert.match(validation.body.message, /integer paise/);
    console.log("PASS money validation error returns HTTP 400");

    const internal = await invoke(new Error("socket hang up"));
    assert.equal(internal.statusCode, 500);
    assert.equal(internal.body.message, "Fee Management (New) request failed.");
    console.log("PASS internal error remains an opaque HTTP 500");
  } catch (error) {
    failed = true;
    console.error("FAIL error envelope checks:", error?.stack || error);
  }
} finally {
  await mongoose.disconnect();
  await replSet.stop();
}

if (failed) process.exitCode = 1;
