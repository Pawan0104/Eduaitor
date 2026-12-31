import { useState, useEffect } from "react";
import axios from "axios";
import { toast } from "react-toastify";
import Syllabus from "../pages/Syllabus";

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || "http://localhost:5000/api",
  withCredentials: true,
});

const TABS = [
  { key: "overview", label: "Overview" },
  { key: "documents", label: "Documents" },
  { key: "events", label: "Events" },
  { key: "members", label: "Members" },
  { key: "messages", label: "Messages" },
  { key: "subjects", label: "Subjects" },
  { key: "syllabus", label: "Syllabus" },
];

const academicRange = (group) => {
  const start = group?.createdAt ? new Date(group.createdAt) : new Date();
  const y = start.getFullYear();
  const startYear = start.getMonth() >= 3 ? y : y - 1;
  return `01 Apr ${startYear} To 31 Mar ${startYear + 1}`;
};

const typeLabel = (t) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : "");

export default function GroupDetailPanel({
  group,
  currentUser,
  userLookup,
  activeTab,
  setActiveTab,
  syllabusSubjectId,
  setSyllabusSubjectId,
  onBack,
  onGroupUpdated,
  renderMessages,
}) {
  const isAdmin = currentUser?.role === "school_admin";
  const isTeacher = currentUser?.role === "teacher_admin";
  const canManage = isAdmin || isTeacher;
  const canPost = (() => {
    const roleType = isAdmin
      ? "admin"
      : isTeacher
        ? "teacher"
        : currentUser?.role === "staff_admin"
          ? "staff"
          : "student";
    return (group.permissions?.canPost || ["teacher", "admin"]).includes(
      roleType,
    );
  })();

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Header */}
      <div className="shrink-0 px-3 sm:px-4 py-3 border-b border-gray-100 bg-[rgb(var(--bg))]">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-bold truncate">{group.name}</p>
            <p className="text-[11px] text-gray-500 truncate">
              {group.description || "No description"} · {typeLabel(group.type)} ·{" "}
              {group.status || "Active"} · {academicRange(group)}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={onBack}
              className="text-xs px-2.5 py-1.5 rounded-lg border border-gray-200 hover:bg-gray-50"
            >
              Back
            </button>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="shrink-0 flex gap-1 px-3 sm:px-4 py-2 overflow-x-auto border-b border-gray-100 bg-[rgb(var(--surface))]">
        {TABS.map((t) => (
          <button
            key={t.key}
            onClick={() => setActiveTab(t.key)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition ${
              activeTab === t.key
                ? "bg-[rgb(var(--primary))] text-[rgb(var(--text))]"
                : "text-gray-600 hover:bg-gray-100"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Content */}
      <div className="flex-1 min-h-0 overflow-y-auto">
        {activeTab === "messages" && renderMessages()}
        {activeTab === "overview" && (
          <OverviewTab
            group={group}
            academicRange={academicRange}
            studentId={currentUser?.id}
            isParent={
              currentUser?.role === "parent_admin" ||
              (currentUser?.role === "student_admin" &&
                currentUser?.loginAs === "parent")
            }
          />
        )}
        {activeTab === "documents" && (
          <DocumentsTab group={group} canPost={canPost} />
        )}
        {activeTab === "events" && <EventsTab group={group} />}
        {activeTab === "members" && (
          <MembersTab group={group} userLookup={userLookup} />
        )}
        {activeTab === "subjects" && (
          <SubjectsTab
            group={group}
            onOpenSyllabus={(sid) => {
              setSyllabusSubjectId(sid);
              setActiveTab("syllabus");
            }}
          />
        )}
        {activeTab === "syllabus" && (
          <div className="p-2 sm:p-3">
            <Syllabus
              embedded
              readOnly={!canManage}
              groupId={group._id}
              groupByClass={
                group.classId?._id || group.classId
                  ? { [group.classId?._id || group.classId]: group._id }
                  : {}
              }
              initialClassId={group.classId?._id || group.classId || ""}
              initialClassName={group.classId?.name || ""}
              initialSubjectId={
                syllabusSubjectId ||
                group.subjectId?._id ||
                group.subjectId ||
                ""
              }
              key={`${group._id}-${syllabusSubjectId || group.subjectId?._id || group.subjectId || "none"}`}
            />
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Attendance overview (parent/student) ──────────────────────────────────────
function AttendanceOverview({ studentId }) {
  const now = new Date();
  const startYear = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
  const monthOptions = Array.from({ length: 12 }, (_, i) => {
    const m = ((3 + i) % 12) + 1;
    const y = m >= 4 ? startYear : startYear + 1;
    return { month: m, year: y, label: new Date(y, m - 1, 1).toLocaleString("en-IN", { month: "short" }) };
  });

  const [view, setView] = useState("year"); // "year" | "month"
  const [selectedIdx, setSelectedIdx] = useState(monthOptions.findIndex((o) => o.month === now.getMonth() + 1 && o.year === now.getFullYear()));
  const [yearData, setYearData] = useState(null);
  const [monthData, setMonthData] = useState(null);
  const [loading, setLoading] = useState(true);

  const sel = monthOptions[selectedIdx >= 0 ? selectedIdx : 0];

  // Fetch all 12 months for the year view
  useEffect(() => {
    if (!studentId) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    (async () => {
      const results = [];
      for (let i = 0; i < 12; i++) {
        const o = monthOptions[i];
        try {
          const { data } = await api.get("/class-attendance/parent/report", {
            params: { studentId, month: o.month, year: o.year },
          });
          if (data.success) {
            const s = data.summary || {};
            const td = s.total ?? 0;
            const pd = (s.present ?? 0) + (s.late ?? 0);
            results.push({ ...o, present: s.present ?? 0, absent: s.absent ?? 0, late: s.late ?? 0, total: td, percentage: td ? Math.round((pd / td) * 100) : 0 });
          } else {
            results.push({ ...o, present: 0, absent: 0, late: 0, total: 0, percentage: 0 });
          }
        } catch {
          results.push({ ...o, present: 0, absent: 0, late: 0, total: 0, percentage: 0 });
        }
      }
      if (!cancelled) {
        setYearData(results);
        setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [studentId, startYear]);

  // Fetch selected month detail when entering month view
  useEffect(() => {
    if (view !== "month" || !studentId) return;
    let cancelled = false;
    setLoading(true);
    api
      .get("/class-attendance/parent/report", {
        params: { studentId, month: sel.month, year: sel.year },
      })
      .then(({ data }) => {
        if (cancelled) return;
        if (data.success) setMonthData(data);
        else setMonthData(null);
      })
      .catch(() => {
        if (!cancelled) setMonthData(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [view, studentId, sel.month, sel.year]);

  if (!studentId) return null;

  // ── Year view ──────────────────────────────────────────────────────────────
  if (view === "year") {
    if (loading && !yearData) return <p className="text-sm text-gray-500">Loading attendance…</p>;
    const months = yearData || [];
    const totalPresent = months.reduce((s, m) => s + (m.present ?? 0) + (m.late ?? 0), 0);
    const totalDays = months.reduce((s, m) => s + (m.total ?? 0), 0);
    const overall = totalDays ? Math.round((totalPresent / totalDays) * 100) : 0;
    return (
      <div className="rounded-xl border border-gray-200 p-4 space-y-3">
        <p className="text-xs font-bold uppercase text-gray-500">
          Attendance overview — academic year {startYear}–{startYear + 1}
        </p>
        <p className="text-sm font-semibold">
          Overall: {overall}% ({totalPresent}/{totalDays} days)
        </p>
        <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-2">
          {months.map((m, i) => (
            <button
              key={i}
              onClick={() => {
                setSelectedIdx(i);
                setView("month");
              }}
              className="rounded-lg border border-gray-200 p-2 text-center hover:bg-indigo-50 transition"
            >
              <p className="text-[11px] font-bold text-gray-700">{m.label}</p>
              <p className="text-lg font-bold text-emerald-600">{m.percentage}%</p>
              <p className="text-[9px] text-gray-500">
                P{m.present} A{m.absent} L{m.late}
              </p>
            </button>
          ))}
        </div>
        <p className="text-[10px] text-gray-400">
          Click a month to view date-wise attendance.
        </p>
      </div>
    );
  }

  // ── Month view ─────────────────────────────────────────────────────────────
  if (loading) return <p className="text-sm text-gray-500">Loading attendance…</p>;

  const s = monthData?.summary || {};
  const records = Array.isArray(monthData?.records) ? monthData.records : [];
  const byDate = new Map();
  for (const r of records) {
    const d = r.date ? new Date(r.date) : null;
    if (d) byDate.set(d.getDate(), r.status);
  }
  const firstDay = new Date(sel.year, sel.month - 1, 1);
  const daysInMonth = new Date(sel.year, sel.month, 0).getDate();
  const startWeekday = firstDay.getDay();
  const cells = [];
  for (let i = 0; i < startWeekday; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);

  const statusColor = (st) => {
    if (st === "Present") return "bg-emerald-500 text-white";
    if (st === "Absent") return "bg-rose-500 text-white";
    if (st === "Late") return "bg-amber-500 text-white";
    return "bg-gray-100 text-gray-400";
  };
  const totalDays = s.total ?? 0;
  const presentDays = (s.present ?? 0) + (s.late ?? 0);
  const overall = totalDays ? Math.round((presentDays / totalDays) * 100) : 0;

  return (
    <div className="rounded-xl border border-gray-200 p-4 space-y-3">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <button
          onClick={() => setView("year")}
          className="text-xs px-2.5 py-1.5 rounded-lg border border-gray-200 hover:bg-gray-50"
        >
          ← Back to year
        </button>
        <p className="text-xs font-bold uppercase text-gray-500">
          {sel.label} {sel.year}
        </p>
      </div>

      <div className="grid grid-cols-4 gap-2 text-center">
        <div className="rounded-lg bg-emerald-50 p-2">
          <p className="text-lg font-bold text-emerald-600">{s.present ?? 0}</p>
          <p className="text-[9px] text-gray-500">Present</p>
        </div>
        <div className="rounded-lg bg-rose-50 p-2">
          <p className="text-lg font-bold text-rose-600">{s.absent ?? 0}</p>
          <p className="text-[9px] text-gray-500">Absent</p>
        </div>
        <div className="rounded-lg bg-amber-50 p-2">
          <p className="text-lg font-bold text-amber-600">{s.late ?? 0}</p>
          <p className="text-[9px] text-gray-500">Late</p>
        </div>
        <div className="rounded-lg bg-indigo-50 p-2">
          <p className="text-lg font-bold text-indigo-600">{overall}%</p>
          <p className="text-[9px] text-gray-500">Overall</p>
        </div>
      </div>

      <div>
        <div className="grid grid-cols-7 gap-1 text-center mb-1">
          {["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"].map((d) => (
            <div key={d} className="text-[10px] font-bold text-gray-500">
              {d}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-1">
          {cells.map((d, i) => {
            if (d === null) return <div key={`e-${i}`} />;
            const st = byDate.get(d);
            return (
              <div
                key={d}
                className={`aspect-square flex items-center justify-center rounded-md text-[11px] font-semibold ${statusColor(st)}`}
                title={st || "No record"}
              >
                {d}
              </div>
            );
          })}
        </div>
        <div className="flex flex-wrap gap-3 mt-2 text-[10px] text-gray-500">
          <span className="flex items-center gap-1">
            <span className="w-3 h-3 rounded bg-emerald-500 inline-block" /> Present
          </span>
          <span className="flex items-center gap-1">
            <span className="w-3 h-3 rounded bg-rose-500 inline-block" /> Absent
          </span>
          <span className="flex items-center gap-1">
            <span className="w-3 h-3 rounded bg-amber-500 inline-block" /> Late
          </span>
          <span className="flex items-center gap-1">
            <span className="w-3 h-3 rounded bg-gray-100 inline-block border border-gray-200" /> No record
          </span>
        </div>
      </div>
    </div>
  );
}

// ─── Overview ─────────────────────────────────────────────────────────────────
function OverviewTab({ group, academicRange, studentId, isParent }) {
  return (
    <div className="p-4 space-y-4">
      {isParent && studentId && <AttendanceOverview studentId={studentId} />}
      <div className="rounded-xl border border-gray-200 p-4">
        <p className="text-xs font-bold uppercase text-gray-500 mb-2">
          Group info
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-sm">
          <div>
            <span className="text-gray-500">Name:</span> {group.name}
          </div>
          <div>
            <span className="text-gray-500">Type:</span>{" "}
            {group.type ? group.type.charAt(0).toUpperCase() + group.type.slice(1) : "—"}
          </div>
          <div>
            <span className="text-gray-500">Status:</span> {group.status || "Active"}
          </div>
          <div>
            <span className="text-gray-500">Members:</span>{" "}
            {group.members?.length || 0}
          </div>
          <div>
            <span className="text-gray-500">Academic year:</span>{" "}
            {academicRange(group)}
          </div>
          {group.classId?.name && (
            <div>
              <span className="text-gray-500">Class:</span> {group.classId.name}
            </div>
          )}
          {group.sectionId?.name && (
            <div>
              <span className="text-gray-500">Section:</span> {group.sectionId.name}
            </div>
          )}
          {group.subjectId?.name && (
            <div>
              <span className="text-gray-500">Subject:</span> {group.subjectId.name}
            </div>
          )}
        </div>
        {group.description && (
          <p className="mt-3 text-sm text-gray-700">{group.description}</p>
        )}
      </div>
      <p className="text-xs text-gray-400">
        Switch to the Messages tab to read and send messages. Documents, Events,
        Members and Subjects tabs are available above.
      </p>
    </div>
  );
}

// ─── Documents ────────────────────────────────────────────────────────────────
function DocumentsTab({ group, canPost }) {
  const [docs, setDocs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const fileRef = (typeof document !== "undefined"
    ? null
    : null);

  const load = async () => {
    setLoading(true);
    try {
      const collected = [];
      let page = 1;
      let totalPages = 1;
      while (page <= totalPages && page <= 10) {
        const { data } = await api.get(`/messages/group/${group._id}`, {
          params: { page, limit: 50 },
        });
        if (!data.success) break;
        const msgs = data.data || [];
        for (const m of msgs) {
          if (m.file?.url && !m.isDeleted) collected.push(m);
        }
        totalPages = data.totalPages || 1;
        page += 1;
        if (msgs.length === 0) break;
      }
      setDocs(collected);
    } catch {
      toast.error("Failed to load documents");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [group._id]);

  const isPdf = (f) =>
    /\\.pdf(\\?|$)/i.test(f?.name || "") || /\\.pdf(\\?|$)/i.test(f?.url || "");

  const openFile = async (m) => {
    const f = m.file;
    if (!f?.url) return;
    if (isPdf(f)) {
      try {
        const res = await api.get(`/groups/${group._id}/file-view`, {
          params: { messageId: m._id },
          responseType: "blob",
        });
        const url = URL.createObjectURL(res.data);
        window.open(url, "_blank", "noopener,noreferrer");
        setTimeout(() => URL.revokeObjectURL(url), 60000);
      } catch {
        toast.error("Failed to open PDF");
      }
    } else {
      window.open(f.url, "_blank", "noopener,noreferrer");
    }
  };

  const handleUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      toast.error("File must be under 10MB");
      e.target.value = "";
      return;
    }
    const fd = new FormData();
    fd.append("groupId", group._id);
    fd.append("text", file.name);
    fd.append("file", file);
    setUploading(true);
    try {
      await api.post("/messages", fd, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      toast.success("Document uploaded");
      await load();
    } catch (err) {
      toast.error(err.response?.data?.message || "Upload failed");
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  };

  return (
    <div className="p-4 space-y-3">
      {canPost && (
        <div className="flex items-center gap-2">
          <input
            type="file"
            ref={(el) => {
              /* noop */
            }}
            onChange={handleUpload}
            className="text-xs"
            disabled={uploading}
          />
          {uploading && <span className="text-xs text-gray-500">Uploading…</span>}
        </div>
      )}
      {loading ? (
        <p className="text-sm text-gray-500">Loading documents…</p>
      ) : docs.length === 0 ? (
        <p className="text-sm text-gray-500">No documents shared in this group yet.</p>
      ) : (
        <div className="space-y-2">
          {docs.map((m) => (
            <div
              key={m._id}
              className="flex items-center justify-between gap-3 p-3 rounded-xl border border-gray-200"
            >
              <div className="min-w-0">
                <p className="text-sm font-semibold truncate">
                  {m.file.name || "File"}
                </p>
                <p className="text-[11px] text-gray-500">
                  {m.file.size ? `${(m.file.size / 1024).toFixed(1)} KB · ` : ""}
                  {new Date(m.createdAt).toLocaleDateString()}
                </p>
              </div>
              <button
                onClick={() => openFile(m)}
                className="text-xs px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold"
              >
                {isPdf(m.file) ? "View / Download" : "Open"}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Events ───────────────────────────────────────────────────────────────────
function EventsTab({ group }) {
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const { data } = await api.get(`/groups/${group._id}/events`);
        if (data.success) setEvents(data.events || []);
      } catch {
        toast.error("Failed to load events");
      } finally {
        setLoading(false);
      }
    })();
  }, [group._id]);

  if (loading) return <p className="p-4 text-sm text-gray-500">Loading events…</p>;
  if (events.length === 0)
    return <p className="p-4 text-sm text-gray-500">No events for this group.</p>;

  return (
    <div className="p-4 space-y-3">
      {events.map((e) => (
        <div key={e._id} className="rounded-xl border border-gray-200 p-4">
          <p className="text-sm font-bold">{e.title}</p>
          <p className="text-[11px] text-gray-500 mt-0.5">
            {e.type} · {e.priority} · {e.organizer}
          </p>
          <p className="text-[11px] text-gray-500 mt-1">
            {e.startDate ? new Date(e.startDate).toLocaleDateString() : ""}{" "}
            {e.endDate && e.endDate !== e.startDate
              ? `→ ${new Date(e.endDate).toLocaleDateString()}`
              : ""}{" "}
            {e.time ? `· ${e.time}` : ""} {e.location ? `· ${e.location}` : ""}
          </p>
          {e.description && (
            <p className="text-sm text-gray-700 mt-2 whitespace-pre-wrap">
              {e.description}
            </p>
          )}
        </div>
      ))}
    </div>
  );
}

// ─── Members ──────────────────────────────────────────────────────────────────
function MembersTab({ group, userLookup }) {
  const [members, setMembers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");

  useEffect(() => {
    (async () => {
      try {
        const { data } = await api.get(`/groups/${group._id}/members`);
        if (data.success) setMembers(data.data || []);
      } catch {
        toast.error("Failed to load members");
      } finally {
        setLoading(false);
      }
    })();
  }, [group._id]);

  const filtered = members.filter((m) =>
    (m.name || "").toLowerCase().includes(q.toLowerCase()),
  );

  if (loading) return <p className="p-4 text-sm text-gray-500">Loading members…</p>;

  return (
    <div className="p-4 space-y-3">
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search members…"
        className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm"
      />
      <div className="space-y-2">
        {filtered.map((m) => (
          <div
            key={`${m.userType}-${m.userId}`}
            className="flex items-center gap-3 p-3 rounded-xl border border-gray-200"
          >
            <div className="w-9 h-9 rounded-full bg-indigo-100 flex items-center justify-center text-xs font-bold text-indigo-700 overflow-hidden">
              {m.photo ? (
                <img
                  src={m.photo}
                  alt={m.name}
                  className="w-full h-full object-cover"
                />
              ) : (
                (m.name || "?").charAt(0).toUpperCase()
              )}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold truncate">{m.name}</p>
              <p className="text-[11px] text-gray-500 truncate">
                {m.userType} · {m.subtitle || m.role}
              </p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ─── Subjects ─────────────────────────────────────────────────────────────────
function SubjectsTab({ group, onOpenSyllabus }) {
  const [subjects, setSubjects] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const { data } = await api.get(`/groups/${group._id}/subjects`);
        if (data.success) setSubjects(data.data || []);
      } catch {
        toast.error("Failed to load subjects");
      } finally {
        setLoading(false);
      }
    })();
  }, [group._id]);

  if (loading) return <p className="p-4 text-sm text-gray-500">Loading subjects…</p>;
  if (subjects.length === 0)
    return <p className="p-4 text-sm text-gray-500">No subjects for this group.</p>;

  return (
    <div className="p-4 space-y-2">
      {subjects.map((s) => (
        <div
          key={s.subjectId}
          className="flex items-center justify-between gap-3 p-3 rounded-xl border border-gray-200"
        >
          <div className="min-w-0">
            <p className="text-sm font-semibold truncate">{s.name}</p>
            <p className="text-[11px] text-gray-500 truncate">
              {s.code ? `Code: ${s.code} · ` : ""}
              Teachers: {s.teachers?.length ? s.teachers.join(", ") : "—"}
            </p>
          </div>
          <button
            onClick={() => onOpenSyllabus(s.subjectId)}
            className="text-xs px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold"
          >
            Syllabus
          </button>
        </div>
      ))}
    </div>
  );
}