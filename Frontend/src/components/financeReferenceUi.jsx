import React, { useEffect, useMemo, useState } from "react";
import { Download, Plus, Search, Trash2 } from "lucide-react";
import { toast } from "react-toastify";
import {
  FinanceButton,
  FinanceField,
  FinanceModal,
  FinanceTable,
  financeFieldClass,
} from "./FinanceOfficeShell";
import { apiErrorMessage } from "../lib/financeApi";
import { downloadCsv, todayISO } from "../lib/financeHelpers";
import { nextFinanceId, useFinanceCollection } from "../lib/financeStore";

export const numeric = (value) => Number(value || 0) || 0;

export const textValue = (value, fallback = "—") => {
  if (value === undefined || value === null || value === "") return fallback;
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (Array.isArray(value)) return value.join(", ") || fallback;
  if (typeof value === "object") {
    return (
      value.name ||
      value.title ||
      value.label ||
      value.className ||
      value.studentName ||
      JSON.stringify(value)
    );
  }
  return String(value);
};

export const dateValue = (value) => {
  if (!value) return "—";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return String(value).slice(0, 10);
  return parsed.toISOString().slice(0, 10);
};

export function ReferencePanel({ title, description, actions, children }) {
  return (
    <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      {(title || actions?.length) && (
        <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            {title && (
              <h2 className="text-sm font-bold text-slate-900">{title}</h2>
            )}
            {description && (
              <p className="text-[11px] text-slate-500 mt-0.5">{description}</p>
            )}
          </div>
          {actions?.length ? (
            <div className="flex flex-wrap items-center gap-2">{actions}</div>
          ) : null}
        </div>
      )}
      <div className="p-4">{children}</div>
    </section>
  );
}

export function ReferenceConfirmModal({
  open,
  title,
  description,
  confirmLabel = "Confirm",
  requireReason = false,
  reasonLabel = "Reason",
  onClose,
  onConfirm,
}) {
  const [reason, setReason] = useState("");

  useEffect(() => {
    if (open) setReason("");
  }, [open]);

  return (
    <FinanceModal
      open={open}
      title={title}
      description={description}
      onClose={onClose}
      footer={
        <FinanceButton
          variant="danger"
          disabled={requireReason && !reason.trim()}
          onClick={() => onConfirm(reason.trim())}
        >
          {confirmLabel}
        </FinanceButton>
      }
    >
      {requireReason && (
        <FinanceField label={reasonLabel} required>
          <textarea
            rows={3}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder="Enter an auditable reason..."
            className={financeFieldClass}
          />
        </FinanceField>
      )}
    </FinanceModal>
  );
}

function fieldDefault(field) {
  if (field.default !== undefined) return field.default;
  if (field.type === "checkbox") return false;
  if (field.type === "date") return todayISO();
  if (field.type === "number") return 0;
  return "";
}

function normaliseRecord(draft, fields, id) {
  const record = { ...draft, id: draft.id || id };
  fields.forEach((field) => {
    if (field.type === "number") record[field.key] = numeric(draft[field.key]);
    if (field.type === "checkbox") record[field.key] = Boolean(draft[field.key]);
    if (["text", "textarea", "select", "date"].includes(field.type || "text")) {
      record[field.key] = String(draft[field.key] ?? "");
    }
  });
  return record;
}

export function ReferenceCollectionManager({
  title,
  description,
  storageKey,
  seed = [],
  idPrefix = "ref",
  fields = [],
  columns,
  searchPlaceholder = "Search records...",
  noAdd = false,
  noDelete = false,
  noExport = false,
  emptyMessage = "No records found.",
  toolbar,
}) {
  const normalizedFields = useMemo(
    () => fields.map((field) => ({ type: "text", ...field })),
    [fields],
  );
  const [rows, setRows] = useFinanceCollection(storageKey, seed);
  const [query, setQuery] = useState("");
  const [draft, setDraft] = useState(null);
  const [editingId, setEditingId] = useState("");
  const [pendingDelete, setPendingDelete] = useState(null);

  const displayColumns = useMemo(() => {
    if (columns?.length) return columns;
    return normalizedFields.slice(0, 5).map((field) => ({
      key: field.key,
      label: field.label || field.key,
    }));
  }, [columns, normalizedFields]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return rows;
    return rows.filter((row) =>
      JSON.stringify(row).toLowerCase().includes(needle),
    );
  }, [query, rows]);

  const openAdd = () => {
    const next = {};
    normalizedFields.forEach((field) => {
      next[field.key] = fieldDefault(field);
    });
    setEditingId("");
    setDraft(next);
  };

  const openEdit = (row) => {
    const next = {};
    normalizedFields.forEach((field) => {
      next[field.key] = row[field.key] ?? fieldDefault(field);
    });
    setEditingId(String(row.id));
    setDraft({ ...next, id: row.id });
  };

  const save = () => {
    if (!draft) return;
    for (const field of normalizedFields) {
      if (!field.required) continue;
      const value = draft[field.key];
      if (
        field.type === "checkbox" ||
        field.type === "number" ||
        field.type === "date"
      ) {
        continue;
      }
      if (!String(value ?? "").trim()) {
        toast.warning(`${field.label || field.key} is required.`);
        return;
      }
    }
    const record = normaliseRecord(draft, normalizedFields, nextFinanceId(idPrefix));
    if (editingId) {
      setRows((current) =>
        current.map((row) =>
          String(row.id) === editingId ? { ...row, ...record, id: row.id } : row,
        ),
      );
      toast.success("Record updated.");
    } else {
      setRows((current) => [record, ...current]);
      toast.success("Record added.");
    }
    setDraft(null);
    setEditingId("");
  };

  const confirmDelete = (reason) => {
    if (!pendingDelete) return;
    setRows((current) =>
      current.filter((row) => String(row.id) !== String(pendingDelete.id)),
    );
    setPendingDelete(null);
    toast.success(
      `Record removed${reason ? " with audit reason" : ""}.`,
    );
  };

  const exportRows = () => {
    downloadCsv(
      `${storageKey}-${todayISO()}.csv`,
      displayColumns.map((column) => column.label),
      filtered.map((row) =>
        displayColumns.map((column) => textValue(row[column.key])),
      ),
    );
    toast.success("CSV exported.");
  };

  return (
    <ReferencePanel
      title={title}
      description={description}
      actions={[
        ...(toolbar || []),
        !noExport ? (
          <FinanceButton key="export" variant="secondary" onClick={exportRows}>
            <Download size={13} /> Export
          </FinanceButton>
        ) : null,
        !noAdd ? (
          <FinanceButton key="add" onClick={openAdd}>
            <Plus size={13} /> Add New
          </FinanceButton>
        ) : null,
      ].filter(Boolean)}
    >
      <div className="relative mb-3 max-w-sm">
        <Search
          size={13}
          className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
        />
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={searchPlaceholder}
          className={`${financeFieldClass} pl-8`}
        />
      </div>

      <FinanceTable headers={[...displayColumns.map((c) => c.label), ...(!noDelete ? ["Action"] : [])]}>
        {filtered.length ? (
          filtered.map((row) => (
            <tr key={row.id || JSON.stringify(row)}>
              {displayColumns.map((column, index) => (
                <td key={`${column.key}-${index}`} className="px-3 py-2.5">
                  {column.render
                    ? column.render(row)
                    : textValue(row[column.key])}
                </td>
              ))}
              {!noDelete && (
                <td className="px-3 py-2.5">
                  <div className="flex items-center gap-1.5">
                    <FinanceButton
                      variant="secondary"
                      onClick={() => openEdit(row)}
                    >
                      Edit
                    </FinanceButton>
                    <FinanceButton
                      variant="danger"
                      onClick={() => setPendingDelete(row)}
                    >
                      <Trash2 size={12} /> Delete
                    </FinanceButton>
                  </div>
                </td>
              )}
            </tr>
          ))
        ) : (
          <tr>
            <td
              colSpan={displayColumns.length + (!noDelete ? 1 : 0)}
              className="px-3 py-8 text-center text-slate-400"
            >
              {emptyMessage}
            </td>
          </tr>
        )}
      </FinanceTable>

      <FinanceModal
        open={Boolean(draft)}
        title={editingId ? "Update record" : "Add record"}
        description={title}
        onClose={() => {
          setDraft(null);
          setEditingId("");
        }}
        footer={
          <FinanceButton onClick={save}>
            {editingId ? "Update" : "Save"}
          </FinanceButton>
        }
      >
        {normalizedFields.map((field) => (
          <FinanceField
            key={field.key}
            label={field.label || field.key}
            required={field.required}
            hint={field.hint}
          >
            {field.type === "select" ? (
              <select
                value={draft?.[field.key] ?? ""}
                onChange={(event) =>
                  setDraft((current) => ({
                    ...current,
                    [field.key]: event.target.value,
                  }))
                }
                className={financeFieldClass}
              >
                <option value="">Select</option>
                {(field.options || []).map((option) => (
                  <option
                    key={typeof option === "object" ? option.value : option}
                    value={typeof option === "object" ? option.value : option}
                  >
                    {typeof option === "object" ? option.label : option}
                  </option>
                ))}
              </select>
            ) : field.type === "textarea" ? (
              <textarea
                rows={field.rows || 3}
                value={draft?.[field.key] ?? ""}
                onChange={(event) =>
                  setDraft((current) => ({
                    ...current,
                    [field.key]: event.target.value,
                  }))
                }
                className={financeFieldClass}
              />
            ) : field.type === "checkbox" ? (
              <input
                type="checkbox"
                checked={Boolean(draft?.[field.key])}
                onChange={(event) =>
                  setDraft((current) => ({
                    ...current,
                    [field.key]: event.target.checked,
                  }))
                }
                className="h-4 w-4 accent-[#4834b8]"
              />
            ) : (
              <input
                type={field.type === "number" ? "number" : field.type === "date" ? "date" : "text"}
                value={draft?.[field.key] ?? ""}
                placeholder={field.placeholder || ""}
                min={field.min}
                onChange={(event) =>
                  setDraft((current) => ({
                    ...current,
                    [field.key]: event.target.value,
                  }))
                }
                className={financeFieldClass}
              />
            )}
          </FinanceField>
        ))}
      </FinanceModal>

      <ReferenceConfirmModal
        open={Boolean(pendingDelete)}
        title="Confirm delete"
        description={`Remove “${textValue(
          pendingDelete?.title ||
            pendingDelete?.name ||
            pendingDelete?.id,
          "this record",
        )}” from the register?`}
        confirmLabel="Delete record"
        requireReason
        onClose={() => setPendingDelete(null)}
        onConfirm={confirmDelete}
      />
    </ReferencePanel>
  );
}

export function ReferenceStudentPicker({
  students = [],
  value,
  onChange,
  label = "Student",
}) {
  const [query, setQuery] = useState("");
  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return students;
    return students.filter((student) =>
      [
        student.fullName,
        student.name,
        student.admissionNumber,
        student.studentId,
        student.mobile,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(needle),
    );
  }, [query, students]);

  return (
    <div className="space-y-1.5">
      <FinanceField label={label} required>
        <select
          value={value || ""}
          onChange={(event) => onChange(event.target.value)}
          className={financeFieldClass}
        >
          <option value="">Select student</option>
          {filtered.map((student) => (
            <option key={student._id} value={student._id}>
              {student.fullName || student.name || "Student"} ·{" "}
              {student.admissionNumber || student.studentId || "—"}
            </option>
          ))}
        </select>
      </FinanceField>
      <div className="relative">
        <Search
          size={12}
          className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
        />
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Filter students by name, admission no or mobile"
          className={`${financeFieldClass} pl-8`}
        />
      </div>
    </div>
  );
}

export async function safeRequest(task, successMessage) {
  try {
    const result = await task();
    if (successMessage) toast.success(successMessage);
    return result;
  } catch (error) {
    toast.error(apiErrorMessage(error, "Request failed."));
    return null;
  }
}
