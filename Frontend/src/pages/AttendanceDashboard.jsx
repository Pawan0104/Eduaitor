import { useEffect, useMemo, useState } from "react";
import axios from "axios";
import { useNavigate } from "react-router-dom";
import { toast } from "react-toastify";
import {
  ArrowRight,
  BusFront,
  Building2,
  CalendarCheck,
  DoorOpen,
  GraduationCap,
  Printer,
  UserCheck,
} from "lucide-react";
import {
  ATTENDANCE_TODAY,
  AttendanceCard,
  AttendanceEmpty,
  AttendancePageHeader,
  AttendanceStat,
} from "../components/AttendanceShared";

const API = import.meta.env.VITE_API_URL;
const STORAGE_PREFIX = "eduaitor.attendance.";

const MODULES = [
  {
    key: "student",
    label: "Student Attendance",
    description: "Daily & Period marking · Statuses: Present, Absent, Leave",
    path: "/school/attendance/student",
    icon: GraduationCap,
    tone: "bg-indigo-50 text-[#4834b8]",
  },
  {
    key: "staff",
    label: "Staff Attendance",
    description: "Punch Logs & Corrections · Present, Absent, Leave, Late, Half Day",
    path: "/school/staff-attendance",
    icon: UserCheck,
    tone: "bg-emerald-50 text-emerald-700",
  },
  {
    key: "transport",
    label: "Transport Attendance",
    description: "Morning Pickup Attendance & Evening Drop Attendance",
    path: "/school/transport-attendance",
    icon: BusFront,
    tone: "bg-sky-50 text-sky-700",
  },
  {
    key: "hostel",
    label: "Hostel Attendance",
    description: "Morning & Night Attendance · Present, Absent, On Leave",
    path: "/school/hostel-attendance",
    icon: Building2,
    tone: "bg-amber-50 text-amber-700",
  },
];

const MONTHS = ["Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec", "Jan", "Feb", "Mar"];

const readStoredEntries = (prefix) => {
  try {
    return Object.keys(window.localStorage)
      .filter((key) => key.startsWith(`${STORAGE_PREFIX}${prefix}`))
      .map((key) => {
        try {
          return JSON.parse(window.localStorage.getItem(key));
        } catch {
          return null;
        }
      })
      .filter(Boolean);
  } catch {
    return [];
  }
};

export default function AttendanceDashboard() {
  const navigate = useNavigate();
  const [date, setDate] = useState(ATTENDANCE_TODAY);
  const [loading, setLoading] = useState(true);
  const [counts, setCounts] = useState({
    classes: 0,
    students: 0,
    staff: 0,
    hostel: 0,
    riders: 0,
  });

  useEffect(() => {
    let active = true;
    const load = async () => {
      const requests = [
        axios.get(`${API}/class-attendance/meta`, { withCredentials: true }),
        axios.get(`${API}/students`, { params: { page: 1, limit: 1, status: "Active" }, withCredentials: true }),
        axios.get(`${API}/staff-attendance/meta`, { withCredentials: true }),
        axios.get(`${API}/hostel/residents`, { withCredentials: true }),
        axios.get(`${API}/transport/summary`, { withCredentials: true }),
      ];

      const [classesRes, studentsRes, staffRes, hostelRes, transportRes] =
        await Promise.allSettled(requests);

      if (!active) return;
      setCounts({
        classes: classesRes.value?.data?.classes?.length ?? 0,
        students:
          studentsRes.value?.data?.pagination?.total ??
          studentsRes.value?.data?.data?.length ??
          0,
        staff: staffRes.value?.data?.data?.staffList?.length ?? 0,
        hostel: hostelRes.value?.data?.data?.length ?? 0,
        riders: transportRes.value?.data?.students ?? 0,
      });
      setLoading(false);
    };
    load();
    return () => {
      active = false;
    };
  }, []);

  const snapshots = useMemo(() => {
    const studentMarks = readStoredEntries(`student.${date}.`).flatMap((entry) =>
      Object.values(entry.records || {}),
    );
    const studentPresent = studentMarks.filter((status) => status === "Present").length;
    const studentAbsent = studentMarks.filter((status) => status === "Absent").length;
    const studentLeave = studentMarks.filter((status) => status === "Leave" || status === "Late").length;
    const markedClasses = new Set(
      readStoredEntries(`student.${date}.`).map(
        (entry) => `${entry.classId}:${entry.sectionId}`,
      ),
    ).size;

    const hostelMarks = ["Morning", "Night"].flatMap((session) =>
      Object.values(readStoredEntries(`hostel.${session}.${date}`)).flatMap((entry) =>
        Object.values(entry.statuses || {}),
      ),
    );
    const hostelPresent = hostelMarks.filter((status) => status === "Present").length;
    const hostelAbsent = hostelMarks.filter((status) => status === "Absent").length;
    const hostelLeave = hostelMarks.filter((status) => status === "On Leave").length;

    const trips = readStoredEntries("transport.trips").flat();
    const dayTrips = Array.isArray(trips)
      ? trips.filter((trip) => trip?.date === date)
      : [];
    const morningTrips = dayTrips.filter((trip) => trip?.type === "Morning Pickup").length;
    const eveningTrips = dayTrips.filter((trip) => trip?.type === "Evening Drop").length;
    const pickupStatuses = dayTrips
      .filter((trip) => trip?.type === "Morning Pickup")
      .flatMap((trip) => Object.values(trip.statuses || {}));
    const dropStatuses = dayTrips
      .filter((trip) => trip?.type === "Evening Drop")
      .flatMap((trip) => Object.values(trip.statuses || {}));

    const outingPasses = readStoredEntries("hostel.outing.passes").flat();
    const outside = Array.isArray(outingPasses)
      ? outingPasses.filter((pass) => pass?.status === "Outside" || pass?.status === "Overdue").length
      : 0;

    return {
      studentPresent,
      studentAbsent,
      studentLeave,
      markedClasses,
      hostelPresent,
      hostelAbsent,
      hostelLeave,
      morningTrips,
      eveningTrips,
      pickup: pickupStatuses.filter((status) => status === "Present").length,
      drop: dropStatuses.filter((status) => status === "Present").length,
      pendingDrop: dropStatuses.filter((status) => status === "Pending").length,
      outside,
    };
  }, [date]);

  const open = (path) => navigate(path);

  return (
    <div className="p-4 sm:p-6 lg:p-8">
      <AttendancePageHeader
        eyebrow={`Admin & Principal Executive Overview · Session ${new Date().getFullYear()}-${String(new Date().getFullYear() + 1).slice(-2)}`}
        title="Combined Attendance Dashboard"
        description="Summary across all 4 isolated attendance modules. Open any module below for dedicated marking, registers, and reports."
      >
        <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => setDate(ATTENDANCE_TODAY)}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold ${
              date === ATTENDANCE_TODAY
                ? "bg-white text-slate-900 shadow-sm"
                : "text-slate-500 hover:text-slate-900"
            }`}
          >
            Today
          </button>
          <button
            type="button"
            onClick={() => setDate(new Date(Date.now() - 86400000).toISOString().split("T")[0])}
            className="rounded-md px-3 py-1.5 text-xs font-semibold text-slate-500 hover:text-slate-900"
          >
            Yesterday
          </button>
        </div>
        <input
          type="date"
          value={date}
          onChange={(event) => setDate(event.target.value)}
          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-700"
        />
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <Printer size={14} /> Print Brief
        </button>
      </AttendancePageHeader>

      <AttendanceCard
        title={`Attention Required (${date})`}
        subtitle="Module status is read live from the saved attendance records."
        actions={
          snapshots.markedClasses < counts.classes ? (
            <span className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-700">
              {Math.max(counts.classes - snapshots.markedClasses, 0)} class(es) unmarked
            </span>
          ) : (
            <span className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700">
              All classes marked
            </span>
          )
        }
      >
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          {MODULES.map((module) => {
            const Icon = module.icon;
            return (
              <div
                key={module.key}
                className="rounded-lg border border-slate-200 bg-slate-50/50 p-3.5 transition hover:border-[#4834b8] hover:bg-indigo-50/30"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className={`rounded-lg p-2 ${module.tone}`}>
                    <Icon size={16} />
                  </div>
                  <button
                    type="button"
                    onClick={() => open(module.path)}
                    className="text-[11px] font-bold text-[#4834b8] hover:underline"
                  >
                    Open →
                  </button>
                </div>
                <h3 className="mt-3 text-sm font-bold text-slate-900">{module.label}</h3>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-500">{module.description}</p>
                <p className="mt-3 text-xs font-semibold text-slate-700">
                  {loading ? "Loading…" : `${module.key === "staff" ? counts.staff : module.key === "hostel" ? counts.hostel : module.key === "transport" ? counts.riders : counts.students} active`}
                </p>
              </div>
            );
          })}
        </div>
      </AttendanceCard>

      <div className="mt-4 grid gap-4 xl:grid-cols-4">
        <AttendanceCard
          className="xl:col-span-2"
          title="Student Attendance"
          subtitle="Daily & Period marking"
          actions={
            <button
              type="button"
              onClick={() => open("/school/attendance/student")}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#4834b8] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#3c2a9e]"
            >
              Open Student Attendance <ArrowRight size={13} />
            </button>
          }
        >
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <AttendanceStat label="Marked" value={`${snapshots.markedClasses}/${counts.classes}`} hint="classes" tone="indigo" />
            <AttendanceStat label="Present" value={snapshots.studentPresent} tone="emerald" />
            <AttendanceStat label="Absent" value={snapshots.studentAbsent} tone="red" />
            <AttendanceStat label="Leave" value={snapshots.studentLeave} tone="amber" />
          </div>
          <p className="mt-3 text-[11px] text-slate-500">
            Below 75% threshold: 0 · Pending Student Leaves: 0
          </p>
        </AttendanceCard>

        <AttendanceCard
          title="Staff Attendance"
          subtitle="Present, Absent, Leave, Late, Half Day"
          actions={
            <button
              type="button"
              onClick={() => open("/school/staff-attendance")}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#4834b8] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#3c2a9e]"
            >
              Open Staff Attendance <ArrowRight size={13} />
            </button>
          }
        >
          <div className="grid grid-cols-2 gap-2">
            <AttendanceStat label="Active Staff" value={counts.staff} tone="indigo" />
            <AttendanceStat label="Check-out Pending" value={0} tone="amber" />
          </div>
        </AttendanceCard>

        <AttendanceCard
          title="Transport Attendance"
          subtitle="Morning Pickup & Evening Drop"
          actions={
            <button
              type="button"
              onClick={() => open("/school/transport-attendance")}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#4834b8] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#3c2a9e]"
            >
              Open Transport Attendance <ArrowRight size={13} />
            </button>
          }
        >
          <div className="grid grid-cols-2 gap-2">
            <AttendanceStat label="Bus Riders" value={counts.riders} tone="indigo" />
            <AttendanceStat label="Pickup / Drop" value={`${snapshots.pickup} / ${snapshots.drop}`} tone="emerald" />
          </div>
          <p className="mt-3 text-[11px] text-slate-500">
            Morning Trips: {snapshots.morningTrips} · Evening Trips: {snapshots.eveningTrips} · Pending Drop: {snapshots.pendingDrop}
          </p>
        </AttendanceCard>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <AttendanceCard
          title="Hostel Attendance"
          subtitle="Morning & Night · Present / Absent / On Leave"
          actions={
            <button
              type="button"
              onClick={() => open("/school/hostel-attendance")}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#4834b8] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#3c2a9e]"
            >
              Open Hostel Attendance <ArrowRight size={13} />
            </button>
          }
        >
          <div className="grid grid-cols-3 gap-2">
            <AttendanceStat label="Residents" value={counts.hostel} tone="indigo" />
            <AttendanceStat label="Present" value={snapshots.hostelPresent} tone="emerald" />
            <AttendanceStat label="On Leave" value={snapshots.hostelLeave} tone="amber" />
          </div>
        </AttendanceCard>

        <AttendanceCard
          title="Hostel Outing"
          subtitle="Standalone hostel feature · Separated from morning / night attendance"
          actions={
            <button
              type="button"
              onClick={() => open("/school/hostel-outing")}
              className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-[#4834b8] hover:bg-indigo-100"
            >
              <DoorOpen size={13} /> Open Hostel Outing
            </button>
          }
        >
          <div className="grid grid-cols-3 gap-2">
            <AttendanceStat label="Outside" value={snapshots.outside} tone="amber" />
            <AttendanceStat label="Overdue" value={0} tone="red" />
            <AttendanceStat label="Pending Passes" value={0} tone="indigo" />
          </div>
        </AttendanceCard>
      </div>

      <AttendanceCard
        className="mt-4"
        title="Class × Month Visual Heatmaps"
        subtitle={`Session ${new Date().getFullYear()}-${String(new Date().getFullYear() + 1).slice(-2)} · ${counts.classes} Classes · ${counts.students} Active Students · 12 Months`}
      >
        <AttendanceEmpty
          title="No attendance marked in this session yet"
          description="Tiles update live as teachers save roll calls. Use Open Student Attendance to mark a class."
          action={
            <button
              type="button"
              onClick={() => open("/school/attendance/student")}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-[#4834b8] hover:bg-slate-50"
            >
              Mark Student Attendance
            </button>
          }
        />
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[760px] border-separate border-spacing-0.5 text-center text-[10px] text-slate-500">
            <thead>
              <tr>
                <th className="px-2 py-1 text-left font-bold text-slate-700">Class</th>
                {MONTHS.map((month) => (
                  <th key={month} className="px-1 py-1 font-semibold">{month}</th>
                ))}
                <th className="px-1 py-1 font-bold text-slate-700">AVG</th>
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: Math.max(counts.classes, 1) }).map((_, index) => (
                <tr key={index}>
                  <td className="rounded bg-slate-50 px-2 py-1 text-left font-semibold text-slate-600">
                    Class {index + 1}
                  </td>
                  {MONTHS.map((month) => (
                    <td key={month} className="rounded bg-slate-50 px-1 py-1 text-slate-400">—</td>
                  ))}
                  <td className="rounded bg-slate-50 px-1 py-1 font-semibold text-slate-400">—</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </AttendanceCard>

      <p className="mt-4 text-center text-[10px] text-slate-400">
        Module separation active: Student, Staff, Transport, and Hostel screens &amp; reports remain isolated.
        Snapshot Date: {date}
      </p>
    </div>
  );
}
