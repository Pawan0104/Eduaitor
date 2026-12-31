import React, { useEffect, useMemo, useRef, useState, useCallback } from "react";
import axios from "axios";
import { toast } from "react-toastify";
import { useAuth } from "../context/AuthContext";
import { useNavigate } from "react-router-dom";
import { FaArrowLeft, FaCalendarAlt, FaTimes, FaPaperclip } from "react-icons/fa";

const API = import.meta.env.VITE_API_URL;

const MONTHS_SHORT = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

const pad = (n) => String(n).padStart(2, "0");
const startOfDay = (d) => {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
};
const endOfDay = (d) => {
  const x = new Date(d);
  x.setHours(23, 59, 59, 999);
  return x;
};
const fmtShort = (d) =>
  d ? `${pad(d.getDate())} ${MONTHS_SHORT[d.getMonth()]} ${d.getFullYear()}` : "";
const dateKey = (d) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

const expandAcademicYear = (ay) => {
  const raw = String(ay || "").trim();
  const m = raw.match(/^(\d{4})-(\d{2}|\d{4})$/);
  if (!m) return raw;
  const start = m[1];
  const end = m[2].length === 2 ? `${start.slice(0, 2)}${m[2]}` : m[2];
  return `${start}-${end}`;
};

const deriveAcademicYear = (date, ay) => {
  if (ay) return expandAcademicYear(ay);
  const d = date || new Date();
  const y = d.getFullYear();
  const m = d.getMonth() + 1;
  const start = m >= 4 ? y : y - 1;
  return `${start}-${start + 1}`;
};

const joinText = (list) =>
  (list || [])
    .map((t) => String(t || "").trim())
    .filter(Boolean)
    .join("\n\n");

const hasEntryAttachments = (entries) =>
  (entries || []).some((e) => (e.attachments || []).some((a) => a?.url));

function SectionAttachment({ entries }) {
  const seen = new Set();
  const atts = [];
  for (const e of entries || []) {
    for (const a of e.attachments || []) {
      if (!a?.url || seen.has(a.url)) continue;
      seen.add(a.url);
      atts.push(a);
    }
  }
  if (!atts.length) return null;
  return (
    <div className="mt-1.5 flex flex-wrap gap-3">
      {atts.map((att, ai) => (
        <a
          key={`${att.url}-${ai}`}
          href={att.url}
          target="_blank"
          rel="noopener noreferrer"
          className="text-xs text-blue-600 underline inline-flex items-center gap-1"
        >
          <FaPaperclip size={10} />
          {att.name || "Attachment"}
        </a>
      ))}
    </div>
  );
}

function DiaryParent() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const isMobile = window.innerWidth <= 768;
  const studentId = user?.student_id;

  const today = useMemo(() => startOfDay(new Date()), []);
  const [startDate, setStartDate] = useState(() => {
    const d = startOfDay(new Date());
    d.setDate(d.getDate() - 6);
    return d;
  });
  const [endDate, setEndDate] = useState(today);

  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showPicker, setShowPicker] = useState(false);
  const [viewRow, setViewRow] = useState(null);
  const pickerRef = useRef(null);

  const loadDiary = useCallback(async () => {
    if (!studentId) return;
    setLoading(true);
    try {
      const { data } = await axios.get(`${API}/diary/parent/${studentId}`, {
        withCredentials: true,
      });
      setEntries(Array.isArray(data) ? data : []);
    } catch (error) {
      console.error("Error fetching parent diary:", error);
      toast.error("Failed to load diary");
      setEntries([]);
    } finally {
      setLoading(false);
    }
  }, [studentId]);

  useEffect(() => {
    loadDiary();
    // Refresh when the parent returns to the app/tab so new teacher entries appear.
    const onFocus = () => loadDiary();
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, [loadDiary]);

  useEffect(() => {
    const onDown = (e) => {
      if (pickerRef.current && !pickerRef.current.contains(e.target)) {
        setShowPicker(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, []);

  const applyQuickRange = (key) => {
    const t = startOfDay(new Date());
    let from = t;
    let to = t;
    if (key === "yesterday") {
      from = new Date(t);
      from.setDate(from.getDate() - 1);
      to = from;
    } else if (key === "last7") {
      from = new Date(t);
      from.setDate(from.getDate() - 6);
    } else if (key === "last30") {
      from = new Date(t);
      from.setDate(from.getDate() - 29);
    } else if (key === "thisMonth") {
      from = new Date(t.getFullYear(), t.getMonth(), 1);
    } else if (key === "lastMonth") {
      from = new Date(t.getFullYear(), t.getMonth() - 1, 1);
      to = new Date(t.getFullYear(), t.getMonth(), 0);
    }
    setStartDate(startOfDay(from));
    setEndDate(startOfDay(to));
    setShowPicker(false);
  };

  const handleSearch = async () => {
    if (startDate > endDate) {
      toast.warning("Start date cannot be after end date");
      return;
    }
    await loadDiary();
  };

  const visibleEntries = useMemo(() => {
    const from = startOfDay(startDate).getTime();
    const to = endOfDay(endDate).getTime();
    return entries
      .filter((entry) => {
        const t = new Date(entry.date || entry.createdAt).getTime();
        return Number.isFinite(t) && t >= from && t <= to;
      })
      .sort(
        (a, b) =>
          new Date(b.date || b.createdAt) - new Date(a.date || a.createdAt),
      );
  }, [entries, startDate, endDate]);

  /**
   * Merge entries into one table row per (date + subject), matching the
   * reference parent diary: Date | Group | Subject | Member | Classwork | Homework.
   * A remark-only row keeps the optional Remarks column populated.
   */
  const rows = useMemo(() => {
    const map = new Map();
    for (const entry of visibleEntries) {
      const d = startOfDay(entry.date || entry.createdAt);
      const subjectId = String(entry.subjectId?._id || entry.subjectId || "no-subject");
      const key = `${dateKey(d)}|${subjectId}`;
      if (!map.has(key)) {
        const className =
          entry.classId?.name || entry.classId?.className || "";
        const sectionName =
          entry.sectionId?.name || entry.sectionId?.sectionName || "";
        map.set(key, {
          key,
          date: d,
          dateLabel: fmtShort(d),
          className,
          sectionName,
          academicYear: deriveAcademicYear(d, entry.academicYear),
          subjectName: entry.subjectId?.name || "—",
          memberName:
            entry.teacherId?.fullName || entry.teacherId?.name || "—",
          classwork: [],
          homework: [],
          remark: [],
          classworkEntries: [],
          homeworkEntries: [],
          remarkEntries: [],
          entries: [],
        });
      }
      const row = map.get(key);
      const text = String(entry.content || "").trim();
      if (entry.type === "classwork") {
        row.classworkEntries.push(entry);
        if (text) row.classwork.push(text);
      } else if (entry.type === "homework") {
        row.homeworkEntries.push(entry);
        if (text) row.homework.push(text);
      } else {
        row.remarkEntries.push(entry);
        if (text) row.remark.push(text);
      }
      row.entries.push(entry);
    }

    return [...map.values()]
      .map((row) => ({
        ...row,
        groupLabel: [row.academicYear, row.className, row.sectionName]
          .filter(Boolean)
          .join(" "),
        classworkText: joinText(row.classwork),
        homeworkText: joinText(row.homework),
        remarkText: joinText(row.remark),
      }))
      .sort(
        (a, b) =>
          b.date - a.date || a.subjectName.localeCompare(b.subjectName),
      );
  }, [visibleEntries]);

  const hasRemarks = rows.some(
    (r) => r.remarkText || hasEntryAttachments(r.remarkEntries),
  );

  const quickRanges = [
    { key: "today", label: "Today" },
    { key: "yesterday", label: "Yesterday" },
    { key: "last7", label: "Last 7 Days" },
    { key: "last30", label: "Last 30 Days" },
    { key: "thisMonth", label: "This Month" },
    { key: "lastMonth", label: "Last Month" },
  ];

  const cellLink =
    "block max-w-[170px] truncate text-[#099743] hover:underline cursor-pointer text-left";

  return (
    <div className="min-h-screen bg-[rgb(var(--bg))]">
      {isMobile && (
        <div className="px-4 pt-4">
          <button
            onClick={() => navigate(-1)}
            className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white shadow-sm border border-slate-100 text-sm font-bold text-[rgb(var(--text))] active:scale-95 transition-transform mb-2.5"
          >
            <FaArrowLeft size={16} /> Back
          </button>
        </div>
      )}

      <div className="max-w-6xl mx-auto px-4 py-6 space-y-5">
        <h1 className="text-2xl sm:text-3xl font-light text-[rgb(var(--text))]">
          Diary Search
        </h1>

        {/* Search card */}
        <div className="bg-[rgb(var(--surface))] rounded-md border border-slate-200 p-4 sm:p-6 space-y-4">
          <div className="relative" ref={pickerRef}>
            <div className="flex items-center gap-2">
              <span className="text-slate-400">
                <FaCalendarAlt />
              </span>
              <button
                type="button"
                onClick={() => setShowPicker((v) => !v)}
                className="flex-1 text-left border border-slate-200 rounded px-3 py-2.5 text-sm bg-[rgb(var(--surface))] text-slate-700 focus:outline-none focus:ring-2 focus:ring-slate-300"
              >
                {fmtShort(startDate)} - {fmtShort(endDate)}
              </button>
            </div>

            {showPicker && (
              <div className="absolute left-0 right-0 z-30 mt-2 rounded-lg border border-slate-200 bg-[rgb(var(--surface))] p-3 shadow-xl">
                <div className="flex flex-wrap gap-1.5 mb-3">
                  {quickRanges.map((r) => (
                    <button
                      key={r.key}
                      type="button"
                      onClick={() => applyQuickRange(r.key)}
                      className="rounded-full border border-slate-200 px-3 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-100"
                    >
                      {r.label}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <label className="text-[11px] font-semibold text-slate-500">
                    From
                    <input
                      type="date"
                      value={dateKey(startDate)}
                      max={dateKey(today)}
                      onChange={(e) =>
                        e.target.value &&
                        setStartDate(startOfDay(new Date(`${e.target.value}T00:00:00`)))
                      }
                      className="mt-1 w-full rounded border border-slate-200 px-2 py-1.5 text-sm text-slate-700"
                    />
                  </label>
                  <label className="text-[11px] font-semibold text-slate-500">
                    To
                    <input
                      type="date"
                      value={dateKey(endDate)}
                      max={dateKey(today)}
                      onChange={(e) =>
                        e.target.value &&
                        setEndDate(startOfDay(new Date(`${e.target.value}T00:00:00`)))
                      }
                      className="mt-1 w-full rounded border border-slate-200 px-2 py-1.5 text-sm text-slate-700"
                    />
                  </label>
                </div>
                <div className="mt-3 flex justify-end">
                  <button
                    type="button"
                    onClick={() => setShowPicker(false)}
                    className="rounded bg-slate-700 px-4 py-1.5 text-xs font-semibold text-white"
                  >
                    Apply
                  </button>
                </div>
              </div>
            )}
          </div>

          <div>
            <button
              type="button"
              onClick={handleSearch}
              disabled={loading}
              className="rounded bg-slate-700 px-5 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
            >
              {loading ? "Searching…" : "Search"}
            </button>
          </div>
        </div>

        {/* Results table (matches reference parent diary) */}
        {loading && !entries.length ? (
          <div className="bg-[rgb(var(--surface))] border border-slate-200 rounded-md p-8 text-center text-sm text-slate-500">
            Loading diary…
          </div>
        ) : rows.length === 0 ? (
          <div className="bg-[rgb(var(--surface))] border-t-2 border-t-green-500 border-x border-b border-slate-200 rounded-md p-8 text-center text-sm text-slate-500">
            No Diary Found
          </div>
        ) : (
          <div className="bg-[rgb(var(--surface))] rounded-md border border-slate-200 border-t-2 border-t-green-500 overflow-x-auto">
            <table
              id="diaryTable"
              className={`erp-raw-table w-full table-fixed border-collapse text-[13px] text-slate-600 ${
                hasRemarks ? "min-w-[780px]" : "min-w-[680px]"
              }`}
            >
              <thead>
                <tr className="border-b border-slate-200 bg-[rgb(var(--surface))]">
                  <th className="w-[10%] px-3 py-3 text-left text-[13px] font-semibold text-slate-600 bg-transparent">
                    Date
                  </th>
                  <th className="w-[15%] px-3 py-3 text-left text-[13px] font-semibold text-slate-600 bg-transparent">
                    Group
                  </th>
                  <th className="w-[10%] px-3 py-3 text-left text-[13px] font-semibold text-slate-600 bg-transparent">
                    Subject
                  </th>
                  <th className="w-[15%] px-3 py-3 text-left text-[13px] font-semibold text-slate-600 bg-transparent">
                    Member
                  </th>
                  <th className="w-[25%] px-3 py-3 text-left text-[13px] font-semibold text-slate-600 bg-transparent">
                    Classwork
                  </th>
                  <th className="w-[25%] px-3 py-3 text-left text-[13px] font-semibold text-slate-600 bg-transparent">
                    Homework
                  </th>
                  {hasRemarks && (
                    <th className="w-[20%] px-3 py-3 text-left text-[13px] font-semibold text-slate-600 bg-transparent">
                      Remarks
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr
                    key={row.key}
                    className="border-b border-slate-100 hover:bg-slate-50/70 align-top"
                  >
                    <td className="px-3 py-3 text-[13px]">
                      {row.dateLabel}
                    </td>
                    <td className="px-3 py-3 text-[13px]">{row.groupLabel || "—"}</td>
                    <td className="px-3 py-3 text-[13px]">{row.subjectName}</td>
                    <td className="px-3 py-3 text-[13px]">{row.memberName}</td>
                    <td className="px-3 py-3">
                      {row.classworkText ||
                      hasEntryAttachments(row.classworkEntries) ? (
                        <button
                          type="button"
                          title={row.classworkText || "View attachment"}
                          onClick={() => setViewRow(row)}
                          className={cellLink}
                        >
                          {row.classworkText || (
                            <span className="inline-flex items-center gap-1">
                              <FaPaperclip size={11} /> Attachment
                            </span>
                          )}
                        </button>
                      ) : (
                        <span />
                      )}
                    </td>
                    <td className="px-3 py-3">
                      {row.homeworkText ||
                      hasEntryAttachments(row.homeworkEntries) ? (
                        <button
                          type="button"
                          title={row.homeworkText || "View attachment"}
                          onClick={() => setViewRow(row)}
                          className={cellLink}
                        >
                          {row.homeworkText || (
                            <span className="inline-flex items-center gap-1">
                              <FaPaperclip size={11} /> Attachment
                            </span>
                          )}
                        </button>
                      ) : (
                        <span />
                      )}
                    </td>
                    {hasRemarks && (
                      <td className="px-3 py-3">
                        {row.remarkText ||
                        hasEntryAttachments(row.remarkEntries) ? (
                          <button
                            type="button"
                            title={row.remarkText || "View attachment"}
                            onClick={() => setViewRow(row)}
                            className={cellLink}
                          >
                            {row.remarkText || (
                              <span className="inline-flex items-center gap-1">
                                <FaPaperclip size={11} /> Attachment
                              </span>
                            )}
                          </button>
                        ) : (
                          <span />
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Diary details modal (same structure as reference "Diary details" popup) */}
      {viewRow && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          onClick={() => setViewRow(null)}
        >
          <div
            className="w-full max-w-3xl max-h-[85vh] overflow-y-auto rounded-lg bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
              <h3 className="font-semibold text-slate-800">Diary details</h3>
              <button
                type="button"
                onClick={() => setViewRow(null)}
                className="text-slate-400 hover:text-slate-700"
                aria-label="Close"
              >
                <FaTimes />
              </button>
            </div>

            <div className="p-4 space-y-4 text-sm text-slate-700">
              <div className="overflow-x-auto">
                <table className="erp-raw-table w-full text-sm">
                  <tbody>
                    <tr className="border-b border-slate-100">
                      <td className="py-2 pr-3 font-semibold w-[15%]">Date</td>
                      <td className="py-2 pr-3 w-[35%]">{viewRow.dateLabel}</td>
                      <td className="py-2 pr-3 font-semibold w-[15%]">Member</td>
                      <td className="py-2">{viewRow.memberName}</td>
                    </tr>
                    <tr className="border-b border-slate-100">
                      <td className="py-2 pr-3 font-semibold">Session</td>
                      <td className="py-2 pr-3">{viewRow.academicYear}</td>
                      <td className="py-2 pr-3 font-semibold">Subject</td>
                      <td className="py-2">{viewRow.subjectName}</td>
                    </tr>
                    <tr className="border-b border-slate-100">
                      <td className="py-2 pr-3 font-semibold">Class</td>
                      <td className="py-2 pr-3">{viewRow.className || "—"}</td>
                      <td className="py-2 pr-3 font-semibold">Slot</td>
                      <td className="py-2">—</td>
                    </tr>
                    <tr>
                      <td className="py-2 pr-3 font-semibold">Group</td>
                      <td className="py-2 pr-3">{viewRow.groupLabel || "—"}</td>
                      <td className="py-2 pr-3" />
                      <td className="py-2" />
                    </tr>
                  </tbody>
                </table>
              </div>

              {(viewRow.classworkText ||
                hasEntryAttachments(viewRow.classworkEntries)) && (
                <div>
                  <p className="font-semibold text-slate-700">Classwork</p>
                  {viewRow.classworkText && (
                    <p className="mt-1 whitespace-pre-wrap text-slate-700">
                      {viewRow.classworkText}
                    </p>
                  )}
                  <SectionAttachment entries={viewRow.classworkEntries} />
                </div>
              )}

              {(viewRow.homeworkText ||
                hasEntryAttachments(viewRow.homeworkEntries)) && (
                <div>
                  <p className="font-semibold text-slate-700">Homework</p>
                  {viewRow.homeworkText && (
                    <p className="mt-1 whitespace-pre-wrap text-slate-700">
                      {viewRow.homeworkText}
                    </p>
                  )}
                  <SectionAttachment entries={viewRow.homeworkEntries} />
                </div>
              )}

              {(viewRow.remarkText ||
                hasEntryAttachments(viewRow.remarkEntries)) && (
                <div>
                  <p className="font-semibold text-slate-700">Remarks</p>
                  {viewRow.remarkText && (
                    <p className="mt-1 whitespace-pre-wrap text-slate-700">
                      {viewRow.remarkText}
                    </p>
                  )}
                  <SectionAttachment entries={viewRow.remarkEntries} />
                </div>
              )}
            </div>

            <div className="border-t border-slate-200 px-4 py-3 text-right">
              <button
                type="button"
                onClick={() => setViewRow(null)}
                className="rounded bg-slate-700 px-4 py-1.5 text-xs font-semibold text-white"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default DiaryParent;
