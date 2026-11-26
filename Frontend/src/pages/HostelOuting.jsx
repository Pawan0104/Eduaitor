import { useEffect, useMemo, useState } from "react";
import axios from "axios";
import { toast } from "react-toastify";
import { useNavigate } from "react-router-dom";
import {
  Check,
  ClipboardList,
  Clock,
  DoorOpen,
  FileBarChart,
  History,
  LogIn,
  LogOut,
  Plus,
  X,
} from "lucide-react";
import {
  AttendanceCard,
  AttendanceEmpty,
  AttendancePageHeader,
  AttendanceStat,
  AttendanceTabs,
  FilterSelect,
  formatDateLabel,
  formatTimeLabel,
  personName,
  useStoredState,
} from "../components/AttendanceShared";

const API = import.meta.env.VITE_API_URL;

const GATE_STATUSES = [
  "Inside Hostel",
  "Outside Hostel",
  "Overdue Return",
  "On Approved Outpass",
];

const newId = () =>
  typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(16).slice(2)}`;

const residentName = (resident) => personName(resident?.studentId || resident?.student);
const roomLabel = (resident) => {
  const room = resident?.roomId;
  if (!room) return "—";
  return `${room.roomNumber || room.name || "Room"}${resident.bedNumber ? ` (${resident.bedNumber})` : ""}`;
};
const hostelName = (resident) =>
  resident?.hostelId?.name || "—";

const toLocalInput = (value) => {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const offset = date.getTimezoneOffset();
  return new Date(date.getTime() - offset * 60000).toISOString().slice(0, 16);
};

const statusTone = (status) => {
  if (status === "Outside Hostel" || status === "Overdue Return")
    return "bg-red-50 text-red-700 border-red-200";
  if (status === "On Approved Outpass")
    return "bg-amber-50 text-amber-800 border-amber-200";
  return "bg-emerald-50 text-emerald-700 border-emerald-200";
};

export default function HostelOuting() {
  const navigate = useNavigate();
  const [tab, setTab] = useState("live");
  const [residents, setResidents] = useState([]);
  const [hostels, setHostels] = useState([]);
  const [loading, setLoading] = useState(true);
  const [hostelFilter, setHostelFilter] = useState("");
  const [gateFilter, setGateFilter] = useState("");
  const [search, setSearch] = useState("");
  const [historyFor, setHistoryFor] = useState("");
  const [passes, setPasses] = useStoredState("hostel.outing.passes", []);
  const [modal, setModal] = useState(null);
  const [form, setForm] = useState({
    reason: "",
    expectedReturn: "",
    note: "",
  });

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const [hostelRes, residentRes] = await Promise.all([
          axios.get(`${API}/hostel`, { withCredentials: true }),
          axios.get(`${API}/hostel/residents`, { withCredentials: true }),
        ]);
        if (!active) return;
        setHostels(hostelRes.data?.data || []);
        setResidents(residentRes.data?.data || []);
      } catch {
        toast.error("Failed to load hostel residents");
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => {
      active = false;
    };
  }, []);

  const latestPassFor = (residentId) => {
    const residentPasses = passes.filter(
      (pass) => String(pass.residentId) === String(residentId),
    );
    if (!residentPasses.length) return null;
    return [...residentPasses].sort(
      (a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0),
    )[0];
  };

  const gateStatusFor = (residentId) => {
    const pass = latestPassFor(residentId);
    if (!pass) return "Inside Hostel";
    if (pass.checkOutAt && !pass.checkInAt) {
      if (
        pass.expectedReturn &&
        new Date(pass.expectedReturn).getTime() < Date.now()
      ) {
        return "Overdue Return";
      }
      return "Outside Hostel";
    }
    if (pass.status === "Pending" || pass.status === "Approved") {
      return "On Approved Outpass";
    }
    return "Inside Hostel";
  };

  const filteredResidents = useMemo(() => {
    const term = search.trim().toLowerCase();
    return residents.filter((resident) => {
      const hostel = String(resident.hostelId?._id || resident.hostelId || "");
      if (hostelFilter && hostel !== hostelFilter) return false;
      const gateStatus = gateStatusFor(resident._id);
      if (gateFilter && gateStatus !== gateFilter) return false;
      if (!term) return true;
      return [
        residentName(resident),
        resident.studentId?.studentId,
        roomLabel(resident),
        hostelName(resident),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(term);
    });
    // `passes` is a dependency because gate status is derived from pass events.
  }, [residents, hostelFilter, gateFilter, search, passes]);

  const counts = useMemo(() => {
    const statuses = residents.map((resident) => gateStatusFor(resident._id));
    return {
      total: residents.length,
      inside: statuses.filter((status) => status === "Inside Hostel").length,
      outside: statuses.filter(
        (status) => status === "Outside Hostel" || status === "Overdue Return",
      ).length,
      overdue: statuses.filter((status) => status === "Overdue Return").length,
      pending: passes.filter((pass) => pass.status === "Pending").length,
    };
  }, [residents, passes]);

  const openPassModal = (resident, mode = "pass") => {
    setModal({ resident, mode });
    setForm({ reason: "", expectedReturn: "", note: "" });
  };

  const createPass = () => {
    if (!modal?.resident) return;
    if (!form.reason.trim()) {
      toast.error("Enter the purpose of the outing");
      return;
    }
    const resident = modal.resident;
    const pass = {
      id: newId(),
      residentId: resident._id,
      residentName: residentName(resident),
      admissionNumber:
        resident.studentId?.studentId || resident.studentId?._id || "—",
      className:
        resident.studentId?.classId?.name ||
        resident.studentId?.classId?.className ||
        "—",
      hostelName: hostelName(resident),
      room: roomLabel(resident),
      reason: form.reason.trim(),
      expectedReturn: form.expectedReturn
        ? new Date(form.expectedReturn).toISOString()
        : "",
      wardenNote: form.note.trim(),
      status: modal.mode === "checkout" ? "Approved" : "Pending",
      checkOutAt: modal.mode === "checkout" ? new Date().toISOString() : "",
      checkInAt: "",
      createdAt: new Date().toISOString(),
    };
    setPasses([...passes, pass]);
    setModal(null);
    toast.success(
      modal.mode === "checkout"
        ? "Gate check-out recorded"
        : "Outing pass request created",
    );
  };

  const checkOut = (resident) => {
    const latest = latestPassFor(resident._id);
    if (latest && latest.status === "Approved" && !latest.checkOutAt) {
      setPasses(
        passes.map((pass) =>
          pass.id === latest.id
            ? { ...pass, checkOutAt: new Date().toISOString() }
            : pass,
        ),
      );
      toast.success("Gate check-out recorded");
      return;
    }
    openPassModal(resident, "checkout");
  };

  const checkIn = (resident) => {
    const latest = latestPassFor(resident._id);
    if (!latest || !latest.checkOutAt || latest.checkInAt) {
      toast.error("No active gate check-out found for this resident");
      return;
    }
    setPasses(
      passes.map((pass) =>
        pass.id === latest.id
          ? {
              ...pass,
              checkInAt: new Date().toISOString(),
              status: "Completed",
            }
          : pass,
      ),
    );
    toast.success("Gate check-in recorded");
  };

  const updatePassStatus = (id, status) => {
    setPasses(
      passes.map((pass) => (pass.id === id ? { ...pass, status } : pass)),
    );
    toast.success(`Outing request ${status.toLowerCase()}`);
  };

  const pendingPasses = passes.filter((pass) => pass.status === "Pending");

  const tabs = [
    { id: "live", label: "Live Gate Desk", icon: DoorOpen },
    {
      id: "requests",
      label: `Outing Requests (${pendingPasses.length})`,
      icon: ClipboardList,
    },
    {
      id: "register",
      label: "Outing Register & Reports",
      icon: FileBarChart,
    },
  ];

  return (
    <div className="p-4 sm:p-6 lg:p-8">
      <AttendancePageHeader
        eyebrow="Standalone Hostel Feature · Separated from Morning / Night Hostel Attendance"
        title="Hostel Outing & Gate Pass"
        description="Manage resident outing approvals, gate check-out/check-in timestamps, and overdue return monitoring independently."
      >
        <button
          type="button"
          onClick={() => navigate("/school/hostel-attendance")}
          className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          Open Hostel Attendance
        </button>
        <button
          type="button"
          onClick={() => {
            setModal({ mode: "pass" });
            setForm({ reason: "", expectedReturn: "", note: "" });
          }}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#4834b8] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#3c2a9e]"
        >
          <Plus size={14} /> New Outing Pass
        </button>
      </AttendancePageHeader>

      <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-5">
        <AttendanceStat label="Hostel Residents" value={counts.total} tone="indigo" />
        <AttendanceStat label="Inside Hostel" value={counts.inside} tone="emerald" />
        <AttendanceStat label="Checked Out" value={counts.outside} tone="red" />
        <AttendanceStat label="Overdue Return" value={counts.overdue} tone="amber" />
        <AttendanceStat label="Pending Passes" value={counts.pending} tone="indigo" />
      </div>

      <AttendanceTabs tabs={tabs} value={tab} onChange={setTab} />

      {tab === "live" && (
        <AttendanceCard
          title="Live Gate Desk"
          subtitle="Current gate status of every active hostel resident."
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <FilterSelect
                label="All Hostels"
                value={hostelFilter}
                onChange={setHostelFilter}
              >
                <option value="">All Hostels ({hostels.length})</option>
                {hostels.map((hostel) => (
                  <option key={hostel._id} value={hostel._id}>
                    {hostel.name}
                  </option>
                ))}
              </FilterSelect>
              <FilterSelect
                label="All Gate Statuses"
                value={gateFilter}
                onChange={setGateFilter}
              >
                <option value="">All Gate Statuses</option>
                {GATE_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {status}
                  </option>
                ))}
              </FilterSelect>
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search resident, room, hostel..."
                className="w-56 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs outline-none focus:border-[#4834b8]"
              />
            </div>
          }
        >
          <p className="mb-2 text-[11px] font-semibold text-slate-500">
            Showing {filteredResidents.length} residents
          </p>
          {loading ? (
            <p className="py-8 text-center text-xs text-slate-500">
              Loading residents…
            </p>
          ) : filteredResidents.length === 0 ? (
            <AttendanceEmpty
              title="No residents match these filters"
              description="Adjust the hostel, gate status, or search filters."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-[10px] uppercase tracking-wide text-slate-500">
                    <th className="px-2 py-2 font-bold">Resident &amp; Room</th>
                    <th className="px-2 py-2 font-bold">Hostel Block</th>
                    <th className="px-2 py-2 font-bold">Current Gate Status</th>
                    <th className="px-2 py-2 font-bold">Latest Gate Event</th>
                    <th className="px-2 py-2 font-bold">Outing Gate Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredResidents.map((resident) => {
                    const gateStatus = gateStatusFor(resident._id);
                    const latest = latestPassFor(resident._id);
                    const outside = Boolean(latest?.checkOutAt && !latest?.checkInAt);
                    return (
                      <tr
                        key={resident._id}
                        className="border-b border-slate-100 align-top last:border-0"
                      >
                        <td className="px-2 py-2">
                          <p className="font-semibold text-slate-900">
                            {residentName(resident)}
                          </p>
                          <p className="text-[10px] text-slate-500">
                            Adm #{resident.studentId?.studentId || "—"} · Class{" "}
                            {resident.studentId?.classId?.name ||
                              resident.studentId?.classId?.className ||
                              "—"}{" "}
                            · Room {roomLabel(resident)}
                          </p>
                        </td>
                        <td className="px-2 py-2">
                          <p className="font-semibold text-slate-700">
                            {hostelName(resident)}
                          </p>
                          <p className="text-[10px] text-slate-500">
                            {resident.roomId?.floor || resident.roomId?.level || "—"}
                          </p>
                        </td>
                        <td className="px-2 py-2">
                          <span
                            className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-bold ${statusTone(gateStatus)}`}
                          >
                            {gateStatus}
                          </span>
                        </td>
                        <td className="px-2 py-2 text-[11px] text-slate-600">
                          {latest ? (
                            <>
                              <p className="font-semibold">
                                {latest.checkOutAt
                                  ? `Out ${formatTimeLabel(latest.checkOutAt)}`
                                  : `Pass ${latest.status}`}
                                {latest.checkInAt
                                  ? ` · In ${formatTimeLabel(latest.checkInAt)}`
                                  : ""}
                              </p>
                              <p className="text-[10px] text-slate-400">
                                {latest.reason || "Outing"}
                                {latest.expectedReturn
                                  ? ` · Due ${formatDateLabel(latest.expectedReturn)} ${formatTimeLabel(latest.expectedReturn)}`
                                  : ""}
                              </p>
                            </>
                          ) : (
                            <span className="text-slate-400">
                              No gate movement logged
                            </span>
                          )}
                        </td>
                        <td className="px-2 py-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {outside ? (
                              <button
                                type="button"
                                onClick={() => checkIn(resident)}
                                className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-bold text-emerald-700 hover:bg-emerald-100"
                              >
                                <LogIn size={12} /> Gate Check-In
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => checkOut(resident)}
                                className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] font-bold text-amber-800 hover:bg-amber-100"
                              >
                                <LogOut size={12} /> Gate Check-Out
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                setHistoryFor(
                                  historyFor === resident._id ? "" : resident._id,
                                )
                              }
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                            >
                              <History size={12} /> History
                            </button>
                          </div>
                          {historyFor === resident._id && (
                            <div className="mt-2 rounded-lg border border-slate-100 bg-slate-50 p-2 text-[10px] text-slate-600">
                              {passes.filter(
                                (pass) =>
                                  String(pass.residentId) === String(resident._id),
                              ).length === 0 ? (
                                <p>No outing passes recorded.</p>
                              ) : (
                                passes
                                  .filter(
                                    (pass) =>
                                      String(pass.residentId) === String(resident._id),
                                  )
                                  .map((pass) => (
                                    <p key={pass.id} className="py-0.5">
                                      {formatDateLabel(pass.createdAt)} · {pass.reason} ·{" "}
                                      {pass.status}
                                      {pass.checkOutAt
                                        ? ` · Out ${formatTimeLabel(pass.checkOutAt)}`
                                        : ""}
                                      {pass.checkInAt
                                        ? ` · In ${formatTimeLabel(pass.checkInAt)}`
                                        : ""}
                                    </p>
                                  ))
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </AttendanceCard>
      )}

      {tab === "requests" && (
        <AttendanceCard
          title="Outing Requests"
          subtitle="Approve or reject resident outing pass requests."
        >
          {pendingPasses.length === 0 ? (
            <AttendanceEmpty
              title="No pending outing requests"
              description="New outing pass requests will appear here for approval."
              action={
                <button
                  type="button"
                  onClick={() => {
                    setModal({ mode: "pass" });
                    setForm({ reason: "", expectedReturn: "", note: "" });
                  }}
                  className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-bold text-[#4834b8]"
                >
                  New Outing Pass
                </button>
              }
            />
          ) : (
            <div className="space-y-2">
              {pendingPasses.map((pass) => (
                <div
                  key={pass.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 p-3"
                >
                  <div>
                    <p className="text-sm font-bold text-slate-900">
                      {pass.residentName}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {pass.hostelName} · {pass.room} · {pass.reason}
                      {pass.expectedReturn
                        ? ` · Due ${formatDateLabel(pass.expectedReturn)} ${formatTimeLabel(pass.expectedReturn)}`
                        : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => updatePassStatus(pass.id, "Rejected")}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                    >
                      <X size={13} /> Reject
                    </button>
                    <button
                      type="button"
                      onClick={() => updatePassStatus(pass.id, "Approved")}
                      className="inline-flex items-center gap-1 rounded-lg bg-[#4834b8] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#3c2a9e]"
                    >
                      <Check size={13} /> Approve
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </AttendanceCard>
      )}

      {tab === "register" && (
        <AttendanceCard
          title="Outing Register & Reports"
          subtitle="All outing passes and gate events, with independent hostel-outing statistics."
        >
          {passes.length === 0 ? (
            <AttendanceEmpty
              title="No outing passes recorded"
              description="Create an outing pass or record a gate check-out to build the register."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-[10px] uppercase tracking-wide text-slate-500">
                    <th className="px-3 py-2 font-bold">Created</th>
                    <th className="px-3 py-2 font-bold">Resident</th>
                    <th className="px-3 py-2 font-bold">Purpose</th>
                    <th className="px-3 py-2 font-bold">Check-Out</th>
                    <th className="px-3 py-2 font-bold">Check-In</th>
                    <th className="px-3 py-2 font-bold">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {[...passes].reverse().map((pass) => (
                    <tr key={pass.id} className="border-b border-slate-100 last:border-0">
                      <td className="px-3 py-2 text-slate-500">
                        {formatDateLabel(pass.createdAt)}
                      </td>
                      <td className="px-3 py-2 font-semibold text-slate-900">
                        {pass.residentName}
                        <span className="block text-[10px] font-normal text-slate-500">
                          {pass.hostelName} · {pass.room}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-slate-600">{pass.reason}</td>
                      <td className="px-3 py-2 text-slate-600">
                        {pass.checkOutAt ? formatTimeLabel(pass.checkOutAt) : "—"}
                      </td>
                      <td className="px-3 py-2 text-slate-600">
                        {pass.checkInAt ? formatTimeLabel(pass.checkInAt) : "—"}
                      </td>
                      <td className="px-3 py-2">
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                          {pass.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </AttendanceCard>
      )}

      {modal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl">
            <div className="mb-4 flex items-start justify-between">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  {modal.mode === "checkout"
                    ? "Gate Check-Out"
                    : "New Outing Pass"}
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  {modal.resident
                    ? `${residentName(modal.resident)} · ${roomLabel(modal.resident)}`
                    : "Create an outing pass request for a hostel resident."}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModal(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X size={16} />
              </button>
            </div>

            {!modal.resident && (
              <label className="mb-3 block">
                <span className="mb-1 block text-[11px] font-semibold text-slate-600">
                  Resident
                </span>
                <select
                  value={modal.residentId || ""}
                  onChange={(event) => {
                    const resident = residents.find(
                      (item) => item._id === event.target.value,
                    );
                    setModal({ ...modal, resident });
                  }}
                  className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs outline-none focus:border-[#4834b8]"
                >
                  <option value="">Select resident</option>
                  {residents.map((resident) => (
                    <option key={resident._id} value={resident._id}>
                      {residentName(resident)} · {roomLabel(resident)}
                    </option>
                  ))}
                </select>
              </label>
            )}

            <div className="space-y-3">
              <label className="block">
                <span className="mb-1 block text-[11px] font-semibold text-slate-600">
                  Purpose / Reason
                </span>
                <input
                  value={form.reason}
                  onChange={(event) =>
                    setForm({ ...form, reason: event.target.value })
                  }
                  placeholder="e.g. Family function, medical visit"
                  className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs outline-none focus:border-[#4834b8]"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-[11px] font-semibold text-slate-600">
                  Expected Return
                </span>
                <input
                  type="datetime-local"
                  value={toLocalInput(form.expectedReturn)}
                  onChange={(event) =>
                    setForm({ ...form, expectedReturn: event.target.value })
                  }
                  className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs outline-none focus:border-[#4834b8]"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-[11px] font-semibold text-slate-600">
                  Warden Note
                </span>
                <textarea
                  value={form.note}
                  onChange={(event) =>
                    setForm({ ...form, note: event.target.value })
                  }
                  rows={2}
                  placeholder="Optional note..."
                  className="w-full resize-none rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs outline-none focus:border-[#4834b8]"
                />
              </label>
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setModal(null)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!modal.resident}
                onClick={createPass}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#4834b8] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#3c2a9e] disabled:opacity-50"
              >
                {modal.mode === "checkout" ? (
                  <LogOut size={13} />
                ) : (
                  <Clock size={13} />
                )}
                {modal.mode === "checkout" ? "Record Check-Out" : "Create Pass"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
