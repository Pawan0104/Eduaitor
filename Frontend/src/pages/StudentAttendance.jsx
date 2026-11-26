import { useEffect, useMemo, useState } from "react";
import axios from "axios";
import { toast } from "react-toastify";
import {
  BookOpen,
  CalendarCheck,
  ClipboardCheck,
  ClipboardList,
  FileBarChart,
  Search,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { sortClassesByName } from "../utils/sortClasses";
import {
  StudentAttendanceRegister,
  StudentAttendanceReports,
} from "../components/StudentAttendanceReports";
import StudentLeaveRequests, {
  admissionOf,
  classMetaOf,
} from "../components/StudentLeaveRequests";
import {
  ATTENDANCE_TODAY,
  AttendanceCard,
  AttendanceEmpty,
  AttendancePageHeader,
  AttendanceStat,
  AttendanceTabs,
  FilterDate,
  FilterSelect,
  StatusButtons,
  personName,
  saveStored,
  useStoredState,
} from "../components/AttendanceShared";

const API = import.meta.env.VITE_API_URL;
const STATUSES = ["Present", "Absent", "Leave"];

const toDisplayStatus = (status) => (status === "Late" ? "Leave" : status || "Present");
const toBackendStatus = (status) => (status === "Leave" ? "Late" : status || "Present");

const sectionOf = (detail = {}) => {
  const section = detail.sectionId;
  return {
    id: typeof section === "object" ? section?._id : section,
    name:
      (typeof section === "object" ? section?.name : null) ||
      detail.sectionName ||
      "Section",
  };
};

const studentClassName = (student = {}) => {
  const value = student.classId;
  if (value && typeof value === "object") {
    return value.name || value.className || "Class";
  }
  return value || student.className || "Class";
};

const studentSectionName = (student = {}) => {
  const value = student.sectionId;
  if (value && typeof value === "object") return value.name || "Section";
  return value || student.sectionName || "Section";
};

export default function StudentAttendance() {
  const navigate = useNavigate();
  const [tab, setTab] = useState("mark");

  const [classes, setClasses] = useState([]);
  const [classId, setClassId] = useState("");
  const [sectionId, setSectionId] = useState("");
  const [date, setDate] = useState(ATTENDANCE_TODAY);
  const [search, setSearch] = useState("");

  const [students, setStudents] = useState([]);
  const [statuses, setStatuses] = useState({});
  const [existingIds, setExistingIds] = useState({});
  const [remarks, setRemarks] = useState({});
  const [isEdit, setIsEdit] = useState(false);
  const [loadingMeta, setLoadingMeta] = useState(true);
  const [loadingStudents, setLoadingStudents] = useState(false);
  const [saving, setSaving] = useState(false);
  const [periodMode, setPeriodMode] = useState(false);

  const [leaveStore, setLeaveStore] = useStoredState("student-leaves", {
    initialized: false,
    rows: [],
  });
  const [leaveSync, setLeaveSync] = useStoredState("leave-sync", {});

  const selectedClass = classes.find((item) => item._id === classId);
  const sections = selectedClass?.details || [];
  const classLabel = selectedClass?.name || selectedClass?.className || "Class";
  const sectionLabel = sections.find((item) => sectionOf(item).id === sectionId)?.sectionName || sectionOf(sections.find((item) => sectionOf(item).id === sectionId)).name;

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const res = await axios.get(`${API}/class-attendance/meta`, { withCredentials: true });
        const sorted = sortClassesByName(res.data?.classes || []);
        if (!active) return;
        setClasses(sorted);
      } catch {
        toast.error("Failed to load class data");
      } finally {
        if (active) setLoadingMeta(false);
      }
    };
    load();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!date) return;
    let active = true;
    const load = async () => {
      try {
        setLoadingStudents(true);
        const isScoped = Boolean(classId && sectionId);
        let list = [];
        if (isScoped) {
          const studentRes = await axios.get(`${API}/attendance/students/filter`, {
            params: { classId, sectionId },
            withCredentials: true,
          });
          list = studentRes.data?.students || [];
        } else {
          const studentRes = await axios.get(`${API}/students`, {
            withCredentials: true,
          });
          list =
            studentRes.data?.students ||
            studentRes.data?.data ||
            (Array.isArray(studentRes.data) ? studentRes.data : []);
        }
        if (!active) return;
        setStudents(list);

        const initial = {};
        const initialRemarks = {};
        list.forEach((student) => {
          initial[student._id] = "Present";
          initialRemarks[student._id] = "";
        });

        if (!isScoped) {
          setStatuses(initial);
          setExistingIds({});
          setRemarks(initialRemarks);
          setIsEdit(false);
          return;
        }

        try {
          const existingRes = await axios.get(`${API}/class-attendance/existing`, {
            params: { classId, sectionId, date },
            withCredentials: true,
          });
          const records = existingRes.data?.records || [];
          const nextStatuses = { ...initial };
          const nextIds = {};
          const nextRemarks = { ...initialRemarks };
          records.forEach((record) => {
            nextStatuses[record.studentId] = toDisplayStatus(record.status);
            nextIds[record.studentId] = record._id;
            nextRemarks[record.studentId] = record.remarks || "";
          });
          if (!active) return;
          setStatuses(nextStatuses);
          setExistingIds(nextIds);
          setRemarks(nextRemarks);
          setIsEdit(true);
        } catch {
          if (!active) return;
          setStatuses(initial);
          setExistingIds({});
          setRemarks(initialRemarks);
          setIsEdit(false);
        }
      } catch {
        if (active) toast.error("Failed to load students");
      } finally {
        if (active) setLoadingStudents(false);
      }
    };
    load();
    return () => {
      active = false;
    };
  }, [classId, sectionId, date]);

  const filteredStudents = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return students;
    return students.filter((student) => {
      const haystack = [
        personName(student),
        student.rollNo,
        student.admissionNumber,
        student.studentId,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(term);
    });
  }, [students, search]);

  const counts = useMemo(
    () =>
      STATUSES.reduce((acc, status) => {
        acc[status] = Object.values(statuses).filter((value) => value === status).length;
        return acc;
      }, { Present: 0, Absent: 0, Leave: 0 }),
    [statuses],
  );

  const markAll = (status) => {
    const next = {};
    students.forEach((student) => {
      next[student._id] = status;
    });
    setStatuses(next);
  };

  const handleSave = async () => {
    if (!classId || !sectionId || !date) {
      toast.error("Select class, section, and date first");
      return;
    }
    if (!students.length) {
      toast.error("No students loaded for this section");
      return;
    }
    try {
      setSaving(true);
      const records = students.map((student) => ({
        studentId: student._id,
        status: toBackendStatus(statuses[student._id] || "Present"),
        ...(isEdit && existingIds[student._id]
          ? { attendanceId: existingIds[student._id] }
          : {}),
        ...(remarks[student._id] ? { remarks: remarks[student._id] } : {}),
      }));
      const payload = { classId, sectionId, date, records };

      if (isEdit) {
        await axios.put(`${API}/class-attendance/update`, payload, { withCredentials: true });
      } else {
        await axios.post(`${API}/class-attendance/save`, payload, { withCredentials: true });
      }

      saveStored(`student.${date}.${classId}.${sectionId}`, {
        classId,
        sectionId,
        date,
        classLabel,
        sectionLabel,
        records: statuses,
        remarks,
        locked: false,
      });
      setIsEdit(true);
      toast.success(isEdit ? "Student attendance updated" : "Student attendance saved");
    } catch (error) {
      toast.error(error?.response?.data?.message || "Failed to save attendance");
    } finally {
      setSaving(false);
    }
  };

  const applyLeaveSync = (next) => {
    setLeaveSync(next);
    setStatuses((current) => {
      const updated = { ...current };
      const suffix = `|${date}`;
      Object.entries(leaveSync).forEach(([key, entry]) => {
        if (key.endsWith(suffix) && !next[key]) {
          updated[key.slice(0, -suffix.length)] = entry.previous || "Present";
        }
      });
      Object.entries(next).forEach(([key, entry]) => {
        if (key.endsWith(suffix)) {
          updated[key.slice(0, -suffix.length)] = entry.status;
        }
      });
      return updated;
    });
  };

  useEffect(() => {
    if (leaveStore?.initialized || !students.length) return;
    const student = students[0];
    setLeaveStore({
      initialized: true,
      rows: [
        {
          id: `leave-seed-${Date.now()}`,
          studentId: String(student._id),
          studentName: personName(student).toUpperCase(),
          admission: admissionOf(student),
          classLabel: classMetaOf(student, classes).label,
          fromDate: date,
          toDate: date,
          reason: "Medical",
          status: "pending",
        },
      ],
    });
  }, [leaveStore, students, classes, date, setLeaveStore]);

  useEffect(() => {
    if (!students.length) return;
    const suffix = `|${date}`;
    setStatuses((current) => {
      const updated = { ...current };
      let changed = false;
      Object.entries(leaveSync).forEach(([key, entry]) => {
        if (!key.endsWith(suffix)) return;
        const id = key.slice(0, -suffix.length);
        if (updated[id] !== entry.status) {
          updated[id] = entry.status;
          changed = true;
        }
      });
      return changed ? updated : current;
    });
  }, [students, date, leaveSync]);

  const pendingLeaveCount = (leaveStore?.rows || []).filter(
    (row) => row.status === "pending",
  ).length;

  const tabs = [
    { id: "mark", label: "Mark Attendance", icon: ClipboardCheck },
    { id: "register", label: "Attendance Register", icon: ClipboardList },
    { id: "leaves", label: `Student Leaves (${pendingLeaveCount})`, icon: CalendarCheck },
    { id: "corrections", label: "Corrections", icon: BookOpen },
    { id: "reports", label: "Student Reports", icon: FileBarChart },
  ];

  const markingPanel = (corrections = false) => (
    <div className="space-y-4">
      <AttendanceCard
        title={corrections ? "Manual Corrections" : "Daily Roll Call"}
        subtitle={
          corrections
            ? "Pick a date with saved attendance, correct a status, then save again."
            : "Fast 1-tap classroom marking. Statuses: Present, Absent, Leave."
        }
        actions={
          <>
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setPeriodMode(false)}
                className={`rounded-md px-2.5 py-1 text-[11px] font-semibold ${
                  !periodMode ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"
                }`}
              >
                Daily Roll Call
              </button>
              <button
                type="button"
                onClick={() => setPeriodMode(true)}
                className={`rounded-md px-2.5 py-1 text-[11px] font-semibold ${
                  periodMode ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"
                }`}
              >
                Period / Subject
              </button>
            </div>
            <button
              type="button"
              onClick={() => markAll("Present")}
              className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-bold text-emerald-700 hover:bg-emerald-100"
            >
              All Present
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="rounded-lg bg-[#4834b8] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#3c2a9e] disabled:opacity-50"
            >
              {saving ? "Saving…" : isEdit ? "Update Attendance" : "Save Attendance"}
            </button>
          </>
        }
      >
        <div className="mb-4 flex flex-wrap items-end gap-3">
          <label className="relative min-w-[200px] flex-1">
            <Search size={14} className="absolute left-2.5 top-2.5 text-slate-400" />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search student, roll, adm no..."
              className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-3 text-xs outline-none focus:border-[#4834b8]"
            />
          </label>
        </div>

        <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <AttendanceStat label="Scoped Students" value={filteredStudents.length} tone="indigo" />
          <AttendanceStat label="Present" value={counts.Present} tone="emerald" />
          <AttendanceStat label="Absent" value={counts.Absent} tone="red" />
          <AttendanceStat label="Leave" value={counts.Leave} tone="amber" />
        </div>

        {periodMode && (
          <p className="mb-3 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-[11px] font-semibold text-[#4834b8]">
            Period / Subject mode — mark the same roll call for the selected subject period.
          </p>
        )}

        {loadingMeta || loadingStudents ? (
          <p className="py-8 text-center text-xs text-slate-500">Loading students…</p>
        ) : filteredStudents.length === 0 ? (
          <AttendanceEmpty
            title="No students found"
            description="Choose a class and section with enrolled students, or adjust the search."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-[10px] uppercase tracking-wide text-slate-500">
                  <th className="px-2 py-2 font-bold">Roll / Adm</th>
                  <th className="px-2 py-2 font-bold">Student Name</th>
                  <th className="px-2 py-2 font-bold">Class</th>
                  <th className="px-2 py-2 font-bold">Status</th>
                  <th className="px-2 py-2 font-bold">Remarks</th>
                </tr>
              </thead>
              <tbody>
                {filteredStudents.map((student) => (
                  <tr key={student._id} className="border-b border-slate-100 last:border-0">
                    <td className="px-2 py-2 align-middle text-slate-500">
                      #{student.rollNo || "—"}<br />Adm {student.admissionNumber || student.studentId || "—"}
                    </td>
                    <td className="px-2 py-2 align-middle">
                      <p className="font-semibold text-slate-900">{personName(student)}</p>
                      <p className="text-[10px] text-slate-400">{student.fatherName || ""}</p>
                    </td>
                    <td className="px-2 py-2 align-middle text-slate-600">
                      {classId && sectionId
                        ? `${classLabel}-${sectionLabel}`
                        : `${studentClassName(student)}-${studentSectionName(student)}`}
                    </td>
                    <td className="px-2 py-2 align-middle">
                      <StatusButtons
                        value={statuses[student._id]}
                        options={STATUSES}
                        onChange={(status) =>
                          setStatuses((current) => ({ ...current, [student._id]: status }))
                        }
                      />
                    </td>
                    <td className="px-2 py-2 align-middle">
                      <input
                        value={remarks[student._id] || ""}
                        onChange={(event) =>
                          setRemarks((current) => ({
                            ...current,
                            [student._id]: event.target.value,
                          }))
                        }
                        placeholder="Optional remark..."
                        className="w-full max-w-[220px] rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] outline-none focus:border-[#4834b8]"
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </AttendanceCard>
    </div>
  );

  return (
    <div className="p-4 sm:p-6 lg:p-8">
      <AttendancePageHeader
        eyebrow="Isolated Module · Statuses: Present, Absent, Leave"
        title="Student Attendance"
        description="Fast 1-tap classroom marking, monthly student register, student leave approvals, corrections, and dedicated student reports."
      >
        <button
          type="button"
          onClick={() => navigate("/school/attendance/dashboard")}
          className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
        >
          Combined Dashboard
        </button>
      </AttendancePageHeader>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <FilterDate
          label=""
          ariaLabel="Student attendance date"
          value={date}
          onChange={setDate}
        />
        <FilterSelect
          label=""
          ariaLabel="Select class"
          value={classId}
          onChange={(next) => {
            setClassId(next);
            const nextClass = classes.find((item) => item._id === next);
            setSectionId(sectionOf(nextClass?.details?.[0]).id || "");
          }}
        >
          <option value="">All Classes</option>
          {classes.map((item) => (
            <option key={item._id} value={item._id}>
              {item.name || item.className}
            </option>
          ))}
        </FilterSelect>
        <FilterSelect
          label=""
          ariaLabel="Select section"
          value={sectionId}
          onChange={setSectionId}
        >
          <option value="">All Sections</option>
          {sections.map((item) => {
            const section = sectionOf(item);
            return (
              <option key={section.id} value={section.id}>
                {section.name}
              </option>
            );
          })}
        </FilterSelect>
      </div>

      <AttendanceTabs
        tabs={tabs}
        value={tab}
        onChange={(next) => {
          setTab(next);
          if (next === "leaves") {
            // Leave approvals update attendance; nothing else to reset.
          }
        }}
      />

      {tab === "mark" && markingPanel(false)}
      {tab === "corrections" && markingPanel(true)}
      {tab === "register" && (
        <StudentAttendanceRegister
          classes={classes}
          classId={classId}
          sectionId={sectionId}
          date={date}
        />
      )}
      {tab === "leaves" && (
        <StudentLeaveRequests
          students={students}
          classes={classes}
          date={date}
          leaveStore={leaveStore}
          setLeaveStore={setLeaveStore}
          leaveSync={leaveSync}
          applyLeaveSync={applyLeaveSync}
          statuses={statuses}
        />
      )}
      {tab === "reports" && (
        <StudentAttendanceReports
          classes={classes}
          classId={classId}
          sectionId={sectionId}
          date={date}
        />
      )}
    </div>
  );
}
