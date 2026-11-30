import React, { useCallback, useEffect, useState } from "react";
import { toast } from "react-toastify";
import { Eye, Pencil, Plus, Send, Trash2 } from "lucide-react";
import { feeNewApi } from "../lib/feeNewApi";
import { useFeeNewList } from "../lib/feeNewHooks";
import {
  feeNewFieldClass,
  FeeNewButton,
  FeeNewCard,
  FeeNewConfirm,
  FeeNewField,
  FeeNewModal,
  FeeNewPill,
  FeeNewState,
  FeeNewTable,
} from "./FeeNewUI";
import {
  findById,
  formatPaise,
  headLabel,
  idOf,
  isValidDateOrder,
  labelFor,
  paiseToRupees,
  rupeesToPaise,
  statusTone,
  studentLabel,
} from "../lib/feeNewUtils";
import {
  DEFAULT_FEE_PAYMENT_MODES,
  SUPPORTED_FEE_PAYMENT_MODES,
  feePaymentModeLabel,
  normalizeFeePaymentModes,
} from "../lib/feePaymentModes";

export const CONFIG_SCREENS = [
  { key: "categories", label: "Fee Categories" },
  { key: "payment-modes", label: "Payment Modes" },
  { key: "heads", label: "Fee Heads" },
  { key: "structure", label: "Fee Structure" },
  { key: "plans", label: "Installment Plans" },
  { key: "discounts", label: "Discount Rules" },
  { key: "enrollments", label: "Transport/Hostel Enrollment" },
];

function RowActions({ onView, onEdit, onDelete }) {
  return (
    <div className="flex items-center gap-1">
      {onView && (
        <FeeNewButton size="sm" title="View" onClick={onView}>
          <Eye size={13} />
        </FeeNewButton>
      )}
      {onEdit && (
        <FeeNewButton size="sm" title="Edit" onClick={onEdit}>
          <Pencil size={13} />
        </FeeNewButton>
      )}
      {onDelete && (
        <FeeNewButton size="sm" variant="danger" title="Delete" onClick={onDelete}>
          <Trash2 size={13} />
        </FeeNewButton>
      )}
    </div>
  );
}

const ADD_NEW_CATEGORY = "__add_new_category__";

function FeeCategorySelect({ value, onChange, categories = [], blankLabel = "Select category" }) {
  const [options, setOptions] = useState(categories);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);

  // Keep locally added categories visible without reloading the page/meta.
  useEffect(() => {
    setOptions((current) => {
      const byId = new Map(current.map((item) => [idOf(item), item]));
      categories.forEach((item) => byId.set(idOf(item), item));
      return [...byId.values()];
    });
  }, [categories]);

  const cancel = () => {
    setName("");
    setAdding(false);
  };

  const create = async () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    setBusy(true);
    try {
      const body = await feeNewApi.createCategory({
        name: trimmed,
        description: "Added from fee configuration",
        active: true,
      });
      const created = body?.data;
      if (created) {
        setOptions((current) =>
          current.some((item) => idOf(item) === idOf(created))
            ? current
            : [...current, created],
        );
        onChange(idOf(created));
      }
      toast.success(`Category “${trimmed}” added for this school`);
      setName("");
      setAdding(false);
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy(false);
    }
  };

  if (adding) {
    return (
      <div className="flex items-center gap-2">
        <input
          autoFocus
          className={feeNewFieldClass}
          value={name}
          placeholder="New category name"
          onChange={(event) => setName(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              create();
            }
            if (event.key === "Escape") cancel();
          }}
        />
        <FeeNewButton size="sm" variant="primary" disabled={busy || !name.trim()} onClick={create}>
          {busy ? "Adding…" : "Add"}
        </FeeNewButton>
        <FeeNewButton size="sm" onClick={cancel}>
          Cancel
        </FeeNewButton>
      </div>
    );
  }

  return (
    <select
      className={feeNewFieldClass}
      value={value}
      onChange={(event) => {
        if (event.target.value === ADD_NEW_CATEGORY) setAdding(true);
        else onChange(event.target.value);
      }}
    >
      <option value="">{blankLabel}</option>
      {options.map((category) => (
        <option key={idOf(category)} value={idOf(category)}>
          {category.name}
        </option>
      ))}
      <option value={ADD_NEW_CATEGORY}>+ Add new category</option>
    </select>
  );
}

function useCrudState() {
  const [editing, setEditing] = useState(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmRow, setConfirmRow] = useState(null);
  return { editing, setEditing, open, setOpen, busy, setBusy, confirmRow, setConfirmRow };
}

function CategoriesScreen({ meta, refreshMeta }) {
  const loader = useCallback(() => feeNewApi.listCategories(), []);
  const { rows, loading, reload } = useFeeNewList(loader);
  const crud = useCrudState();
  const [form, setForm] = useState({ name: "", code: "", active: true });

  const openForm = (row) => {
    setForm({
      name: row?.name || "",
      code: row?.code || "",
      active: row ? Boolean(row.active) : true,
    });
    crud.setEditing(row || null);
    crud.setOpen(true);
  };

  const submit = async (event) => {
    event.preventDefault();
    if (!form.name.trim() || !form.code.trim()) {
      toast.error("Category name and code are required");
      return;
    }
    crud.setBusy(true);
    try {
      const payload = {
        name: form.name.trim(),
        code: form.code.trim(),
        active: Boolean(form.active),
      };
      if (crud.editing) await feeNewApi.updateCategory(idOf(crud.editing), payload);
      else await feeNewApi.createCategory(payload);
      toast.success(crud.editing ? "Fee category updated" : "Fee category created");
      crud.setOpen(false);
      await Promise.all([reload(), refreshMeta?.()]);
    } catch (error) {
      toast.error(error.message);
    } finally {
      crud.setBusy(false);
    }
  };

  const remove = async () => {
    crud.setBusy(true);
    try {
      await feeNewApi.deleteCategory(idOf(crud.confirmRow));
      toast.success("Fee category deleted");
      crud.setConfirmRow(null);
      await Promise.all([reload(), refreshMeta?.()]);
    } catch (error) {
      toast.error(error.message);
    } finally {
      crud.setBusy(false);
    }
  };

  return (
    <FeeNewCard
      title="Fee Categories"
      description="School-wide classification. Tution, Transport and Hostel are available by default; new categories apply to the whole school."
      actions={
        <FeeNewButton variant="primary" onClick={() => openForm(null)}>
          <Plus size={14} /> Add Category
        </FeeNewButton>
      }
    >
      <FeeNewTable headers={["Name", "Code", "Status", "Actions"]}>
        {rows.map((row) => (
          <tr key={idOf(row)} className="hover:bg-slate-50/60">
            <td className="px-3 py-2.5 font-semibold text-slate-800">{row.name}</td>
            <td className="px-3 py-2.5 text-slate-500">{row.code}</td>
            <td className="px-3 py-2.5">
              <FeeNewPill tone={row.active === false ? "slate" : "green"}>
                {row.active === false ? "Inactive" : "Active"}
              </FeeNewPill>
            </td>
            <td className="px-3 py-2.5">
              <RowActions
                onEdit={() => openForm(row)}
                onDelete={() => crud.setConfirmRow(row)}
              />
            </td>
          </tr>
        ))}
      </FeeNewTable>
      <FeeNewState loading={loading} empty={!loading && rows.length === 0} />

      <FeeNewModal
        open={crud.open}
        title={crud.editing ? "Edit Fee Category" : "New Fee Category"}
        onClose={() => crud.setOpen(false)}
        width="max-w-md"
        footer={
          <>
            <FeeNewButton onClick={() => crud.setOpen(false)}>Cancel</FeeNewButton>
            <FeeNewButton type="submit" variant="primary" disabled={crud.busy} form="fee-new-category-form">
              {crud.busy ? "Saving…" : "Save"}
            </FeeNewButton>
          </>
        }
      >
        <form id="fee-new-category-form" onSubmit={submit} className="grid gap-3">
          <FeeNewField label="Name" required>
            <input
              className={feeNewFieldClass}
              value={form.name}
              onChange={(event) => setForm({ ...form, name: event.target.value })}
              placeholder="e.g. Academic"
            />
          </FeeNewField>
          <FeeNewField label="Code" required>
            <input
              className={feeNewFieldClass}
              value={form.code}
              onChange={(event) => setForm({ ...form, code: event.target.value })}
              placeholder="e.g. ACA"
            />
          </FeeNewField>
          <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
            <input
              type="checkbox"
              className="accent-[#4834b8]"
              checked={form.active}
              onChange={(event) => setForm({ ...form, active: event.target.checked })}
            />
            Active
          </label>
        </form>
      </FeeNewModal>

      <FeeNewConfirm
        open={Boolean(crud.confirmRow)}
        title="Delete fee category?"
        message={`Delete “${crud.confirmRow?.name || ""}”? This cannot be undone.`}
        confirmLabel="Delete"
        busy={crud.busy}
        onClose={() => crud.setConfirmRow(null)}
        onConfirm={remove}
      />
    </FeeNewCard>
  );
}

function HeadsScreen({ meta, refreshMeta }) {
  const loader = useCallback(() => feeNewApi.listHeads(), []);
  const { rows, loading, reload } = useFeeNewList(loader);
  const crud = useCrudState();
  const empty = {
    name: "",
    categoryId: "",
    appliesTo: "All",
    collectionType: "Recurring",
    isRefundable: false,
    active: true,
  };
  const [form, setForm] = useState(empty);

  const openForm = (row) => {
    setForm(
      row
        ? {
            name: row.name || "",
            categoryId: idOf(row.categoryId),
            appliesTo: row.appliesTo || "All",
            collectionType: row.collectionType || "Recurring",
            isRefundable: Boolean(row.isRefundable),
            active: row.active !== false,
          }
        : empty,
    );
    crud.setEditing(row || null);
    crud.setOpen(true);
  };

  const submit = async (event) => {
    event.preventDefault();
    if (!form.name.trim() || !form.categoryId) {
      toast.error("Name and fee category are required");
      return;
    }
    crud.setBusy(true);
    try {
      const payload = {
        name: form.name.trim(),
        categoryId: form.categoryId,
        appliesTo: form.appliesTo,
        collectionType: form.collectionType,
        isRefundable: Boolean(form.isRefundable),
        active: Boolean(form.active),
      };
      if (crud.editing) await feeNewApi.updateHead(idOf(crud.editing), payload);
      else await feeNewApi.createHead(payload);
      toast.success(crud.editing ? "Fee head updated" : "Fee head created");
      crud.setOpen(false);
      await Promise.all([reload(), refreshMeta?.()]);
    } catch (error) {
      toast.error(error.message);
    } finally {
      crud.setBusy(false);
    }
  };

  const remove = async () => {
    crud.setBusy(true);
    try {
      await feeNewApi.deleteHead(idOf(crud.confirmRow));
      toast.success("Fee head deleted");
      crud.setConfirmRow(null);
      await Promise.all([reload(), refreshMeta?.()]);
    } catch (error) {
      toast.error(error.message);
    } finally {
      crud.setBusy(false);
    }
  };

  return (
    <FeeNewCard
      title="Fee Heads"
      description="Charge heads linked to a school-wide fee category. Transport/Hostel categories enable service-linked dues."
      actions={
        <FeeNewButton variant="primary" onClick={() => openForm(null)}>
          <Plus size={14} /> Add Head
        </FeeNewButton>
      }
    >
      <FeeNewTable headers={["Head", "Fee Category", "Applies To", "Collection Type", "Refundable", "Active", "Actions"]}>
        {rows.map((row) => (
          <tr key={idOf(row)} className="hover:bg-slate-50/60">
            <td className="px-3 py-2.5 font-semibold text-slate-800">{row.name}</td>
            <td className="px-3 py-2.5 text-slate-600">
              {row.categoryName || labelFor(meta.categories, row.categoryId)}
            </td>
            <td className="px-3 py-2.5">{row.appliesTo || "All"}</td>
            <td className="px-3 py-2.5">
              <FeeNewPill tone={row.collectionType === "One Time" ? "amber" : "indigo"}>
                {row.collectionType || "Recurring"}
              </FeeNewPill>
            </td>
            <td className="px-3 py-2.5">{row.isRefundable ? "Yes" : "No"}</td>
            <td className="px-3 py-2.5">
              <FeeNewPill tone={statusTone(row.active === false ? "inactive" : "active")}>
                {row.active === false ? "Inactive" : "Active"}
              </FeeNewPill>
            </td>
            <td className="px-3 py-2.5">
              <RowActions
                onEdit={() => openForm(row)}
                onDelete={() => crud.setConfirmRow(row)}
              />
            </td>
          </tr>
        ))}
      </FeeNewTable>
      <FeeNewState loading={loading} empty={!loading && rows.length === 0} />

      <FeeNewModal
        open={crud.open}
        title={crud.editing ? "Edit Fee Head" : "New Fee Head"}
        onClose={() => crud.setOpen(false)}
        width="max-w-3xl"
        footer={
          <>
            <FeeNewButton onClick={() => crud.setOpen(false)}>Cancel</FeeNewButton>
            <FeeNewButton type="submit" variant="primary" disabled={crud.busy} form="fee-new-head-form">
              {crud.busy ? "Saving…" : "Save"}
            </FeeNewButton>
          </>
        }
      >
        <form id="fee-new-head-form" onSubmit={submit} className="grid sm:grid-cols-2 gap-3">
          <FeeNewField label="Name" required>
            <input className={feeNewFieldClass} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} />
          </FeeNewField>
          <FeeNewField label="Fee Category" required hint="New categories are available across this school.">
            <FeeCategorySelect
              value={form.categoryId}
              onChange={(categoryId) => setForm({ ...form, categoryId })}
              categories={meta.categories}
            />
          </FeeNewField>
          <FeeNewField label="Applies To">
            <select className={feeNewFieldClass} value={form.appliesTo} onChange={(event) => setForm({ ...form, appliesTo: event.target.value })}>
              {["All", "New", "Old"].map((value) => <option key={value}>{value}</option>)}
            </select>
          </FeeNewField>
          <FeeNewField label="Collection Type" hint="One Time heads (e.g. registration fee) are collected in installment 1 only.">
            <select className={feeNewFieldClass} value={form.collectionType} onChange={(event) => setForm({ ...form, collectionType: event.target.value })}>
              <option value="Recurring">Recurring</option>
              <option value="One Time">One Time</option>
            </select>
          </FeeNewField>
          <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
            <input type="checkbox" className="accent-[#4834b8]" checked={form.isRefundable} onChange={(event) => setForm({ ...form, isRefundable: event.target.checked })} />
            Is Refundable
          </label>
          <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
            <input type="checkbox" className="accent-[#4834b8]" checked={form.active} onChange={(event) => setForm({ ...form, active: event.target.checked })} />
            Active
          </label>
        </form>
      </FeeNewModal>

      <FeeNewConfirm
        open={Boolean(crud.confirmRow)}
        title="Delete fee head?"
        message={`Delete “${crud.confirmRow?.name || ""}”?`}
        confirmLabel="Delete"
        busy={crud.busy}
        onClose={() => crud.setConfirmRow(null)}
        onConfirm={remove}
      />
    </FeeNewCard>
  );
}

const STRUCTURE_FREQUENCIES = [
  { value: "annually", label: "Annually", count: 1 },
  { value: "half-yearly", label: "Half-yearly", count: 2 },
  { value: "quarterly", label: "Quarterly", count: 4 },
  { value: "monthly", label: "Monthly", count: 12 },
];
const STRUCTURE_FREQUENCY_COUNT = Object.fromEntries(
  STRUCTURE_FREQUENCIES.map((item) => [item.value, item.count]),
);
const LATE_FEE_FREQUENCIES = ["daily", "weekly", "monthly"];
function ClassChecklist({ classes = [], selectedIds = [], onChange, emptyText }) {
  const selected = selectedIds.map(String);
  const toggle = (classId) =>
    onChange(
      selected.includes(classId)
        ? selected.filter((item) => item !== classId)
        : [...selected, classId],
    );

  return (
    <div className="max-h-40 overflow-y-auto rounded-lg border border-slate-200 bg-white p-2">
      {classes.length === 0 && (
        <p className="px-1 py-2 text-[11px] text-slate-400">
          {emptyText || "No classes available."}
        </p>
      )}
      <div className="space-y-0.5">
        {classes.map((item) => {
          const classId = idOf(item);
          return (
            <label
              key={classId}
              className="flex cursor-pointer items-center gap-2 rounded px-1 py-1 text-[11px] text-slate-700 hover:bg-slate-50"
            >
              <input
                type="checkbox"
                className="accent-[#4834b8]"
                checked={selected.includes(classId)}
                onChange={() => toggle(classId)}
              />
              <span>{item.className || item.name || classId}</span>
            </label>
          );
        })}
      </div>
    </div>
  );
}

async function buildStructureTarget(form) {
  const target = form.target || {};
  if (target.mode === "group") {
    if (!target.groupId) throw new Error("Select a fee group");
    return { targetType: "group", groupId: target.groupId, classId: "" };
  }

  const classIds = (target.classIds || []).map(String).filter(Boolean);
  if (!classIds.length) throw new Error("Select at least one class");
  if (classIds.length === 1) {
    return { targetType: "class", classId: classIds[0], groupId: "" };
  }

  const name =
    (target.groupName || "").trim() || `${form.name.trim() || "Fee"} Group`;
  const body = await feeNewApi.createGroup({
    name,
    classIds,
    description: "Created from fee structure",
    active: true,
  });
  const group = body?.data;
  if (!group) throw new Error("Fee group could not be created");
  return { targetType: "group", groupId: idOf(group), classId: "" };
}

function ClassGroupPicker({ value, onChange, classes = [], groups = [] }) {
  const target = value || {
    mode: "class",
    classIds: [],
    groupId: "",
    groupName: "",
  };
  const [localGroups, setLocalGroups] = useState(groups);
  const [newGroupName, setNewGroupName] = useState("");
  const [newGroupClassIds, setNewGroupClassIds] = useState([]);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    setLocalGroups((current) => {
      const byId = new Map(current.map((item) => [idOf(item), item]));
      groups.forEach((item) => byId.set(idOf(item), item));
      return [...byId.values()];
    });
  }, [groups]);

  const mode = target.mode || "class";
  const patch = (changes) => onChange({ ...target, ...changes });

  const modeButton = (nextMode, label) => (
    <FeeNewButton
      size="sm"
      variant={mode === nextMode ? "primary" : "secondary"}
      onClick={() => patch({ mode: nextMode })}
    >
      {label}
    </FeeNewButton>
  );

  const createGroup = async () => {
    const trimmed = newGroupName.trim();
    if (!trimmed) {
      toast.error("Enter a name for the new fee group");
      return;
    }
    if (!newGroupClassIds.length) {
      toast.error("Select at least one class for the new group");
      return;
    }
    setCreating(true);
    try {
      const body = await feeNewApi.createGroup({
        name: trimmed,
        classIds: newGroupClassIds,
        description: "Added from fee structure",
        active: true,
      });
      const created = body?.data;
      if (created) {
        setLocalGroups((current) =>
          current.some((item) => idOf(item) === idOf(created))
            ? current
            : [...current, created],
        );
        onChange({
          mode: "group",
          classIds: [],
          groupId: idOf(created),
          groupName: "",
        });
      }
      toast.success(`Group “${trimmed}” created for this school`);
      setNewGroupName("");
      setNewGroupClassIds([]);
    } catch (error) {
      toast.error(error.message);
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-2">
      <div className="flex flex-wrap items-center gap-1.5">
        {modeButton("class", "Select classes")}
        {modeButton("group", "Existing group")}
        {modeButton("new-group", "Create new group")}
      </div>

      {mode === "class" && (
        <div className="space-y-2">
          <ClassChecklist
            classes={classes}
            selectedIds={target.classIds || []}
            onChange={(classIds) => patch({ classIds })}
          />
          <p className="text-[10px] text-slate-500">
            Select one class to target it directly, or several classes to create one fee group for them.
          </p>
          {(target.classIds || []).length > 1 && (
            <FeeNewField
              label="Fee group name"
              hint="Leave blank to use the structure name followed by “Group”."
            >
              <input
                className={feeNewFieldClass}
                value={target.groupName || ""}
                onChange={(event) => patch({ groupName: event.target.value })}
                placeholder="e.g. 9-12 Boarding"
              />
            </FeeNewField>
          )}
        </div>
      )}

      {mode === "group" && (
        <div className="space-y-1">
          <select
            className={feeNewFieldClass}
            value={target.groupId || ""}
            onChange={(event) => patch({ groupId: event.target.value })}
          >
            <option value="">Select fee group</option>
            {localGroups.map((item) => (
              <option key={idOf(item)} value={idOf(item)}>
                {item.name}
              </option>
            ))}
          </select>
          {localGroups.length === 0 && (
            <p className="text-[10px] text-slate-400">
              No fee groups yet. Use “Create new group” or select multiple classes.
            </p>
          )}
        </div>
      )}

      {mode === "new-group" && (
        <div className="space-y-2">
          <FeeNewField label="Group name" required>
            <input
              autoFocus
              className={feeNewFieldClass}
              value={newGroupName}
              onChange={(event) => setNewGroupName(event.target.value)}
              placeholder="e.g. 9-12 Boarding"
            />
          </FeeNewField>
          <ClassChecklist
            classes={classes}
            selectedIds={newGroupClassIds}
            onChange={setNewGroupClassIds}
          />
          <p className="text-[10px] text-slate-500">
            Select at least one class this group covers. Click again to deselect.
          </p>
          <div className="flex items-center gap-2">
            <FeeNewButton
              size="sm"
              variant="primary"
              disabled={
                creating || !newGroupName.trim() || newGroupClassIds.length === 0
              }
              onClick={createGroup}
            >
              {creating ? "Creating…" : "Create group"}
            </FeeNewButton>
            <FeeNewButton
              size="sm"
              onClick={() => {
                setNewGroupName("");
                setNewGroupClassIds([]);
                patch({ mode: "class" });
              }}
            >
              Cancel
            </FeeNewButton>
          </div>
        </div>
      )}
    </div>
  );
}

function installmentAmountPaise(line, oneTime) {
  const total = rupeesToPaise(line.amountRupees);
  if (oneTime) return total;
  const count = STRUCTURE_FREQUENCY_COUNT[line.frequency] || 1;
  return Math.floor(total / count);
}

const emptyStructureLine = {
  headId: "",
  amountRupees: "",
  frequency: "quarterly",
  dueDay: "",
  lateFee: "no",
  lateFeeAmountRupees: "",
  lateFeeFrequency: "monthly",
};

function nextDraftName(baseName, rows = []) {
  const base = String(baseName || "Fee Structure").trim() || "Fee Structure";
  const taken = new Set(
    rows.map((row) => String(row?.name || "").trim().toLowerCase()),
  );
  if (!taken.has(base.toLowerCase())) return base;
  for (let revision = 2; revision < 1000; revision += 1) {
    const candidate = `${base} (Rev ${revision})`;
    if (!taken.has(candidate.toLowerCase())) return candidate;
  }
  return `${base} (Rev ${Date.now()})`;
}

function StructureScreen({ meta, session, refreshMeta }) {
  const loader = useCallback(() => feeNewApi.listStructures(), []);
  const { rows, loading, reload } = useFeeNewList(loader);
  const crud = useCrudState();
  const [form, setForm] = useState(null);
  const [detail, setDetail] = useState(null);
  const [detailHeads, setDetailHeads] = useState([]);

  const formFromStructure = (data) => {
    const lines = (Array.isArray(data?.lines) ? data.lines : []).map((line) => ({
      headId: idOf(line.headId),
      amountRupees: String(paiseToRupees(line.amountPaise)),
      frequency:
        line.collectionType === "One Time" ? "" : line.frequency || "quarterly",
      dueDay: String(line.dueDay ?? ""),
      lateFee: line.lateFee?.enabled ? "yes" : "no",
      lateFeeAmountRupees: line.lateFee?.enabled
        ? String(paiseToRupees(line.lateFee.amountPaise))
        : "",
      lateFeeFrequency: line.lateFee?.frequency || "monthly",
    }));

    return {
      academicYear: data?.academicYear || session || "",
      target:
        data?.targetType === "group"
          ? {
              mode: "group",
              classIds: [],
              groupId: idOf(data.groupId),
              groupName: "",
            }
          : {
              mode: "class",
              classIds: [idOf(data.classId)].filter(Boolean),
              groupId: "",
              groupName: "",
            },
      name: data?.name || "",
      lines: lines.length ? lines : [{ ...emptyStructureLine }],
    };
  };

  const openForm = async (row = null) => {
    try {
      if (!row) {
        setForm({
          academicYear: session || "",
          target: {
            mode: "class",
            classIds: [],
            groupId: "",
            groupName: "",
          },
          name: "",
          lines: [{ ...emptyStructureLine }],
        });
        crud.setEditing(null);
        crud.setOpen(true);
        return;
      }

      const body = await feeNewApi.getStructure(idOf(row));
      const data = body?.data ?? body;
      setForm(formFromStructure(data));
      crud.setEditing(data);
      crud.setOpen(true);
    } catch (error) {
      toast.error(error.message);
    }
  };

  const edit = async (row) => {
    const isPublished = String(row.status || "").toLowerCase() === "published";
    if (!isPublished) {
      await openForm(row);
      return;
    }

    // Published versions are immutable. Clone into a new draft using the same
    // create endpoint, then let the user edit that draft before publishing.
    try {
      const structureBody = await feeNewApi.getStructure(idOf(row));
      const source = structureBody?.data ?? structureBody;
      const createdBody = await feeNewApi.createStructure({
        academicYear: source.academicYear || session || "",
        targetType: source.targetType,
        classId: idOf(source.classId),
        groupId: idOf(source.groupId),
        name: nextDraftName(source.name, rows),
        description: source.description || "",
        lines: (Array.isArray(source.lines) ? source.lines : []).map((line) => ({
          headId: idOf(line.headId),
          amountPaise: line.amountPaise,
          frequency: line.frequency,
          dueDay: line.dueDay,
          lateFee: line.lateFee,
        })),
      });
      const draft = createdBody?.data ?? createdBody;
      toast.info("Draft revision created. Save your changes, then publish it.");
      setForm(formFromStructure(draft));
      crud.setEditing(draft);
      crud.setOpen(true);
      await reload();
    } catch (error) {
      toast.error(error.message);
    }
  };

  const updateLine = (index, patch) =>
    setForm((current) => ({
      ...current,
      lines: current.lines.map((line, lineIndex) =>
        lineIndex === index ? { ...line, ...patch } : line,
      ),
    }));

  const selectHead = (index, headId) => {
    const head = findById(meta.heads, headId);
    const oneTime = head?.collectionType === "One Time";
    updateLine(index, {
      headId,
      frequency: oneTime ? "" : "quarterly",
    });
  };

  const targetLabel = (row) =>
    row?.targetType === "group"
      ? `Group: ${labelFor(meta.groups, row?.groupId)}`
      : `Class: ${labelFor(meta.classes, row?.classId)}`;

  const submit = async (event) => {
    event.preventDefault();
    const target = form.target || {};
    const selectedClassIds = (target.classIds || []).map(String).filter(Boolean);
    const hasTarget =
      target.mode === "group" ? Boolean(target.groupId) : selectedClassIds.length > 0;
    if (!form.name.trim() || !form.academicYear || !hasTarget) {
      toast.error("Fee Structure Name, Academic Year and Class/Group are required");
      return;
    }
    const duplicateName = rows.some(
      (row) =>
        idOf(row) !== idOf(crud.editing || {}) &&
        String(row.name || "").trim().toLowerCase() ===
          form.name.trim().toLowerCase(),
    );
    if (duplicateName) {
      toast.error("A fee structure with this name already exists");
      return;
    }
    const badLine = form.lines.find(
      (line) =>
        !line.headId ||
        Number(line.amountRupees) <= 0 ||
        !Number.isInteger(Number(line.dueDay)) ||
        Number(line.dueDay) < 1 ||
        Number(line.dueDay) > 31 ||
        (line.lateFee === "yes" && Number(line.lateFeeAmountRupees) <= 0),
    );
    if (badLine) {
      toast.error(
        "Every line needs a head, total amount, due day (1–31) and valid late fee",
      );
      return;
    }

    crud.setBusy(true);
    try {
      const payload = {
        academicYear: form.academicYear,
        ...(await buildStructureTarget(form)),
        name: form.name.trim(),
        lines: form.lines.map((line) => {
          const head = findById(meta.heads, line.headId);
          const oneTime = head?.collectionType === "One Time";
          return {
            headId: line.headId,
            amountPaise: rupeesToPaise(line.amountRupees),
            frequency: oneTime ? null : line.frequency,
            installmentAmountPaise: installmentAmountPaise(line, oneTime),
            dueDay: Number(line.dueDay),
            lateFee: {
              enabled: line.lateFee === "yes",
              amountPaise:
                line.lateFee === "yes"
                  ? rupeesToPaise(line.lateFeeAmountRupees)
                  : 0,
              frequency: line.lateFeeFrequency,
            },
          };
        }),
      };
      if (crud.editing) {
        await feeNewApi.updateStructure(idOf(crud.editing), payload);
        toast.success("Fee structure updated");
      } else {
        await feeNewApi.createStructure(payload);
        toast.success("Fee structure created");
      }
      crud.setOpen(false);
      await Promise.all([reload(), refreshMeta?.()]);
    } catch (error) {
      toast.error(error.message);
    } finally {
      crud.setBusy(false);
    }
  };

  const publish = async (row) => {
    crud.setBusy(true);
    try {
      await feeNewApi.publishStructure(idOf(row));
      toast.success("Fee structure published");
      await Promise.all([reload(), refreshMeta?.()]);
    } catch (error) {
      toast.error(error.message);
    } finally {
      crud.setBusy(false);
    }
  };

  const view = async (row) => {
    try {
      const body = await feeNewApi.getStructure(idOf(row));
      const data = body?.data ?? body;
      setDetail(data || row);

      // Refresh heads locally for the modal. Calling the parent refreshMeta
      // would toggle metaLoading and unmount this screen, closing the modal.
      setDetailHeads(Array.isArray(meta.heads) ? meta.heads : []);
      feeNewApi
        .getMeta()
        .then((metaBody) => {
          const heads = metaBody?.data?.heads ?? metaBody?.heads;
          if (Array.isArray(heads)) setDetailHeads(heads);
        })
        .catch(() => {});
    } catch (error) {
      toast.error(error.message);
    }
  };

  const detailLines = Array.isArray(detail?.lines) ? detail.lines : [];

  return (
    <FeeNewCard
      title="Fee Structure"
      description="Create a class or group structure with head-level totals, frequency, due dates and late fees, then publish it for assignment."
      actions={
        <FeeNewButton variant="primary" onClick={() => openForm()}>
          <Plus size={14} /> New Structure
        </FeeNewButton>
      }
    >
      <FeeNewTable headers={["Name", "Academic year", "Class / Group", "Lines", "Status", "Actions"]}>
        {rows.map((row) => (
          <tr key={idOf(row)} className="hover:bg-slate-50/60">
            <td className="px-3 py-2.5 font-semibold text-slate-800">{row.name}</td>
            <td className="px-3 py-2.5">{row.academicYear || "—"}</td>
            <td className="px-3 py-2.5">{targetLabel(row)}</td>
            <td className="px-3 py-2.5">{Array.isArray(row.lines) ? row.lines.length : "—"}</td>
            <td className="px-3 py-2.5">
              <FeeNewPill tone={statusTone(row.status || (row.isPublished ? "approved" : "draft"))}>
                {row.status || (row.isPublished ? "Published" : "Draft")}
              </FeeNewPill>
            </td>
            <td className="px-3 py-2.5">
              <div className="flex items-center gap-1">
                <FeeNewButton size="sm" title="View lines" onClick={() => view(row)}><Eye size={13} /></FeeNewButton>
                <FeeNewButton
                  size="sm"
                  title={String(row.status || "").toLowerCase() === "published" ? "Edit as new draft revision" : "Edit"}
                  disabled={crud.busy}
                  onClick={() => edit(row)}
                >
                  <Pencil size={13} />
                </FeeNewButton>
                <FeeNewButton
                  size="sm"
                  title="Publish"
                  disabled={crud.busy || String(row.status || "").toLowerCase() === "published"}
                  onClick={() => publish(row)}
                >
                  <Send size={13} />
                </FeeNewButton>
              </div>
            </td>
          </tr>
        ))}
      </FeeNewTable>
      <FeeNewState loading={loading} empty={!loading && rows.length === 0} emptyText="No fee structures yet." />

      <FeeNewModal
        open={crud.open}
        title={crud.editing ? "Edit Fee Structure" : "Create Fee Structure"}
        description={crud.editing ? "Editing a draft version. Save your changes, then publish when ready." : undefined}
        onClose={() => crud.setOpen(false)}
        width="max-w-6xl"
        footer={
          <>
            <FeeNewButton onClick={() => crud.setOpen(false)}>Cancel</FeeNewButton>
            <FeeNewButton type="submit" variant="primary" disabled={crud.busy} form="fee-new-structure-form">
              {crud.busy ? "Saving…" : crud.editing ? "Save Changes" : "Create Structure"}
            </FeeNewButton>
          </>
        }
      >
        {form && (
          <form id="fee-new-structure-form" onSubmit={submit} className="space-y-4">
            <div className="grid sm:grid-cols-3 gap-3">
              <FeeNewField label="Fee Structure Name" required>
                <input className={feeNewFieldClass} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="e.g. Class 8 Standard" />
              </FeeNewField>
              <FeeNewField label="Academic Year" hint="Taken from the active school session.">
                <input className={`${feeNewFieldClass} bg-slate-50`} value={form.academicYear} readOnly placeholder="YYYY-YY" />
              </FeeNewField>
              <div className="min-w-0">
                <span className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Class / Group <span className="text-rose-500">*</span>
                </span>
                <ClassGroupPicker
                  value={form.target}
                  onChange={(target) => setForm({ ...form, target })}
                  classes={meta.classes}
                  groups={meta.groups}
                />
                <span className="block text-[10px] text-slate-400 mt-1">
                  Select one or more classes, an existing fee group, or create a new group.
                </span>
              </div>
            </div>

            <div className="border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-3 py-2 bg-slate-50 flex items-center justify-between">
                <span className="text-[11px] font-bold text-slate-700">Structure lines</span>
                <FeeNewButton size="sm" onClick={() => setForm({ ...form, lines: [...form.lines, { ...emptyStructureLine }] })}>
                  <Plus size={12} /> Add line
                </FeeNewButton>
              </div>
              <p className="px-3 py-2 text-[10px] leading-relaxed text-slate-500 border-b border-slate-100">
                Installment amount is auto-calculated from total amount and frequency. One Time heads are collected once in installment 1. Due day is 1–31; monthly uses it every month, while quarterly/half-yearly/annual use it in the first month of each period.
              </p>
              <div className="divide-y divide-slate-100">
                {form.lines.map((line, index) => {
                  const head = findById(meta.heads, line.headId);
                  const oneTime = head?.collectionType === "One Time";
                  return (
                    <div key={index} className="p-3 grid sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 gap-2 items-end">
                      <FeeNewField label="Fee Head" required>
                        <select className={feeNewFieldClass} value={line.headId} onChange={(event) => selectHead(index, event.target.value)}>
                          <option value="">Select head</option>
                          {meta.heads.map((item) => (
                            <option key={idOf(item)} value={idOf(item)}>
                              {item.name}{item.collectionType === "One Time" ? " · One Time" : ""}
                            </option>
                          ))}
                        </select>
                      </FeeNewField>
                      <FeeNewField label="Total Amount (₹)" required>
                        <input type="number" min="0" step="0.01" className={feeNewFieldClass} value={line.amountRupees} onChange={(event) => updateLine(index, { amountRupees: event.target.value })} />
                      </FeeNewField>
                      <FeeNewField label="Frequency">
                        {oneTime ? (
                          <input className={feeNewFieldClass} value="One Time" readOnly />
                        ) : (
                          <select className={feeNewFieldClass} value={line.frequency} onChange={(event) => updateLine(index, { frequency: event.target.value })}>
                            {STRUCTURE_FREQUENCIES.map((item) => (
                              <option key={item.value} value={item.value}>{item.label}</option>
                            ))}
                          </select>
                        )}
                      </FeeNewField>
                      <FeeNewField label="Installment Amount (₹)">
                        <input
                          className={`${feeNewFieldClass} bg-slate-50`}
                          value={(installmentAmountPaise(line, oneTime) / 100).toFixed(2)}
                          readOnly
                        />
                      </FeeNewField>
                      <FeeNewField label={oneTime ? "Due Date" : "Due Day of Month"} required>
                        <input
                          type="number"
                          min="1"
                          max="31"
                          className={feeNewFieldClass}
                          value={line.dueDay}
                          onChange={(event) => updateLine(index, { dueDay: event.target.value })}
                          placeholder="e.g. 10"
                        />
                      </FeeNewField>
                      <FeeNewField label="Late Fee">
                        <select className={feeNewFieldClass} value={line.lateFee} onChange={(event) => updateLine(index, { lateFee: event.target.value })}>
                          <option value="no">No</option>
                          <option value="yes">Yes</option>
                        </select>
                      </FeeNewField>
                      <FeeNewButton size="sm" variant="danger" className="mb-0.5" disabled={form.lines.length === 1} onClick={() => setForm({ ...form, lines: form.lines.filter((_, itemIndex) => itemIndex !== index) })}>
                        <Trash2 size={12} />
                      </FeeNewButton>
                      {line.lateFee === "yes" && (
                        <>
                          <FeeNewField label="Late Fee Amount (₹)" required>
                            <input type="number" min="0" step="0.01" className={feeNewFieldClass} value={line.lateFeeAmountRupees} onChange={(event) => updateLine(index, { lateFeeAmountRupees: event.target.value })} />
                          </FeeNewField>
                          <FeeNewField label="Late Fee Frequency">
                            <select className={feeNewFieldClass} value={line.lateFeeFrequency} onChange={(event) => updateLine(index, { lateFeeFrequency: event.target.value })}>
                              {LATE_FEE_FREQUENCIES.map((value) => (
                                <option key={value} value={value}>{value}</option>
                              ))}
                            </select>
                          </FeeNewField>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </form>
        )}
      </FeeNewModal>

      <FeeNewModal
        open={Boolean(detail)}
        title={detail?.name || "Fee structure"}
        description={`${detail?.academicYear || ""} · ${targetLabel(detail)}`}
        onClose={() => setDetail(null)}
        width="max-w-4xl"
      >
        <FeeNewTable headers={["Head", "Total", "Frequency", "Installment", "Due Day", "First Due", "Late Fee"]} minWidth="min-w-[800px]">
          {detailLines.map((line, index) => (
            <tr key={index} className="hover:bg-slate-50/60">
              <td className="px-3 py-2.5">
                {headLabel(detailHeads.length ? detailHeads : meta.heads, line, "Unknown head")}
              </td>
              <td className="px-3 py-2.5">{formatPaise(line.amountPaise)}</td>
              <td className="px-3 py-2.5 capitalize">{line.collectionType === "One Time" ? "One Time" : line.frequency || "—"}</td>
              <td className="px-3 py-2.5">{formatPaise(line.installmentAmountPaise)}</td>
              <td className="px-3 py-2.5">{line.dueDay || "—"}</td>
              <td className="px-3 py-2.5">{line.dueDate ? String(line.dueDate).slice(0, 10) : "—"}</td>
              <td className="px-3 py-2.5">
                {line.lateFee?.enabled
                  ? `${formatPaise(line.lateFee.amountPaise)} / ${line.lateFee.frequency}`
                  : "No"}
              </td>
            </tr>
          ))}
        </FeeNewTable>
        {detailLines.length === 0 && <p className="text-xs text-slate-400 py-4">No lines on this structure.</p>}
      </FeeNewModal>
    </FeeNewCard>
  );
}

const emptyPlanLine = { headId: "", label: "", dueDate: "", amountRupees: "", serviceStart: "", serviceEnd: "", prorate: false, installmentNo: "" };

function PlansScreen({ meta, session, refreshMeta }) {
  const loader = useCallback(() => feeNewApi.listPlans(), []);
  const { rows, loading, reload } = useFeeNewList(loader);
  const crud = useCrudState();
  const [form, setForm] = useState(null);

  const openForm = (row) => {
    setForm(
      row
        ? {
            name: row.name || "",
            academicYear: row.academicYear || session || "",
            mode: row.mode || "overall",
            lines: Array.isArray(row.lines) && row.lines.length
              ? row.lines.map((line) => ({
                  headId: idOf(line.headId),
                  label: line.label || "",
                  dueDate: line.dueDate ? String(line.dueDate).slice(0, 10) : "",
                  amountRupees: String(Number(line.amountPaise || 0) / 100 || ""),
                  serviceStart: line.serviceStart ? String(line.serviceStart).slice(0, 10) : "",
                  serviceEnd: line.serviceEnd ? String(line.serviceEnd).slice(0, 10) : "",
                  prorate: Boolean(line.prorate),
                  installmentNo: line.installmentNo ?? "",
                }))
              : [{ ...emptyPlanLine }],
          }
        : {
            name: "",
            academicYear: session || "",
            mode: "overall",
            lines: [{ ...emptyPlanLine }],
          },
    );
    crud.setEditing(row || null);
    crud.setOpen(true);
  };

  const updateLine = (index, patch) =>
    setForm((current) => ({
      ...current,
      lines: current.lines.map((line, lineIndex) =>
        lineIndex === index ? { ...line, ...patch } : line,
      ),
    }));

  const submit = async (event) => {
    event.preventDefault();
    if (!form.name.trim() || !form.academicYear || !form.lines.length) {
      toast.error("Plan name, academic year and at least one line are required");
      return;
    }
    const badLine = form.lines.find(
      (line) =>
        !line.label.trim() ||
        !line.dueDate ||
        Number(line.amountRupees) <= 0 ||
        (form.mode === "head-wise" && !line.headId) ||
        !isValidDateOrder(line.serviceStart, line.serviceEnd),
    );
    if (badLine) {
      toast.error("Each line needs a label, due date, positive amount and valid service dates");
      return;
    }
    crud.setBusy(true);
    try {
      const payload = {
        name: form.name.trim(),
        academicYear: form.academicYear,
        mode: form.mode,
        lines: form.lines.map((line) => ({
          headId: form.mode === "head-wise" ? line.headId : null,
          label: line.label.trim(),
          dueDate: line.dueDate,
          amountPaise: rupeesToPaise(line.amountRupees),
          serviceStart: line.serviceStart || null,
          serviceEnd: line.serviceEnd || null,
          prorate: Boolean(line.prorate),
          installmentNo: line.installmentNo === "" ? null : Number(line.installmentNo),
        })),
      };
      if (crud.editing) await feeNewApi.updatePlan(idOf(crud.editing), payload);
      else await feeNewApi.createPlan(payload);
      toast.success(crud.editing ? "Installment plan updated" : "Installment plan created");
      crud.setOpen(false);
      await Promise.all([reload(), refreshMeta?.()]);
    } catch (error) {
      toast.error(error.message);
    } finally {
      crud.setBusy(false);
    }
  };

  const remove = async () => {
    crud.setBusy(true);
    try {
      await feeNewApi.deletePlan(idOf(crud.confirmRow));
      toast.success("Installment plan deleted");
      crud.setConfirmRow(null);
      await Promise.all([reload(), refreshMeta?.()]);
    } catch (error) {
      toast.error(error.message);
    } finally {
      crud.setBusy(false);
    }
  };

  return (
    <FeeNewCard
      title="Installment Plans"
      description="Overall or head-wise schedules with due dates and installment numbers. Heads marked One Time are collected in installment 1 only."
      actions={
        <FeeNewButton variant="primary" onClick={() => openForm(null)}>
          <Plus size={14} /> Add Plan
        </FeeNewButton>
      }
    >
      <FeeNewTable headers={["Plan", "Academic year", "Mode", "Installments", "Actions"]}>
        {rows.map((row) => (
          <tr key={idOf(row)} className="hover:bg-slate-50/60">
            <td className="px-3 py-2.5 font-semibold text-slate-800">{row.name}</td>
            <td className="px-3 py-2.5">{row.academicYear || "—"}</td>
            <td className="px-3 py-2.5 capitalize">{row.mode || "overall"}</td>
            <td className="px-3 py-2.5">{Array.isArray(row.lines) ? row.lines.length : 0}</td>
            <td className="px-3 py-2.5">
              <RowActions
                onEdit={() => openForm(row)}
                onDelete={() => crud.setConfirmRow(row)}
              />
            </td>
          </tr>
        ))}
      </FeeNewTable>
      <FeeNewState loading={loading} empty={!loading && rows.length === 0} />

      <FeeNewModal
        open={crud.open}
        title={crud.editing ? "Edit Installment Plan" : "New Installment Plan"}
        onClose={() => crud.setOpen(false)}
        width="max-w-5xl"
        footer={
          <>
            <FeeNewButton onClick={() => crud.setOpen(false)}>Cancel</FeeNewButton>
            <FeeNewButton type="submit" variant="primary" disabled={crud.busy} form="fee-new-plan-form">
              {crud.busy ? "Saving…" : "Save Plan"}
            </FeeNewButton>
          </>
        }
      >
        {form && (
          <form id="fee-new-plan-form" onSubmit={submit} className="space-y-4">
            <div className="grid sm:grid-cols-3 gap-3">
              <FeeNewField label="Plan name" required>
                <input className={feeNewFieldClass} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} />
              </FeeNewField>
              <FeeNewField label="Academic year" required>
                <input className={feeNewFieldClass} value={form.academicYear} onChange={(event) => setForm({ ...form, academicYear: event.target.value })} placeholder="YYYY-YY" />
              </FeeNewField>
              <FeeNewField label="Mode">
                <select className={feeNewFieldClass} value={form.mode} onChange={(event) => setForm({ ...form, mode: event.target.value })}>
                  <option value="overall">Overall</option>
                  <option value="head-wise">Head-wise</option>
                </select>
              </FeeNewField>
            </div>
            <div className="border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-3 py-2 bg-slate-50 flex items-center justify-between">
                <span className="text-[11px] font-bold text-slate-700">
                  Installment lines
                  <span className="ml-2 font-normal text-slate-500">
                    Use installment no. 1 for the first collection; leave blank to use the earliest due date.
                  </span>
                </span>
                <FeeNewButton size="sm" onClick={() => setForm({ ...form, lines: [...form.lines, { ...emptyPlanLine }] })}>
                  <Plus size={12} /> Add installment
                </FeeNewButton>
              </div>
              <div className="divide-y divide-slate-100">
                {form.lines.map((line, index) => (
                  <div key={index} className="p-3 grid sm:grid-cols-4 gap-2 items-end">
                    {form.mode === "head-wise" && (
                      <FeeNewField label="Head" required>
                        <select className={feeNewFieldClass} value={line.headId} onChange={(event) => updateLine(index, { headId: event.target.value })}>
                          <option value="">Select head</option>
                          {meta.heads.map((head) => (
                            <option key={idOf(head)} value={idOf(head)}>
                              {head.name}
                              {head.collectionType === "One Time" ? " · One Time" : ""}
                            </option>
                          ))}
                        </select>
                      </FeeNewField>
                    )}
                    <FeeNewField label="Label" required>
                      <input className={feeNewFieldClass} value={line.label} onChange={(event) => updateLine(index, { label: event.target.value })} placeholder="e.g. Q1" />
                    </FeeNewField>
                    <FeeNewField label="Due date" required>
                      <input type="date" className={feeNewFieldClass} value={line.dueDate} onChange={(event) => updateLine(index, { dueDate: event.target.value })} />
                    </FeeNewField>
                    <FeeNewField label="Amount (₹)" required>
                      <input type="number" min="0" step="0.01" className={feeNewFieldClass} value={line.amountRupees} onChange={(event) => updateLine(index, { amountRupees: event.target.value })} />
                    </FeeNewField>
                    <FeeNewField label="Installment no.">
                      <input type="number" min="1" className={feeNewFieldClass} value={line.installmentNo} onChange={(event) => updateLine(index, { installmentNo: event.target.value })} />
                    </FeeNewField>
                    <FeeNewField label="Service start">
                      <input type="date" className={feeNewFieldClass} value={line.serviceStart} onChange={(event) => updateLine(index, { serviceStart: event.target.value })} />
                    </FeeNewField>
                    <FeeNewField label="Service end">
                      <input type="date" className={feeNewFieldClass} value={line.serviceEnd} onChange={(event) => updateLine(index, { serviceEnd: event.target.value })} />
                    </FeeNewField>
                    <div className="flex items-center gap-2 pb-2">
                      <label className="flex items-center gap-1.5 text-[11px] text-slate-600 cursor-pointer whitespace-nowrap">
                        <input type="checkbox" className="accent-[#4834b8]" checked={line.prorate} onChange={(event) => updateLine(index, { prorate: event.target.checked })} />
                        Prorate
                      </label>
                      <FeeNewButton size="sm" variant="danger" disabled={form.lines.length === 1} onClick={() => setForm({ ...form, lines: form.lines.filter((_, itemIndex) => itemIndex !== index) })}>
                        <Trash2 size={12} />
                      </FeeNewButton>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </form>
        )}
      </FeeNewModal>

      <FeeNewConfirm
        open={Boolean(crud.confirmRow)}
        title="Delete installment plan?"
        message={`Delete “${crud.confirmRow?.name || ""}”?`}
        confirmLabel="Delete"
        busy={crud.busy}
        onClose={() => crud.setConfirmRow(null)}
        onConfirm={remove}
      />
    </FeeNewCard>
  );
}

function DiscountsScreen({ meta, refreshMeta }) {
  const loader = useCallback(() => feeNewApi.listDiscountRules(), []);
  const { rows, loading, reload } = useFeeNewList(loader);
  const crud = useCrudState();
  const empty = { name: "", type: "percentage", value: "", headId: "", categoryId: "", active: true, requiresApproval: false };
  const [form, setForm] = useState(empty);

  const openForm = (row) => {
    setForm(
      row
        ? {
            name: row.name || "",
            type: row.type || "percentage",
            value: String(row.value ?? ""),
            headId: idOf(row.headId),
            categoryId: idOf(row.categoryId),
            active: row.active !== false,
            requiresApproval: Boolean(row.requiresApproval),
          }
        : empty,
    );
    crud.setEditing(row || null);
    crud.setOpen(true);
  };

  const submit = async (event) => {
    event.preventDefault();
    if (!form.name.trim() || Number(form.value) <= 0) {
      toast.error("Discount name and a positive value are required");
      return;
    }
    if (form.type === "percentage" && Number(form.value) > 100) {
      toast.error("Percentage cannot exceed 100");
      return;
    }
    crud.setBusy(true);
    try {
      const payload = {
        name: form.name.trim(),
        type: form.type,
        value: Number(form.value),
        headId: form.headId || null,
        categoryId: form.categoryId || null,
        active: Boolean(form.active),
        requiresApproval: Boolean(form.requiresApproval),
      };
      if (crud.editing) await feeNewApi.updateDiscountRule(idOf(crud.editing), payload);
      else await feeNewApi.createDiscountRule(payload);
      toast.success(crud.editing ? "Discount rule updated" : "Discount rule created");
      crud.setOpen(false);
      await Promise.all([reload(), refreshMeta?.()]);
    } catch (error) {
      toast.error(error.message);
    } finally {
      crud.setBusy(false);
    }
  };

  const remove = async () => {
    crud.setBusy(true);
    try {
      await feeNewApi.deleteDiscountRule(idOf(crud.confirmRow));
      toast.success("Discount rule deleted");
      crud.setConfirmRow(null);
      await Promise.all([reload(), refreshMeta?.()]);
    } catch (error) {
      toast.error(error.message);
    } finally {
      crud.setBusy(false);
    }
  };

  return (
    <FeeNewCard
      title="Discount Rules"
      description="Percentage or flat concessions, optionally limited to a head/category and approval-gated."
      actions={
        <FeeNewButton variant="primary" onClick={() => openForm(null)}>
          <Plus size={14} /> Add Rule
        </FeeNewButton>
      }
    >
      <FeeNewTable headers={["Rule", "Type", "Value", "Head", "Category", "Approval", "Status", "Actions"]}>
        {rows.map((row) => (
          <tr key={idOf(row)} className="hover:bg-slate-50/60">
            <td className="px-3 py-2.5 font-semibold text-slate-800">{row.name}</td>
            <td className="px-3 py-2.5 capitalize">{row.type}</td>
            <td className="px-3 py-2.5">{row.type === "flat" ? formatRupeeValue(row.value) : `${row.value}%`}</td>
            <td className="px-3 py-2.5">{row.headId ? headLabel(meta.heads, row, "Unknown head") : "All heads"}</td>
            <td className="px-3 py-2.5">{row.categoryId ? labelFor(meta.categories, row.categoryId) : "All categories"}</td>
            <td className="px-3 py-2.5">{row.requiresApproval ? "Required" : "No"}</td>
            <td className="px-3 py-2.5">
              <FeeNewPill tone={row.active === false ? "slate" : "green"}>
                {row.active === false ? "Inactive" : "Active"}
              </FeeNewPill>
            </td>
            <td className="px-3 py-2.5">
              <RowActions onEdit={() => openForm(row)} onDelete={() => crud.setConfirmRow(row)} />
            </td>
          </tr>
        ))}
      </FeeNewTable>
      <FeeNewState loading={loading} empty={!loading && rows.length === 0} />

      <FeeNewModal
        open={crud.open}
        title={crud.editing ? "Edit Discount Rule" : "New Discount Rule"}
        onClose={() => crud.setOpen(false)}
        width="max-w-3xl"
        footer={
          <>
            <FeeNewButton onClick={() => crud.setOpen(false)}>Cancel</FeeNewButton>
            <FeeNewButton type="submit" variant="primary" disabled={crud.busy} form="fee-new-discount-form">
              {crud.busy ? "Saving…" : "Save"}
            </FeeNewButton>
          </>
        }
      >
        <form id="fee-new-discount-form" onSubmit={submit} className="grid sm:grid-cols-2 gap-3">
          <FeeNewField label="Name" required>
            <input className={feeNewFieldClass} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} />
          </FeeNewField>
          <FeeNewField label="Type">
            <select className={feeNewFieldClass} value={form.type} onChange={(event) => setForm({ ...form, type: event.target.value })}>
              <option value="percentage">Percentage</option>
              <option value="flat">Flat</option>
            </select>
          </FeeNewField>
          <FeeNewField label={form.type === "flat" ? "Flat value (₹)" : "Percentage (%)"} required>
            <input type="number" min="0" step="0.01" className={feeNewFieldClass} value={form.value} onChange={(event) => setForm({ ...form, value: event.target.value })} />
          </FeeNewField>
          <FeeNewField label="Fee head">
            <select className={feeNewFieldClass} value={form.headId} onChange={(event) => setForm({ ...form, headId: event.target.value })}>
              <option value="">All heads</option>
              {meta.heads.map((head) => (
                <option key={idOf(head)} value={idOf(head)}>{head.name}</option>
              ))}
            </select>
          </FeeNewField>
          <FeeNewField label="Fee category">
            <FeeCategorySelect
              value={form.categoryId}
              onChange={(categoryId) => setForm({ ...form, categoryId })}
              categories={meta.categories}
              blankLabel="All categories"
            />
          </FeeNewField>
          <div className="flex items-end gap-4 pb-2">
            <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
              <input type="checkbox" className="accent-[#4834b8]" checked={form.active} onChange={(event) => setForm({ ...form, active: event.target.checked })} />
              Active
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
              <input type="checkbox" className="accent-[#4834b8]" checked={form.requiresApproval} onChange={(event) => setForm({ ...form, requiresApproval: event.target.checked })} />
              Requires approval
            </label>
          </div>
        </form>
      </FeeNewModal>

      <FeeNewConfirm
        open={Boolean(crud.confirmRow)}
        title="Delete discount rule?"
        message={`Delete “${crud.confirmRow?.name || ""}”?`}
        confirmLabel="Delete"
        busy={crud.busy}
        onClose={() => crud.setConfirmRow(null)}
        onConfirm={remove}
      />
    </FeeNewCard>
  );
}

const formatRupeeValue = (value) => `₹${Number(value || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

function EnrollmentsScreen({ meta, refreshMeta }) {
  const [studentFilter, setStudentFilter] = useState("");
  const loader = useCallback(
    () => feeNewApi.listEnrollments({ studentId: studentFilter }),
    [studentFilter],
  );
  const { rows, loading, reload } = useFeeNewList(loader);
  const crud = useCrudState();
  const empty = {
    studentId: "",
    type: "transport",
    route: "",
    pickupPoint: "",
    roomType: "",
    messPlan: "",
    startDate: "",
    endDate: "",
    active: true,
    remarks: "",
  };
  const [form, setForm] = useState(empty);

  const openForm = (row) => {
    setForm(
      row
        ? {
            studentId: idOf(row.studentId),
            type: row.type || "transport",
            route: row.route || "",
            pickupPoint: row.pickupPoint || "",
            roomType: row.roomType || "",
            messPlan: row.messPlan || "",
            startDate: row.startDate ? String(row.startDate).slice(0, 10) : "",
            endDate: row.endDate ? String(row.endDate).slice(0, 10) : "",
            active: row.active !== false,
            remarks: row.remarks || "",
          }
        : empty,
    );
    crud.setEditing(row || null);
    crud.setOpen(true);
  };

  const submit = async (event) => {
    event.preventDefault();
    if (!form.studentId || !form.startDate || !form.endDate) {
      toast.error("Student, start date and end date are required");
      return;
    }
    if (!isValidDateOrder(form.startDate, form.endDate)) {
      toast.error("End date must be on or after the start date");
      return;
    }
    if (form.type === "transport" && !form.route.trim()) {
      toast.error("Route is required for transport enrollment");
      return;
    }
    if (form.type === "hostel" && !form.roomType.trim()) {
      toast.error("Room type is required for hostel enrollment");
      return;
    }
    crud.setBusy(true);
    try {
      const payload = {
        studentId: form.studentId,
        type: form.type,
        route: form.type === "transport" ? form.route.trim() : null,
        pickupPoint: form.type === "transport" ? form.pickupPoint.trim() : null,
        roomType: form.type === "hostel" ? form.roomType.trim() : null,
        messPlan: form.type === "hostel" ? form.messPlan.trim() : null,
        startDate: form.startDate,
        endDate: form.endDate,
        active: Boolean(form.active),
        remarks: form.remarks.trim(),
      };
      if (crud.editing) await feeNewApi.updateEnrollment(idOf(crud.editing), payload);
      else await feeNewApi.createEnrollment(payload);
      toast.success(crud.editing ? "Enrollment updated" : "Enrollment created");
      crud.setOpen(false);
      await Promise.all([reload(), refreshMeta?.()]);
    } catch (error) {
      toast.error(error.message);
    } finally {
      crud.setBusy(false);
    }
  };

  const remove = async () => {
    crud.setBusy(true);
    try {
      await feeNewApi.deleteEnrollment(idOf(crud.confirmRow));
      toast.success("Enrollment deleted");
      crud.setConfirmRow(null);
      await Promise.all([reload(), refreshMeta?.()]);
    } catch (error) {
      toast.error(error.message);
    } finally {
      crud.setBusy(false);
    }
  };

  return (
    <FeeNewCard
      title="Transport / Hostel Enrollment"
      description="Service enrollments with route/pickup or room/mess details and validity dates."
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <select className={`${feeNewFieldClass} w-auto min-w-[180px]`} value={studentFilter} onChange={(event) => setStudentFilter(event.target.value)}>
            <option value="">All students</option>
            {meta.students.map((student) => (
              <option key={idOf(student)} value={idOf(student)}>{studentLabel(student)}</option>
            ))}
          </select>
          <FeeNewButton variant="primary" onClick={() => openForm(null)}>
            <Plus size={14} /> Add Enrollment
          </FeeNewButton>
        </div>
      }
    >
      <FeeNewTable headers={["Student", "Type", "Route / Room", "Pickup / Mess", "Period", "Status", "Actions"]}>
        {rows.map((row) => (
          <tr key={idOf(row)} className="hover:bg-slate-50/60">
            <td className="px-3 py-2.5 font-semibold text-slate-800">
              {studentLabel(findById(meta.students, row.studentId) || row.studentId)}
            </td>
            <td className="px-3 py-2.5 capitalize">{row.type}</td>
            <td className="px-3 py-2.5">{row.type === "hostel" ? row.roomType || "—" : row.route || "—"}</td>
            <td className="px-3 py-2.5">{row.type === "hostel" ? row.messPlan || "—" : row.pickupPoint || "—"}</td>
            <td className="px-3 py-2.5 text-slate-500">{[row.startDate, row.endDate].filter(Boolean).join(" → ") || "—"}</td>
            <td className="px-3 py-2.5">
              <FeeNewPill tone={row.active === false ? "slate" : "green"}>
                {row.active === false ? "Inactive" : "Active"}
              </FeeNewPill>
            </td>
            <td className="px-3 py-2.5">
              <RowActions onEdit={() => openForm(row)} onDelete={() => crud.setConfirmRow(row)} />
            </td>
          </tr>
        ))}
      </FeeNewTable>
      <FeeNewState loading={loading} empty={!loading && rows.length === 0} />

      <FeeNewModal
        open={crud.open}
        title={crud.editing ? "Edit Enrollment" : "New Transport / Hostel Enrollment"}
        onClose={() => crud.setOpen(false)}
        width="max-w-3xl"
        footer={
          <>
            <FeeNewButton onClick={() => crud.setOpen(false)}>Cancel</FeeNewButton>
            <FeeNewButton type="submit" variant="primary" disabled={crud.busy} form="fee-new-enrollment-form">
              {crud.busy ? "Saving…" : "Save"}
            </FeeNewButton>
          </>
        }
      >
        <form id="fee-new-enrollment-form" onSubmit={submit} className="grid sm:grid-cols-2 gap-3">
          <FeeNewField label="Student" required>
            <select className={feeNewFieldClass} value={form.studentId} onChange={(event) => setForm({ ...form, studentId: event.target.value })}>
              <option value="">Select student</option>
              {meta.students.map((student) => (
                <option key={idOf(student)} value={idOf(student)}>{studentLabel(student)}</option>
              ))}
            </select>
          </FeeNewField>
          <FeeNewField label="Type">
            <select className={feeNewFieldClass} value={form.type} onChange={(event) => setForm({ ...form, type: event.target.value })}>
              <option value="transport">Transport</option>
              <option value="hostel">Hostel</option>
            </select>
          </FeeNewField>
          {form.type === "transport" ? (
            <>
              <FeeNewField label="Route" required>
                <input className={feeNewFieldClass} value={form.route} onChange={(event) => setForm({ ...form, route: event.target.value })} placeholder="e.g. Route A" />
              </FeeNewField>
              <FeeNewField label="Pickup point">
                <input className={feeNewFieldClass} value={form.pickupPoint} onChange={(event) => setForm({ ...form, pickupPoint: event.target.value })} />
              </FeeNewField>
            </>
          ) : (
            <>
              <FeeNewField label="Room type" required>
                <input className={feeNewFieldClass} value={form.roomType} onChange={(event) => setForm({ ...form, roomType: event.target.value })} placeholder="e.g. Double occupancy" />
              </FeeNewField>
              <FeeNewField label="Mess plan">
                <input className={feeNewFieldClass} value={form.messPlan} onChange={(event) => setForm({ ...form, messPlan: event.target.value })} placeholder="e.g. Non-veg / Veg" />
              </FeeNewField>
            </>
          )}
          <FeeNewField label="Start date" required>
            <input type="date" className={feeNewFieldClass} value={form.startDate} onChange={(event) => setForm({ ...form, startDate: event.target.value })} />
          </FeeNewField>
          <FeeNewField label="End date" required>
            <input type="date" className={feeNewFieldClass} value={form.endDate} onChange={(event) => setForm({ ...form, endDate: event.target.value })} />
          </FeeNewField>
          <FeeNewField label="Remarks" className="sm:col-span-2">
            <textarea rows={2} className={feeNewFieldClass} value={form.remarks} onChange={(event) => setForm({ ...form, remarks: event.target.value })} />
          </FeeNewField>
          <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
            <input type="checkbox" className="accent-[#4834b8]" checked={form.active} onChange={(event) => setForm({ ...form, active: event.target.checked })} />
            Active
          </label>
        </form>
      </FeeNewModal>

      <FeeNewConfirm
        open={Boolean(crud.confirmRow)}
        title="Delete enrollment?"
        message="This enrollment record will be removed."
        confirmLabel="Delete"
        busy={crud.busy}
        onClose={() => crud.setConfirmRow(null)}
        onConfirm={remove}
      />
    </FeeNewCard>
  );
}

function PaymentModesScreen({ meta, refreshMeta }) {
  const [selected, setSelected] = useState(() =>
    normalizeFeePaymentModes(meta?.paymentModes),
  );
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setSelected(normalizeFeePaymentModes(meta?.paymentModes));
  }, [meta?.paymentModes]);

  const toggle = (mode) => {
    setSelected((current) =>
      current.includes(mode)
        ? current.filter((item) => item !== mode)
        : [...current, mode],
    );
  };

  const save = async () => {
    if (!selected.length) {
      toast.error("Select at least one payment mode");
      return;
    }
    setSaving(true);
    try {
      await feeNewApi.updatePaymentModes(selected);
      toast.success("Payment modes updated");
      await refreshMeta?.();
    } catch (error) {
      toast.error(error.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <FeeNewCard
      title="Payment Modes"
      description="Choose the modes your counters may use when recording fee collections. These options appear in the Collect Fee form."
      actions={
        <FeeNewButton
          variant="primary"
          size="sm"
          disabled={saving || selected.length === 0}
          onClick={save}
        >
          {saving ? "Saving…" : "Save modes"}
        </FeeNewButton>
      }
    >
      <div className="mb-4 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
        Default for new schools:{" "}
        <span className="font-semibold text-slate-800">
          {DEFAULT_FEE_PAYMENT_MODES.map(feePaymentModeLabel).join(", ")}
        </span>
      </div>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {SUPPORTED_FEE_PAYMENT_MODES.map((mode) => {
          const checked = selected.includes(mode);
          return (
            <label
              key={mode}
              className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2.5 text-sm transition ${
                checked
                  ? "border-[#4834b8]/40 bg-[#4834b8]/5 text-slate-900"
                  : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
              }`}
            >
              <input
                type="checkbox"
                className="accent-[#4834b8]"
                checked={checked}
                onChange={() => toggle(mode)}
              />
              <span className="font-medium">{feePaymentModeLabel(mode)}</span>
              {DEFAULT_FEE_PAYMENT_MODES.includes(mode) ? (
                <span className="ml-auto text-[10px] uppercase tracking-wide text-slate-400">
                  Default
                </span>
              ) : null}
            </label>
          );
        })}
      </div>
      <p className="mt-3 text-[11px] text-slate-500">
        At least one mode must stay enabled. Changes apply immediately to new
        collections; saved receipts keep their original mode.
      </p>
    </FeeNewCard>
  );
}

export default function FeeNewConfiguration({ screen, meta, session, refreshMeta }) {
  switch (screen) {
    case "payment-modes":
      return <PaymentModesScreen meta={meta} refreshMeta={refreshMeta} />;
    case "heads":
      return <HeadsScreen meta={meta} refreshMeta={refreshMeta} />;
    case "structure":
      return <StructureScreen meta={meta} session={session} refreshMeta={refreshMeta} />;
    case "plans":
      return <PlansScreen meta={meta} session={session} refreshMeta={refreshMeta} />;
    case "discounts":
      return <DiscountsScreen meta={meta} refreshMeta={refreshMeta} />;
    case "enrollments":
      return <EnrollmentsScreen meta={meta} refreshMeta={refreshMeta} />;
    case "categories":
    default:
      return <CategoriesScreen meta={meta} refreshMeta={refreshMeta} />;
  }
}
