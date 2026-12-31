import { sortClassesByName } from "../utils/sortClasses";
import { sortByName } from "../utils/sortOptions";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import axios from "axios";
import { toast } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";
import { useAuth } from "../context/AuthContext";
import { useNavigate, useLocation } from "react-router-dom";
import {
  FaArrowLeft,
  FaCalendarAlt,
  FaTimes,
  FaPaperclip,
  FaPencilAlt,
  FaPlus,
} from "react-icons/fa";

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

const fieldCls = (err) =>
  `w-full text-sm border rounded-lg px-3 py-2 bg-[rgb(var(--surface))] text-[rgb(var(--text))] focus:outline-none focus:ring-2 focus:ring-slate-400 disabled:opacity-40 transition ${
    err ? "border-red-300" : "border-slate-200"
  }`;

const cellLink =
  "block max-w-[170px] truncate text-[#099743] hover:underline cursor-pointer text-left";

function Field({ label, error, children, hint }) {
  return (
    <div className="flex flex-col gap-1">
      {label && <label className="text-xs font-semibold text-slate-600">{label}</label>}
      {children}
      {hint && !error && <p className="text-[11px] text-slate-400">{hint}</p>}
      {error && <p className="text-xs text-red-500">{error}</p>}
    </div>
  );
}

const getSectionsForClass = (classes, classId) => {
  const cls = (classes || []).find((c) => String(c._id) === String(classId));
  const list = (cls?.details || [])
    .map((d) => ({
      id: String(d.sectionId?._id || d.sectionId || ""),
      name: d.sectionId?.name || "Section",
      roomNumber: d.roomNumber || "",
    }))
    .filter((s) => s.id);
  return sortByName(list, (s) => s.name);
};

const getSubjectsForSection = (classes, classId, sectionId, teacherId) => {
  const cls = (classes || []).find((c) => String(c._id) === String(classId));
  const sec = (cls?.details || []).find(
    (s) => String(s.sectionId?._id || s.sectionId || "") === String(sectionId),
  );
  const sts = sec?.subjectTeachers || [];
  const tKey = String(teacherId || "");
  let mine = sts.filter(
    (st) => String(st.teacherId?._id || st.teacherId || "") === tKey,
  );
  if (!mine.length) mine = sts;
  const seen = new Set();
  const unique = [];
  for (const st of mine) {
    const sid = String(st.subjectId?._id || st.subjectId || "");
    if (!sid || seen.has(sid)) continue;
    seen.add(sid);
    unique.push({ _id: sid, name: st.subjectId?.name || "Unknown" });
  }
  return sortByName(unique, (s) => s.name);
};

const resolveSectionName = (entry, classes) => {
  if (
    entry.sectionId &&
    typeof entry.sectionId === "object" &&
    entry.sectionId.name
  ) {
    return entry.sectionId.name;
  }
  const secRaw = String(entry.sectionId?._id || entry.sectionId || "");
  const clsId = String(entry.classId?._id || entry.classId || "");
  const cls = (classes || []).find((c) => String(c._id) === clsId);
  const details = cls?.details || [];
  const match = details.find(
    (d) =>
      String(d.sectionId?._id || d.sectionId || "") === secRaw ||
      String(d._id || "") === secRaw,
  );
  return match?.sectionId?.name || "";
};

// Render a single file picker (one attachment per section)
function SingleFileInput({ value, onChange, id }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <input
        id={id}
        type="file"
        accept="image/*,.pdf"
        onChange={(e) => onChange(e.target.files?.[0] || null)}
        className="block text-xs text-slate-600 file:mr-2 file:py-1 file:px-2.5 file:rounded file:border-0 file:bg-slate-100 file:text-slate-700 hover:file:bg-slate-200 cursor-pointer"
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange(null)}
          className="text-[11px] text-red-500 hover:underline"
        >
          Clear
        </button>
      )}
    </div>
  );
}

const hasEntryAttachments = (entries) =>
  (entries || []).some((e) => (e.attachments || []).some((a) => a?.url));

function AttachmentLinks({ entries }) {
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
          className="text-xs text-blue-600 underline flex items-center gap-1"
        >
          <FaPaperclip size={10} />
          {att.name || "Attachment"}
        </a>
      ))}
    </div>
  );
}

// ─── Edit Modal (edits Classwork, Homework & Remarks together for one row) ────
function EditDiaryModal({ row, onClose, onSaved }) {
  const [form, setForm] = useState(() => ({
    date: dateKey(row.date),
    classwork: row.classworkText || "",
    homework: row.homeworkText || "",
    remarks: row.remarkText || "",
    dueDate: row.dueDate || "",
  }));
  const [files, setFiles] = useState({
    classwork: null,
    homework: null,
    remark: null,
  });
  const [removedAtt, setRemovedAtt] = useState({
    classwork: false,
    homework: false,
    remark: false,
  });
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const set = (k, v) => {
    setForm((f) => ({ ...f, [k]: v }));
    setErrors((e) => ({ ...e, [k]: undefined }));
  };

  const sections = [
    {
      type: "classwork",
      field: "classwork",
      label: "Classwork",
      placeholder: "Describe the classwork…",
      entries: row.classworkEntries,
    },
    {
      type: "homework",
      field: "homework",
      label: "Homework",
      placeholder: "Describe the homework…",
      entries: row.homeworkEntries,
    },
    {
      type: "remark",
      field: "remarks",
      label: "Remarks",
      placeholder: "Write a remark…",
      entries: row.remarkEntries,
    },
  ];

  const handleSave = async () => {
    const errs = {};
    if (!form.date) errs.date = "Date is required";
    if ((form.homework.trim() || files.homework) && !form.dueDate) {
      errs.dueDate = "Due date is required for homework";
    }
    setErrors(errs);
    if (Object.keys(errs).length) {
      toast.error("Please fix the errors before saving");
      return;
    }

    setSaving(true);
    try {
      for (const sec of sections) {
        const text = String(form[sec.field] || "").trim();
        const file = files[sec.type];
        const removedFlag = removedAtt[sec.type];
        const list = [...(sec.entries || [])].sort(
          (a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0),
        );
        const primary = list[0];
        const extras = list.slice(1);
        const keepExistingAtt =
          primary &&
          (primary.attachments || []).length > 0 &&
          !removedFlag;
        const shouldExist =
          Boolean(text) || Boolean(file) || Boolean(keepExistingAtt);

        if (shouldExist) {
          const baseFields = {
            classId: row.classId,
            sectionId: row.sectionId,
            subjectId: row.subjectId || undefined,
            type: sec.type,
            content: text,
            date: form.date,
          };
          if (sec.type === "homework") {
            baseFields.dueDate = form.dueDate || undefined;
          }

          if (file) {
            const fd = new FormData();
            Object.entries(baseFields).forEach(([k, v]) => {
              if (v !== undefined && v !== null) fd.append(k, v);
            });
            fd.append("attachments", file);
            if (primary && primary._id) {
              try {
                await axios.put(`${API}/diary/${primary._id}`, fd, {
                  withCredentials: true,
                  headers: { "Content-Type": "multipart/form-data" },
                });
              } catch (putErr) {
                if (putErr?.response?.status === 404) {
                  await axios.post(`${API}/diary`, fd, { withCredentials: true });
                } else {
                  throw putErr;
                }
              }
            } else {
              await axios.post(`${API}/diary`, fd, { withCredentials: true });
            }
          } else {
            const payload = { ...baseFields };
            if (removedFlag && !file) payload.removeAttachment = true;
            if (primary && primary._id) {
              try {
                await axios.put(`${API}/diary/${primary._id}`, payload, {
                  withCredentials: true,
                });
              } catch (putErr) {
                if (putErr?.response?.status === 404) {
                  await axios.post(`${API}/diary`, payload, {
                    withCredentials: true,
                  });
                } else {
                  throw putErr;
                }
              }
            } else {
              await axios.post(`${API}/diary`, payload, {
                withCredentials: true,
              });
            }
          }

          // Merge duplicate entries of the same type into this single row entry
          for (const ex of extras) {
            await axios.delete(`${API}/diary/${ex._id}`, {
              withCredentials: true,
            });
          }
        } else {
          // Section cleared (no text and no attachment) → remove its entry
          for (const ex of list) {
            await axios.delete(`${API}/diary/${ex._id}`, {
              withCredentials: true,
            });
          }
        }
      }

      toast.success("Diary updated successfully");
      await onSaved(form.date);
      onClose();
    } catch (err) {
      await onSaved(form.date, true);
      toast.error(
        err?.response?.data?.error ||
          err?.response?.data?.message ||
          "Failed to update diary",
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteRow = async () => {
    setSaving(true);
    try {
      for (const entry of row.entries || []) {
        await axios.delete(`${API}/diary/${entry._id}`, { withCredentials: true });
      }
      toast.success("Diary entry deleted");
      await onSaved(form.date, true);
      onClose();
    } catch {
      toast.error("Failed to delete diary entry");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-lg bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
          <h3 className="font-semibold text-slate-800 flex items-center gap-2">
            <FaPencilAlt size={12} className="text-[#099743]" /> Edit Diary
          </h3>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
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
                  <td className="py-2 pr-3 font-semibold w-[15%]">Class</td>
                  <td className="py-2 pr-3 w-[35%]">{row.className || "—"}</td>
                  <td className="py-2 pr-3 font-semibold w-[15%]">Section</td>
                  <td className="py-2">{row.sectionName || "—"}</td>
                </tr>
                <tr>
                  <td className="py-2 pr-3 font-semibold">Subject</td>
                  <td className="py-2 pr-3">{row.subjectName || "—"}</td>
                  <td className="py-2 pr-3 font-semibold align-top pt-2">Date</td>
                  <td className="py-2">
                    <input
                      type="date"
                      value={form.date}
                      onChange={(e) => set("date", e.target.value)}
                      className="rounded border border-slate-300 px-2 py-1 text-sm w-full max-w-[180px]"
                    />
                    {errors.date && (
                      <p className="text-xs text-red-500 mt-1">{errors.date}</p>
                    )}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {sections.map((sec) => {
            const existingAtts = (sec.entries || []).flatMap((e) =>
              (e.attachments || []).slice(0, 1),
            );
            return (
              <div
                key={sec.type}
                className="rounded-lg border border-slate-200 p-3 space-y-2 bg-slate-50/50"
              >
                <p className="font-semibold text-slate-800">{sec.label}</p>
                <textarea
                  rows={3}
                  placeholder={sec.placeholder}
                  value={form[sec.field]}
                  onChange={(e) => set(sec.field, e.target.value)}
                  className={fieldCls() + " resize-none bg-white"}
                />

                {sec.type === "homework" && (
                  <Field label="Due date (required for homework)" error={errors.dueDate}>
                    <input
                      type="date"
                      value={form.dueDate}
                      onChange={(e) => set("dueDate", e.target.value)}
                      className={fieldCls(errors.dueDate) + " max-w-[220px]"}
                    />
                  </Field>
                )}

                <div className="pt-1">
                  <p className="text-[11px] font-semibold text-slate-500 mb-1">
                    Attachment (single file, shown only under {sec.label})
                  </p>
                  {existingAtts.length > 0 && !removedAtt[sec.type] && (
                    <div className="mb-1.5 flex flex-wrap items-center gap-3">
                      {existingAtts.map((att, ai) => (
                        <a
                          key={ai}
                          href={att.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-xs text-blue-600 underline flex items-center gap-1"
                        >
                          <FaPaperclip size={10} />
                          {att.name || "Attachment"}
                        </a>
                      ))}
                      <button
                        type="button"
                        onClick={() =>
                          setRemovedAtt((s) => ({ ...s, [sec.type]: true }))
                        }
                        className="text-[11px] text-red-500 hover:underline"
                      >
                        Remove attachment
                      </button>
                    </div>
                  )}
                  {existingAtts.length > 0 && removedAtt[sec.type] && (
                    <div className="mb-1.5 flex items-center gap-2 text-[11px] text-slate-500">
                      <span>Existing attachment will be removed.</span>
                      <button
                        type="button"
                        onClick={() =>
                          setRemovedAtt((s) => ({ ...s, [sec.type]: false }))
                        }
                        className="text-blue-600 hover:underline"
                      >
                        Undo
                      </button>
                    </div>
                  )}
                  <SingleFileInput
                    id={`edit-file-${sec.type}`}
                    value={files[sec.type]}
                    onChange={(f) =>
                      setFiles((s) => ({ ...s, [sec.type]: f }))
                    }
                  />
                  {files[sec.type] && existingAtts.length > 0 && (
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      New file will replace the existing attachment.
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <div className="border-t border-slate-200 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            {!confirmDelete ? (
              <button
                type="button"
                disabled={saving}
                onClick={() => setConfirmDelete(true)}
                className="rounded px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50"
              >
                Delete row
              </button>
            ) : (
              <div className="flex items-center gap-2">
                <span className="text-xs text-red-600 font-medium">
                  Delete classwork, homework & remarks of this row?
                </span>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleDeleteRow}
                  className="rounded bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                >
                  Yes, delete
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="rounded px-2 py-1.5 text-xs text-slate-600 hover:bg-slate-100"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="rounded bg-slate-200 px-4 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-300 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="rounded bg-[#099743] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#08853b] disabled:opacity-60"
            >
              {saving ? "Saving…" : "Save Changes"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Add Diary Modal (Date first, then class/section/subject, then 3 sections) ─
function AddDiaryModal({
  classes,
  teacherId,
  initialClassId = "",
  initialSectionId = "",
  onClose,
  onSaved,
}) {
  const [form, setForm] = useState(() => ({
    date: dateKey(new Date()),
    classId: initialClassId || "",
    sectionId: initialSectionId || "",
    subjectId: "",
    classwork: "",
    homework: "",
    remarks: "",
    dueDate: "",
  }));
  const [files, setFiles] = useState({
    classwork: null,
    homework: null,
    remark: null,
  });
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);

  const sections = useMemo(
    () => getSectionsForClass(classes, form.classId),
    [classes, form.classId],
  );
  const subjects = useMemo(
    () =>
      getSubjectsForSection(
        classes,
        form.classId,
        form.sectionId,
        teacherId,
      ),
    [classes, form.classId, form.sectionId, teacherId],
  );

  const set = (k, v) => {
    setForm((f) => ({ ...f, [k]: v }));
    setErrors((e) => ({ ...e, [k]: undefined, form: undefined }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const errs = {};
    if (!form.date) errs.date = "Please select a date";
    if (!form.classId) errs.classId = "Please select a class";
    if (!form.sectionId) errs.sectionId = "Please select a section";
    if (!form.subjectId) errs.subjectId = "Please select a subject";

    const hasAny =
      form.classwork.trim() ||
      form.homework.trim() ||
      form.remarks.trim() ||
      files.classwork ||
      files.homework ||
      files.remark;
    if (!hasAny) {
      toast.warn(
        "Add text or an attachment in classwork, homework or remarks to save an entry",
      );
      return;
    }
    if ((form.homework.trim() || files.homework) && !form.dueDate) {
      errs.dueDate = "Due date is required for homework";
    }

    setErrors(errs);
    if (Object.keys(errs).length) {
      toast.error("Please fix the errors before submitting");
      return;
    }

    setSubmitting(true);
    try {
      const tasks = [
        { type: "classwork", text: form.classwork.trim() },
        { type: "homework", text: form.homework.trim(), dueDate: form.dueDate },
        { type: "remark", text: form.remarks.trim() },
      ];

      for (const t of tasks) {
        const file = files[t.type];
        if (!t.text && !file) continue;
        const payload = new FormData();
        payload.append("classId", form.classId);
        payload.append("sectionId", form.sectionId);
        payload.append("subjectId", form.subjectId);
        payload.append("date", form.date);
        payload.append("type", t.type);
        payload.append("content", t.text);
        if (t.type === "homework" && t.dueDate) {
          payload.append("dueDate", t.dueDate);
        }
        // Single attachment, attached ONLY to its own section
        if (file) payload.append("attachments", file);
        await axios.post(`${API}/diary`, payload, { withCredentials: true });
      }

      toast.success("Diary entry added successfully");
      await onSaved(form.date);
      onClose();
    } catch (err) {
      await onSaved(form.date, true);
      toast.error(
        err?.response?.data?.error ||
          err?.response?.data?.message ||
          "Failed to create diary entry",
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-lg bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
          <h3 className="font-semibold text-slate-800">Add Diary Entry</h3>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="text-slate-400 hover:text-slate-700"
            aria-label="Close"
          >
            <FaTimes />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="p-4 space-y-4 text-sm">
          {/* 1. Date FIRST */}
          <div className="rounded-lg border border-green-200 bg-green-50/50 p-3">
            <Field
              label="Date"
              error={errors.date}
              hint="Pehle date select karein — uske baad classwork, homework aur remarks usi din ke liye save honge. Pichle din ki entry bhi kar sakte hain."
            >
              <input
                type="date"
                value={form.date}
                onChange={(e) => set("date", e.target.value)}
                className={fieldCls(errors.date) + " max-w-[240px] bg-white"}
              />
            </Field>
          </div>

          {/* 2. Class / Section / Subject */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Field label="Class" error={errors.classId}>
              <select
                className={fieldCls(errors.classId)}
                value={form.classId}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    classId: e.target.value,
                    sectionId: "",
                    subjectId: "",
                  }))
                }
              >
                <option value="">Select class</option>
                {classes.map((c) => (
                  <option key={c._id} value={c._id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </Field>

            <Field label="Section" error={errors.sectionId}>
              <select
                className={fieldCls(errors.sectionId)}
                value={form.sectionId}
                disabled={!form.classId}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    sectionId: e.target.value,
                    subjectId: "",
                  }))
                }
              >
                <option value="">Select section</option>
                {sections.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </Field>

            <Field label="Subject" error={errors.subjectId}>
              <select
                className={fieldCls(errors.subjectId)}
                value={form.subjectId}
                disabled={!form.sectionId}
                onChange={(e) => set("subjectId", e.target.value)}
              >
                <option value="">Select subject</option>
                {subjects.map((s) => (
                  <option key={s._id} value={s._id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </Field>
          </div>

          {/* 3. Classwork */}
          <div className="rounded-lg border border-slate-200 p-3 space-y-2">
            <p className="font-semibold text-slate-800">Classwork</p>
            <textarea
              rows={3}
              placeholder="Describe the classwork…"
              value={form.classwork}
              onChange={(e) => set("classwork", e.target.value)}
              className={fieldCls() + " resize-none"}
            />
            <SingleFileInput
              id="add-file-classwork"
              value={files.classwork}
              onChange={(f) => setFiles((s) => ({ ...s, classwork: f }))}
            />
          </div>

          {/* 4. Homework */}
          <div className="rounded-lg border border-slate-200 p-3 space-y-2">
            <p className="font-semibold text-slate-800">Homework</p>
            <textarea
              rows={3}
              placeholder="Describe the homework…"
              value={form.homework}
              onChange={(e) => set("homework", e.target.value)}
              className={fieldCls() + " resize-none"}
            />
            <Field label="Due date (for homework)" error={errors.dueDate}>
              <input
                type="date"
                value={form.dueDate}
                onChange={(e) => set("dueDate", e.target.value)}
                className={fieldCls(errors.dueDate) + " max-w-[220px]"}
              />
            </Field>
            <SingleFileInput
              id="add-file-homework"
              value={files.homework}
              onChange={(f) => setFiles((s) => ({ ...s, homework: f }))}
            />
          </div>

          {/* 5. Remarks */}
          <div className="rounded-lg border border-slate-200 p-3 space-y-2">
            <p className="font-semibold text-slate-800">Remarks</p>
            <textarea
              rows={3}
              placeholder="Write a remark…"
              value={form.remarks}
              onChange={(e) => set("remarks", e.target.value)}
              className={fieldCls() + " resize-none"}
            />
            <SingleFileInput
              id="add-file-remark"
              value={files.remark}
              onChange={(f) => setFiles((s) => ({ ...s, remark: f }))}
            />
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="rounded bg-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-300 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded bg-[#099743] px-5 py-2 text-xs font-semibold text-white hover:bg-[#08853b] disabled:opacity-60"
            >
              {submitting ? "Saving…" : "Save Diary"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ─── Main Page ─────────────────────────────────────────────────────────────────
export default function DiaryTeacher() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const isMobile = window.innerWidth <= 768;

  const queryParams = new URLSearchParams(location.search);
  const presetClassId =
    queryParams.get("classId") || location.state?.classId || "";
  const presetSectionId =
    queryParams.get("sectionId") || location.state?.sectionId || "";
  const presetAppliedRef = useRef(false);

  const today = useMemo(() => startOfDay(new Date()), []);
  const [startDate, setStartDate] = useState(() => {
    const d = startOfDay(new Date());
    d.setDate(d.getDate() - 6);
    return d;
  });
  const [endDate, setEndDate] = useState(today);

  const [classes, setClasses] = useState([]);
  const [diaryList, setDiaryList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showPicker, setShowPicker] = useState(false);
  const [viewRowKey, setViewRowKey] = useState(null);
  const [editRowKey, setEditRowKey] = useState(null);
  const [showAdd, setShowAdd] = useState(false);
  const [addPreset, setAddPreset] = useState({ classId: "", sectionId: "" });
  const pickerRef = useRef(null);

  const fetchClasses = useCallback(async () => {
    try {
      const res = await axios.get(`${API}/classes/teacher/my-classes`, {
        withCredentials: true,
      });
      setClasses(sortClassesByName(res.data.classes || []));
    } catch {
      toast.error("Failed to load classes");
    }
  }, []);

  const fetchDiary = useCallback(async () => {
    setLoading(true);
    try {
      const res = await axios.get(`${API}/diary`, { withCredentials: true });
      setDiaryList(Array.isArray(res.data) ? res.data : []);
    } catch {
      toast.error("Failed to load diary entries");
      setDiaryList([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchClasses();
    fetchDiary();
  }, [fetchClasses, fetchDiary]);

  useEffect(() => {
    const onFocus = () => fetchDiary();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [fetchDiary]);

  useEffect(() => {
    const onDown = (e) => {
      if (pickerRef.current && !pickerRef.current.contains(e.target)) {
        setShowPicker(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, []);

  // Pre-fill class/section when opened from a student profile shortcut.
  useEffect(() => {
    if (presetAppliedRef.current || !presetClassId || !classes.length) return;
    const cls = classes.find((c) => String(c._id) === String(presetClassId));
    if (!cls) return;
    presetAppliedRef.current = true;
    setAddPreset({
      classId: String(presetClassId),
      sectionId: presetSectionId ? String(presetSectionId) : "",
    });
    setShowAdd(true);
  }, [classes, presetClassId, presetSectionId]);

  const ensureDateInRange = useCallback((ymd) => {
    if (!ymd) return;
    const d = startOfDay(new Date(`${ymd}T00:00:00`));
    if (Number.isNaN(d.getTime())) return;
    setStartDate((prev) => (d < prev ? d : prev));
    setEndDate((prev) => (d > prev ? d : prev));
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
    await fetchDiary();
  };

  const visibleEntries = useMemo(() => {
    const from = startOfDay(startDate).getTime();
    const to = endOfDay(endDate).getTime();
    return diaryList
      .filter((entry) => {
        const t = new Date(entry.date || entry.createdAt).getTime();
        return Number.isFinite(t) && t >= from && t <= to;
      })
      .sort(
        (a, b) =>
          new Date(b.date || b.createdAt) - new Date(a.date || a.createdAt),
      );
  }, [diaryList, startDate, endDate]);

  /**
   * Merge entries into ONE table row per (date + class + section + subject),
   * exactly like the parent diary view instead of separate cards.
   */
  const rows = useMemo(() => {
    const map = new Map();
    for (const entry of visibleEntries) {
      const d = startOfDay(entry.date || entry.createdAt);
      const cid = String(entry.classId?._id || entry.classId || "no-class");
      const secid = String(
        entry.sectionId?._id || entry.sectionId || "no-section",
      );
      const subjectId = String(
        entry.subjectId?._id || entry.subjectId || "no-subject",
      );
      const key = `${dateKey(d)}|${cid}|${secid}|${subjectId}`;
      if (!map.has(key)) {
        const className = entry.classId?.name || entry.classId?.className || "";
        const sectionName = resolveSectionName(entry, classes);
        map.set(key, {
          key,
          date: d,
          dateLabel: fmtShort(d),
          classId: cid === "no-class" ? "" : cid,
          sectionId: secid === "no-section" ? "" : secid,
          subjectId: subjectId === "no-subject" ? "" : subjectId,
          className,
          sectionName,
          academicYear: deriveAcademicYear(d, entry.academicYear),
          subjectName: entry.subjectId?.name || "—",
          memberName:
            entry.teacherId?.fullName ||
            entry.teacherId?.name ||
            user?.fullName ||
            "—",
          classwork: [],
          homework: [],
          remark: [],
          classworkEntries: [],
          homeworkEntries: [],
          remarkEntries: [],
          dueDate: "",
          entries: [],
        });
      }
      const row = map.get(key);
      if (!row.sectionName) row.sectionName = resolveSectionName(entry, classes);
      const text = String(entry.content || "").trim();
      if (entry.type === "classwork") {
        row.classworkEntries.push(entry);
        if (text) row.classwork.push(text);
      } else if (entry.type === "homework") {
        row.homeworkEntries.push(entry);
        if (text) row.homework.push(text);
        if (!row.dueDate && entry.dueDate) {
          row.dueDate = dateKey(startOfDay(entry.dueDate));
        }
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
  }, [visibleEntries, classes, user?.fullName]);

  const hasRemarks = rows.some(
    (r) => r.remarkText || hasEntryAttachments(r.remarkEntries),
  );
  const viewRow = useMemo(
    () => rows.find((r) => r.key === viewRowKey) || null,
    [rows, viewRowKey],
  );
  const editRow = useMemo(
    () => rows.find((r) => r.key === editRowKey) || null,
    [rows, editRowKey],
  );

  const quickRanges = [
    { key: "today", label: "Today" },
    { key: "yesterday", label: "Yesterday" },
    { key: "last7", label: "Last 7 Days" },
    { key: "last30", label: "Last 30 Days" },
    { key: "thisMonth", label: "This Month" },
    { key: "lastMonth", label: "Last Month" },
  ];

  const openEditForRow = (row) => {
    setViewRowKey(null);
    setEditRowKey(row.key);
  };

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
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl sm:text-3xl font-light text-[rgb(var(--text))]">
            Diary Search
          </h1>
          <button
            type="button"
            onClick={() => {
              setAddPreset({ classId: "", sectionId: "" });
              setShowAdd(true);
            }}
            className="flex items-center gap-1.5 rounded bg-[#099743] px-4 py-2 text-sm font-semibold text-white hover:bg-[#08853b]"
          >
            <FaPlus size={12} /> Add Diary
          </button>
        </div>

        {/* Search card — identical layout to parent diary */}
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
                      onChange={(e) =>
                        e.target.value &&
                        setStartDate(
                          startOfDay(new Date(`${e.target.value}T00:00:00`)),
                        )
                      }
                      className="mt-1 w-full rounded border border-slate-200 px-2 py-1.5 text-sm text-slate-700"
                    />
                  </label>
                  <label className="text-[11px] font-semibold text-slate-500">
                    To
                    <input
                      type="date"
                      value={dateKey(endDate)}
                      onChange={(e) =>
                        e.target.value &&
                        setEndDate(
                          startOfDay(new Date(`${e.target.value}T00:00:00`)),
                        )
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

        {/* Results table — same as parent view + pencil edit column */}
        {loading && !diaryList.length ? (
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
                hasRemarks ? "min-w-[880px]" : "min-w-[780px]"
              }`}
            >
              <thead>
                <tr className="border-b border-slate-200 bg-[rgb(var(--surface))]">
                  <th className="w-[11%] px-3 py-3 text-left text-[13px] font-semibold text-slate-600 bg-transparent">
                    Date
                  </th>
                  <th className="w-[15%] px-3 py-3 text-left text-[13px] font-semibold text-slate-600 bg-transparent">
                    Group
                  </th>
                  <th className="w-[10%] px-3 py-3 text-left text-[13px] font-semibold text-slate-600 bg-transparent">
                    Subject
                  </th>
                  <th className="w-[14%] px-3 py-3 text-left text-[13px] font-semibold text-slate-600 bg-transparent">
                    Member
                  </th>
                  <th className="w-[21%] px-3 py-3 text-left text-[13px] font-semibold text-slate-600 bg-transparent">
                    Classwork
                  </th>
                  <th className="w-[21%] px-3 py-3 text-left text-[13px] font-semibold text-slate-600 bg-transparent">
                    Homework
                  </th>
                  {hasRemarks && (
                    <th className="w-[16%] px-3 py-3 text-left text-[13px] font-semibold text-slate-600 bg-transparent">
                      Remarks
                    </th>
                  )}
                  <th className="w-[7%] px-3 py-3 text-center text-[13px] font-semibold text-slate-600 bg-transparent">
                    Edit
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr
                    key={row.key}
                    className="border-b border-slate-100 hover:bg-slate-50/70 align-top"
                  >
                    <td className="px-3 py-3 text-[13px]">{row.dateLabel}</td>
                    <td className="px-3 py-3 text-[13px]">
                      {row.groupLabel || "—"}
                    </td>
                    <td className="px-3 py-3 text-[13px]">{row.subjectName}</td>
                    <td className="px-3 py-3 text-[13px]">{row.memberName}</td>
                    <td className="px-3 py-3">
                      {row.classworkText ||
                      hasEntryAttachments(row.classworkEntries) ? (
                        <button
                          type="button"
                          title={row.classworkText || "View attachment"}
                          onClick={() => setViewRowKey(row.key)}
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
                          onClick={() => setViewRowKey(row.key)}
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
                            onClick={() => setViewRowKey(row.key)}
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
                    <td className="px-3 py-3 text-center">
                      <button
                        type="button"
                        onClick={() => openEditForRow(row)}
                        title="Edit classwork, homework or remarks"
                        aria-label="Edit diary row"
                        className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-slate-600 hover:text-[#099743] hover:bg-green-50 border border-slate-200 bg-white transition-colors"
                      >
                        <FaPencilAlt size={13} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Diary details modal — same single popup as parent login */}
      {viewRow && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          onClick={() => setViewRowKey(null)}
        >
          <div
            className="w-full max-w-3xl max-h-[85vh] overflow-y-auto rounded-lg bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
              <h3 className="font-semibold text-slate-800">Diary details</h3>
              <button
                type="button"
                onClick={() => setViewRowKey(null)}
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
                  <AttachmentLinks entries={viewRow.classworkEntries} />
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
                  {viewRow.dueDate && (
                    <p className="mt-1 text-xs text-amber-700 font-medium">
                      Due date:{" "}
                      {fmtShort(
                        startOfDay(new Date(`${viewRow.dueDate}T00:00:00`)),
                      )}
                    </p>
                  )}
                  <AttachmentLinks entries={viewRow.homeworkEntries} />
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
                  <AttachmentLinks entries={viewRow.remarkEntries} />
                </div>
              )}
            </div>

            <div className="border-t border-slate-200 px-4 py-3 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => openEditForRow(viewRow)}
                className="flex items-center gap-1.5 rounded bg-[#099743] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#08853b]"
              >
                <FaPencilAlt size={11} /> Edit
              </button>
              <button
                type="button"
                onClick={() => setViewRowKey(null)}
                className="rounded bg-slate-700 px-4 py-1.5 text-xs font-semibold text-white"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit pencil modal */}
      {editRow && (
        <EditDiaryModal
          key={editRow.key}
          row={editRow}
          onClose={() => setEditRowKey(null)}
          onSaved={async (savedDate) => {
            ensureDateInRange(savedDate);
            await fetchDiary();
          }}
        />
      )}

      {/* Add diary modal */}
      {showAdd && (
        <AddDiaryModal
          classes={classes}
          teacherId={user?.teacher_id}
          initialClassId={addPreset.classId}
          initialSectionId={addPreset.sectionId}
          onClose={() => setShowAdd(false)}
          onSaved={async (savedDate) => {
            ensureDateInRange(savedDate);
            await fetchDiary();
          }}
        />
      )}
    </div>
  );
}
