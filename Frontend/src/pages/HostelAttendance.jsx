import { useEffect, useMemo, useState } from "react";
import axios from "axios";
import { toast } from "react-toastify";
import { useNavigate, useSearchParams } from "react-router-dom";
import { ClipboardList, DoorOpen, FileBarChart, Lock, MoonStar, Sunrise } from "lucide-react";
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
  formatDateLabel,
  loadStored,
  personName,
  saveStored,
} from "../components/AttendanceShared";

const API = import.meta.env.VITE_API_URL;
const STORAGE_PREFIX = "eduaitor.attendance.";
const STATUSES = ["Present", "Absent", "On Leave"];

const residentName = (resident) => personName(resident?.studentId || resident?.student);
const roomLabel = (resident) => {
  const room = resident?.roomId;
  if (!room) return "—";
  return `${room.roomNumber || room.name || "Room"}${resident.bedNumber ? ` · ${resident.bedNumber}` : ""}`;
};

const listSavedSessions = () => {
  try {
    return Object.keys(window.localStorage)
      .filter((key) => key.startsWith(`${STORAGE_PREFIX}hostel.`))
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

export default function HostelAttendance() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const requestedTab = String(searchParams.get("tab") || "").trim();
  const [tab, setTab] = useState(
    ["morning", "night", "register", "reports"].includes(requestedTab)
      ? requestedTab
      : "morning",
  );
  const [residents, setResidents] = useState([]);
  const [hostels, setHostels] = useState([]);
  const [rooms, setRooms] = useState([]);
  const [loading, setLoading] = useState(true);

  const [session, setSession] = useState("Morning");
  const [date, setDate] = useState(ATTENDANCE_TODAY);
  const [hostelId, setHostelId] = useState("");
  const [level, setLevel] = useState("");
  const [roomId, setRoomId] = useState("");
  const [statuses, setStatuses] = useState({});
  const [remarks, setRemarks] = useState({});
  const [locked, setLocked] = useState(false);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const [hostelRes, roomRes, residentRes] = await Promise.all([
          axios.get(`${API}/hostel`, { withCredentials: true }),
          axios.get(`${API}/hostel/rooms`, { withCredentials: true }),
          axios.get(`${API}/hostel/residents`, { withCredentials: true }),
        ]);
        if (!active) return;
        setHostels(hostelRes.data?.data || []);
        setRooms(roomRes.data?.data || []);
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

  useEffect(() => {
    if (!residents.length) return;
    const saved = loadStored(`hostel.${session}.${date}`, null);
    const nextStatuses = {};
    const nextRemarks = {};
    residents.forEach((resident) => {
      const id = resident._id;
      nextStatuses[id] = saved?.statuses?.[id] || "Present";
      nextRemarks[id] = saved?.remarks?.[id] || "";
    });
    setStatuses(nextStatuses);
    setRemarks(nextRemarks);
    setLocked(Boolean(saved?.locked));
  }, [session, date, residents]);

  const levels = useMemo(() => {
    const values = rooms
      .map((room) => room.floor || room.level || room.levelName)
      .filter(Boolean);
    return [...new Set(values)];
  }, [rooms]);

  const filteredResidents = useMemo(
    () =>
      residents.filter((resident) => {
        const residentHostelId = String(resident.hostelId?._id || resident.hostelId || "");
        const residentRoom = resident.roomId || {};
        if (hostelId && residentHostelId !== hostelId) return false;
        if (level && String(residentRoom.floor || residentRoom.level || residentRoom.levelName || "") !== level) return false;
        if (roomId && String(residentRoom._id || residentRoom.id || "") !== roomId) return false;
        return true;
      }),
    [residents, hostelId, level, roomId],
  );

  const counts = useMemo(() => {
    const all = Object.values(statuses);
    return {
      total: residents.length,
      Present: all.filter((status) => status === "Present").length,
      Absent: all.filter((status) => status === "Absent").length,
      "On Leave": all.filter((status) => status === "On Leave").length,
    };
  }, [statuses, residents.length]);

  const currentKey = `hostel.${session}.${date}`;

  const commit = (isLock = false) => {
    saveStored(currentKey, {
      session,
      date,
      statuses,
      remarks,
      locked: isLock,
    });
    setLocked(isLock);
    toast.success(
      isLock
        ? `${session} hostel attendance saved and locked`
        : `${session} hostel attendance saved`,
    );
  };

  const markAll = () => {
    if (locked) return;
    const next = {};
    filteredResidents.forEach((resident) => {
      next[resident._id] = "Present";
    });
    setStatuses((current) => ({ ...current, ...next }));
  };

  const savedSessions = useMemo(() => listSavedSessions(), [statuses, date, session]);

  const tabs = [
    { id: "morning", label: "Morning Attendance", icon: Sunrise },
    { id: "night", label: "Night Attendance", icon: MoonStar },
    { id: "register", label: "Hostel Register", icon: ClipboardList },
    { id: "reports", label: "Hostel Reports", icon: FileBarChart },
  ];

  const markingTab = (tabId, nextSession) => {
    if (tab !== tabId) return null;

    return (
      <AttendanceCard
        title={`${nextSession} Attendance — ${date}`}
        subtitle="Mark daily hostel attendance room-by-room. Hostel Outing & Gate Pass is managed separately."
        actions={
          <>
            <button
              type="button"
              disabled={locked}
              onClick={markAll}
              className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-bold text-emerald-700 hover:bg-emerald-100 disabled:opacity-50"
            >
              Mark All Present
            </button>
            <button
              type="button"
              disabled={locked}
              onClick={() => commit(false)}
              className="rounded-lg bg-[#4834b8] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#3c2a9e] disabled:opacity-50"
            >
              Save {nextSession}
            </button>
            <button
              type="button"
              disabled={locked}
              onClick={() => commit(true)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <Lock size={12} /> {locked ? "Locked" : "Save & Lock"}
            </button>
          </>
        }
      >
        <div className="mb-4 flex flex-wrap items-end gap-3">
          <FilterSelect label="All Hostels" value={hostelId} onChange={setHostelId}>
            <option value="">All Hostels ({hostels.length})</option>
            {hostels.map((hostel) => (
              <option key={hostel._id} value={hostel._id}>
                {hostel.name}
              </option>
            ))}
          </FilterSelect>
          <FilterSelect label="Level" value={level} onChange={setLevel}>
            <option value="">All Levels</option>
            {levels.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </FilterSelect>
          <FilterSelect label="Room" value={roomId} onChange={setRoomId}>
            <option value="">All Rooms</option>
            {rooms
              .filter((room) => !hostelId || String(room.hostelId?._id || room.hostelId || "") === hostelId)
              .map((room) => (
                <option key={room._id} value={room._id}>
                  Room {room.roomNumber || room.name}
                </option>
              ))}
          </FilterSelect>
          <FilterDate value={date} onChange={setDate} />
        </div>

        <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <AttendanceStat label="Total Residents" value={filteredResidents.length} tone="indigo" />
          <AttendanceStat label="Present" value={counts.Present} tone="emerald" />
          <AttendanceStat label="Absent" value={counts.Absent} tone="red" />
          <AttendanceStat label="On Leave" value={counts["On Leave"]} tone="amber" />
        </div>

        {loading ? (
          <p className="py-8 text-center text-xs text-slate-500">Loading residents…</p>
        ) : filteredResidents.length === 0 ? (
          <AttendanceEmpty
            title="No residents found"
            description="No active residents match the selected hostel, level, or room."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-[10px] uppercase tracking-wide text-slate-500">
                  <th className="px-2 py-2 font-bold">Room &amp; Bed</th>
                  <th className="px-2 py-2 font-bold">Resident</th>
                  <th className="px-2 py-2 font-bold">Status</th>
                  <th className="px-2 py-2 font-bold">Remarks</th>
                </tr>
              </thead>
              <tbody>
                {filteredResidents.map((resident) => (
                  <tr key={resident._id} className="border-b border-slate-100 last:border-0">
                    <td className="px-2 py-2 align-middle">
                      <p className="font-semibold text-slate-900">{roomLabel(resident)}</p>
                      <p className="text-[10px] text-slate-500">
                        {resident.hostelId?.name || "—"} · {resident.roomId?.floor || resident.roomId?.level || "—"}
                      </p>
                    </td>
                    <td className="px-2 py-2 align-middle">
                      <p className="font-semibold text-slate-900">{residentName(resident)}</p>
                      <p className="text-[10px] text-slate-500">
                        Adm #{resident.studentId?.studentId || resident.studentId?._id || "—"} ·{" "}
                        {resident.studentId?.classId?.name || "—"}-
                        {resident.studentId?.sectionId?.name || "—"}
                      </p>
                    </td>
                    <td className="px-2 py-2 align-middle">
                      <StatusButtons
                        value={statuses[resident._id]}
                        options={STATUSES}
                        disabled={locked}
                        onChange={(status) =>
                          setStatuses((current) => ({ ...current, [resident._id]: status }))
                        }
                      />
                    </td>
                    <td className="px-2 py-2 align-middle">
                      <input
                        value={remarks[resident._id] || ""}
                        disabled={locked}
                        onChange={(event) =>
                          setRemarks((current) => ({ ...current, [resident._id]: event.target.value }))
                        }
                        placeholder="Optional remark..."
                        className="w-full max-w-[220px] rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] outline-none focus:border-[#4834b8] disabled:bg-slate-50"
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </AttendanceCard>
    );
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8">
      <AttendancePageHeader
        eyebrow="Isolated Module · Morning & Night Attendance (Present / Absent / On Leave)"
        title="Hostel Attendance"
        description="Mark daily Morning and Night hostel attendance room-by-room. Hostel Outing & Gate Pass is managed in its own separate screen."
      >
        <button
          type="button"
          onClick={() => navigate("/school/hostel-outing")}
          className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-[#4834b8] hover:bg-indigo-100"
        >
          <DoorOpen size={13} /> Open Hostel Outing (Separate)
        </button>
        <button
          type="button"
          onClick={() => navigate("/school/attendance/dashboard")}
          className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
        >
          Combined Dashboard
        </button>
      </AttendancePageHeader>

      <AttendanceTabs
        tabs={tabs}
        value={tab}
        onChange={(next) => {
          setTab(next);
          if (next === "morning") setSession("Morning");
          if (next === "night") setSession("Night");
        }}
      />

      {markingTab("morning", "Morning")}
      {markingTab("night", "Night")}

      {tab === "register" && (
        <AttendanceCard title="Hostel Register" subtitle="Saved morning and night attendance sessions.">
          {savedSessions.length === 0 ? (
            <AttendanceEmpty title="No hostel attendance saved yet" description="Mark a morning or night session to build the register." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-[10px] uppercase tracking-wide text-slate-500">
                    <th className="px-3 py-2 font-bold">Date</th>
                    <th className="px-3 py-2 font-bold">Session</th>
                    <th className="px-3 py-2 font-bold">Marked</th>
                    <th className="px-3 py-2 font-bold">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {[...savedSessions].reverse().map((entry, index) => (
                    <tr key={`${entry.date}-${entry.session}-${index}`} className="border-b border-slate-100 last:border-0">
                      <td className="px-3 py-2 text-slate-600">{formatDateLabel(entry.date)}</td>
                      <td className="px-3 py-2 font-semibold text-slate-900">{entry.session}</td>
                      <td className="px-3 py-2 text-slate-600">{Object.keys(entry.statuses || {}).length}</td>
                      <td className="px-3 py-2">
                        <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${entry.locked ? "bg-slate-100 text-slate-600" : "bg-emerald-50 text-emerald-700"}`}>
                          {entry.locked ? "Locked" : "Saved"}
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

      {tab === "reports" && (
        <AttendanceCard title="Hostel Reports" subtitle={`Snapshot for ${date}`}>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <AttendanceStat label="Residents" value={counts.total} tone="indigo" />
            <AttendanceStat label="Present" value={counts.Present} tone="emerald" />
            <AttendanceStat label="Absent" value={counts.Absent} tone="red" />
            <AttendanceStat label="On Leave" value={counts["On Leave"]} tone="amber" />
          </div>
        </AttendanceCard>
      )}
    </div>
  );
}
