import { useCallback, useEffect, useMemo, useState } from "react";
import axios from "axios";
import { toast } from "react-toastify";
import { useNavigate } from "react-router-dom";
import {
  CalendarCheck,
  ClipboardList,
  Download,
  FileBarChart,
  Fingerprint,
  MapPin,
  Plus,
  Printer,
  RefreshCw,
  Search,
  Settings2,
  SlidersHorizontal,
  UserCheck,
  X,
} from "lucide-react";
import { useStoredState } from "./AttendanceShared";
import StaffLeaveTypeManager from "./StaffLeaveTypeManager";
import {
  DEFAULT_STAFF_LEAVE_TYPES,
  defaultQuotaForCode,
  ensureDefaultStaffLeaveTypes,
  ensureDefaultStaffLeavePolicy,
  fetchStaffLeavePolicy,
  toAttendanceLeaveType,
} from "../lib/staffLeaveTypes";

const API = import.meta.env.VITE_API_URL;
const pad = (value) => String(value).padStart(2, "0");
const dayKey = (value) =>
  `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
const TODAY = dayKey(new Date());

const STATUSES = ["Present", "Absent", "Leave", "Late", "Half Day"];
const FILTER_STATUSES = [
  ...STATUSES,
  "Missing Check-In",
  "Missing Check-Out",
  "Not Marked",
];
const FALLBACK_LEAVE_TYPES = DEFAULT_STAFF_LEAVE_TYPES.map((type) =>
  toAttendanceLeaveType(
    { ...type, _id: type.code },
    {},
    type.quota,
  ),
);
const STATUS_CODE = {
  Present: "P",
  Absent: "A",
  Leave: "LV",
  Late: "LT",
  "Half Day": "HD",
};
const BADGE_STYLE = {
  Present: "bg-emerald-50 text-emerald-700 border-emerald-200",
  Absent: "bg-rose-50 text-rose-700 border-rose-200",
  Leave: "bg-violet-50 text-[#4834b8] border-violet-200",
  Late: "bg-amber-50 text-amber-700 border-amber-200",
  "Half Day": "bg-orange-50 text-orange-700 border-orange-200",
  "Not Marked": "bg-slate-100 text-slate-600 border-slate-200",
};

const asArray = (value) =>
  Array.isArray(value) ? value : Array.isArray(value?.rows) ? value.rows : [];

const normalizeStatus = (value) => {
  const status = String(value || "Not Marked");
  if (status === "Not marked") return "Not Marked";
  if (status === "On Leave") return "Leave";
  return status;
};

const nameOf = (staff) => staff?.fullName || staff?.name || "—";
const codeOf = (staff) => staff?.staffCode || staff?.staffId || staff?.code || "—";
const designationOf = (staff) =>
  staff?.staffRoleCustom ||
  (staff?.personType === "teacher"
    ? "Teacher"
    : staff?.personType === "driver"
      ? "Driver"
      : staff?.staffRole || "—");
const categoryOf = (staff) =>
  staff?.personType === "teacher" ? "Teaching" : "Non-Teaching";
const departmentOf = (staff) =>
  categoryOf(staff) === "Teaching"
    ? "Academics & Teaching"
    : "Campus Administration";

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

const inclusiveDays = (from, to) => Math.max(1, datesBetween(from, to).length);

const nowIst = () =>
  new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date());

const minutesOf = (value) => {
  if (!/^\d{1,2}:\d{2}$/.test(value || "")) return null;
  const [hours, minutes] = value.split(":").map(Number);
  return hours * 60 + minutes;
};

const hoursLabel = (row) => {
  const start = minutesOf(row?.checkIn);
  const end = minutesOf(row?.checkOut);
  if (start == null || end == null || end <= start) return "--";
  const total = (end - start - (Number(row?.breakMins) || 0)) / 60;
  return `${Math.max(0, Math.floor(total))}h ${Math.max(0, Math.round((total % 1) * 60))}m`;
};

const issueOf = (row) => {
  const status = row?.status || "Not Marked";
  const issues = [];
  if (!row) issues.push("Not Marked");
  const missingIn = !row?.checkIn || row.checkIn === "--";
  const missingOut = !row?.checkOut || row.checkOut === "--";
  if (missingIn && status !== "Absent" && status !== "Leave") {
    issues.push("Missing Check-In");
  }
  if (
    missingOut &&
    ["Present", "Late", "Half Day"].includes(status)
  ) {
    issues.push("Missing Check-Out");
  }
  if (status === "Late") issues.push("Late Mark");
  if (status === "Half Day") issues.push("Half Day");
  if (row?.manual) issues.push("Manually Corrected");
  return issues.join(" / ");
};

const statusMatches = (row, filter) => {
  const status = row?.status || "Not Marked";
  if (filter === "All") return true;
  if (filter === "Missing Check-In")
    return issueOf(row).includes("Missing Check-In");
  if (filter === "Missing Check-Out")
    return issueOf(row).includes("Missing Check-Out");
  if (filter === "Not Marked") return status === "Not Marked";
  return status === filter;
};

const escapeCell = (value) => `"${String(value ?? "").replace(/"/g, '""')}"`;

const downloadCsv = (filename, rows) => {
  const csv = rows.map((row) => row.map(escapeCell).join(",")).join("\r\n");
  const blob = new Blob([`\ufeff${csv}`], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  toast.success(`${filename} exported.`);
};

function StaffTabs({ tabs, value, onChange }) {
  return (
    <div
      role="tablist"
      aria-label="Staff Attendance sections"
      className="flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-3"
    >
      {tabs.map((tab) => {
        const Icon = tab.icon;
        const active = value === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={active}
            data-testid={tab.testId}
            onClick={() => onChange(tab.id)}
            className={`inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              active
                ? "bg-[#4834b8] text-white"
                : "text-slate-500 hover:bg-slate-50 hover:text-slate-900"
            }`}
          >
            <Icon size={13} /> {tab.label}
          </button>
        );
      })}
    </div>
  );
}

function Stat({ label, value, tone }) {
  const tones = {
    slate: "text-slate-900",
    emerald: "text-emerald-700",
    amber: "text-amber-700",
    orange: "text-orange-700",
    indigo: "text-[#4834b8]",
    rose: "text-rose-700",
  };
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3.5">
      <div className={`text-xs font-medium ${tones[tone] || tones.slate}`}>
        {label}
      </div>
      <div
        className={`mt-1 font-mono text-2xl font-bold tabular-nums ${
          tones[tone] || tones.slate
        }`}
      >
        {value}
      </div>
    </div>
  );
}

function Modal({ title, subtitle, onClose, children }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
      >
        <div className="flex shrink-0 items-start justify-between gap-3 bg-[#4834b8] px-5 py-4 text-white">
          <div className="min-w-0">
            <h3 className="text-sm font-bold leading-snug sm:text-base">
              {title}
            </h3>
            {subtitle && (
              <p className="mt-0.5 text-[11.5px] leading-snug text-white/80">
                {subtitle}
              </p>
            )}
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
          {children}
        </div>
      </div>
    </div>
  );
}

function ManualModal({ staff, date, record, onClose, onSave }) {
  const [status, setStatus] = useState(
    STATUSES.includes(record?.status) ? record.status : "Present",
  );
  const [breakMins, setBreakMins] = useState(record?.breakMins ?? 30);
  const [checkIn, setCheckIn] = useState(
    record?.checkIn && record.checkIn !== "--" ? record.checkIn : "07:55",
  );
  const [checkOut, setCheckOut] = useState(
    record?.checkOut && record.checkOut !== "--" ? record.checkOut : "14:20",
  );
  const [reason, setReason] = useState("");

  const save = () => {
    if (!reason.trim()) return toast.warning("Audit reason is required.");
    onSave({
      status,
      breakMins: Number(breakMins) || 0,
      checkIn,
      checkOut,
      reason: reason.trim(),
    });
  };

  return (
    <Modal
      title={`Manual Staff Attendance — ${nameOf(staff)}`}
      subtitle={`Date: ${date} · Allowed statuses: Present, Absent, Leave, Late, Half Day`}
      onClose={onClose}
    >
      <div className="space-y-3">
        <div>
          <label className="mb-1 block font-semibold text-slate-700">
            Status
          </label>
          <select
            value={status}
            onChange={(event) => setStatus(event.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 outline-none focus:border-[#4834b8]"
          >
            {STATUSES.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <label className="mb-1 block font-semibold text-slate-700">
              Break (Mins)
            </label>
            <input
              type="number"
              min="0"
              value={breakMins}
              onChange={(event) => setBreakMins(event.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 outline-none focus:border-[#4834b8]"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-slate-700">
              Check-In (IST)
            </label>
            <input
              type="time"
              value={checkIn}
              onChange={(event) => setCheckIn(event.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 outline-none focus:border-[#4834b8]"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-slate-700">
              Check-Out (IST)
            </label>
            <input
              type="time"
              value={checkOut}
              onChange={(event) => setCheckOut(event.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 outline-none focus:border-[#4834b8]"
            />
          </div>
        </div>
        <div>
          <label className="mb-1 block font-semibold text-slate-700">
            Audit Reason <span className="text-rose-500">*</span>
          </label>
          <textarea
            rows={3}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder="Explain why manual staff attendance entry/correction is needed..."
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 outline-none focus:border-[#4834b8]"
          />
        </div>
      </div>
      <div className="mt-5 flex shrink-0 justify-end gap-2 border-t border-slate-200 pt-3">
        <button
          type="button"
          onClick={onClose}
          className="cursor-pointer rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={save}
          className="cursor-pointer rounded-lg bg-[#4834b8] px-3 py-2 text-xs font-semibold text-white hover:bg-[#3c2a9e]"
        >
          Save Audited Entry
        </button>
      </div>
    </Modal>
  );
}

function CheckInModal({ staff, onClose, onConfirm }) {
  const [verified, setVerified] = useState(false);
  const [remarks, setRemarks] = useState("");

  return (
    <Modal
      title={`Staff Check-In — ${nameOf(staff)}`}
      subtitle="Server records exact Asia/Kolkata timestamp upon confirmation"
      onClose={onClose}
    >
      <div className="space-y-3">
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
          <p className="flex items-center gap-1.5 font-bold text-slate-800">
            <MapPin size={13} className="text-[#4834b8]" />
            Geofence &amp; Location Capture
          </p>
          <p className="mt-1 text-slate-600">Campus Radius: 350m</p>
          <p className="mt-1 text-slate-500">
            Unable to verify GPS: Location permission denied by user Record
            will reflect “Unable to verify” unless manual campus verification is
            selected below.
          </p>
        </div>
        <label className="flex items-start gap-2 font-semibold text-slate-700">
          <input
            type="checkbox"
            checked={verified}
            onChange={(event) => setVerified(event.target.checked)}
            className="mt-0.5"
          />
          Record as verified manually at campus office desk
        </label>
        <div>
          <label className="mb-1 block font-semibold text-slate-700">
            Remarks (Optional)
          </label>
          <input
            type="text"
            value={remarks}
            onChange={(event) => setRemarks(event.target.value)}
            placeholder="Shift or arrival remarks..."
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 outline-none focus:border-[#4834b8]"
          />
        </div>
      </div>
      <div className="mt-5 flex shrink-0 justify-end gap-2 border-t border-slate-200 pt-3">
        <button
          type="button"
          onClick={onClose}
          className="cursor-pointer rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={() => onConfirm({ verified, remarks: remarks.trim() })}
          className="cursor-pointer rounded-lg bg-[#4834b8] px-3 py-2 text-xs font-semibold text-white hover:bg-[#3c2a9e]"
        >
          Confirm Check-In
        </button>
      </div>
    </Modal>
  );
}

function LeaveModal({ staff, leaveTypes, initialDate, onClose, onSubmit }) {
  const [staffId, setStaffId] = useState(staff[0] ? String(staff[0]._id) : "");
  const [leaveTypeCode, setLeaveTypeCode] = useState(
    leaveTypes[0]?.code || "CL",
  );
  const [fromDate, setFromDate] = useState(initialDate);
  const [toDate, setToDate] = useState(initialDate);
  const [reason, setReason] = useState("");

  useEffect(() => {
    if (
      leaveTypes.length &&
      !leaveTypes.some((type) => type.code === leaveTypeCode)
    ) {
      setLeaveTypeCode(leaveTypes[0].code);
    }
  }, [leaveTypes, leaveTypeCode]);

  const submit = () => {
    if (!staffId) return toast.warning("Select a staff member.");
    if (!fromDate || !toDate) return toast.warning("Select from and to dates.");
    if (new Date(fromDate) > new Date(toDate)) {
      return toast.warning("From date cannot be after to date.");
    }
    if (!reason.trim()) return toast.warning("Reason is required.");
    const member = staff.find((item) => String(item._id) === staffId);
    const selectedType = leaveTypes.find(
      (type) => type.code === leaveTypeCode,
    );
    onSubmit({
      staffId,
      staffName: nameOf(member),
      staffCode: codeOf(member),
      designation: designationOf(member),
      leaveType: selectedType?.code || leaveTypeCode,
      leaveTypeId: selectedType?.id || undefined,
      leaveTypeName: selectedType?.name || "",
      fromDate,
      toDate,
      reason: reason.trim(),
    });
  };

  return (
    <Modal
      title="Apply Staff Leave"
      subtitle="Staff-only leave request (auto-updates Staff Attendance upon HR approval)"
      onClose={onClose}
    >
      <div className="space-y-3">
        <div>
          <label className="mb-1 block font-semibold text-slate-700">
            Staff Member
          </label>
          <select
            value={staffId}
            onChange={(event) => setStaffId(event.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 outline-none focus:border-[#4834b8]"
          >
            {staff.map((member) => (
              <option key={member._id} value={member._id}>
                {nameOf(member)} ({codeOf(member)} · {designationOf(member)})
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="mb-1 block font-semibold text-slate-700">
            Leave Type
          </label>
          <select
            value={leaveTypeCode}
            onChange={(event) => setLeaveTypeCode(event.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 outline-none focus:border-[#4834b8]"
          >
            {leaveTypes.length ? (
              leaveTypes.map((type) => (
                <option key={type.id || type.code} value={type.code}>
                  {type.label}
                </option>
              ))
            ) : (
              <option value="">No leave types configured</option>
            )}
          </select>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block font-semibold text-slate-700">
              From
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
              To
            </label>
            <input
              type="date"
              value={toDate}
              onChange={(event) => setToDate(event.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 outline-none focus:border-[#4834b8]"
            />
          </div>
        </div>
        <p className="font-semibold text-slate-600">
          Total Inclusive Days: {inclusiveDays(fromDate, toDate)}
        </p>
        <div>
          <label className="mb-1 block font-semibold text-slate-700">
            Reason <span className="text-rose-500">*</span>
          </label>
          <textarea
            rows={3}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder="Medical, personal, or official duty reason..."
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 outline-none focus:border-[#4834b8]"
          />
        </div>
      </div>
      <div className="mt-5 flex shrink-0 justify-end gap-2 border-t border-slate-200 pt-3">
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
          Submit Leave Request
        </button>
      </div>
    </Modal>
  );
}

export default function StaffAttendanceReference() {
  const navigate = useNavigate();
  const [staff, setStaff] = useState([]);
  const [tab, setTab] = useState("mark");
  const [date, setDate] = useState(TODAY);
  const [department, setDepartment] = useState("All");
  const [designation, setDesignation] = useState("All");
  const [statusFilter, setStatusFilter] = useState("All");
  const [search, setSearch] = useState("");
  const [month, setMonth] = useState(TODAY.slice(0, 7));
  const [category, setCategory] = useState("All");
  const [punchDate, setPunchDate] = useState("");
  const [punchSearch, setPunchSearch] = useState("");
  const [manualTarget, setManualTarget] = useState(null);
  const [checkInTarget, setCheckInTarget] = useState(null);
  const [leaveFilter, setLeaveFilter] = useState("All");
  const [ledgerStaffId, setLedgerStaffId] = useState("");
  const [showLeaveModal, setShowLeaveModal] = useState(false);
  const [showLeaveTypeManager, setShowLeaveTypeManager] = useState(false);
  const [leaveTypes, setLeaveTypes] = useState(FALLBACK_LEAVE_TYPES);
  const [attendanceRequests, setAttendanceRequests] = useState([]);

  const [marks, setMarks] = useStoredState("staff-marks", {
    initialized: false,
    rows: [],
  });
  const [punches, setPunches] = useStoredState("staff-punches", {
    initialized: false,
    rows: [],
  });
  const [corrections, setCorrections] = useStoredState("staff-corrections", {
    initialized: true,
    rows: [],
  });
  const [leaves, setLeaves] = useStoredState("staff-leaves", {
    initialized: true,
    rows: [],
  });

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const response = await axios.get(`${API}/staff-attendance/meta`, {
          withCredentials: true,
        });
        if (active) {
          const list = response.data?.data?.staffList || [];
          setStaff(
            list.map((member, index) => ({
              ...member,
              staffCode: `STF-${pad(index + 1)}`,
            })),
          );
        }
      } catch (error) {
        toast.error(
          error?.response?.data?.message || "Failed to load staff list",
        );
      }
    };
    load();
    return () => {
      active = false;
    };
  }, []);

  const loadAttendanceRequests = useCallback(async () => {
    try {
      const res = await axios.get(`${API}/staff-attendance/requests`, {
        withCredentials: true,
      });
      setAttendanceRequests(res.data?.data || []);
    } catch (error) {
      toast.error(
        error?.response?.data?.message || "Failed to load teacher attendance requests",
      );
    }
  }, []);

  useEffect(() => {
    loadAttendanceRequests();
  }, [loadAttendanceRequests]);

  const loadDayRecords = useCallback(
    async (targetDate) => {
      if (!targetDate || !staff.length) return;
      const res = await axios.get(`${API}/staff-attendance/day`, {
        params: { date: targetDate },
        withCredentials: true,
      });
      const records = res.data?.data || [];
      const byStaff = new Map(records.map((r) => [String(r.staffId), r]));
      setMarks((prev) => {
        const prevRows = asArray(prev);
        const others = prevRows.filter((row) => row.date !== targetDate);
        const rows = staff
          .map((member) => {
            const existing = prevRows.find(
              (r) =>
                String(r.staffId) === String(member._id) &&
                r.date === targetDate,
            );
            const rec = byStaff.get(String(member._id));
            if (!rec) {
              return existing
                ? {
                    ...existing,
                    backendId: null,
                    status: existing.manual ? existing.status : "Not Marked",
                  }
                : null;
            }
            return {
              ...(existing || {}),
              id: rec._id,
              backendId: rec._id,
              staffId: String(member._id),
              date: targetDate,
              status: normalizeStatus(rec.status),
              note: rec.note || "",
              checkIn:
                existing?.checkIn && existing.checkIn !== "--"
                  ? existing.checkIn
                  : ["Present", "Late", "Half Day"].includes(rec.status)
                    ? "09:00"
                    : "--",
              checkOut:
                existing?.checkOut && existing.checkOut !== "--"
                  ? existing.checkOut
                  : rec.status === "Present"
                    ? "17:30"
                    : "--",
              location: rec.locationMode
                ? `${rec.locationMode}${rec.distanceFromSchoolM != null ? ` · ${rec.distanceFromSchoolM}m` : ""}`
                : existing?.location || "No GPS capture",
              manual: false,
            };
          })
          .filter(Boolean);
        return { initialized: true, rows: [...others, ...rows] };
      });
    },
    [staff],
  );

  useEffect(() => {
    if (!staff.length) return;
    loadDayRecords(date).catch(() => {});
  }, [staff, date, loadDayRecords]);

  const actOnAttendanceRequest = async (id, action) => {
    try {
      const res = await axios.patch(
        `${API}/staff-attendance/requests/${id}/action`,
        { action },
        { withCredentials: true },
      );
      toast.success(
        action === "approve"
          ? "Attendance request approved and recorded"
          : "Attendance request rejected",
      );
      await loadAttendanceRequests();
      return res.data;
    } catch (error) {
      toast.error(
        error?.response?.data?.message || "Failed to update attendance request",
      );
    }
  };

  const loadLeaveTypes = useCallback(async () => {
    try {
      await ensureDefaultStaffLeaveTypes();
      await ensureDefaultStaffLeavePolicy();
      const { types, quotaById } = await fetchStaffLeavePolicy();
      if (!types.length) return;
      setLeaveTypes(
        types.map((type) =>
          toAttendanceLeaveType(
            type,
            quotaById,
            defaultQuotaForCode(type.code),
          ),
        ),
      );
    } catch {
      // Keep the local catalog if Leave Management is temporarily unavailable.
    }
  }, []);

  useEffect(() => {
    loadLeaveTypes();
    const refreshOnFocus = () => loadLeaveTypes();
    window.addEventListener("focus", refreshOnFocus);
    return () => window.removeEventListener("focus", refreshOnFocus);
  }, [loadLeaveTypes]);

  const markRows = useMemo(() => asArray(marks), [marks]);
  const punchRows = useMemo(() => asArray(punches), [punches]);
  const correctionRows = useMemo(() => asArray(corrections), [corrections]);
  const leaveRows = useMemo(() => asArray(leaves), [leaves]);

  useEffect(() => {
    if (ledgerStaffId || !staff.length) return;
    setLedgerStaffId(String(staff[0]._id));
  }, [staff, ledgerStaffId, setLedgerStaffId]);

  const recordMap = useMemo(() => {
    const map = {};
    markRows.forEach((row) => {
      map[`${row.staffId}|${row.date}`] = row;
    });
    return map;
  }, [markRows]);

  const recordFor = (staffId, targetDate) =>
    recordMap[`${staffId}|${targetDate}`] || null;

  const dateRecords = useMemo(
    () => staff.map((member) => recordFor(member._id, date)).filter(Boolean),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [staff, recordMap, date],
  );

  const stats = useMemo(
    () => ({
      Present: dateRecords.filter((row) => row.status === "Present").length,
      Late: dateRecords.filter((row) => row.status === "Late").length,
      "Half Day": dateRecords.filter((row) => row.status === "Half Day").length,
      Leave: dateRecords.filter((row) => row.status === "Leave").length,
      Absent: dateRecords.filter((row) => row.status === "Absent").length,
    }),
    [dateRecords],
  );

  const designationOptions = useMemo(
    () =>
      Array.from(
        new Set(staff.map((member) => designationOf(member)).filter(Boolean)),
      ).sort((a, b) => String(a).localeCompare(String(b))),
    [staff],
  );

  const filteredStaff = useMemo(
    () =>
      staff.filter((member) => {
        const record = recordFor(member._id, date);
        const matchesDepartment =
          department === "All" || departmentOf(member) === department;
        const matchesDesignation =
          designation === "All" || designationOf(member) === designation;
        const matchesStatus = statusMatches(record, statusFilter);
        const term = search.trim().toLowerCase();
        const matchesSearch =
          !term ||
          [nameOf(member), codeOf(member), designationOf(member)]
            .join(" ")
            .toLowerCase()
            .includes(term);
        return (
          matchesDepartment && matchesDesignation && matchesStatus && matchesSearch
        );
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [staff, recordMap, date, department, designation, statusFilter, search],
  );

  const correctionStaff = useMemo(
    () =>
      staff.filter((member) =>
        Boolean(issueOf(recordFor(member._id, date))),
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [staff, recordMap, date],
  );

  const pendingLeaveCount = leaveRows.filter(
    (row) => row.status === "pending",
  ).length;

  const pendingRequestCount = attendanceRequests.filter(
    (row) => row.requestStatus === "pending",
  ).length;

  const tabs = [
    {
      id: "mark",
      label: "Mark Attendance",
      icon: UserCheck,
      testId: "staff-subtab-mark",
    },
    {
      id: "requests",
      label: `Teacher Requests (${pendingRequestCount})`,
      icon: UserCheck,
      testId: "staff-subtab-teacher_requests",
    },
    {
      id: "punch",
      label: `Biometric / Punch Logs (${punchRows.length})`,
      icon: Fingerprint,
      testId: "staff-subtab-punch_logs",
    },
    {
      id: "corrections",
      label: `Manual Corrections (${correctionStaff.length})`,
      icon: SlidersHorizontal,
      testId: "staff-subtab-corrections",
    },
    {
      id: "register",
      label: "Attendance Register",
      icon: ClipboardList,
      testId: "staff-subtab-register",
    },
    {
      id: "leaves",
      label: `Staff Leaves (${pendingLeaveCount})`,
      icon: CalendarCheck,
      testId: "staff-subtab-leaves",
    },
    {
      id: "reports",
      label: "Staff Reports",
      icon: FileBarChart,
      testId: "staff-subtab-reports",
    },
  ];

  const upsertMark = (member, targetDate, next) => {
    const existing = recordFor(member._id, targetDate);
    const record = {
      id: existing?.id || `mark-${member._id}-${targetDate}`,
      staffId: member._id,
      date: targetDate,
      status: next.status || existing?.status || "Not Marked",
      checkIn: next.checkIn ?? existing?.checkIn ?? "--",
      checkOut: next.checkOut ?? existing?.checkOut ?? "--",
      breakMins: next.breakMins ?? existing?.breakMins ?? 30,
      location: next.location ?? existing?.location ?? "No GPS capture",
      manual: next.manual ?? existing?.manual ?? false,
      reason: next.reason ?? existing?.reason ?? "",
      leaveId: next.leaveId,
      previous: next.previous,
      updatedAt: new Date().toISOString(),
    };
    setMarks({
      initialized: true,
      rows: [
        ...markRows.filter(
          (row) =>
            !(row.staffId === member._id && row.date === targetDate),
        ),
        record,
      ],
    });
    return { existing, record };
  };

  const hasPendingTeacherRequest = (member, targetDate) =>
    attendanceRequests.some(
      (row) =>
        row.requestStatus === "pending" &&
        String(row.staffId) === String(member?._id) &&
        String(row.date || "").slice(0, 10) === String(targetDate).slice(0, 10),
    );

  const persistAttendance = async ({ member, targetDate, payload }) => {
    if (!member) return false;
    if (
      member.personType === "teacher" &&
      !hasPendingTeacherRequest(member, targetDate)
    ) {
      toast.error(
        "Teacher must submit an attendance request before admin can mark/update attendance for this date.",
      );
      return false;
    }
    const backendStatus =
      payload.status === "Late" ? "Present" : payload.status;
    if (!["Present", "Absent", "Leave", "Half Day"].includes(backendStatus)) {
      toast.error("Select a valid attendance status.");
      return false;
    }
    const noteParts = [
      payload.status === "Late" ? "Status: Late" : "",
      payload.checkIn && payload.checkIn !== "--"
        ? `Check-In: ${payload.checkIn}`
        : "",
      payload.checkOut && payload.checkOut !== "--"
        ? `Check-Out: ${payload.checkOut}`
        : "",
      payload.reason || payload.remarks
        ? `Reason: ${payload.reason || payload.remarks}`
        : "",
    ].filter(Boolean);
    const existing = recordFor(member._id, targetDate);
    const existingBackendId =
      existing?.backendId ||
      (/^[0-9a-fA-F]{24}$/.test(String(existing?.id || ""))
        ? existing.id
        : null);
    try {
      if (existingBackendId) {
        await axios.put(
          `${API}/staff-attendance/update`,
          {
            attendanceId: existingBackendId,
            status: backendStatus,
            note: noteParts.join(" | ") || "Manual update",
          },
          { withCredentials: true },
        );
      } else {
        await axios.post(
          `${API}/staff-attendance/save`,
          {
            staffId: member._id,
            personType: member.personType || "staff",
            date: targetDate,
            status: backendStatus,
            note: noteParts.join(" | ") || "Manual mark",
          },
          { withCredentials: true },
        );
      }
      await loadDayRecords(targetDate);
      await loadAttendanceRequests();
      return true;
    } catch (error) {
      toast.error(
        error?.response?.data?.message || "Failed to save attendance",
      );
      return false;
    }
  };

  const saveManual = async (payload) => {
    const member = manualTarget?.staff;
    const targetDate = manualTarget?.date || date;
    if (!member) return;
    const ok = await persistAttendance({ member, targetDate, payload });
    if (!ok) return;
    const { existing } = upsertMark(member, targetDate, {
      ...payload,
      manual: true,
      location: "Manually verified at campus office desk",
    });
    setCorrections({
      initialized: true,
      rows: [
        {
          id: `corr-${Date.now()}`,
          staffId: member._id,
          staffName: nameOf(member),
          date: targetDate,
          previous: existing?.status || "Not Marked",
          status: payload.status,
          checkIn: payload.checkIn,
          checkOut: payload.checkOut,
          reason: payload.reason,
          at: new Date().toISOString(),
        },
        ...correctionRows,
      ],
    });
    setManualTarget(null);
    toast.success("Manual staff attendance saved with audit trail.");
  };

  const confirmCheckIn = async ({ verified, remarks }) => {
    const member = checkInTarget;
    if (!member) return;
    const existing = recordFor(member._id, date);
    const payload = {
      status:
        existing?.status === "Not Marked" || !existing
          ? "Present"
          : existing.status,
      checkIn: nowIst(),
      checkOut: existing?.checkOut ?? "--",
      reason:
        remarks ||
        (verified
          ? "Check-in confirmed at campus office desk"
          : "Check-in (GPS denied)"),
    };
    const ok = await persistAttendance({ member, targetDate: date, payload });
    if (!ok) return;
    upsertMark(member, date, {
      ...payload,
      location: verified
        ? "Verified manually at campus office desk"
        : "Unable to verify — GPS denied",
      manual: verified,
    });
    setCheckInTarget(null);
    toast.success("Staff check-in recorded.");
  };

  const filteredLeaveRows = leaveRows.filter((row) =>
    leaveFilter === "All" ? true : row.status === leaveFilter,
  );

  const usedDays = (staffId, type) =>
    leaveRows
      .filter((row) => {
        const sameType = type
          ? row.leaveTypeId && type.id
            ? String(row.leaveTypeId) === String(type.id)
            : row.leaveType === type.code
          : false;
        return (
          String(row.staffId) === String(staffId) &&
          sameType &&
          row.status === "approved"
        );
      })
      .reduce((total, row) => total + inclusiveDays(row.fromDate, row.toDate), 0);

  const updateLeaveStatus = (id, status) => {
    setLeaves({
      initialized: true,
      rows: leaveRows.map((row) => (row.id === id ? { ...row, status } : row)),
    });
  };

  const approveLeave = (row) => {
    const member = staff.find((item) => String(item._id) === String(row.staffId));
    if (!member) return toast.warning("Staff member no longer available.");
    const nextRows = [...markRows];
    datesBetween(row.fromDate, row.toDate).forEach((day) => {
      const index = nextRows.findIndex(
        (item) => String(item.staffId) === String(row.staffId) && item.date === day,
      );
      if (index >= 0) {
        nextRows[index] = {
          ...nextRows[index],
          status: "Leave",
          previous: nextRows[index].previous || nextRows[index].status,
          leaveId: row.id,
        };
      } else {
        nextRows.push({
          id: `mark-${row.staffId}-${day}`,
          staffId: row.staffId,
          date: day,
          status: "Leave",
          previous: "Not Marked",
          leaveId: row.id,
          checkIn: "--",
          checkOut: "--",
          breakMins: 30,
          location: "Staff leave",
        });
      }
    });
    setMarks({ initialized: true, rows: nextRows });
    updateLeaveStatus(row.id, "approved");
    toast.success("Staff leave approved — attendance marked as Leave.");
  };

  const rejectLeave = (row) => {
    updateLeaveStatus(row.id, "rejected");
    toast.success("Staff leave request rejected.");
  };

  const rollbackLeave = (row) => {
    if (
      !window.confirm("Cancel and roll back this approved staff leave?")
    ) {
      return;
    }
    setMarks({
      initialized: true,
      rows: markRows.map((item) =>
        item.leaveId === row.id
          ? {
              ...item,
              status: item.previous || "Not Marked",
              leaveId: undefined,
              previous: undefined,
            }
          : item,
      ),
    });
    updateLeaveStatus(row.id, "cancelled");
    toast.success("Staff leave cancelled — attendance rolled back.");
  };

  const addLeave = (draft) => {
    setLeaves({
      initialized: true,
      rows: [
        { id: `leave-${Date.now()}`, ...draft, status: "pending" },
        ...leaveRows,
      ],
    });
    setShowLeaveModal(false);
    toast.success("Staff leave request submitted.");
  };

  const [reportYear, reportMonth] = month.split("-").map(Number);
  const daysInReportMonth = new Date(reportYear, reportMonth, 0).getDate();
  const monthRecords = markRows.filter((row) => {
    const [year, mon] = row.date.split("-").map(Number);
    return year === reportYear && mon === reportMonth;
  });
  const categoryStaff = staff.filter(
    (member) => category === "All" || categoryOf(member) === category,
  );

  const renderMarkTab = () => (
    <section className="space-y-4">
      <div className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <label className="flex items-center gap-2">
          <span className="text-[11px] font-semibold text-slate-500">Date</span>
          <input
            type="date"
            value={date}
            onChange={(event) => setDate(event.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-700 outline-none focus:border-[#4834b8]"
          />
        </label>
        <label className="flex items-center gap-2">
          <span className="text-[11px] font-semibold text-slate-500">
            Department / Category
          </span>
          <select
            value={department}
            onChange={(event) => setDepartment(event.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 outline-none focus:border-[#4834b8]"
          >
            <option value="All">All Departments</option>
            <option value="Academics & Teaching">Academics &amp; Teaching</option>
            <option value="Campus Administration">Campus Administration</option>
          </select>
        </label>
        <label className="flex items-center gap-2">
          <span className="text-[11px] font-semibold text-slate-500">
            Designation
          </span>
          <select
            value={designation}
            onChange={(event) => setDesignation(event.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 outline-none focus:border-[#4834b8]"
          >
            <option value="All">All Designations</option>
            {designationOptions.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2">
          <span className="text-[11px] font-semibold text-slate-500">
            Status Filter
          </span>
          <select
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 outline-none focus:border-[#4834b8]"
          >
            <option value="All">All Statuses</option>
            {FILTER_STATUSES.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </label>
        <label className="min-w-[190px] flex-1 space-y-1">
          <span className="block text-[11px] font-semibold text-slate-500">
            Search Staff
          </span>
          <div className="relative">
            <Search
              size={14}
              className="absolute left-2.5 top-2 text-slate-400"
            />
            <input
              type="text"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Name, Code, Designation..."
              className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-2.5 text-slate-800 outline-none focus:border-[#4834b8]"
            />
          </div>
        </label>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 font-bold text-slate-600">
                <th className="px-4 py-2.5">STAFF MEMBER</th>
                <th className="px-4 py-2.5">CATEGORY</th>
                <th className="px-4 py-2.5">STATUS</th>
                <th className="px-4 py-2.5">CHECK-IN</th>
                <th className="px-4 py-2.5">CHECK-OUT</th>
                <th className="px-4 py-2.5">HOURS / LATE</th>
                <th className="px-4 py-2.5">LOCATION STATUS</th>
                <th className="px-4 py-2.5 text-right">ACTIONS</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredStaff.length ? (
                filteredStaff.map((member) => {
                  const row = recordFor(member._id, date);
                  const status = row?.status || "Not Marked";
                  return (
                    <tr key={member._id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="font-bold text-slate-900">
                          {nameOf(member)}
                        </div>
                        <div className="font-mono text-[11px] tabular-nums text-slate-500">
                          {codeOf(member)} · {designationOf(member)}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        {categoryOf(member)}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex rounded border px-2 py-0.5 text-[11px] font-semibold ${
                            BADGE_STYLE[status] || BADGE_STYLE["Not Marked"]
                          }`}
                        >
                          {status}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums text-slate-700">
                        {row?.checkIn || "--"}
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums text-slate-700">
                        {row?.checkOut || "--"}
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums text-slate-700">
                        <div>--</div>
                        <div className="text-[11px] text-slate-500">
                          {hoursLabel(row)}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-[11px] text-slate-500">
                        {row?.location || "No GPS capture"}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {(!row?.checkIn || row.checkIn === "--") && (
                            <button
                              type="button"
                              data-testid={`staff-checkin-${member._id}`}
                              onClick={() => setCheckInTarget(member)}
                              className="cursor-pointer rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-700"
                            >
                              Check In
                            </button>
                          )}
                          <button
                            type="button"
                            data-testid={`staff-correct-${member._id}`}
                            onClick={() =>
                              setManualTarget({ staff: member, date })
                            }
                            className="cursor-pointer rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            Mark / Edit
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td
                    colSpan={8}
                    className="px-4 py-10 text-center text-xs text-slate-400"
                  >
                    No staff match the selected filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );

  const filteredPunches = punchRows.filter((row) => {
    const matchesDate = !punchDate || row.date === punchDate;
    const term = punchSearch.trim().toLowerCase();
    const matchesSearch =
      !term ||
      [row.staffName, row.staffCode, row.terminal, row.punch]
        .join(" ")
        .toLowerCase()
        .includes(term);
    return matchesDate && matchesSearch;
  });

  const renderPunchTab = () => (
    <section className="space-y-4">
      <div className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <label className="flex items-center gap-2">
          <span className="text-[11px] font-semibold text-slate-500">
            Date (leave blank for all)
          </span>
          <input
            type="date"
            value={punchDate}
            onChange={(event) => setPunchDate(event.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-700 outline-none focus:border-[#4834b8]"
          />
        </label>
        <button
          type="button"
          onClick={() => setPunchDate("")}
          className="cursor-pointer rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
        >
          All Dates
        </button>
        <label className="min-w-[200px] flex-1 space-y-1">
          <span className="block text-[11px] font-semibold text-slate-500">
            Search Staff / Device
          </span>
          <div className="relative">
            <Search
              size={14}
              className="absolute left-2.5 top-2 text-slate-400"
            />
            <input
              type="text"
              value={punchSearch}
              onChange={(event) => setPunchSearch(event.target.value)}
              placeholder="Name, Code, Terminal..."
              className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-2.5 text-slate-800 outline-none focus:border-[#4834b8]"
            />
          </div>
        </label>
        <button
          type="button"
          onClick={() =>
            downloadCsv("staff-punch-logs.csv", [
              [
                "DATE & TIME",
                "STAFF MEMBER",
                "PUNCH",
                "SOURCE / TERMINAL",
                "VERIFICATION",
                "DAY STATUS",
              ],
              ...filteredPunches.map((row) => [
                `${row.date} ${row.time}`,
                `${row.staffName} ${row.staffCode}`,
                row.punch,
                row.terminal,
                row.verification,
                row.dayStatus,
              ]),
            ])
          }
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <Download size={13} /> Export Punch CSV
        </button>
      </div>
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 font-bold text-slate-600">
                <th className="px-4 py-2.5">DATE &amp; TIME</th>
                <th className="px-4 py-2.5">STAFF MEMBER</th>
                <th className="px-4 py-2.5">PUNCH</th>
                <th className="px-4 py-2.5">SOURCE / TERMINAL</th>
                <th className="px-4 py-2.5">VERIFICATION</th>
                <th className="px-4 py-2.5">DAY STATUS</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredPunches.length ? (
                filteredPunches.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono tabular-nums text-slate-700">
                      {row.date} {row.time}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">
                        {row.staffName}
                      </div>
                      <div className="font-mono text-[11px] text-slate-500">
                        {row.staffCode}
                      </div>
                    </td>
                    <td className="px-4 py-3 font-semibold text-slate-700">
                      {row.punch}
                    </td>
                    <td className="px-4 py-3 text-slate-600">{row.terminal}</td>
                    <td className="px-4 py-3 text-slate-600">
                      {row.verification}
                    </td>
                    <td className="px-4 py-3 text-slate-600">{row.dayStatus}</td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td
                    colSpan={6}
                    className="px-4 py-10 text-center text-xs text-slate-400"
                  >
                    No punch logs recorded for the selected date/filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );

  const renderCorrectionsTab = () => (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <label className="flex items-center gap-2">
          <span className="text-[11px] font-semibold text-slate-500">Date:</span>
          <input
            type="date"
            value={date}
            onChange={(event) => setDate(event.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-700 outline-none focus:border-[#4834b8]"
          />
        </label>
        <p className="text-[11px] font-semibold text-slate-500">
          Showing unmarked staff, missing check-outs, late/half-day marks &amp;
          manually corrected records.
        </p>
      </div>
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 font-bold text-slate-600">
                <th className="px-4 py-2.5">STAFF MEMBER</th>
                <th className="px-4 py-2.5">ISSUE / STATE</th>
                <th className="px-4 py-2.5">IN / OUT</th>
                <th className="px-4 py-2.5 text-right">ACTION</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {correctionStaff.length ? (
                correctionStaff.map((member) => {
                  const row = recordFor(member._id, date);
                  return (
                    <tr key={member._id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="font-bold text-slate-900">
                          {nameOf(member)}
                        </div>
                        <div className="font-mono text-[11px] tabular-nums text-slate-500">
                          {codeOf(member)} · {designationOf(member)}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        {issueOf(row)}
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums text-slate-700">
                        {row?.checkIn || "—"} / {row?.checkOut || "—"}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() =>
                            setManualTarget({ staff: member, date })
                          }
                          className="cursor-pointer rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-bold text-[#4834b8] hover:bg-indigo-100"
                        >
                          Manual Entry / Fix
                        </button>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td
                    colSpan={4}
                    className="px-4 py-10 text-center text-xs text-slate-400"
                  >
                    No staff need corrections for this date.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-200 bg-slate-50 px-4 py-2.5 text-[11px] font-bold uppercase tracking-wide text-slate-600">
          Recent Staff Manual Correction Audit Log
        </div>
        {correctionRows.length ? (
          <div className="divide-y divide-slate-100">
            {correctionRows.slice(0, 10).map((row) => (
              <div key={row.id} className="px-4 py-2.5 text-[11px] text-slate-600">
                <span className="font-bold text-slate-900">{row.staffName}</span>{" "}
                · {row.date} · {row.previous} → {row.status} · {row.reason}
              </div>
            ))}
          </div>
        ) : (
          <div className="px-4 py-6 text-center text-[11px] text-slate-400">
            No staff corrections logged yet.
          </div>
        )}
      </div>
    </section>
  );

  const registerStats = useMemo(() => {
    const present = monthRecords.filter((row) => row.status === "Present").length;
    const late = monthRecords.filter((row) => row.status === "Late").length;
    const leave = monthRecords.filter((row) => row.status === "Leave").length;
    const hours = monthRecords.reduce((total, row) => {
      const start = minutesOf(row.checkIn);
      const end = minutesOf(row.checkOut);
      if (start == null || end == null || end <= start) return total;
      return total + (end - start - (Number(row.breakMins) || 0)) / 60;
    }, 0);
    return { present, late, leave, hours: Math.round(hours) };
  }, [monthRecords]);

  const renderRegisterTab = () => (
    <section className="space-y-4">
      <div className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <label className="flex items-center gap-2">
          <span className="text-[11px] font-semibold text-slate-500">Month</span>
          <input
            type="month"
            value={month}
            onChange={(event) => setMonth(event.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-700 outline-none focus:border-[#4834b8]"
          />
        </label>
        <label className="flex items-center gap-2">
          <span className="text-[11px] font-semibold text-slate-500">
            Category
          </span>
          <select
            value={category}
            onChange={(event) => setCategory(event.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 outline-none focus:border-[#4834b8]"
          >
            <option value="All">All Staff</option>
            <option value="Teaching">Teaching</option>
            <option value="Non-Teaching">Non-Teaching</option>
          </select>
        </label>
        <div className="ml-auto flex gap-2">
          <button
            type="button"
            onClick={() =>
              downloadCsv("staff-attendance-register.csv", [
                [
                  "Staff Member",
                  ...Array.from({ length: daysInReportMonth }, (_, i) =>
                    pad(i + 1),
                  ),
                  "P",
                  "LT",
                  "LV",
                  "Hours",
                ],
                ...categoryStaff.map((member) => {
                  const cells = Array.from({ length: daysInReportMonth }, (_, i) => {
                    const target = `${month}-${pad(i + 1)}`;
                    const row = recordFor(member._id, target);
                    return row ? STATUS_CODE[row.status] || "—" : "—";
                  });
                  const rows = monthRecords.filter(
                    (row) => row.staffId === member._id,
                  );
                  return [
                    `${nameOf(member)} ${codeOf(member)} ${designationOf(member)}`,
                    ...cells,
                    rows.filter((row) => row.status === "Present").length,
                    rows.filter((row) => row.status === "Late").length,
                    rows.filter((row) => row.status === "Leave").length,
                    `${registerStats.hours}h`,
                  ];
                }),
              ])
            }
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Download size={13} /> Export CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Printer size={13} /> Print Register
          </button>
        </div>
      </div>
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1500px] border-collapse text-left text-[11px]">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 font-bold text-slate-600">
                <th className="sticky left-0 z-10 bg-slate-50 px-3 py-2.5">
                  Staff Member
                </th>
                {Array.from({ length: daysInReportMonth }, (_, i) => (
                  <th key={i} className="px-1.5 py-2.5 text-center">
                    {pad(i + 1)}
                  </th>
                ))}
                <th className="px-2 py-2.5 text-center">P</th>
                <th className="px-2 py-2.5 text-center">LT</th>
                <th className="px-2 py-2.5 text-center">LV</th>
                <th className="px-2 py-2.5 text-center">Hours</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {categoryStaff.map((member) => {
                const rows = monthRecords.filter(
                  (row) => row.staffId === member._id,
                );
                return (
                  <tr key={member._id} className="hover:bg-slate-50/70">
                    <td className="sticky left-0 z-10 bg-white px-3 py-2.5">
                      <div className="font-semibold text-slate-900">
                        {nameOf(member)}
                      </div>
                      <div className="font-mono text-[10px] text-slate-500">
                        {codeOf(member)} · {designationOf(member)}
                      </div>
                    </td>
                    {Array.from({ length: daysInReportMonth }, (_, i) => {
                      const target = `${month}-${pad(i + 1)}`;
                      const row = recordFor(member._id, target);
                      return (
                        <td
                          key={target}
                          className="px-1.5 py-2.5 text-center font-mono tabular-nums text-slate-600"
                        >
                          {row ? STATUS_CODE[row.status] || "—" : "—"}
                        </td>
                      );
                    })}
                    <td className="px-2 py-2.5 text-center font-mono tabular-nums text-emerald-700">
                      {rows.filter((row) => row.status === "Present").length}
                    </td>
                    <td className="px-2 py-2.5 text-center font-mono tabular-nums text-amber-700">
                      {rows.filter((row) => row.status === "Late").length}
                    </td>
                    <td className="px-2 py-2.5 text-center font-mono tabular-nums text-[#4834b8]">
                      {rows.filter((row) => row.status === "Leave").length}
                    </td>
                    <td className="px-2 py-2.5 text-center font-mono tabular-nums text-slate-700">
                      {registerStats.hours}h
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );

  const renderLeavesTab = () => (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          {["All", "Pending", "Approved", "Rejected", "Cancelled"].map(
            (option) => (
              <button
                key={option}
                type="button"
                onClick={() =>
                  setLeaveFilter(option === "All" ? "All" : option.toLowerCase())
                }
                className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-semibold ${
                  leaveFilter ===
                  (option === "All" ? "All" : option.toLowerCase())
                    ? "bg-[#4834b8] text-white"
                    : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                }`}
              >
                {option}
              </button>
            ),
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="apply-staff-leave-btn"
            onClick={() => setShowLeaveModal(true)}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#4834b8] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#3a289c]"
          >
            <Plus size={14} /> Apply Staff Leave
          </button>
          <button
            type="button"
            data-testid="manage-staff-leave-types-btn"
            onClick={() => setShowLeaveTypeManager(true)}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-bold text-[#4834b8] hover:bg-indigo-100"
          >
            <Settings2 size={14} /> Manage Leave Types
          </button>
          <button
            type="button"
            data-testid="open-staff-leave-management-btn"
            onClick={() => navigate("/school/staff-leave")}
            className="cursor-pointer rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
          >
            Leave Management
          </button>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/70 px-4 py-3">
          <h3 className="text-[11px] font-bold uppercase tracking-wide text-slate-600">
            Staff Leave Balance Ledger (HR)
          </h3>
          <select
            value={ledgerStaffId}
            onChange={(event) => setLedgerStaffId(event.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 outline-none focus:border-[#4834b8]"
          >
            {staff.map((member) => (
              <option key={member._id} value={member._id}>
                {nameOf(member)} ({codeOf(member)})
              </option>
            ))}
          </select>
        </div>
        <div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
          {leaveTypes.map((type) => {
            const used = usedDays(ledgerStaffId, type);
            const left = Math.max(0, type.quota - used);
            return (
              <div
                key={type.id || type.code}
                className="rounded-lg border border-slate-200 bg-slate-50/60 p-3"
              >
                <p className="text-[11px] font-bold text-slate-700">
                  {type.label}
                </p>
                <p className="mt-1 font-mono text-lg font-bold tabular-nums text-[#4834b8]">
                  {left} / {type.quota} left
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Used: {used} · Annual Quota: {type.quota}
                </p>
              </div>
            );
          })}
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 font-bold text-slate-600">
                <th className="px-4 py-2.5">STAFF MEMBER</th>
                <th className="px-4 py-2.5">LEAVE TYPE</th>
                <th className="px-4 py-2.5">DATES &amp; DAYS</th>
                <th className="px-4 py-2.5">REASON</th>
                <th className="px-4 py-2.5">STATUS</th>
                <th className="px-4 py-2.5 text-right">ACTIONS</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredLeaveRows.length ? (
                filteredLeaveRows.map((row) => {
                  const type = leaveTypes.find(
                    (item) =>
                      item.code === row.leaveType ||
                      (row.leaveTypeId && item.id === String(row.leaveTypeId)),
                  );
                  return (
                    <tr key={row.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">
                          {row.staffName}
                        </div>
                        <div className="font-mono text-[11px] tabular-nums text-slate-500">
                          {row.staffCode} · {row.designation}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        {type?.label || row.leaveType}
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums text-slate-700">
                        {row.fromDate} → {row.toDate} (
                        {inclusiveDays(row.fromDate, row.toDate)}d)
                      </td>
                      <td className="px-4 py-3 text-slate-700">{row.reason}</td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex rounded border px-2 py-0.5 text-[11px] font-semibold ${
                            BADGE_STYLE[row.status] ||
                            "bg-slate-100 text-slate-600 border-slate-200"
                          }`}
                        >
                          {row.status
                            ? row.status.charAt(0).toUpperCase() +
                              row.status.slice(1)
                            : "Pending"}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {row.status === "pending" && (
                            <>
                              <button
                                type="button"
                                onClick={() => approveLeave(row)}
                                className="cursor-pointer rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-700"
                              >
                                Approve
                              </button>
                              <button
                                type="button"
                                onClick={() => rejectLeave(row)}
                                className="cursor-pointer rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-bold text-rose-700 hover:bg-rose-100"
                              >
                                Reject
                              </button>
                            </>
                          )}
                          {row.status === "approved" && (
                            <button
                              type="button"
                              onClick={() => rollbackLeave(row)}
                              className="cursor-pointer rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-50"
                            >
                              Cancel &amp; Rollback
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td
                    colSpan={6}
                    className="px-4 py-10 text-center text-xs text-slate-400"
                  >
                    No Staff leave applications found for this filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );

  const reportRows = categoryStaff.map((member) => {
    const rows = monthRecords.filter((row) => row.staffId === member._id);
    const count = (status) => rows.filter((row) => row.status === status).length;
    const lateMinutes =
      rows.filter((row) => row.status === "Late").length * 30;
    const hours = rows.reduce((total, row) => {
      const start = minutesOf(row.checkIn);
      const end = minutesOf(row.checkOut);
      if (start == null || end == null || end <= start) return total;
      return total + (end - start - (Number(row.breakMins) || 0)) / 60;
    }, 0);
    const lop = count("Absent") + count("Leave");
    return {
      member,
      present: count("Present"),
      late: count("Late"),
      halfDay: count("Half Day"),
      leave: count("Leave"),
      absent: count("Absent"),
      lateMinutes,
      hours: Math.round(hours),
      payable: Math.max(0, daysInReportMonth - lop),
      lop,
    };
  });

  const renderReportsTab = () => (
    <section className="space-y-4">
      <div className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <label className="flex items-center gap-2">
          <span className="text-[11px] font-semibold text-slate-500">
            Report Month
          </span>
          <input
            type="month"
            value={month}
            onChange={(event) => setMonth(event.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-700 outline-none focus:border-[#4834b8]"
          />
        </label>
        <label className="flex items-center gap-2">
          <span className="text-[11px] font-semibold text-slate-500">
            Staff Category
          </span>
          <select
            value={category}
            onChange={(event) => setCategory(event.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 outline-none focus:border-[#4834b8]"
          >
            <option value="All">All Staff</option>
            <option value="Teaching">Teaching</option>
            <option value="Non-Teaching">Non-Teaching</option>
          </select>
        </label>
        <div className="ml-auto flex gap-2">
          <button
            type="button"
            data-testid="export-staff-report-csv"
            onClick={() =>
              downloadCsv("staff-monthly-report.csv", [
                [
                  "STAFF MEMBER",
                  "PRESENT",
                  "LATE",
                  "HALF DAY",
                  "LEAVE",
                  "ABSENT",
                  "LATE MINS",
                  "WORK HOURS",
                  "PAYABLE / LOP",
                ],
                ...reportRows.map((row) => [
                  `${nameOf(row.member)} ${codeOf(row.member)} ${designationOf(row.member)} (${categoryOf(row.member)})`,
                  row.present,
                  row.late,
                  row.halfDay,
                  row.leave,
                  row.absent,
                  `${row.lateMinutes}m`,
                  `${row.hours}h`,
                  `${row.payable}d / ${row.lop}d LOP`,
                ]),
              ])
            }
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#4834b8] px-3 py-2 text-xs font-bold text-white hover:bg-[#3a289c]"
          >
            <Download size={13} /> Export Staff Payroll CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Printer size={13} /> Print Report
          </button>
        </div>
      </div>
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-200 px-4 py-3">
          <h2 className="text-sm font-bold text-slate-900">
            Staff Monthly Attendance, Late &amp; Payroll Summary ({month})
          </h2>
          <p className="mt-0.5 text-[11px] text-slate-500">
            Isolated Staff Attendance report covering Present, Late, Half Day,
            Leave, Absent, and LOP calculations.
          </p>
          <p className="mt-1 text-[11px] font-semibold text-[#4834b8]">
            {reportRows.length} Staff Members
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 font-bold text-slate-600">
                <th className="px-4 py-2.5">STAFF MEMBER</th>
                <th className="px-4 py-2.5">PRESENT</th>
                <th className="px-4 py-2.5">LATE</th>
                <th className="px-4 py-2.5">HALF DAY</th>
                <th className="px-4 py-2.5">LEAVE</th>
                <th className="px-4 py-2.5">ABSENT</th>
                <th className="px-4 py-2.5">LATE MINS</th>
                <th className="px-4 py-2.5">WORK HOURS</th>
                <th className="px-4 py-2.5">PAYABLE / LOP</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {reportRows.map((row) => (
                <tr key={row.member._id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3">
                    <div className="font-semibold text-slate-900">
                      {nameOf(row.member)}
                    </div>
                    <div className="font-mono text-[11px] text-slate-500">
                      {codeOf(row.member)} · {designationOf(row.member)} (
                      {categoryOf(row.member)})
                    </div>
                  </td>
                  <td className="px-4 py-3 font-mono tabular-nums text-emerald-700">
                    {row.present}
                  </td>
                  <td className="px-4 py-3 font-mono tabular-nums text-amber-700">
                    {row.late}
                  </td>
                  <td className="px-4 py-3 font-mono tabular-nums text-orange-700">
                    {row.halfDay}
                  </td>
                  <td className="px-4 py-3 font-mono tabular-nums text-[#4834b8]">
                    {row.leave}
                  </td>
                  <td className="px-4 py-3 font-mono tabular-nums text-rose-700">
                    {row.absent}
                  </td>
                  <td className="px-4 py-3 font-mono tabular-nums text-slate-700">
                    {row.lateMinutes}m
                  </td>
                  <td className="px-4 py-3 font-mono tabular-nums text-slate-700">
                    {row.hours}h
                  </td>
                  <td className="px-4 py-3 font-mono tabular-nums text-slate-700">
                    {row.payable}d / {row.lop}d LOP
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );

  const renderRequestsTab = () => (
    <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
      <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            Teacher Attendance Requests
          </h2>
          <p className="text-xs text-slate-500">
            Teachers submit an attendance request first; approve it here to record their attendance.
          </p>
        </div>
        <button
          type="button"
          onClick={loadAttendanceRequests}
          className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
        >
          Refresh
        </button>
      </div>
      {attendanceRequests.length === 0 ? (
        <p className="py-8 text-center text-sm text-slate-500">
          No teacher attendance requests yet.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
                <th className="px-4 py-3">Teacher</th>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Requested Status</th>
                <th className="px-4 py-3">Note</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Action</th>
              </tr>
            </thead>
            <tbody>
              {attendanceRequests.map((row) => (
                <tr key={row._id} className="border-b border-slate-100">
                  <td className="px-4 py-3 font-semibold text-slate-800">
                    {row.personName || "Teacher"}
                    {row.personCode ? ` (${row.personCode})` : ""}
                  </td>
                  <td className="px-4 py-3 text-slate-600">
                    {String(row.date || "").slice(0, 10)}
                  </td>
                  <td className="px-4 py-3 text-slate-700">{row.status}</td>
                  <td className="px-4 py-3 text-slate-500">{row.note || "—"}</td>
                  <td className="px-4 py-3">
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                        row.requestStatus === "approved"
                          ? "bg-emerald-100 text-emerald-700"
                          : row.requestStatus === "rejected"
                            ? "bg-rose-100 text-rose-700"
                            : "bg-amber-100 text-amber-700"
                      }`}
                    >
                      {row.requestStatus}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    {row.requestStatus === "pending" ? (
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => actOnAttendanceRequest(row._id, "approve")}
                          className="rounded-lg bg-emerald-600 px-3 py-1 text-xs font-semibold text-white hover:bg-emerald-700"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => actOnAttendanceRequest(row._id, "reject")}
                          className="rounded-lg bg-rose-600 px-3 py-1 text-xs font-semibold text-white hover:bg-rose-700"
                        >
                          Reject
                        </button>
                      </div>
                    ) : (
                      <span className="text-xs text-slate-400">Reviewed</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );

  return (
    <div
      data-testid="staff-attendance-page"
      className="mx-auto max-w-[1440px] space-y-5 p-4 sm:p-6"
    >
      <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <UserCheck size={14} className="text-[#4834b8]" />
              <span>Isolated Module</span>
              <span aria-hidden="true">·</span>
              <span>
                Statuses: Present, Absent, Leave, Late, Half Day
              </span>
            </div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
              Staff Attendance
            </h1>
            <p className="text-xs text-slate-600 sm:text-sm">
              Dedicated Teaching &amp; Non-Teaching attendance with
              Biometric/Punch Logs, Manual Corrections, Staff Leaves, and Staff
              Reports.
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate("/school/attendance/dashboard")}
            className="cursor-pointer rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
          >
            Combined Dashboard
          </button>
        </div>
        <StaffTabs tabs={tabs} value={tab} onChange={setTab} />
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <Stat label="Total Staff" value={staff.length} tone="slate" />
        <Stat label="Present" value={stats.Present} tone="emerald" />
        <Stat label="Late" value={stats.Late} tone="amber" />
        <Stat label="Half Day" value={stats["Half Day"]} tone="orange" />
        <Stat label="Leave" value={stats.Leave} tone="indigo" />
        <Stat label="Absent" value={stats.Absent} tone="rose" />
      </div>

      {tab === "mark" && renderMarkTab()}
      {tab === "requests" && renderRequestsTab()}
      {tab === "punch" && renderPunchTab()}
      {tab === "corrections" && renderCorrectionsTab()}
      {tab === "register" && renderRegisterTab()}
      {tab === "leaves" && renderLeavesTab()}
      {tab === "reports" && renderReportsTab()}

      {manualTarget && (
        <ManualModal
          staff={manualTarget.staff}
          date={manualTarget.date}
          record={recordFor(manualTarget.staff._id, manualTarget.date)}
          onClose={() => setManualTarget(null)}
          onSave={saveManual}
        />
      )}
      {checkInTarget && (
        <CheckInModal
          staff={checkInTarget}
          onClose={() => setCheckInTarget(null)}
          onConfirm={confirmCheckIn}
        />
      )}
      {showLeaveModal && (
        <LeaveModal
          staff={staff}
          leaveTypes={leaveTypes}
          initialDate={date}
          onClose={() => setShowLeaveModal(false)}
          onSubmit={addLeave}
        />
      )}
      {showLeaveTypeManager && (
        <StaffLeaveTypeManager
          onClose={() => setShowLeaveTypeManager(false)}
          onSaved={loadLeaveTypes}
        />
      )}
    </div>
  );
}
