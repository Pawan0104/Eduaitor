import { useEffect, useMemo, useState } from "react";
import { Plus, X } from "lucide-react";
import { toast } from "react-toastify";
import { personName } from "./AttendanceShared";

const ALLOW = "bg-amber-50 text-amber-800 border-amber-200";
const APPROVED = "bg-emerald-50 text-emerald-700 border-emerald-200";
const REJECTED = "bg-rose-50 text-rose-700 border-rose-200";
const CANCELLED = "bg-rose-50 text-rose-700 border-rose-200";

const STATUS_STYLE = {
  pending: ALLOW,
  approved: APPROVED,
  rejected: REJECTED,
  cancelled: CANCELLED,
};

const statusLabel = (status) => {
  const value = String(status || "pending");
  return value.charAt(0).toUpperCase() + value.slice(1);
};

const asArray = (value) => {
  if (Array.isArray(value)) return value;
  if (Array.isArray(value?.rows)) return value.rows;
  return [];
};

const idOf = (value) => {
  if (value && typeof value === "object") return String(value._id || value.id || "");
  return String(value || "");
};

export const classMetaOf = (student, classes = []) => {
  const id = idOf(student?.classId || student?.class);
  const meta = classes.find((item) => String(item._id) === id);
  const details = meta?.details || [];
  const sectionId = idOf(student?.sectionId || student?.section);
  const detail = details.find((item) => {
    const section = item?.sectionId;
    return (
      String(
        section && typeof section === "object" ? section._id : section || item?._id,
      ) === sectionId
    );
  });
  const className =
    meta?.name ||
    meta?.className ||
    (student?.classId && typeof student.classId === "object"
      ? student.classId.name
      : student?.className) ||
    "";
  const sectionName =
    detail?.sectionName ||
    detail?.sectionId?.name ||
    (student?.sectionId && typeof student.sectionId === "object"
      ? student.sectionId.name
      : student?.sectionName) ||
    "";
  return {
    label:
      className && sectionName
        ? `${className}-${sectionName}`
        : className || sectionName || "—",
  };
};

export const admissionOf = (student) =>
  String(
    student?.admissionNumber ||
      student?.admissionNo ||
      student?.admNo ||
      student?.studentId ||
      student?._id ||
      "—",
  );

const dayCount = (from, to) => {
  const start = new Date(`${from}T00:00:00`);
  const end = new Date(`${to}T00:00:00`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return 1;
  return Math.max(1, Math.round((end - start) / 86400000) + 1);
};

const dayKey = (value) =>
  `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(
    value.getDate(),
  ).padStart(2, "0")}`;

const datesBetween = (from, to) => {
  const start = new Date(`${from}T00:00:00`);
  const end = new Date(`${to}T00:00:00`);
  const dates = [];
  for (
    let cursor = start;
    cursor <= end && dates.length < 180;
    cursor = new Date(cursor.getTime() + 86400000)
  ) {
    dates.push(dayKey(cursor));
  }
  return dates;
};

function StatusBadge({ status }) {
  return (
    <span
      className={`inline-flex rounded border px-2.5 py-0.5 text-[11px] font-semibold ${
        STATUS_STYLE[status] || ALLOW
      }`}
    >
      {statusLabel(status)}
    </span>
  );
}

function LeaveModal({ students, classes, initialDate, onClose, onSubmit }) {
  const [studentId, setStudentId] = useState("");
  const [fromDate, setFromDate] = useState(initialDate);
  const [toDate, setToDate] = useState(initialDate);
  const [reason, setReason] = useState("");

  const options = useMemo(
    () =>
      students.map((student) => ({
        id: String(student._id),
        label: `${personName(student).toUpperCase()} (${
          classMetaOf(student, classes).label
        } · Adm #${admissionOf(student)})`,
      })),
    [students, classes],
  );

  useEffect(() => {
    if (!studentId && options.length) setStudentId(options[0].id);
  }, [options, studentId]);

  const submit = () => {
    if (!studentId) return toast.warning("Select a student.");
    if (!fromDate || !toDate) return toast.warning("Select start and end dates.");
    if (new Date(fromDate) > new Date(toDate)) {
      return toast.warning("Start date cannot be after end date.");
    }
    if (!reason.trim()) return toast.warning("Reason is required.");
    const student = students.find((item) => String(item._id) === studentId);
    onSubmit({
      studentId,
      fromDate,
      toDate,
      reason: reason.trim(),
      studentName: personName(student).toUpperCase(),
      admission: admissionOf(student),
      classLabel: classMetaOf(student, classes).label,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Add Student Leave Request"
        className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
      >
        <div className="flex shrink-0 items-start justify-between gap-3 bg-[#4834b8] px-5 py-4 text-white">
          <div className="min-w-0">
            <h3 className="text-sm font-bold leading-snug sm:text-base">
              Add Student Leave Request
            </h3>
            <p className="mt-0.5 text-[11.5px] leading-snug text-white/80">
              Approving will auto-mark Leave in Student Attendance
            </p>
          </div>
          <button
            type="button"
            aria-label="Close modal"
            onClick={onClose}
            className="shrink-0 cursor-pointer rounded-lg p-1.5 text-white/80 hover:bg-white/10 hover:text-white"
          >
            <X size={16} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 text-xs text-slate-800">
          <div className="space-y-3">
            <div>
              <label className="mb-1 block font-semibold text-slate-700">
                Student
              </label>
              <select
                value={studentId}
                onChange={(event) => setStudentId(event.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 outline-none focus:border-[#4834b8]"
              >
                {options.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block font-semibold text-slate-700">
                  Start Date
                </label>
                <input
                  type="date"
                  value={fromDate}
                  onChange={(event) => setFromDate(event.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 outline-none focus:border-[#4834b8]"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold text-slate-700">
                  End Date
                </label>
                <input
                  type="date"
                  value={toDate}
                  onChange={(event) => setToDate(event.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 outline-none focus:border-[#4834b8]"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block font-semibold text-slate-700">
                Reason <span className="text-rose-500">*</span>
              </label>
              <textarea
                rows={3}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                placeholder="Medical / Family function..."
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 outline-none focus:border-[#4834b8]"
              />
            </div>
          </div>
        </div>

        <div className="flex shrink-0 justify-end gap-2 border-t border-slate-200 px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={submit}
            className="cursor-pointer rounded-lg bg-[#4834b8] px-3 py-2 text-xs font-semibold text-white hover:bg-[#3c2a9e]"
          >
            Submit Student Leave
          </button>
        </div>
      </div>
    </div>
  );
}

export default function StudentLeaveRequests({
  students,
  classes,
  date,
  leaveStore,
  setLeaveStore,
  leaveSync,
  applyLeaveSync,
  statuses,
}) {
  const [showModal, setShowModal] = useState(false);
  const [filterStatus, setFilterStatus] = useState("all");

  const rows = useMemo(() => asArray(leaveStore), [leaveStore]);
  const pendingCount = rows.filter((row) => row.status === "pending").length;
  const filteredRows = useMemo(
    () =>
      filterStatus === "all"
        ? rows
        : rows.filter((row) => row.status === filterStatus),
    [rows, filterStatus],
  );

  const updateRow = (id, status) => {
    setLeaveStore({
      initialized: true,
      rows: rows.map((row) => (row.id === id ? { ...row, status } : row)),
    });
  };

  const approve = (row) => {
    const next = { ...leaveSync };
    datesBetween(row.fromDate, row.toDate).forEach((day) => {
      const key = `${row.studentId}|${day}`;
      if (!next[key]) {
        next[key] = {
          status: "Leave",
          previous:
            day === date ? statuses[row.studentId] || "Present" : "Present",
          leaveId: row.id,
        };
      }
    });
    applyLeaveSync(next);
    updateRow(row.id, "approved");
    toast.success("Leave approved — student attendance marked as Leave.");
  };

  const reject = (row) => {
    updateRow(row.id, "rejected");
    toast.success("Leave request rejected.");
  };

  const cancel = (row) => {
    const next = {};
    Object.entries(leaveSync).forEach(([key, entry]) => {
      if (entry.leaveId !== row.id) next[key] = entry;
    });
    applyLeaveSync(next);
    updateRow(row.id, "cancelled");
    toast.success("Leave cancelled — auto-synced attendance reverted.");
  };

  const addLeave = (draft) => {
    setLeaveStore({
      initialized: true,
      rows: [
        {
          id: `leave-${Date.now()}`,
          ...draft,
          status: "pending",
        },
        ...rows,
      ],
    });
    setShowModal(false);
    toast.success("Student leave request added.");
  };

  return (
    <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/70 px-4 py-3">
        <div>
          <h2 className="text-sm font-bold text-slate-900">
            Student Leave Requests ({pendingCount})
          </h2>
          <p className="text-xs text-slate-500">
            Approving a student leave automatically updates Student Attendance to
            Leave. Cancelling reverts auto-synced rows.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowModal(true)}
          className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#4834b8] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#3c2a9e]"
        >
          <Plus size={14} /> Add Student Leave
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 px-4 py-2.5">
        {["all", "pending", "approved", "rejected"].map((status) => (
          <button
            key={status}
            type="button"
            onClick={() => setFilterStatus(status)}
            className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              filterStatus === status
                ? "bg-[#4834b8] text-white"
                : "border border-slate-200 bg-white text-slate-600 hover:border-slate-300"
            }`}
          >
            {status === "all" ? "All" : statusLabel(status)}
          </button>
        ))}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
              <th className="px-4 py-2.5">Student</th>
              <th className="px-4 py-2.5">Dates</th>
              <th className="px-4 py-2.5">Reason</th>
              <th className="px-4 py-2.5">Status</th>
              <th className="px-4 py-2.5 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filteredRows.length ? (
              filteredRows.map((row) => (
                <tr key={row.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3">
                    <div className="font-semibold text-slate-900">
                      {row.studentName || personName({ firstName: row.studentName })}
                    </div>
                    <div className="font-mono text-[11px] tabular-nums text-slate-500">
                      Adm #{row.admission} · {row.classLabel}
                    </div>
                  </td>
                  <td className="px-4 py-3 font-mono tabular-nums text-slate-700">
                    {row.fromDate} → {row.toDate} ({dayCount(row.fromDate, row.toDate)}d)
                  </td>
                  <td className="px-4 py-3 text-slate-700">{row.reason}</td>
                  <td className="px-4 py-3">
                    <StatusBadge status={row.status} />
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      {row.status === "pending" && (
                        <>
                          <button
                            type="button"
                            onClick={() => approve(row)}
                            className="cursor-pointer rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            onClick={() => reject(row)}
                            className="cursor-pointer rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100"
                          >
                            Reject
                          </button>
                        </>
                      )}
                      {row.status === "approved" && (
                        <button
                          type="button"
                          onClick={() => cancel(row)}
                          className="cursor-pointer rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          Cancel Leave
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan={5} className="px-4 py-10 text-center text-xs text-slate-400">
                  No student leave requests found.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {showModal && (
        <LeaveModal
          students={students}
          classes={classes}
          initialDate={date}
          onClose={() => setShowModal(false)}
          onSubmit={addLeave}
        />
      )}
    </section>
  );
}
