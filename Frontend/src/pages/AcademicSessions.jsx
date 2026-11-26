import { useCallback, useEffect, useMemo, useState } from "react";
import axios from "../config/axios";
import {
  AlertTriangle,
  ArrowRight,
  CalendarRange,
  CheckCircle2,
  Loader2,
  Lock,
  Plus,
  RefreshCw,
  ShieldCheck,
  Users,
} from "lucide-react";
import { toast } from "react-toastify";
import { ConfirmDialog, ModalDialog } from "../components/PopupSystem";
import { useAcademicSession } from "../context/AcademicSessionContext";
import { useDashboardRole } from "../context/DashboardRoleContext.jsx";
import { canPerformDashboardAction } from "../constants/referenceDashboard.js";
import {
  nextSessionName,
  sessionDateRange,
} from "../lib/academicSession.js";

const PROMOTION_ACTIONS = ["Promote", "Detain", "Graduate", "TC Issued"];

const currency = (value) =>
  `₹${Number(value || 0).toLocaleString("en-IN")}`;

const toIsoDate = (value) => {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value).slice(0, 10);
  return date.toISOString().slice(0, 10);
};

const classNumber = (value) => {
  const match = /\d+/.exec(String(value || ""));
  return match ? Number(match[0]) : 0;
};

const naturalClassSort = (left, right) =>
  (classNumber(left) || Number.MAX_SAFE_INTEGER) -
    (classNumber(right) || Number.MAX_SAFE_INTEGER) ||
  String(left).localeCompare(String(right), undefined, { numeric: true });

const classLabel = (value) =>
  /^class\s/i.test(String(value || "")) ? value : `Class ${value}`;

const nextClassName = (value, knownClasses = []) => {
  const current = classNumber(value);
  if (!current) return "";
  const target = current + 1;
  const configured = knownClasses.find((item) => classNumber(item) === target);
  if (configured) return configured;
  const match = /\d+/.exec(String(value));
  return match
    ? String(value).replace(match[0], String(target))
    : String(target);
};

const studentName = (student) =>
  [student?.firstName, student?.lastName].filter(Boolean).join(" ").trim() ||
  student?.studentId ||
  "Unnamed student";

const studentClass = (student) =>
  student?.className ||
  student?.classId?.name ||
  student?.classId?.className ||
  "";

const studentSection = (student) =>
  student?.sectionName ||
  student?.sectionId?.name ||
  student?.sectionId?.sectionName ||
  "";

const statusTone = (status) => {
  if (status === "ACTIVE") return "text-emerald-700";
  if (status === "UPCOMING") return "text-[#4834b8]";
  return "text-slate-600";
};

const StatusIcon = ({ status }) => {
  if (status === "ACTIVE") return <CheckCircle2 className="w-3.5 h-3.5" />;
  if (status === "CLOSED") return <Lock className="w-3.5 h-3.5" />;
  return <RefreshCw className="w-3.5 h-3.5" />;
};

const AcademicSessions = () => {
  const {
    activeName,
    selectedName,
    canSwitch,
    canManage: canManageContext,
    refresh,
    switchSession,
  } = useAcademicSession();
  const { activeRole } = useDashboardRole();

  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [activeTab, setActiveTab] = useState("overview");
  const [createOpen, setCreateOpen] = useState(false);
  const [confirmAction, setConfirmAction] = useState(null);

  const [newSessionId, setNewSessionId] = useState("");
  const [newStartDate, setNewStartDate] = useState("");
  const [newEndDate, setNewEndDate] = useState("");
  const [copyFromId, setCopyFromId] = useState("");
  const [newNotes, setNewNotes] = useState("");

  const [sourceSessionId, setSourceSessionId] = useState("");
  const [targetSessionId, setTargetSessionId] = useState("");
  const [sourceClass, setSourceClass] = useState("");
  const [sourceSection, setSourceSection] = useState("All");
  const [carryForwardDues, setCarryForwardDues] = useState(true);
  const [carryForwardFacilities, setCarryForwardFacilities] = useState(true);
  const [decisionsMap, setDecisionsMap] = useState({});

  const [classOptions, setClassOptions] = useState([]);
  const [sectionOptions, setSectionOptions] = useState([]);
  const [sessionStudents, setSessionStudents] = useState([]);
  const [targetEnrollments, setTargetEnrollments] = useState([]);
  const [studentsLoading, setStudentsLoading] = useState(false);

  const viewingSession = selectedName || activeName || "";
  const canManage = Boolean(
    canSwitch &&
      canManageContext &&
      (["school_admin", "staff_admin", "super_admin"].includes(
        activeRole?.id,
      ) ||
        canPerformDashboardAction(activeRole?.id, "access_control", "create")),
  );

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await axios.get("/academic-years");
      const list = data?.data?.sessions || [];
      setSessions(list);

      const suggested =
        data?.data?.suggestedNext ||
        nextSessionName(activeName || list[0]?.name || "");
      if (!newSessionId) {
        const range = sessionDateRange(suggested);
        setNewSessionId(suggested);
        setNewStartDate(range.startDate);
        setNewEndDate(range.endDate);
      }
    } catch (error) {
      toast.error(
        error?.response?.data?.message || "Could not load academic sessions.",
      );
    } finally {
      setLoading(false);
    }
  }, [activeName, newSessionId]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!sessions.length) return;
    const active =
      sessions.find((item) => item.status === "ACTIVE" || item.isActive)
        ?.name || sessions[0]?.name;
    const target =
      sessions.find(
        (item) =>
          item.status === "UPCOMING" &&
          item.name !== active &&
          item.status !== "CLOSED",
      )?.name ||
      sessions.find(
        (item) => item.name !== active && item.status !== "CLOSED",
      )?.name ||
      active;

    setSourceSessionId((prev) =>
      sessions.some((item) => item.name === prev) ? prev : active,
    );
    setTargetSessionId((prev) =>
      sessions.some((item) => item.name === prev) ? prev : target,
    );
    setCopyFromId((prev) =>
      sessions.some((item) => item.name === prev) ? prev : active,
    );
  }, [sessions]);

  useEffect(() => {
    let cancelled = false;
    Promise.allSettled([
      axios.get("/classes/all"),
      axios.get("/sections/all"),
    ]).then(([classesResult, sectionsResult]) => {
      if (cancelled) return;
      if (classesResult.status === "fulfilled") {
        const listed = classesResult.value.data?.classes || [];
        const names = [
          ...new Set(
            listed
              .map((item) => item?.name || item?.className)
              .filter(Boolean)
              .map(String),
          ),
        ].sort(naturalClassSort);
        setClassOptions(names);
      }
      if (sectionsResult.status === "fulfilled") {
        const listed = sectionsResult.value.data?.data ||
          sectionsResult.value.data?.sections ||
          [];
        setSectionOptions(
          listed
            .map((item) => item?.name || item?.sectionName)
            .filter(Boolean)
            .map(String),
        );
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (activeTab !== "promotion" || !sourceSessionId) return undefined;
    let cancelled = false;
    setStudentsLoading(true);
    axios
      .get("/students", {
        params: { all: "true", status: "all" },
        headers: { "x-academic-year": sourceSessionId },
      })
      .then(({ data }) => {
        if (!cancelled) setSessionStudents(data?.data || []);
      })
      .catch((error) => {
        if (!cancelled) {
          toast.error(
            error?.response?.data?.message ||
              "Could not load students for the source session.",
          );
          setSessionStudents([]);
        }
      })
      .finally(() => {
        if (!cancelled) setStudentsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeTab, sourceSessionId]);

  useEffect(() => {
    const target = sessions.find((item) => item.name === targetSessionId);
    if (!target) {
      setTargetEnrollments([]);
      return undefined;
    }
    let cancelled = false;
    axios
      .get(`/academic-years/${target._id}/enrollments`)
      .then(({ data }) => {
        if (!cancelled) setTargetEnrollments(data?.data || []);
      })
      .catch(() => {
        if (!cancelled) setTargetEnrollments([]);
      });
    return () => {
      cancelled = true;
    };
  }, [targetSessionId, sessions]);

  const classesWithStudents = useMemo(
    () =>
      [...new Set(sessionStudents.map(studentClass).filter(Boolean))].sort(
        naturalClassSort,
      ),
    [sessionStudents],
  );

  const sourceStudents = useMemo(
    () =>
      sessionStudents.filter((student) => {
        const matchesClass =
          !sourceClass || studentClass(student) === sourceClass;
        const matchesSection =
          sourceSection === "All" || studentSection(student) === sourceSection;
        return (
          classesWithStudents.includes(sourceClass) &&
          matchesClass &&
          matchesSection
        );
      }),
    [sessionStudents, sourceClass, sourceSection, classesWithStudents],
  );

  const availableSections = useMemo(() => {
    const found = sessionStudents
      .filter((student) => !sourceClass || studentClass(student) === sourceClass)
      .map(studentSection)
      .filter(Boolean);
    return ["All", ...new Set([...sectionOptions, ...found])].filter(
      (item, index, list) => list.indexOf(item) === index,
    );
  }, [sessionStudents, sourceClass, sectionOptions]);

  const targetClassOptions = useMemo(
    () =>
      [
        ...new Set([
          ...classOptions,
          ...sessionStudents.map((student) =>
            nextClassName(studentClass(student), classOptions),
          ),
        ]),
      ]
        .filter(Boolean)
        .sort(naturalClassSort),
    [classOptions, sessionStudents],
  );

  useEffect(() => {
    const fallback = classesWithStudents[0] || classOptions[0] || "";
    if (!classesWithStudents.includes(sourceClass) && sourceClass !== fallback) {
      setSourceClass(fallback);
    }
    if (!availableSections.includes(sourceSection)) setSourceSection("All");
  }, [
    classesWithStudents,
    classOptions,
    availableSections,
    sourceClass,
    sourceSection,
  ]);

  const targetEnrolledIds = useMemo(
    () =>
      new Set(
        targetEnrollments
          .map((item) => String(item?.studentId || ""))
          .filter(Boolean),
      ),
    [targetEnrollments],
  );

  const getDecisionForStudent = (student) => {
    const existing = decisionsMap[student._id];
    if (existing) return existing;
    const nextClass =
      nextClassName(studentClass(student), classOptions) || studentClass(student);
    const defaultAction = nextClass ? "Promote" : "Graduate";
    return {
      action: defaultAction,
      targetClass: nextClass,
      targetSection: studentSection(student),
    };
  };

  const bulkSetAction = (action) => {
    const next = { ...decisionsMap };
    sourceStudents.forEach((student) => {
      const currentClass = studentClass(student);
      const targetClass =
        action === "Detain"
          ? currentClass
          : nextClassName(currentClass, classOptions) || currentClass;
      next[student._id] = {
        action,
        targetClass,
        targetSection: studentSection(student),
      };
    });
    setDecisionsMap(next);
  };

  const openCreate = () => {
    const suggested = newSessionId || nextSessionName(viewingSession || "");
    const range = sessionDateRange(suggested);
    setNewSessionId(suggested);
    setNewStartDate(range.startDate);
    setNewEndDate(range.endDate);
    setNewNotes("");
    setCreateOpen(true);
  };

  const handleCreateSession = async () => {
    const name = String(newSessionId || "").trim();
    if (!/^\d{4}-\d{2}$/.test(name)) {
      toast.error("Use a session code in YYYY-YY format, e.g. 2028-29.");
      return;
    }
    if (!newStartDate || !newEndDate) {
      toast.error("Start date and end date are required.");
      return;
    }

    try {
      setSubmitting(true);
      await axios.post("/academic-years", {
        name,
        startDate: newStartDate,
        endDate: newEndDate,
        copiedFromSessionId: copyFromId || undefined,
        notes: newNotes.trim() || undefined,
      });
      const followUp = nextSessionName(name);
      const range = sessionDateRange(followUp);
      setNewSessionId(followUp);
      setNewStartDate(range.startDate);
      setNewEndDate(range.endDate);
      setNewNotes("");
      setCreateOpen(false);
      toast.success(`Created Academic Session ${name}.`);
      await load();
      await refresh();
    } catch (error) {
      toast.error(
        error?.response?.data?.message || "Failed to create academic session.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const requestStatusChange = (session, status) => {
    setConfirmAction({ type: "status", session, status });
  };

  const applyStatusChange = async () => {
    const { session, status } = confirmAction || {};
    if (!session || !status) return;
    try {
      setSubmitting(true);
      await axios.post(`/academic-years/${session._id}/status`, { status });
      setConfirmAction(null);
      await load();
      await refresh();
      toast.success(`Session ${session.name} is now ${status}.`);
      if (status === "ACTIVE") switchSession(session.name);
    } catch (error) {
      toast.error(
        error?.response?.data?.message || "Could not update session status.",
      );
      setConfirmAction(null);
    } finally {
      setSubmitting(false);
    }
  };

  const requestPromotion = () => {
    if (!sourceStudents.length || sourceSessionId === targetSessionId) return;
    setConfirmAction({ type: "promotion" });
  };

  const commitPromotion = async () => {
    try {
      setSubmitting(true);
      const decisions = sourceStudents.map((student) => {
        const decision = getDecisionForStudent(student);
        return {
          studentId: student._id,
          action: decision.action,
          targetClassName: decision.targetClass,
          targetSection: decision.targetSection,
          targetStream: student.stream || "",
        };
      });
      const { data } = await axios.post("/academic-years/promote", {
        sourceSessionId,
        targetSessionId,
        carryForwardDues,
        carryForwardFacilities,
        decisions,
      });
      const summary = data?.data?.summary || {};
      setConfirmAction(null);
      setDecisionsMap({});
      await load();
      await refresh();
      toast.success(
        `Promotion complete (${sourceSessionId} → ${targetSessionId}): ${summary.promoted || 0} Promoted, ${summary.detained || 0} Detained, ${summary.graduated || 0} Graduated.`,
      );
    } catch (error) {
      toast.error(
        error?.response?.data?.message || "Batch promotion failed.",
      );
      setConfirmAction(null);
    } finally {
      setSubmitting(false);
    }
  };

  const confirmPending = async () => {
    if (confirmAction?.type === "status") await applyStatusChange();
    if (confirmAction?.type === "promotion") await commitPromotion();
  };

  const handleSwitchView = (name) => {
    if (!name || name === viewingSession) return;
    if (switchSession(name)) {
      toast.success(`Switched ERP view to Academic Session ${name}.`);
    }
  };

  const confirmTitle =
    confirmAction?.type === "promotion"
      ? "Commit batch promotion?"
      : confirmAction?.status === "CLOSED"
        ? `Close ${confirmAction?.session?.name}?`
        : confirmAction?.status === "ACTIVE"
          ? `Set ${confirmAction?.session?.name} active?`
          : `Reopen ${confirmAction?.session?.name}?`;

  const confirmDescription =
    confirmAction?.type === "promotion"
      ? `Promote ${sourceStudents.length} student(s) from ${sourceSessionId} into ${targetSessionId}. Source records will remain untouched.`
      : confirmAction?.status === "CLOSED"
        ? "Closed sessions become read-only. Switch to another session before adding new records."
        : confirmAction?.status === "ACTIVE"
          ? "This session becomes the school-wide default. The previously active session will be closed."
          : "This session will become available for setup again.";

  return (
    <div
      data-testid="sessions-workspace"
      className="mx-auto max-w-[1440px] space-y-5 p-4 sm:p-6"
    >
      <div className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 sm:p-5 lg:flex-row lg:items-center">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <CalendarRange className="h-3.5 w-3.5 text-[#4834b8]" />
            <span>Session-First ERP Backbone</span>
            <span aria-hidden="true">·</span>
            <span>Viewing Session {viewingSession || "—"}</span>
          </div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
            Academic Sessions &amp; Batch Promotion
          </h1>
          <p className="text-xs text-slate-600 sm:text-sm">
            Manage session lifecycles (Upcoming, Active, Closed Read-Only) and
            promote classes non-destructively while preserving historical
            records.
          </p>
        </div>
        {canManage && (
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#4834b8] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#3c2a9e]"
            >
              <Plus className="h-3.5 w-3.5" />
              Create Academic Session
            </button>
          </div>
        )}
      </div>

      <div
        role="tablist"
        aria-label="Academic Session sections"
        className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white p-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "overview"}
          onClick={() => setActiveTab("overview")}
          className={`inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg px-4 py-2 text-xs font-semibold ${
            activeTab === "overview"
              ? "bg-[#4834b8] text-white"
              : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
          }`}
        >
          <CalendarRange className="h-3.5 w-3.5" />
          <span>All Academic Sessions ({sessions.length})</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "promotion"}
          onClick={() => setActiveTab("promotion")}
          className={`inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg px-4 py-2 text-xs font-semibold ${
            activeTab === "promotion"
              ? "bg-[#4834b8] text-white"
              : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
          }`}
        >
          <Users className="h-3.5 w-3.5" />
          <span>End-of-Year Promotion Wizard</span>
        </button>
      </div>

      {activeTab === "overview" && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Academic Session Registry
              </h2>
              <p className="text-xs text-slate-500">
                Closed sessions remain permanently viewable and printable in
                Read-Only mode. Only one session is Active at a time.
              </p>
            </div>
          </div>
          {loading ? (
            <div className="flex items-center justify-center gap-2 px-4 py-12 text-xs text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading sessions…
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">Session</th>
                    <th className="px-4 py-2.5 font-semibold">Duration</th>
                    <th className="px-4 py-2.5 font-semibold">Status</th>
                    <th className="px-4 py-2.5 text-right font-semibold">
                      Enrolled Students
                    </th>
                    <th className="px-4 py-2.5 text-right font-semibold">
                      Fees Collected
                    </th>
                    <th className="px-4 py-2.5 text-right font-semibold">
                      Pending Dues
                    </th>
                    <th className="px-4 py-2.5 text-right font-semibold">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {sessions.map((session) => {
                    const isCurrentSelected = viewingSession === session.name;
                    const status = session.status || (session.isActive ? "ACTIVE" : "CLOSED");
                    return (
                      <tr
                        key={session._id || session.name}
                        className={
                          isCurrentSelected
                            ? "bg-indigo-50/40"
                            : "hover:bg-slate-50/70"
                        }
                      >
                        <td className="px-4 py-3">
                          <div className="font-mono font-bold text-slate-900">
                            {session.name}
                          </div>
                          {session.notes && (
                            <div className="mt-0.5 text-[11px] text-slate-500">
                              {session.notes}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 font-mono tabular-nums text-slate-600">
                          {toIsoDate(session.startDate)} →{" "}
                          {toIsoDate(session.endDate)}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex items-center gap-1 text-xs font-semibold ${statusTone(status)}`}
                          >
                            <StatusIcon status={status} />
                            {status === "CLOSED"
                              ? "Closed (Read-Only)"
                              : status}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-slate-900">
                          {session.stats?.enrolledStudents ?? 0}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-emerald-700">
                          {currency(session.stats?.feesCollected)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-rose-700">
                          {currency(session.stats?.pendingDues)}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleSwitchView(session.name)}
                              className={`whitespace-nowrap rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                                isCurrentSelected
                                  ? "border-[#4834b8] bg-[#4834b8] text-white"
                                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                              }`}
                            >
                              {isCurrentSelected ? "Viewing" : "Switch View"}
                            </button>
                            {canManage && status !== "ACTIVE" && (
                              <button
                                type="button"
                                disabled={submitting}
                                onClick={() =>
                                  requestStatusChange(session, "ACTIVE")
                                }
                                className="whitespace-nowrap rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
                              >
                                Set Active
                              </button>
                            )}
                            {canManage && status === "ACTIVE" && (
                              <button
                                type="button"
                                disabled={submitting}
                                onClick={() =>
                                  requestStatusChange(session, "CLOSED")
                                }
                                className="whitespace-nowrap rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-50"
                              >
                                Close Session
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {!sessions.length && (
                    <tr>
                      <td colSpan={7} className="px-4 py-10 text-center text-xs text-slate-500">
                        No academic sessions found.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {activeTab === "promotion" && (
        <div className="space-y-4">
          <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4">
            <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2 lg:grid-cols-5">
              <label className="space-y-1">
                <span className="block font-semibold text-slate-600">
                  From Session (Source)
                </span>
                <select
                  aria-label="Source Session"
                  value={sourceSessionId}
                  onChange={(event) => setSourceSessionId(event.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-slate-800"
                >
                  {sessions.map((session) => (
                    <option key={session._id || session.name} value={session.name}>
                      {session.name} ({session.status})
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="block font-semibold text-slate-600">
                  To Session (Target)
                </span>
                <select
                  aria-label="Target Session"
                  value={targetSessionId}
                  onChange={(event) => setTargetSessionId(event.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-slate-800"
                >
                  {sessions
                    .filter((session) => session.status !== "CLOSED")
                    .map((session) => (
                      <option
                        key={session._id || session.name}
                        value={session.name}
                      >
                        {session.name} ({session.status})
                      </option>
                    ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="block font-semibold text-slate-600">
                  Source Class
                </span>
                <select
                  aria-label="Source Class"
                  value={sourceClass}
                  onChange={(event) => setSourceClass(event.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-slate-800"
                >
                  {(classesWithStudents.length
                    ? classesWithStudents
                    : classOptions
                  ).map((item) => (
                    <option key={item} value={item}>
                      {classLabel(item)}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="block font-semibold text-slate-600">
                  Section
                </span>
                <select
                  aria-label="Source Section"
                  value={sourceSection}
                  onChange={(event) => setSourceSection(event.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-slate-800"
                >
                  {availableSections.map((item) => (
                    <option key={item} value={item}>
                      {item === "All" ? "All Sections" : `Section ${item}`}
                    </option>
                  ))}
                </select>
              </label>

              <div className="flex flex-col justify-end gap-1.5">
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={carryForwardDues}
                    onChange={(event) =>
                      setCarryForwardDues(event.target.checked)
                    }
                    className="rounded border-slate-300 text-[#4834b8]"
                  />
                  <span>Carry-forward unpaid dues</span>
                </label>
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={carryForwardFacilities}
                    onChange={(event) =>
                      setCarryForwardFacilities(event.target.checked)
                    }
                    className="rounded border-slate-300 text-[#4834b8]"
                  />
                  <span>Keep Bus / Hostel allocation</span>
                </label>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-medium text-slate-500">Bulk Decision:</span>
                <button
                  type="button"
                  onClick={() => bulkSetAction("Promote")}
                  className="cursor-pointer rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-800"
                >
                  Promote All
                </button>
                <button
                  type="button"
                  onClick={() => bulkSetAction("Detain")}
                  className="cursor-pointer rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 font-semibold text-amber-800"
                >
                  Detain All
                </button>
                <button
                  type="button"
                  onClick={() => bulkSetAction("Graduate")}
                  className="cursor-pointer rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 font-semibold text-slate-700"
                >
                  Mark Pass-Out / Alumni
                </button>
              </div>

              {canManage && (
                <button
                  type="button"
                  disabled={
                    submitting ||
                    sourceStudents.length === 0 ||
                    sourceSessionId === targetSessionId
                  }
                  onClick={requestPromotion}
                  className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#4834b8] px-4 py-2 text-xs font-semibold text-white hover:bg-[#3c2a9e] disabled:opacity-50"
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Commit Promotion ({sourceStudents.length} Students ·{" "}
                  {sourceSessionId} → {targetSessionId})
                </button>
              )}
            </div>
          </div>

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            {studentsLoading ? (
              <div className="flex items-center justify-center gap-2 px-4 py-10 text-xs text-slate-500">
                <Loader2 className="h-4 w-4 animate-spin" /> Loading students…
              </div>
            ) : sourceStudents.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                No students found in Class {classLabel(sourceClass)} for Session{" "}
                {sourceSessionId}.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <tr>
                      <th className="px-4 py-2.5 font-semibold">Student</th>
                      <th className="px-4 py-2.5 font-semibold">Exam Result</th>
                      <th className="px-4 py-2.5 text-right font-semibold">
                        Attendance %
                      </th>
                      <th className="px-4 py-2.5 text-right font-semibold">
                        Pending Due
                      </th>
                      <th className="px-4 py-2.5 font-semibold">Decision</th>
                      <th className="px-4 py-2.5 font-semibold">
                        Target Class ({targetSessionId})
                      </th>
                      <th className="px-4 py-2.5 font-semibold">
                        Target Status
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {sourceStudents.map((student) => {
                      const decision = getDecisionForStudent(student);
                      const pendingDue =
                        Number(student.totalDue || student.feeDue || 0) || 0;
                      const isLeaving =
                        decision.action === "Graduate" ||
                        decision.action === "TC Issued";
                      const alreadyInTarget = targetEnrolledIds.has(
                        String(student._id),
                      );
                      return (
                        <tr key={student._id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-2.5">
                            <div className="font-semibold text-slate-900">
                              {studentName(student)}
                            </div>
                            <div className="mt-0.5 font-mono text-[11px] text-slate-500">
                              Adm #{student.studentId || "—"} ·{" "}
                              {classLabel(studentClass(student))}-
                              {studentSection(student) || "—"}
                            </div>
                          </td>
                          <td className="px-4 py-2.5 font-mono tabular-nums text-slate-400">
                            Pending
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-400">
                            —
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                            {pendingDue > 0 ? (
                              <span className="font-semibold text-rose-700">
                                {currency(pendingDue)}
                              </span>
                            ) : (
                              <span className="text-emerald-700">Cleared</span>
                            )}
                          </td>
                          <td className="px-4 py-2.5">
                            <select
                              aria-label={`Promotion decision for ${studentName(student)}`}
                              value={decision.action}
                              onChange={(event) => {
                                const action = event.target.value;
                                const targetClass =
                                  action === "Detain"
                                    ? studentClass(student)
                                    : nextClassName(
                                        studentClass(student),
                                        classOptions,
                                      ) || studentClass(student);
                                setDecisionsMap((prev) => ({
                                  ...prev,
                                  [student._id]: {
                                    action,
                                    targetClass,
                                    targetSection: decision.targetSection,
                                  },
                                }));
                              }}
                              className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-semibold text-slate-800"
                            >
                              {PROMOTION_ACTIONS.map((action) => (
                                <option key={action} value={action}>
                                  {action === "Detain"
                                    ? "Detain (Repeat)"
                                    : action === "Graduate"
                                      ? "Graduate / Alumni"
                                      : action === "TC Issued"
                                        ? "TC Issued / Left"
                                        : action}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="px-4 py-2.5">
                            {isLeaving ? (
                              <span className="text-slate-400">
                                Not enrolled in {targetSessionId}
                              </span>
                            ) : (
                              <div className="inline-flex items-center gap-1.5 font-mono text-slate-800">
                                <span>{classLabel(studentClass(student))}</span>
                                <ArrowRight className="h-3 w-3 text-slate-400" />
                                <select
                                  aria-label={`Target class for ${studentName(student)}`}
                                  value={decision.targetClass}
                                  onChange={(event) =>
                                    setDecisionsMap((prev) => ({
                                      ...prev,
                                      [student._id]: {
                                        ...decision,
                                        targetClass: event.target.value,
                                      },
                                    }))
                                  }
                                  className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-semibold"
                                >
                                  {targetClassOptions.map((item) => (
                                    <option key={item} value={item}>
                                      {classLabel(item)}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-2.5">
                            {alreadyInTarget ? (
                              <span className="font-semibold text-emerald-700">
                                Already in {targetSessionId}
                              </span>
                            ) : (
                              <span className="text-slate-500">Ready</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <span>
              <strong>Non-Destructive Promotion Guarantee:</strong> Historical{" "}
              {sourceSessionId} class lists, marksheets, attendance logs, and
              fee receipts are never overwritten. New enrollment rows and
              opening arrears are created cleanly inside {targetSessionId}.
            </span>
          </div>
        </div>
      )}

      <ModalDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create New Academic Session"
        subtitle="Creates a clean Upcoming session (April 1 – March 31) ready for fee setup and promotion"
        submitting={submitting}
        footer={
          <>
            <button
              type="button"
              disabled={submitting}
              onClick={() => setCreateOpen(false)}
              className="cursor-pointer rounded-lg border border-slate-200 px-3.5 py-2 font-semibold text-slate-700"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={handleCreateSession}
              className="cursor-pointer rounded-lg bg-[#4834b8] px-4 py-2 font-semibold text-white disabled:opacity-60"
            >
              {submitting ? "Creating..." : "Create Session"}
            </button>
          </>
        }
      >
        <div className="space-y-3 text-xs">
          <label className="block space-y-1">
            <span className="font-semibold text-slate-700">
              Session Code (YYYY-YY)
            </span>
            <input
              type="text"
              value={newSessionId}
              onChange={(event) => {
                const value = event.target.value;
                setNewSessionId(value);
                const range = sessionDateRange(value);
                setNewStartDate(range.startDate);
                setNewEndDate(range.endDate);
              }}
              placeholder="2028-29"
              className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono"
            />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="font-semibold text-slate-700">Start Date</span>
              <input
                type="date"
                value={newStartDate}
                onChange={(event) => setNewStartDate(event.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono"
              />
            </label>
            <label className="block space-y-1">
              <span className="font-semibold text-slate-700">End Date</span>
              <input
                type="date"
                value={newEndDate}
                onChange={(event) => setNewEndDate(event.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono"
              />
            </label>
          </div>
          <label className="block space-y-1">
            <span className="font-semibold text-slate-700">
              Copy Classes &amp; Fee Slabs From
            </span>
            <select
              value={copyFromId}
              onChange={(event) => setCopyFromId(event.target.value)}
              className="w-full rounded-lg border border-slate-200 px-3 py-2"
            >
              <option value="">No source session</option>
              {sessions.map((session) => (
                <option key={session._id || session.name} value={session.name}>
                  {session.name} ({session.status})
                </option>
              ))}
            </select>
          </label>
          <label className="block space-y-1">
            <span className="font-semibold text-slate-700">Notes</span>
            <input
              type="text"
              value={newNotes}
              onChange={(event) => setNewNotes(event.target.value)}
              placeholder="Optional session setup note..."
              className="w-full rounded-lg border border-slate-200 px-3 py-2"
            />
          </label>
        </div>
      </ModalDialog>

      <ConfirmDialog
        open={Boolean(confirmAction)}
        onCancel={() => setConfirmAction(null)}
        onConfirm={confirmPending}
        title={confirmTitle}
        description={confirmDescription}
        confirmLabel={
          confirmAction?.type === "promotion"
            ? "Commit Promotion"
            : confirmAction?.status === "CLOSED"
              ? "Close Session"
              : confirmAction?.status === "ACTIVE"
                ? "Set Active"
                : "Reopen"
        }
        variant={
          confirmAction?.status === "CLOSED" ||
          confirmAction?.type === "promotion"
            ? "warning"
            : "primary"
        }
        submitting={submitting}
      />
    </div>
  );
};

export default AcademicSessions;
