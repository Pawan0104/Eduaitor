import { useEffect, useMemo, useState } from "react";
import axios from "axios";
import { useNavigate } from "react-router-dom";
import { toast } from "react-toastify";
import {
  FaArrowLeft,
  FaBook,
  FaClock,
  FaCopy,
  FaEdit,
  FaPlus,
  FaSave,
  FaSearch,
  FaTrash,
  FaUserTie,
} from "react-icons/fa";
import { MdOutlineClass } from "react-icons/md";

import { sortClassesByName } from "../utils/sortClasses";
import { ConfirmDialog, ModalDialog } from "../components/PopupSystem";
import BulkTimetableUpload from "../components/BulkTimetableUpload";
import LoadingSpinner from "../components/LoadingSpinner";

const API = import.meta.env.VITE_API_URL;

const DAYS = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];
const HALVES = ["First Half", "Second Half"];

const EMPTY_SHIFT_FORM = {
  name: "",
  startTime: "",
  endTime: "",
  notes: "",
  showTimings: true,
};

const api = {
  get: (path, params) =>
    axios.get(`${API}${path}`, { withCredentials: true, params }),
  post: (path, payload) =>
    axios.post(`${API}${path}`, payload, { withCredentials: true }),
  put: (path, payload) =>
    axios.put(`${API}${path}`, payload, { withCredentials: true }),
  delete: (path) => axios.delete(`${API}${path}`, { withCredentials: true }),
};

const formatTime = (value) => {
  if (!value) return "—";
  const match = String(value).match(/^(\d{1,2}):(\d{2})/);
  if (!match) return String(value);
  let hour = Number(match[1]);
  const minute = match[2];
  const suffix = hour >= 12 ? "PM" : "AM";
  hour = hour % 12 || 12;
  return `${hour}:${minute} ${suffix}`;
};

const timeToMinutes = (value) => {
  const match = String(value || "").match(/^(\d{1,2}):(\d{2})/);
  if (!match) return -1;
  return Number(match[1]) * 60 + Number(match[2]);
};

const slotsOverlap = (aStart, aEnd, bStart, bEnd) => {
  const a0 = timeToMinutes(aStart);
  const a1 = timeToMinutes(aEnd);
  const b0 = timeToMinutes(bStart);
  const b1 = timeToMinutes(bEnd);
  if ([a0, a1, b0, b1].includes(-1)) return false;
  return a0 < b1 && b0 < a1;
};

const todayISO = () => {
  const d = new Date();
  const offset = d.getTimezoneOffset();
  return new Date(d.getTime() - offset * 60000).toISOString().slice(0, 10);
};

const entryLabel = (entry) =>
  entry?.displayName || entry?.className || "Class";

const errorMessage = (err, fallback) =>
  err?.response?.data?.message || err?.message || fallback;

function SearchableTeacherSelect({ value, onChange, teachers, placeholder }) {
  const [query, setQuery] = useState("");
  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return teachers;
    return teachers.filter((t) =>
      String(t.fullName || "").toLowerCase().includes(needle),
    );
  }, [query, teachers]);

  return (
    <div className="space-y-1">
      <div className="relative">
        <FaSearch
          size={9}
          className="absolute left-2 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
        />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={placeholder || "Search teacher"}
          className="w-full text-[10px] pl-6 pr-2 py-1 rounded-lg border border-gray-200 bg-[rgb(var(--surface))] text-[rgb(var(--text))] focus:outline-none focus:border-indigo-400"
        />
      </div>
      <select
        value={value || ""}
        onChange={(e) => onChange(e.target.value)}
        className="w-full text-[10px] px-1.5 py-1 rounded-lg border border-gray-200 bg-[rgb(var(--surface))] text-[rgb(var(--text))] focus:outline-none focus:border-indigo-400"
      >
        <option value="">- Teacher -</option>
        {filtered.map((t) => (
          <option key={t._id} value={t._id}>
            {t.fullName}
          </option>
        ))}
      </select>
    </div>
  );
}

function SectionCard({ title, subtitle, actions, children }) {
  return (
    <section className="bg-[rgb(var(--surface))] text-[rgb(var(--text))] rounded-2xl border border-gray-100 shadow-sm p-5">
      {(title || actions) && (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between mb-4">
          <div>
            {title && (
              <h2 className="text-sm font-bold flex items-center gap-2">
                <FaClock className="text-[rgb(var(--primary))]" size={13} />
                {title}
              </h2>
            )}
            {subtitle && (
              <p className="text-[11px] text-[rgb(var(--text))] opacity-70 mt-0.5">
                {subtitle}
              </p>
            )}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

const btnPrimary =
  "inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold bg-[rgb(var(--primary))] text-[rgb(var(--on-primary))] hover:opacity-90 transition disabled:opacity-50 cursor-pointer";
const btnGhost =
  "inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold border border-[rgb(var(--border))] bg-[rgb(var(--surface))] text-[rgb(var(--text))] hover:opacity-80 transition disabled:opacity-50 cursor-pointer";
const btnDanger =
  "inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-rose-50 text-rose-700 hover:bg-rose-100 transition cursor-pointer";
const fieldClass =
  "w-full px-3 py-2 rounded-xl border border-gray-200 bg-[rgb(var(--surface))] text-[rgb(var(--text))] text-xs focus:outline-none focus:border-indigo-400";

/* ═══════════════════════════════════════════════════════════════
   MAIN WORKSPACE
   ═══════════════════════════════════════════════════════════════ */

export default function TimeTable() {
  const navigate = useNavigate();
  const isMobile = typeof window !== "undefined" && window.innerWidth <= 768;

  const [classes, setClasses] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [teachers, setTeachers] = useState([]);
  const [shifts, setShifts] = useState([]);
  const [loadingCommon, setLoadingCommon] = useState(true);

  const [activeTab, setActiveTab] = useState("create");
  const [openMenu, setOpenMenu] = useState(null);
  const [confirmState, setConfirmState] = useState(null);
  const [confirming, setConfirming] = useState(false);

  const loadCommon = async () => {
    setLoadingCommon(true);
    try {
      const [cls, sub, tea, sh] = await Promise.all([
        api.get("/classes/flat"),
        api.get("/subjects/all"),
        api.get("/teachers"),
        api.get("/timetable/shifts"),
      ]);
      setClasses(sortClassesByName(cls.data.classes || []));
      setSubjects(sub.data.subjects || []);
      setTeachers(tea.data.data || []);
      setShifts(sh.data.data || []);
    } catch (err) {
      toast.error(errorMessage(err, "Unable to load timetable setup"));
    } finally {
      setLoadingCommon(false);
    }
  };

  useEffect(() => {
    loadCommon();
  }, []);

  const refreshShifts = async () => {
    const res = await api.get("/timetable/shifts");
    setShifts(res.data.data || []);
  };

  const askConfirm = (config) => setConfirmState(config);

  const runConfirm = async () => {
    if (!confirmState) return;
    setConfirming(true);
    try {
      await confirmState.onConfirm();
      setConfirmState(null);
    } catch (err) {
      toast.error(errorMessage(err, "Action failed"));
    } finally {
      setConfirming(false);
    }
  };

  const chooseTab = (tab) => {
    setActiveTab(tab);
    setOpenMenu(null);
  };

  const navButton = (id, label, isMenu = false, menuKey) => (
    <button
      key={id}
      type="button"
      onClick={() =>
        isMenu ? setOpenMenu(openMenu === menuKey ? null : menuKey) : chooseTab(id)
      }
      className={`px-3 py-2 rounded-lg text-xs font-bold transition cursor-pointer ${
        activeTab === id || openMenu === menuKey
          ? "bg-[rgb(var(--primary))] text-[rgb(var(--on-primary))]"
          : "border border-[rgb(var(--border))] bg-[rgb(var(--surface))] text-[rgb(var(--text))] hover:opacity-80"
      }`}
    >
      {label}
    </button>
  );

  const tabTitle = {
    create: "Create Timetable",
    shifts: "Create Shifts",
    "school-periods": "Create School Periods",
    "class-periods": "Create Class Periods",
    "class-report": "View Class Time Table",
    "teacher-report": "View Teacher Time Table",
    allocation: "Allocation Report",
    vacant: "Vacant Teachers",
    allotment: "Today Allotment",
  }[activeTab];

  return (
    <div className="space-y-5 p-6 sm:p-8">
      {isMobile && (
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[rgb(var(--primary))] text-[rgb(var(--on-primary))] text-sm font-bold"
        >
          <FaArrowLeft size={15} /> Back
        </button>
      )}

      <header>
        <h1 className="text-2xl font-bold text-[rgb(var(--text))]">Timetable</h1>
        <p className="text-sm text-[rgb(var(--text))] opacity-70 mt-0.5">
          Manage shifts, bell periods, class schedules and daily teacher allotment
        </p>
      </header>

      <div className="relative">
        <div className="flex flex-wrap items-center gap-2">
          {navButton("masters", "Masters ▾", true, "masters")}
          {navButton("create", "Create Timetable")}
          {navButton("reports", "Reports ▾", true, "reports")}
          {navButton("allotment", "Today Allotment")}
        </div>
        {openMenu === "masters" && (
          <div className="absolute z-50 mt-2 w-60 rounded-xl border border-[rgb(var(--border))] bg-[rgb(var(--surface))] text-[rgb(var(--text))] shadow-2xl ring-1 ring-black/5 p-2 space-y-1">
            {[
              ["shifts", "Create Shifts"],
              ["school-periods", "Create School Periods"],
              ["class-periods", "Create Class Periods"],
            ].map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => chooseTab(id)}
                className="block w-full text-left px-3 py-2 rounded-lg text-xs font-semibold text-[rgb(var(--text))] hover:bg-[rgb(var(--primary))] hover:text-[rgb(var(--on-primary))] cursor-pointer"
              >
                {label}
              </button>
            ))}
          </div>
        )}
        {openMenu === "reports" && (
          <div className="absolute z-50 mt-2 w-64 rounded-xl border border-[rgb(var(--border))] bg-[rgb(var(--surface))] text-[rgb(var(--text))] shadow-2xl ring-1 ring-black/5 p-2 space-y-1">
            {[
              ["class-report", "View Class Time Table"],
              ["teacher-report", "View Teacher Time Table"],
              ["allocation", "Allocation Report"],
              ["vacant", "Vacant Teachers"],
            ].map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => chooseTab(id)}
                className="block w-full text-left px-3 py-2 rounded-lg text-xs font-semibold text-[rgb(var(--text))] hover:bg-[rgb(var(--primary))] hover:text-[rgb(var(--on-primary))] cursor-pointer"
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="flex items-center gap-2 text-xs font-bold text-[rgb(var(--primary))]">
        <MdOutlineClass /> {tabTitle}
      </div>

      {loadingCommon ? (
        <LoadingSpinner label="Loading timetable setup…" />
      ) : (
        <>
          {activeTab === "shifts" && (
            <ShiftsTab
              shifts={shifts}
              refreshShifts={refreshShifts}
              askConfirm={askConfirm}
            />
          )}
          {activeTab === "school-periods" && (
            <SchoolPeriodsTab
              shifts={shifts}
              askConfirm={askConfirm}
            />
          )}
          {activeTab === "class-periods" && (
            <ClassPeriodsTab
              classes={classes}
              shifts={shifts}
              askConfirm={askConfirm}
            />
          )}
          {activeTab === "create" && (
            <CreateTimetableTab
              classes={classes}
              subjects={subjects}
              shifts={shifts}
              askConfirm={askConfirm}
            />
          )}
          {activeTab === "class-report" && (
            <ClassReportTab classes={classes} teachers={teachers} shifts={shifts} />
          )}
          {activeTab === "teacher-report" && (
            <TeacherReportTab teachers={teachers} shifts={shifts} />
          )}
          {activeTab === "allocation" && (
            <AllocationReportTab teachers={teachers} shifts={shifts} />
          )}
          {activeTab === "vacant" && <VacantTeachersTab shifts={shifts} />}
          {activeTab === "allotment" && (
            <DailyAllotmentTab
              classes={classes}
              teachers={teachers}
              shifts={shifts}
              askConfirm={askConfirm}
            />
          )}
        </>
      )}

      <ConfirmDialog
        open={Boolean(confirmState)}
        onCancel={() => setConfirmState(null)}
        onConfirm={runConfirm}
        title={confirmState?.title || "Please confirm"}
        description={confirmState?.description || ""}
        confirmLabel={confirmState?.confirmLabel || "Confirm"}
        cancelLabel="Cancel"
        variant={confirmState?.variant || "danger"}
        submitting={confirming}
      />
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════
   MASTERS — SHIFTS
   ═══════════════════════════════════════════════════════════════ */

function ShiftsTab({ shifts, refreshShifts, askConfirm }) {
  const [form, setForm] = useState(EMPTY_SHIFT_FORM);
  const [editingId, setEditingId] = useState(null);
  const [saving, setSaving] = useState(false);

  const setField = (field, value) => setForm((f) => ({ ...f, [field]: value }));

  const isDirty =
    Boolean(editingId) ||
    JSON.stringify(form) !== JSON.stringify(EMPTY_SHIFT_FORM);

  const clearForm = () => {
    setForm(EMPTY_SHIFT_FORM);
    setEditingId(null);
  };

  const reset = () => {
    if (!isDirty) {
      clearForm();
      return;
    }
    askConfirm({
      title: "Discard changes?",
      description: "Unsaved shift details will be discarded.",
      confirmLabel: "Discard Changes",
      variant: "warning",
      onConfirm: async () => clearForm(),
    });
  };

  const submit = async () => {
    if (!form.name.trim()) return toast.warning("Shift name is required");
    if (!form.startTime || !form.endTime)
      return toast.warning("Start time and end time are required");
    setSaving(true);
    try {
      if (editingId) {
        await api.put(`/timetable/shifts/${editingId}`, form);
        toast.success("Shift updated");
      } else {
        await api.post("/timetable/shifts", form);
        toast.success("Shift created");
      }
      await refreshShifts();
      clearForm();
    } catch (err) {
      toast.error(errorMessage(err, "Unable to save shift"));
    } finally {
      setSaving(false);
    }
  };

  const edit = (shift) => {
    setEditingId(String(shift._id));
    setForm({
      name: shift.name || "",
      startTime: shift.startTime || "",
      endTime: shift.endTime || "",
      notes: shift.notes || "",
      showTimings: shift.showTimings !== false,
    });
  };

  const remove = (shift) =>
    askConfirm({
      title: "Delete shift?",
      description: `This will also remove the school periods and class periods for "${shift.name}". This cannot be undone.`,
      confirmLabel: "Delete Shift",
      onConfirm: async () => {
        await api.delete(`/timetable/shifts/${shift._id}`);
        await refreshShifts();
        if (editingId === String(shift._id)) clearForm();
        toast.success("Shift deleted");
      },
    });

  return (
    <div className="space-y-5">
      <SectionCard
        title="Add a shift"
        subtitle="Define the school day window and whether timings appear in printed timetables."
        actions={
          editingId ? (
            <button type="button" className={btnGhost} onClick={reset}>
              Cancel Edit
            </button>
          ) : null
        }
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          <label className="space-y-1">
            <span className="text-[11px] font-bold">Shift Name*</span>
            <input
              className={fieldClass}
              value={form.name}
              onChange={(e) => setField("name", e.target.value)}
              placeholder="e.g. Summer"
            />
          </label>
          <label className="space-y-1">
            <span className="text-[11px] font-bold">Start Time*</span>
            <input
              type="time"
              className={fieldClass}
              value={form.startTime}
              onChange={(e) => setField("startTime", e.target.value)}
            />
          </label>
          <label className="space-y-1">
            <span className="text-[11px] font-bold">End Time*</span>
            <input
              type="time"
              className={fieldClass}
              value={form.endTime}
              onChange={(e) => setField("endTime", e.target.value)}
            />
          </label>
          <label className="space-y-1 sm:col-span-2">
            <span className="text-[11px] font-bold">Notes</span>
            <input
              className={fieldClass}
              value={form.notes}
              onChange={(e) => setField("notes", e.target.value)}
              placeholder="Optional notes"
            />
          </label>
          <label className="flex items-center gap-2 text-[11px] font-bold">
            <input
              type="checkbox"
              checked={form.showTimings}
              onChange={(e) => setField("showTimings", e.target.checked)}
            />
            Show Timings In Timetable
          </label>
        </div>
        <div className="flex flex-wrap gap-2 mt-4">
          <button type="button" className={btnPrimary} disabled={saving} onClick={submit}>
            <FaSave size={12} /> {editingId ? "Update Shift" : "Save"}
          </button>
          <button type="button" className={btnGhost} onClick={reset}>
            Reset
          </button>
        </div>
      </SectionCard>

      <SectionCard title="School Shifts" subtitle={`${shifts.length} shift(s) configured`}>
        {shifts.length === 0 ? (
          <p className="text-xs opacity-60">No Records</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="erp-raw-table w-full text-xs border-collapse">
              <thead>
                <tr className="text-left border-b border-gray-200">
                  {["Shift Name", "Start Time", "End Time", "Notes", "Show Timings", "Tools"].map((h) => (
                    <th key={h} className="py-2 pr-3 font-bold">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {shifts.map((shift) => (
                  <tr key={shift._id} className="border-b border-gray-100">
                    <td className="py-2 pr-3 font-semibold">{shift.name}</td>
                    <td className="py-2 pr-3">{formatTime(shift.startTime)}</td>
                    <td className="py-2 pr-3">{formatTime(shift.endTime)}</td>
                    <td className="py-2 pr-3 opacity-70">{shift.notes || "—"}</td>
                    <td className="py-2 pr-3">{shift.showTimings ? "Yes" : "No"}</td>
                    <td className="py-2 pr-3">
                      <div className="flex items-center gap-2">
                        <button type="button" className={btnGhost} onClick={() => edit(shift)}>
                          <FaEdit size={11} /> Edit
                        </button>
                        <button type="button" className={btnDanger} onClick={() => remove(shift)}>
                          <FaTrash size={10} /> Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════
   MASTERS — SCHOOL PERIODS
   ═══════════════════════════════════════════════════════════════ */

function SchoolPeriodsTab({ shifts, askConfirm }) {
  const [shiftId, setShiftId] = useState("");
  const [periods, setPeriods] = useState([]);
  const [loading, setLoading] = useState(false);
  const [modal, setModal] = useState(null);

  const load = async () => {
    if (!shiftId) {
      setPeriods([]);
      return;
    }
    setLoading(true);
    try {
      const res = await api.get("/timetable/school-periods", { shiftId });
      setPeriods(res.data.data || []);
    } catch (err) {
      toast.error(errorMessage(err, "Unable to load periods"));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [shiftId]);

  const openAdd = (half) =>
    setModal({ half, startTime: "", endTime: "", halfValue: half });

  const openEdit = (period) =>
    setModal({
      id: period._id,
      half: period.half,
      halfValue: period.half,
      startTime: period.startTime,
      endTime: period.endTime,
    });

  const modalDirty = Boolean(
    modal &&
      (Boolean(modal.id) ||
        Boolean(modal.startTime) ||
        Boolean(modal.endTime) ||
        modal.halfValue !== modal.half),
  );

  const closeModal = () => {
    if (!modalDirty) {
      setModal(null);
      return;
    }
    askConfirm({
      title: "Discard changes?",
      description: "Unsaved period details will be discarded.",
      confirmLabel: "Discard Changes",
      variant: "warning",
      onConfirm: async () => setModal(null),
    });
  };

  const savePeriod = async () => {
    if (!modal.startTime || !modal.endTime)
      return toast.warning("Start time and end time are required");
    try {
      const payload = {
        shiftId,
        startTime: modal.startTime,
        endTime: modal.endTime,
        half: modal.halfValue,
      };
      if (modal.id) await api.put(`/timetable/school-periods/${modal.id}`, payload);
      else await api.post("/timetable/school-periods", payload);
      toast.success(modal.id ? "Period updated" : "Period added");
      setModal(null);
      await load();
    } catch (err) {
      toast.error(errorMessage(err, "Unable to save period"));
    }
  };

  const remove = (period) =>
    askConfirm({
      title: "Delete period?",
      description: `Remove ${formatTime(period.startTime)} – ${formatTime(period.endTime)} from this shift? This cannot be undone.`,
      confirmLabel: "Delete Period",
      onConfirm: async () => {
        await api.delete(`/timetable/school-periods/${period._id}`);
        await load();
        toast.success("Period deleted");
      },
    });

  return (
    <div className="space-y-5">
      <SectionCard title="School shift" subtitle="Select a shift to manage its bell periods.">
        <select
          className={fieldClass}
          value={shiftId}
          onChange={(e) => setShiftId(e.target.value)}
        >
          <option value="">select Shift</option>
          {shifts.map((s) => (
            <option key={s._id} value={s._id}>
              {s.name}
            </option>
          ))}
        </select>
      </SectionCard>

      {!shiftId ? (
        <SectionCard>
          <p className="text-xs opacity-60">Select a shift to continue.</p>
        </SectionCard>
      ) : loading ? (
        <LoadingSpinner label="Loading school periods…" />
      ) : (
        HALVES.map((half) => (
          <SectionCard
            key={half}
            title={half}
            actions={
              <button type="button" className={btnPrimary} onClick={() => openAdd(half)}>
                <FaPlus size={11} /> Add a period
              </button>
            }
          >
            <div className="overflow-x-auto">
              <table className="erp-raw-table w-full text-xs border-collapse">
                <thead>
                  <tr className="text-left border-b border-gray-200">
                    {["S.No", "Start Time", "End Time", "Action"].map((h) => (
                      <th key={h} className="py-2 pr-3 font-bold">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {periods
                    .filter((p) => p.half === half)
                    .map((p, index) => (
                      <tr key={p._id} className="border-b border-gray-100">
                        <td className="py-2 pr-3">{index + 1}</td>
                        <td className="py-2 pr-3">{formatTime(p.startTime)}</td>
                        <td className="py-2 pr-3">{formatTime(p.endTime)}</td>
                        <td className="py-2 pr-3">
                          <div className="flex items-center gap-2">
                            <button type="button" className={btnGhost} onClick={() => openEdit(p)}>
                              <FaEdit size={10} /> Edit
                            </button>
                            <button type="button" className={btnDanger} onClick={() => remove(p)}>
                              <FaTrash size={10} /> Delete
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  {periods.filter((p) => p.half === half).length === 0 && (
                    <tr>
                      <td colSpan={4} className="py-3 text-center opacity-60">
                        No periods in {half.toLowerCase()}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </SectionCard>
        ))
      )}

      <ModalDialog
        open={Boolean(modal)}
        onClose={closeModal}
        title={modal?.id ? "Edit Period" : "Add Periods"}
        subtitle={`Shift — ${modal?.half || ""}`}
        size="sm"
        isDirty={modalDirty}
        footer={
          <>
            <button type="button" className={btnGhost} onClick={closeModal}>
              Cancel
            </button>
            <button type="button" className={btnPrimary} onClick={savePeriod}>
              Save
            </button>
          </>
        }
      >
        <div className="space-y-3">
          <label className="block space-y-1">
            <span className="text-[11px] font-bold">Half</span>
            <select
              className={fieldClass}
              value={modal?.halfValue || "First Half"}
              onChange={(e) =>
                setModal((m) => ({ ...m, halfValue: e.target.value }))
              }
            >
              {HALVES.map((h) => (
                <option key={h} value={h}>{h}</option>
              ))}
            </select>
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1">
              <span className="text-[11px] font-bold">Start Time</span>
              <input
                type="time"
                className={fieldClass}
                value={modal?.startTime || ""}
                onChange={(e) =>
                  setModal((m) => ({ ...m, startTime: e.target.value }))
                }
              />
            </label>
            <label className="space-y-1">
              <span className="text-[11px] font-bold">End Time</span>
              <input
                type="time"
                className={fieldClass}
                value={modal?.endTime || ""}
                onChange={(e) =>
                  setModal((m) => ({ ...m, endTime: e.target.value }))
                }
              />
            </label>
          </div>
        </div>
      </ModalDialog>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════
   MASTERS — CLASS PERIODS
   ═══════════════════════════════════════════════════════════════ */

function ClassPeriodsTab({ classes, shifts, askConfirm }) {
  const [entryKey, setEntryKey] = useState("");
  const [shiftId, setShiftId] = useState("");
  const [data, setData] = useState({ periods: [], availablePeriods: [], saved: false });
  const [selectedIds, setSelectedIds] = useState([]);
  const [loading, setLoading] = useState(false);
  const [copyOpen, setCopyOpen] = useState(false);
  const [targets, setTargets] = useState([]);
  const [removeOld, setRemoveOld] = useState(false);

  const entry = classes.find((c) => c._id === entryKey);

  const load = async () => {
    if (!entry || !shiftId) {
      setData({ periods: [], availablePeriods: [], saved: false });
      setSelectedIds([]);
      return;
    }
    setLoading(true);
    try {
      const res = await api.get("/timetable/class-periods", {
        classId: entry.classId,
        detailId: entry.detailId || "",
        shiftId,
      });
      setData(res.data);
      setSelectedIds(
        (res.data.periods || [])
          .map((p) => String(p.schoolPeriodId || p.id))
          .filter(Boolean),
      );
    } catch (err) {
      toast.error(errorMessage(err, "Unable to load class periods"));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [entryKey, shiftId]);

  const togglePeriod = (id) =>
    setSelectedIds((ids) =>
      ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id],
    );

  const save = async () => {
    if (!entry || !shiftId) return toast.warning("Select a class and shift");
    try {
      await api.post("/timetable/class-periods", {
        classId: entry.classId,
        detailId: entry.detailId || null,
        shiftId,
        periodIds: selectedIds,
      });
      toast.success("Class periods saved");
      await load();
    } catch (err) {
      toast.error(errorMessage(err, "Unable to save class periods"));
    }
  };

  const discard = () =>
    askConfirm({
      title: "Discard changes?",
      description: "Your unsaved class period selection will be restored to the saved list.",
      confirmLabel: "Discard Changes",
      variant: "warning",
      onConfirm: async () => {
        await load();
      },
    });

  const openCopy = () => {
    setTargets([]);
    setRemoveOld(false);
    setCopyOpen(true);
  };

  const closeCopy = () => {
    if (!targets.length && !removeOld) {
      setCopyOpen(false);
      return;
    }
    askConfirm({
      title: "Discard changes?",
      description: "Your selected copy targets will be cleared.",
      confirmLabel: "Discard Changes",
      variant: "warning",
      onConfirm: async () => setCopyOpen(false),
    });
  };

  const copy = async () => {
    if (!targets.length) return toast.warning("Select at least one target class");
    const detail = removeOld
      ? "Class periods will be copied and existing timetables in the selected classes will be removed. This cannot be undone."
      : "Class periods will be copied to the selected classes, replacing their period lists.";
    askConfirm({
      title: "Copy periods to other classes?",
      description: detail,
      confirmLabel: "Copy Periods",
      variant: removeOld ? "danger" : "warning",
      onConfirm: async () => {
        const res = await api.post("/timetable/class-periods/copy", {
          source: {
            classId: entry.classId,
            detailId: entry.detailId || null,
            shiftId,
          },
          targets,
          removeOldTimetable: removeOld,
        });
        toast.success(res.data.message || "Class periods copied");
        setCopyOpen(false);
        await load();
      },
    });
  };

  return (
    <div className="space-y-5">
      <SectionCard title="Class & Shift" subtitle="Inherit school periods, then customise them for this class.">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="space-y-1">
            <span className="text-[11px] font-bold">Class</span>
            <select className={fieldClass} value={entryKey} onChange={(e) => setEntryKey(e.target.value)}>
              <option value="">Select Class</option>
              {classes.map((c) => (
                <option key={c._id} value={c._id}>{entryLabel(c)}</option>
              ))}
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-[11px] font-bold">Shift</span>
            <select className={fieldClass} value={shiftId} onChange={(e) => setShiftId(e.target.value)}>
              <option value="">Select Shift</option>
              {shifts.map((s) => (
                <option key={s._id} value={s._id}>{s.name}</option>
              ))}
            </select>
          </label>
        </div>
      </SectionCard>

      {!entry || !shiftId ? (
        <SectionCard>
          <p className="text-xs opacity-60">Select a class and shift to continue.</p>
        </SectionCard>
      ) : loading ? (
        <LoadingSpinner label="Loading class periods…" />
      ) : (
        <>
          <SectionCard
            title="Inherited periods"
            subtitle={data.saved ? "Customised for this class" : "Inherited from the shift"}
            actions={
              <>
                <button type="button" className={btnGhost} onClick={discard}>
                  Cancel
                </button>
                <button type="button" className={btnPrimary} onClick={save}>
                  <FaSave size={12} /> Save Periods
                </button>
              </>
            }
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {(data.availablePeriods || []).map((p) => {
                const id = String(p.schoolPeriodId || p.id);
                return (
                  <label
                    key={id}
                    className="flex items-center gap-2 rounded-lg border border-gray-200 px-3 py-2 text-xs cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={selectedIds.includes(id)}
                      onChange={() => togglePeriod(id)}
                    />
                    <span>{formatTime(p.start)} – {formatTime(p.end)}</span>
                    <span className="ml-auto opacity-60">{p.half}</span>
                  </label>
                );
              })}
              {!data.availablePeriods?.length && (
                <p className="text-xs opacity-60">
                  No school periods configured for this shift yet.
                </p>
              )}
            </div>
          </SectionCard>

          <SectionCard
            title="Class period list"
            subtitle="These periods are used when creating this class timetable."
            actions={
              <button type="button" className={btnPrimary} onClick={openCopy}>
                <FaCopy size={12} /> Copy this to other classes
              </button>
            }
          >
            <div className="overflow-x-auto">
              <table className="erp-raw-table w-full text-xs border-collapse">
                <thead>
                  <tr className="text-left border-b border-gray-200">
                    {["S.No", "Start Time", "End Time", "Half"].map((h) => (
                      <th key={h} className="py-2 pr-3 font-bold">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.periods.map((p, index) => (
                    <tr key={String(p.schoolPeriodId || p.id)} className="border-b border-gray-100">
                      <td className="py-2 pr-3">{index + 1}</td>
                      <td className="py-2 pr-3">{formatTime(p.start)}</td>
                      <td className="py-2 pr-3">{formatTime(p.end)}</td>
                      <td className="py-2 pr-3 opacity-70">{p.half || "—"}</td>
                    </tr>
                  ))}
                  {!data.periods.length && (
                    <tr>
                      <td colSpan={4} className="py-3 text-center opacity-60">No periods</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </SectionCard>
        </>
      )}

      <ModalDialog
        open={copyOpen}
        onClose={closeCopy}
        title="Copy this to other classes"
        subtitle={`Shift: ${shifts.find((s) => String(s._id) === String(shiftId))?.name || "—"}`}
        size="md"
        isDirty={targets.length > 0 || removeOld}
        footer={
          <>
            <button type="button" className={btnGhost} onClick={closeCopy}>
              Close
            </button>
            <button type="button" className={btnPrimary} onClick={copy}>
              Copy
            </button>
          </>
        }
      >
        <div className="space-y-3">
          <label className="flex items-start gap-2 text-xs">
            <input
              type="checkbox"
              checked={removeOld}
              onChange={(e) => setRemoveOld(e.target.checked)}
              className="mt-0.5"
            />
            <span>
              <strong>Copy &amp; Remove old TimeTable</strong>
              <span className="block opacity-70">
                Check only when you need to reset the existing timetable in the selected classes.
              </span>
            </span>
          </label>
          <div className="max-h-64 overflow-y-auto rounded-xl border border-gray-200 p-2 space-y-1">
            {classes
              .filter((c) => c._id !== entryKey)
              .map((c) => (
                <label key={c._id} className="flex items-center gap-2 px-2 py-1.5 rounded-lg text-xs">
                  <input
                    type="checkbox"
                    checked={targets.some((t) => t._id === c._id)}
                    onChange={(e) =>
                      setTargets((list) =>
                        e.target.checked
                          ? [...list, { classId: c.classId, detailId: c.detailId || null, _id: c._id }]
                          : list.filter((t) => t._id !== c._id),
                      )
                    }
                  />
                  {entryLabel(c)}
                </label>
              ))}
          </div>
        </div>
      </ModalDialog>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════
   CREATE TIMETABLE
   ═══════════════════════════════════════════════════════════════ */

function CreateTimetableTab({ classes, shifts, askConfirm }) {
  const [entryKey, setEntryKey] = useState("");
  const [shiftId, setShiftId] = useState("");
  const [periodConfigs, setPeriodConfigs] = useState([]);
  const [assignments, setAssignments] = useState({});
  const [savedAssignments, setSavedAssignments] = useState({});
  const [classSubjects, setClassSubjects] = useState([]);
  const [hasChanges, setHasChanges] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploadKey, setUploadKey] = useState(0);

  const entry = classes.find((c) => c._id === entryKey);

  const load = async () => {
    if (!entry || !shiftId) {
      setPeriodConfigs([]);
      setAssignments({});
      setSavedAssignments({});
      setClassSubjects([]);
      return;
    }
    setLoading(true);
    try {
      const res = await api.get("/timetable/build", {
        classId: entry.classId,
        detailId: entry.detailId || "",
        shiftId,
      });
      const data = res.data.data || {};
      setPeriodConfigs(data.periodConfigs || []);
      setAssignments(data.assignments || {});
      setSavedAssignments(data.assignments || {});
      setClassSubjects(data.classSubjects || []);
      setHasChanges(false);
    } catch (err) {
      toast.error(errorMessage(err, "Unable to load timetable"));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [entryKey, shiftId]);

  const updateAssignment = (day, periodId, field, value) => {
    setAssignments((prev) => {
      const dayRow = { ...(prev[day] || {}) };
      const cell = { ...(dayRow[periodId] || { type: "lecture" }) };
      if (field === "subjectId") {
        const subject = classSubjects.find((s) => String(s.subjectId) === String(value));
        const allowed = (subject?.assignedTeachers || []).map((t) => String(t.teacherId));
        if (
          cell.teacherId &&
          allowed.length > 0 &&
          !allowed.includes(String(cell.teacherId))
        ) {
          cell.teacherId = "";
        }
      }
      cell[field] = value;
      dayRow[periodId] = cell;
      return { ...prev, [day]: dayRow };
    });
    setHasChanges(true);
  };

  const copyFromMonday = (periodId) => {
    const monday = assignments.Monday?.[periodId];
    if (!monday?.subjectId && !monday?.teacherId)
      return toast.warning("Monday has no subject or teacher for this period");
    setAssignments((prev) => {
      const next = { ...prev };
      DAYS.slice(1).forEach((day) => {
        next[day] = {
          ...(next[day] || {}),
          [periodId]: { ...(next[day]?.[periodId] || {}), ...monday },
        };
      });
      return next;
    });
    setHasChanges(true);
    toast.success("Copied Monday's subject and teacher to all days");
  };

  const validate = () => {
    for (const day of DAYS) {
      for (const period of periodConfigs) {
        const cell = assignments[day]?.[String(period.id)];
        if (cell?.teacherId && !cell?.subjectId) {
          toast.warning(`${day}, ${period.name}: select a subject before assigning a teacher.`);
          return false;
        }
      }
    }
    return true;
  };

  const save = async () => {
    if (!entry || !shiftId) return toast.warning("Select a class and shift first");
    if (!periodConfigs.length) return toast.warning("This shift has no periods configured");
    if (!validate()) return;
    setSaving(true);
    try {
      await api.post("/timetable/save", {
        classId: entry.classId,
        detailId: entry.detailId || null,
        shiftId,
        periodConfigs,
        assignments,
      });
      setSavedAssignments(assignments);
      setHasChanges(false);
      setUploadKey((k) => k + 1);
      toast.success("Time table saved successfully");
    } catch (err) {
      toast.error(errorMessage(err, "Unable to save timetable"));
    } finally {
      setSaving(false);
    }
  };

  const cancel = () =>
    askConfirm({
      title: "Discard changes?",
      description: "All unsaved changes in this timetable will be lost.",
      confirmLabel: "Discard Changes",
      variant: "warning",
      onConfirm: async () => {
        setAssignments(savedAssignments);
        setHasChanges(false);
      },
    });

  return (
    <div className="space-y-5">
      <SectionCard
        title="Create Class Time Table"
        subtitle="Choose a class and shift, then assign a subject and teacher to every slot."
        actions={
          hasChanges ? (
            <>
              <button type="button" className={btnGhost} onClick={cancel}>
                Cancel
              </button>
              <button type="button" className={btnPrimary} disabled={saving} onClick={save}>
                <FaSave size={12} /> {saving ? "Saving…" : "Save Time Table"}
              </button>
            </>
          ) : null
        }
      >
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <label className="space-y-1">
            <span className="text-[11px] font-bold">Select class</span>
            <select className={fieldClass} value={entryKey} onChange={(e) => setEntryKey(e.target.value)}>
              <option value="">Select class</option>
              {classes.map((c) => (
                <option key={c._id} value={c._id}>{entryLabel(c)}</option>
              ))}
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-[11px] font-bold">Select shift</span>
            <select className={fieldClass} value={shiftId} onChange={(e) => setShiftId(e.target.value)}>
              <option value="">Select shift</option>
              {shifts.map((s) => (
                <option key={s._id} value={s._id}>{s.name}</option>
              ))}
            </select>
          </label>
          <div className="flex items-end">
            <span className="text-xs font-bold">
              {periodConfigs.length} Period{periodConfigs.length === 1 ? "" : "s"}
            </span>
          </div>
        </div>
      </SectionCard>

      {!entry || !shiftId ? (
        <SectionCard>
          <p className="text-xs opacity-60">Select a class and shift to continue.</p>
        </SectionCard>
      ) : loading ? (
        <LoadingSpinner label="Loading timetable…" />
      ) : !periodConfigs.length ? (
        <SectionCard>
          <p className="text-xs opacity-60">
            No periods found. Configure them in Create School Periods / Create Class Periods first.
          </p>
        </SectionCard>
      ) : (
        <SectionCard>
          <div className="overflow-x-auto">
            <table className="erp-raw-table w-full border-collapse text-xs min-w-[1100px]">
              <thead>
                <tr>
                  <th className="border border-gray-200 p-2 w-28 text-left font-bold">Day</th>
                  {periodConfigs.map((p, index) => (
                    <th key={String(p.id)} className="border border-gray-200 p-2 min-w-[210px]">
                      <div className="font-bold">{p.name || `Period - ${index + 1}`}</div>
                      <div className="opacity-60 font-normal">
                        {formatTime(p.start)} - {formatTime(p.end)}
                      </div>
                      <button
                        type="button"
                        title="Copy subject and teacher for all days from Monday"
                        onClick={() => copyFromMonday(String(p.id))}
                        className="mt-1 px-2 py-0.5 rounded bg-emerald-500 text-white text-[10px] font-bold cursor-pointer"
                      >
                        C
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {DAYS.map((day) => (
                  <tr key={day}>
                    <th className="border border-gray-200 p-2 text-left font-bold">{day}</th>
                    {periodConfigs.map((p) => {
                      const cell = assignments[day]?.[String(p.id)] || {};
                      const subject = classSubjects.find(
                        (s) => String(s.subjectId) === String(cell.subjectId),
                      );
                      const teacherOptions = subject
                        ? (subject.assignedTeachers || []).map((t) => ({
                            _id: t.teacherId,
                            fullName: t.teacherName,
                          }))
                        : [];
                      return (
                        <td key={String(p.id)} className="border border-gray-200 p-1.5 align-top">
                          <div className="space-y-1.5">
                            <select
                              className="w-full text-[11px] px-1.5 py-1 rounded-lg border border-gray-200 bg-[rgb(var(--surface))] text-[rgb(var(--text))]"
                              value={cell.subjectId || ""}
                              onChange={(e) =>
                                updateAssignment(day, String(p.id), "subjectId", e.target.value)
                              }
                            >
                              <option value="">- Subject -</option>
                              {classSubjects.map((s) => (
                                <option key={s.subjectId} value={s.subjectId}>
                                  {String(s.subjectName || "").toUpperCase()}
                                </option>
                              ))}
                            </select>
                            <SearchableTeacherSelect
                              value={cell.teacherId || ""}
                              onChange={(value) =>
                                updateAssignment(day, String(p.id), "teacherId", value)
                              }
                              teachers={teacherOptions}
                            />
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {hasChanges && (
            <div className="flex justify-end mt-4">
              <button type="button" className={btnPrimary} disabled={saving} onClick={save}>
                <FaSave size={12} /> {saving ? "Saving…" : "Save Time Table"}
              </button>
            </div>
          )}
        </SectionCard>
      )}

      <details open className="bg-[rgb(var(--surface))] rounded-2xl border border-gray-100 shadow-sm p-4">
        <summary className="text-xs font-bold cursor-pointer">
          Bulk upload timetable (optional)
        </summary>
        <div className="mt-3">
          <BulkTimetableUpload key={uploadKey} onComplete={load} />
        </div>
      </details>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════
   REPORTS
   ═══════════════════════════════════════════════════════════════ */

function ClassReportTab({ classes, teachers, shifts }) {
  const [entryKey, setEntryKey] = useState("");
  const [shiftId, setShiftId] = useState("");
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const entry = classes.find((c) => c._id === entryKey);

  useEffect(() => {
    const load = async () => {
      if (!entry || !shiftId) {
        setData(null);
        return;
      }
      setLoading(true);
      try {
        const res = await api.get("/timetable/build", {
          classId: entry.classId,
          detailId: entry.detailId || "",
          shiftId,
        });
        setData(res.data.data);
      } catch (err) {
        toast.error(errorMessage(err, "Unable to load class timetable"));
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [entryKey, shiftId]);

  return (
    <div className="space-y-5">
      <SectionCard title="View Class Time Table">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="space-y-1">
            <span className="text-[11px] font-bold">select class</span>
            <select className={fieldClass} value={entryKey} onChange={(e) => setEntryKey(e.target.value)}>
              <option value="">select class</option>
              {classes.map((c) => (
                <option key={c._id} value={c._id}>{entryLabel(c)}</option>
              ))}
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-[11px] font-bold">Select Shift</span>
            <select className={fieldClass} value={shiftId} onChange={(e) => setShiftId(e.target.value)}>
              <option value="">Select Shift</option>
              {shifts.map((s) => (
                <option key={s._id} value={s._id}>{s.name}</option>
              ))}
            </select>
          </label>
        </div>
      </SectionCard>

      {!data ? (
        <SectionCard>
          <p className="text-xs opacity-60">Select a class and shift to view the timetable.</p>
        </SectionCard>
      ) : loading ? (
        <LoadingSpinner label="Loading timetable…" />
      ) : (
        <SectionCard
          title={`${data.className || "Class"}${data.sectionName ? ` - ${data.sectionName}` : ""}`}
          subtitle={`${(data.periodConfigs || []).length} period(s)`}
        >
          <div className="overflow-x-auto">
            <table className="erp-raw-table w-full border-collapse text-xs min-w-[1000px]">
              <thead>
                <tr>
                  <th className="border border-gray-200 p-2 text-left">Period</th>
                  {DAYS.map((day) => (
                    <th key={day} className="border border-gray-200 p-2">{day}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {(data.periodConfigs || []).map((p) => (
                  <tr key={String(p.id)}>
                    <td className="border border-gray-200 p-2 font-semibold">
                      <div>{p.name}</div>
                      <div className="opacity-60 font-normal">
                        {formatTime(p.start)} - {formatTime(p.end)}
                      </div>
                    </td>
                    {DAYS.map((day) => {
                      const cell = data.assignments?.[day]?.[String(p.id)] || {};
                      const subjectName =
                        data.classSubjects?.find((s) => String(s.subjectId) === String(cell.subjectId))
                          ?.subjectName ||
                        cell.customName ||
                        "";
                      const teacherName =
                        teachers.find((t) => String(t._id) === String(cell.teacherId))?.fullName || "";
                      return (
                        <td key={day} className="border border-gray-200 p-2 align-top">
                          {subjectName ? (
                            <div className="space-y-0.5">
                              <div className="flex items-center gap-1 font-bold uppercase">
                                <FaBook size={9} /> {subjectName}
                              </div>
                              <div className="flex items-center gap-1 opacity-70">
                                <FaUserTie size={9} /> {teacherName || "Teacher TBD"}
                              </div>
                            </div>
                          ) : (
                            <span className="opacity-40">—</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SectionCard>
      )}
    </div>
  );
}

function TeacherWeeklyGrid({ periodConfigs, timeSheet }) {
  const periods =
    periodConfigs?.length
      ? periodConfigs
      : (timeSheet || []).flatMap((d) => d.periods || []).slice(0, 8);
  return (
    <div className="overflow-x-auto">
      <table className="erp-raw-table w-full border-collapse text-xs min-w-[1000px]">
        <thead>
          <tr>
            <th className="border border-gray-200 p-2 text-left">Period</th>
            {DAYS.map((day) => (
              <th key={day} className="border border-gray-200 p-2">{day}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {periods.map((period, index) => (
            <tr key={String(period.id || period.periodId || index)}>
              <td className="border border-gray-200 p-2 font-semibold">
                {period.name || period.periodName || `Period - ${index + 1}`}
                <div className="opacity-60 font-normal">
                  {formatTime(period.start)} - {formatTime(period.end)}
                </div>
              </td>
              {DAYS.map((day) => {
                const dayRow = (timeSheet || []).find((d) => d.day === day);
                const entries = (dayRow?.periods || []).filter(
                  (p) =>
                    String(p.periodId) === String(period.id || period.periodId) ||
                    slotsOverlap(p.start, p.end, period.start, period.end),
                );
                return (
                  <td key={day} className="border border-gray-200 p-2 align-top">
                    {entries.length ? (
                      entries.map((entry, i) => (
                        <div key={i} className="mb-1 last:mb-0">
                          <div className="font-bold uppercase">{entry.subjectName}</div>
                          <div className="opacity-70">
                            {entry.className}
                            {entry.sectionName ? ` - ${entry.sectionName}` : ""}
                          </div>
                          {entry.isProxy && (
                            <div className="text-amber-600 font-semibold">Substitute</div>
                          )}
                        </div>
                      ))
                    ) : (
                      <span className="opacity-40">—</span>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function TeacherReportTab({ teachers, shifts }) {
  const [teacherId, setTeacherId] = useState("");
  const [shiftId, setShiftId] = useState("");
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const load = async () => {
      if (!teacherId || !shiftId) {
        setData(null);
        return;
      }
      setLoading(true);
      try {
        const res = await api.get("/timetable/reports/teacher", { teacherId, shiftId });
        setData(res.data.data);
      } catch (err) {
        toast.error(errorMessage(err, "Unable to load teacher timetable"));
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [teacherId, shiftId]);

  return (
    <div className="space-y-5">
      <SectionCard title="View Teacher Time Table">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="space-y-1">
            <span className="text-[11px] font-bold">Select Teacher</span>
            <select className={fieldClass} value={teacherId} onChange={(e) => setTeacherId(e.target.value)}>
              <option value="">Select Teacher</option>
              {teachers.map((t) => (
                <option key={t._id} value={t._id}>{t.fullName}</option>
              ))}
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-[11px] font-bold">Select Shift</span>
            <select className={fieldClass} value={shiftId} onChange={(e) => setShiftId(e.target.value)}>
              <option value="">Select Shift</option>
              {shifts.map((s) => (
                <option key={s._id} value={s._id}>{s.name}</option>
              ))}
            </select>
          </label>
        </div>
      </SectionCard>
      {!data ? (
        <SectionCard><p className="text-xs opacity-60">Select a teacher and shift.</p></SectionCard>
      ) : loading ? (
        <LoadingSpinner label="Loading teacher timetable…" />
      ) : (
        <SectionCard
          title={data.teacher?.fullName || "Teacher"}
          subtitle={`Total Period: ${data.totalPeriod || 0}`}
        >
          <TeacherWeeklyGrid periodConfigs={data.periodConfigs} timeSheet={data.timeSheet} />
        </SectionCard>
      )}
    </div>
  );
}

function AllocationReportTab({ teachers, shifts }) {
  const [shiftId, setShiftId] = useState("");
  const [teacherId, setTeacherId] = useState("");
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const params = {};
      if (shiftId) params.shiftId = shiftId;
      if (teacherId) params.teacherId = teacherId;
      const res = await api.get("/timetable/reports/allocation", params);
      setData(res.data.data);
    } catch (err) {
      toast.error(errorMessage(err, "Unable to load allocation report"));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [shiftId, teacherId]);

  return (
    <div className="space-y-5">
      <SectionCard title="Today Allocation / Allocation Report">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="space-y-1">
            <span className="text-[11px] font-bold">Select Teacher (optional)</span>
            <select className={fieldClass} value={teacherId} onChange={(e) => setTeacherId(e.target.value)}>
              <option value="">All Teacher</option>
              {teachers.map((t) => (
                <option key={t._id} value={t._id}>{t.fullName}</option>
              ))}
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-[11px] font-bold">Select Shift</span>
            <select className={fieldClass} value={shiftId} onChange={(e) => setShiftId(e.target.value)}>
              <option value="">Select Shift</option>
              {shifts.map((s) => (
                <option key={s._id} value={s._id}>{s.name}</option>
              ))}
            </select>
          </label>
        </div>
      </SectionCard>
      {loading ? (
        <LoadingSpinner label="Loading allocation report…" />
      ) : !data ? null : (
        <>
          {data.timeSheet && (
            <SectionCard
              title={data.teacher?.fullName || "Teacher Schedule"}
              subtitle={`Total Period: ${data.totalPeriod || 0}`}
            >
              <TeacherWeeklyGrid periodConfigs={data.periodConfigs} timeSheet={data.timeSheet} />
            </SectionCard>
          )}
          <SectionCard title="Teacher workload" subtitle="Assigned periods across all classes">
            <div className="overflow-x-auto">
              <table className="erp-raw-table w-full text-xs border-collapse">
                <thead>
                  <tr className="text-left border-b border-gray-200">
                    {["Teacher Name", ...DAYS, "Total", "Classes"].map((h) => (
                      <th key={h} className="py-2 pr-3 font-bold">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {(data.summary || []).map((row) => (
                    <tr key={row.teacherId} className="border-b border-gray-100">
                      <td className="py-2 pr-3 font-semibold">{row.teacherName}</td>
                      {DAYS.map((day) => (
                        <td key={day} className="py-2 pr-3">{row.byDay?.[day] || 0}</td>
                      ))}
                      <td className="py-2 pr-3 font-bold">{row.total}</td>
                      <td className="py-2 pr-3 opacity-70">{row.classes || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </SectionCard>
        </>
      )}
    </div>
  );
}

function VacantTeachersTab({ shifts }) {
  const [shiftId, setShiftId] = useState("");
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const load = async () => {
      if (!shiftId) {
        setData(null);
        return;
      }
      setLoading(true);
      try {
        const res = await api.get("/timetable/reports/vacant", { shiftId });
        setData(res.data.data);
      } catch (err) {
        toast.error(errorMessage(err, "Unable to load vacant teachers"));
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [shiftId]);

  return (
    <div className="space-y-5">
      <SectionCard title="Vacant Teachers" subtitle="Teachers free during each slot of the selected shift.">
        <label className="block space-y-1 max-w-xs">
          <span className="text-[11px] font-bold">Select Shift</span>
          <select className={fieldClass} value={shiftId} onChange={(e) => setShiftId(e.target.value)}>
            <option value="">Select Shift</option>
            {shifts.map((s) => (
              <option key={s._id} value={s._id}>{s.name}</option>
            ))}
          </select>
        </label>
      </SectionCard>
      {loading ? (
        <LoadingSpinner label="Loading vacant teachers…" />
      ) : data ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {DAYS.map((day) => (
            <SectionCard key={day} title={day}>
              <div className="overflow-x-auto">
                <table className="erp-raw-table w-full text-xs border-collapse">
                  <thead>
                    <tr className="text-left border-b border-gray-200">
                      <th className="py-2 pr-3 font-bold">Period</th>
                      <th className="py-2 pr-3 font-bold">Vacant Teachers</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(data.periodConfigs || []).map((p) => (
                      <tr key={String(p.id)} className="border-b border-gray-100 align-top">
                        <td className="py-2 pr-3 font-semibold">
                          {p.name}
                          <div className="opacity-60 font-normal">
                            {formatTime(p.start)} - {formatTime(p.end)}
                          </div>
                        </td>
                        <td className="py-2 pr-3">
                          {(data.matrix?.[day]?.[String(p.id)] || [])
                            .map((t) => t.teacherName)
                            .join(", ") || "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </SectionCard>
          ))}
        </div>
      ) : (
        <SectionCard><p className="text-xs opacity-60">Select a shift to continue.</p></SectionCard>
      )}
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════
   TODAY ALLOTMENT
   ═══════════════════════════════════════════════════════════════ */

const attendanceCode = (status) =>
  ({ Present: "P", Absent: "A", "Half Day": "H", Leave: "L" }[status] || "—");

function DailyAllotmentTab({ classes, teachers, shifts, askConfirm }) {
  const [date, setDate] = useState(todayISO());
  const [entryKey, setEntryKey] = useState("");
  const [shiftId, setShiftId] = useState("");
  const [data, setData] = useState(null);
  const [draft, setDraft] = useState({});
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const entry = classes.find((c) => c._id === entryKey);

  const load = async () => {
    setLoading(true);
    try {
      const params = { date };
      if (shiftId) params.shiftId = shiftId;
      if (entry) {
        params.classId = entry.classId;
        if (entry.detailId) params.detailId = entry.detailId;
      }
      const res = await api.get("/timetable/daily", params);
      setData(res.data.data);
      setDraft({});
    } catch (err) {
      toast.error(errorMessage(err, "Unable to load daily allotment"));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [date, entryKey, shiftId]);

  const rowKey = (row) =>
    `${row.classId}|${row.detailId || ""}|${row.periodId}`;

  const updateDraft = (row, field, value) => {
    const key = rowKey(row);
    setDraft((prev) => ({
      ...prev,
      [key]: {
        classId: row.classId,
        detailId: row.detailId,
        periodId: row.periodId,
        status: row.status === "teacher-absent" ? "teacher-absent" : "normal",
        substituteTeacherId: row.substituteTeacherId || "",
        ...(prev[key] || {}),
        [field]: value,
      },
    }));
  };

  const save = async () => {
    const assignments = Object.values(draft);
    if (!assignments.length) return toast.info("No changes to save");
    setSaving(true);
    try {
      const res = await api.post("/timetable/daily/assign", { date, assignments });
      toast.success(res.data.message || "Daily allotment saved");
      await load();
    } catch (err) {
      toast.error(errorMessage(err, "Unable to save daily allotment"));
    } finally {
      setSaving(false);
    }
  };

  const close = () =>
    askConfirm({
      title: "Discard changes?",
      description: "Unsaved daily allotment changes will be discarded.",
      confirmLabel: "Discard Changes",
      variant: "warning",
      onConfirm: async () => {
        setDraft({});
      },
    });

  return (
    <div className="space-y-5">
      <SectionCard
        title="Today Allotment : Before make changes - Please Take Attendance"
        subtitle="A - (Absent) P - (Present) H - (Half Day)"
        actions={
          <>
            <button type="button" className={btnGhost} onClick={close} disabled={!Object.keys(draft).length}>
              Close
            </button>
            <button
              type="button"
              className={btnPrimary}
              onClick={save}
              disabled={saving || !Object.keys(draft).length}
            >
              <FaSave size={12} /> Assign
            </button>
          </>
        }
      >
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <label className="space-y-1">
            <span className="text-[11px] font-bold">Date</span>
            <input type="date" className={fieldClass} value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
          <label className="space-y-1">
            <span className="text-[11px] font-bold">All Classes</span>
            <select className={fieldClass} value={entryKey} onChange={(e) => setEntryKey(e.target.value)}>
              <option value="">All Classes</option>
              {classes.map((c) => (
                <option key={c._id} value={c._id}>{entryLabel(c)}</option>
              ))}
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-[11px] font-bold">Select Shift</span>
            <select className={fieldClass} value={shiftId} onChange={(e) => setShiftId(e.target.value)}>
              <option value="">Select Shift</option>
              {shifts.map((s) => (
                <option key={s._id} value={s._id}>{s.name}</option>
              ))}
            </select>
          </label>
        </div>
      </SectionCard>

      {loading ? (
        <LoadingSpinner label="Loading daily allotment…" />
      ) : !data ? null : (
        <SectionCard
          title={`Allotment for ${data.day || "—"}`}
          subtitle={`${data.rows?.length || 0} period(s)`}
        >
          {data.day === "Sunday" ? (
            <p className="text-xs opacity-60">No classes scheduled on Sunday.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="erp-raw-table w-full text-xs border-collapse min-w-[1000px]">
                <thead>
                  <tr className="text-left border-b border-gray-200">
                    {[
                      "Class",
                      "Period",
                      "Subject",
                      "Teacher",
                      "Attendance",
                      "Substitute",
                      "Status",
                    ].map((h) => (
                      <th key={h} className="py-2 pr-3 font-bold">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {(data.rows || []).map((row) => {
                    const key = rowKey(row);
                    const current = draft[key] || {};
                    return (
                      <tr key={key} className="border-b border-gray-100">
                        <td className="py-2 pr-3 font-semibold">
                          {row.className}{row.sectionName ? ` - ${row.sectionName}` : ""}
                        </td>
                        <td className="py-2 pr-3">
                          <div>{row.periodName}</div>
                          <div className="opacity-60">
                            {formatTime(row.start)} - {formatTime(row.end)}
                          </div>
                        </td>
                        <td className="py-2 pr-3 uppercase">{row.subjectName}</td>
                        <td className="py-2 pr-3">{row.teacherName || "—"}</td>
                        <td className="py-2 pr-3 font-bold">{attendanceCode(row.teacherAttendance)}</td>
                        <td className="py-2 pr-3">
                          <select
                            className="px-2 py-1 rounded-lg border border-gray-200 bg-[rgb(var(--surface))] text-[rgb(var(--text))]"
                            value={current.substituteTeacherId ?? row.substituteTeacherId ?? ""}
                            onChange={(e) => updateDraft(row, "substituteTeacherId", e.target.value)}
                          >
                            <option value="">- No Substitute -</option>
                            {(data.teachers || []).map((t) => (
                              <option key={t.teacherId} value={t.teacherId}>
                                {t.teacherName}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-2 pr-3">
                          <select
                            className="px-2 py-1 rounded-lg border border-gray-200 bg-[rgb(var(--surface))] text-[rgb(var(--text))]"
                            value={current.status ?? (row.status === "teacher-absent" ? "teacher-absent" : "normal")}
                            onChange={(e) => updateDraft(row, "status", e.target.value)}
                          >
                            <option value="normal">Normal</option>
                            <option value="teacher-absent">Teacher Absent</option>
                          </select>
                        </td>
                      </tr>
                    );
                  })}
                  {!data.rows?.length && (
                    <tr>
                      <td colSpan={7} className="py-4 text-center opacity-60">
                        No periods scheduled for this date.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </SectionCard>
      )}
    </div>
  );
}
