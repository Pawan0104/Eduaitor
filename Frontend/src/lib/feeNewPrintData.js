import { outstandingPaise, studentLabel } from "./feeNewUtils";

/**
 * Builders for the printable fee receipt / invoice.
 * Kept out of the component file so Fast Refresh only sees components there.
 */

export const printDateLabel = (value) => {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
};

export function buildReceiptPrintData(receipt = {}, meta = {}) {
  const student =
    (meta.students || []).find(
      (item) => String(item._id) === String(receipt.studentId),
    ) || null;
  const allocations = Array.isArray(receipt.allocations)
    ? receipt.allocations
    : [];
  const latePaidPaise = allocations.reduce(
    (sum, allocation) => sum + Number(allocation.lateFeePaise || 0),
    0,
  );
  const lines = allocations.map((allocation) => {
    const amountPaise = Number(allocation.amountPaise || allocation.netPaise || 0);
    const lateFeePaise = Number(allocation.lateFeePaise || 0);
    return {
      label: allocation.headName || "Fee",
      detail: [
        allocation.dueLabel,
        allocation.dueDate ? printDateLabel(allocation.dueDate) : "",
      ]
        .filter(Boolean)
        .join(" · "),
      amountPaise: Math.max(0, amountPaise - lateFeePaise),
      paidPaise: Math.max(0, amountPaise - lateFeePaise),
    };
  });
  if (latePaidPaise > 0) {
    lines.push({
      label: "Late Fee / Fine",
      detail: "Late payment charge",
      amountPaise: latePaidPaise,
      paidPaise: latePaidPaise,
    });
  }
  return {
    kind: "receipt",
    title:
      String(receipt.status || "").toLowerCase() === "cancelled"
        ? "Cancelled Fee Receipt"
        : "Fee Receipt",
    school: meta.school || {},
    documentNo: receipt.receiptNo || receipt.receiptNumber || "",
    date: receipt.paymentDate || receipt.createdAt,
    session: receipt.academicYear || meta.academicYear || "",
    student: {
      name: student
        ? studentLabel(student)
        : String(receipt.studentId || "Student"),
      admissionNumber: student?.studentId || "",
      className: student?.classId?.name || "",
      sectionName: student?.sectionId?.name || "",
    },
    lines,
    totals: {
      totalPaise: Number(receipt.grossPaise ?? receipt.amountPaise ?? 0),
      discountPaise: Number(receipt.discountPaise || 0),
      paidPaise: Number(receipt.amountPaise || 0),
    },
    payment: {
      mode: receipt.paymentMode || receipt.mode || "",
      reference: receipt.referenceNo || receipt.utr || "",
      remarks: receipt.remarks || "",
      collectedBy:
        receipt.collectedBy?.name || receipt.collectedBy?.email || "",
    },
  };
}

export function buildInvoicePrintData({
  student,
  dues = [],
  meta = {},
  title = "Fee Invoice",
}) {
  const studentDoc =
    student && typeof student === "object" && !Array.isArray(student)
      ? student
      : null;
  const lines = dues.map((due) => ({
    label: due.headName || "Fee",
    detail: [due.label, due.dueDate ? printDateLabel(due.dueDate) : ""]
      .filter(Boolean)
      .join(" · "),
    amountPaise: Math.max(
      0,
      Number(due.netPaise || 0) - Number(due.concessionPaise || 0),
    ),
    paidPaise: Number(due.paidPaise || 0),
    outstandingPaise: outstandingPaise(due),
  }));
  return {
    kind: "invoice",
    title,
    school: meta.school || {},
    documentNo: "",
    date: new Date(),
    session: meta.academicYear || "",
    student: {
      name: studentDoc
        ? studentLabel(studentDoc)
        : typeof student === "string"
          ? student
          : "",
      admissionNumber: studentDoc?.studentId || "",
      className: studentDoc?.classId?.name || "",
      sectionName: studentDoc?.sectionId?.name || "",
    },
    lines,
    totals: {
      totalPaise: lines.reduce((sum, line) => sum + line.amountPaise, 0),
      discountPaise: 0,
      paidPaise: lines.reduce((sum, line) => sum + line.paidPaise, 0),
      outstandingPaise: lines.reduce(
        (sum, line) => sum + Number(line.outstandingPaise || 0),
        0,
      ),
    },
    payment: null,
  };
}
