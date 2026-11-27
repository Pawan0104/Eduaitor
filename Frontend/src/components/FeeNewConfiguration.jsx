import React, { useCallback, useState } from "react";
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
  idOf,
  isValidDateOrder,
  labelFor,
  rupeesToPaise,
  statusTone,
  studentLabel,
} from "../lib/feeNewUtils";

export const CONFIG_SCREENS = [
  { key: "categories", label: "Fee Categories" },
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
      description="Group-level classification, kept separate from individual fee heads."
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
    code: "",
    categoryId: "",
    defaultAmountRupees: "",
    isOptional: false,
    serviceType: "",
    appliesTo: "All",
    active: true,
  };
  const [form, setForm] = useState(empty);

  const openForm = (row) => {
    setForm(
      row
        ? {
            name: row.name || "",
            code: row.code || "",
            categoryId: idOf(row.categoryId),
            defaultAmountRupees: String(
              Number(row.defaultAmountPaise || 0) / 100 || "",
            ),
            isOptional: Boolean(row.isOptional),
            serviceType: row.serviceType || "",
            appliesTo: row.appliesTo || "All",
            active: row.active !== false,
          }
        : empty,
    );
    crud.setEditing(row || null);
    crud.setOpen(true);
  };

  const submit = async (event) => {
    event.preventDefault();
    if (!form.name.trim() || !form.code.trim() || !form.categoryId) {
      toast.error("Name, code and category are required");
      return;
    }
    crud.setBusy(true);
    try {
      const payload = {
        name: form.name.trim(),
        code: form.code.trim(),
        categoryId: form.categoryId,
        defaultAmountPaise: rupeesToPaise(form.defaultAmountRupees),
        isOptional: Boolean(form.isOptional),
        serviceType: form.serviceType || null,
        appliesTo: form.appliesTo,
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
      description="Individual charge heads (tuition, transport, hostel…) linked to a fee category."
      actions={
        <FeeNewButton variant="primary" onClick={() => openForm(null)}>
          <Plus size={14} /> Add Head
        </FeeNewButton>
      }
    >
      <FeeNewTable headers={["Head", "Code", "Category", "Default", "Optional", "Applies To", "Service", "Status", "Actions"]}>
        {rows.map((row) => (
          <tr key={idOf(row)} className="hover:bg-slate-50/60">
            <td className="px-3 py-2.5 font-semibold text-slate-800">{row.name}</td>
            <td className="px-3 py-2.5 text-slate-500">{row.code}</td>
            <td className="px-3 py-2.5 text-slate-600">
              {labelFor(meta.categories, row.categoryId)}
            </td>
            <td className="px-3 py-2.5">{formatPaise(row.defaultAmountPaise)}</td>
            <td className="px-3 py-2.5">{row.isOptional ? "Yes" : "No"}</td>
            <td className="px-3 py-2.5">{row.appliesTo || "All"}</td>
            <td className="px-3 py-2.5 capitalize">{row.serviceType || "—"}</td>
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
          <FeeNewField label="Code" required>
            <input className={feeNewFieldClass} value={form.code} onChange={(event) => setForm({ ...form, code: event.target.value })} />
          </FeeNewField>
          <FeeNewField label="Fee Category" required>
            <select className={feeNewFieldClass} value={form.categoryId} onChange={(event) => setForm({ ...form, categoryId: event.target.value })}>
              <option value="">Select category</option>
              {meta.categories.map((category) => (
                <option key={idOf(category)} value={idOf(category)}>{category.name}</option>
              ))}
            </select>
          </FeeNewField>
          <FeeNewField label="Default amount (₹)" hint="Stored as paise.">
            <input type="number" min="0" step="0.01" className={feeNewFieldClass} value={form.defaultAmountRupees} onChange={(event) => setForm({ ...form, defaultAmountRupees: event.target.value })} />
          </FeeNewField>
          <FeeNewField label="Applies To">
            <select className={feeNewFieldClass} value={form.appliesTo} onChange={(event) => setForm({ ...form, appliesTo: event.target.value })}>
              {["All", "New", "Old"].map((value) => <option key={value}>{value}</option>)}
            </select>
          </FeeNewField>
          <FeeNewField label="Service Type" hint="Use for transport/hostel fee heads.">
            <select className={feeNewFieldClass} value={form.serviceType} onChange={(event) => setForm({ ...form, serviceType: event.target.value })}>
              <option value="">None</option>
              <option value="transport">Transport</option>
              <option value="hostel">Hostel</option>
            </select>
          </FeeNewField>
          <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
            <input type="checkbox" className="accent-[#4834b8]" checked={form.isOptional} onChange={(event) => setForm({ ...form, isOptional: event.target.checked })} />
            Optional head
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

const emptyLine = { headId: "", amountRupees: "", isOptional: false, appliesTo: "All", serviceType: "" };

function StructureScreen({ meta, session, refreshMeta }) {
  const loader = useCallback(() => feeNewApi.listStructures(), []);
  const { rows, loading, reload } = useFeeNewList(loader);
  const crud = useCrudState();
  const [form, setForm] = useState(null);
  const [detail, setDetail] = useState(null);

  const openForm = () => {
    setForm({
      academicYear: session || "",
      classId: "",
      sectionId: "",
      name: "",
      effectiveFrom: "",
      effectiveTo: "",
      basedOnVersionId: "",
      lines: [{ ...emptyLine }],
    });
    crud.setEditing(null);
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
    if (!form.name.trim() || !form.classId || !form.academicYear) {
      toast.error("Name, academic year and class are required");
      return;
    }
    if (!form.lines.length || form.lines.some((line) => !line.headId || Number(line.amountRupees) <= 0)) {
      toast.error("Every structure line needs a head and an amount above zero");
      return;
    }
    crud.setBusy(true);
    try {
      const payload = {
        academicYear: form.academicYear,
        classId: form.classId,
        sectionId: form.sectionId || null,
        name: form.name.trim(),
        effectiveFrom: form.effectiveFrom || null,
        effectiveTo: form.effectiveTo || null,
        basedOnVersionId: form.basedOnVersionId || null,
        lines: form.lines.map((line) => ({
          headId: line.headId,
          amountPaise: rupeesToPaise(line.amountRupees),
          isOptional: Boolean(line.isOptional),
          appliesTo: line.appliesTo,
          serviceType: line.serviceType || null,
        })),
      };
      await feeNewApi.createStructure(payload);
      toast.success("Fee structure version created");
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
    } catch (error) {
      toast.error(error.message);
    }
  };

  const detailLines = Array.isArray(detail?.lines) ? detail.lines : [];

  return (
    <FeeNewCard
      title="Fee Structure Versions"
      description="Create class/session fee structures with head-level lines, then publish for assignment."
      actions={
        <FeeNewButton variant="primary" onClick={openForm}>
          <Plus size={14} /> New Version
        </FeeNewButton>
      }
    >
      <FeeNewTable headers={["Name", "Session", "Class", "Effective", "Lines", "Status", "Actions"]}>
        {rows.map((row) => (
          <tr key={idOf(row)} className="hover:bg-slate-50/60">
            <td className="px-3 py-2.5 font-semibold text-slate-800">{row.name}</td>
            <td className="px-3 py-2.5">{row.academicYear || "—"}</td>
            <td className="px-3 py-2.5">{labelFor(meta.classes, row.classId)}</td>
            <td className="px-3 py-2.5 text-slate-500">
              {[row.effectiveFrom, row.effectiveTo].filter(Boolean).join(" → ") || "—"}
            </td>
            <td className="px-3 py-2.5">{Array.isArray(row.lines) ? row.lines.length : "—"}</td>
            <td className="px-3 py-2.5">
              <FeeNewPill tone={statusTone(row.status || row.isPublished ? "approved" : "draft")}>
                {row.status || (row.isPublished ? "Published" : "Draft")}
              </FeeNewPill>
            </td>
            <td className="px-3 py-2.5">
              <div className="flex items-center gap-1">
                <FeeNewButton size="sm" title="View lines" onClick={() => view(row)}><Eye size={13} /></FeeNewButton>
                <FeeNewButton size="sm" title="Publish" disabled={crud.busy} onClick={() => publish(row)}><Send size={13} /></FeeNewButton>
              </div>
            </td>
          </tr>
        ))}
      </FeeNewTable>
      <FeeNewState loading={loading} empty={!loading && rows.length === 0} emptyText="No structure versions yet." />

      <FeeNewModal
        open={crud.open}
        title="Create Fee Structure Version"
        onClose={() => crud.setOpen(false)}
        width="max-w-5xl"
        footer={
          <>
            <FeeNewButton onClick={() => crud.setOpen(false)}>Cancel</FeeNewButton>
            <FeeNewButton type="submit" variant="primary" disabled={crud.busy} form="fee-new-structure-form">
              {crud.busy ? "Saving…" : "Create Version"}
            </FeeNewButton>
          </>
        }
      >
        {form && (
          <form id="fee-new-structure-form" onSubmit={submit} className="space-y-4">
            <div className="grid sm:grid-cols-3 gap-3">
              <FeeNewField label="Version name" required>
                <input className={feeNewFieldClass} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="e.g. Class 8 Standard" />
              </FeeNewField>
              <FeeNewField label="Academic year" required>
                <input className={feeNewFieldClass} value={form.academicYear} onChange={(event) => setForm({ ...form, academicYear: event.target.value })} placeholder="YYYY-YY" />
              </FeeNewField>
              <FeeNewField label="Class" required>
                <select className={feeNewFieldClass} value={form.classId} onChange={(event) => setForm({ ...form, classId: event.target.value })}>
                  <option value="">Select class</option>
                  {meta.classes.map((item) => (
                    <option key={idOf(item)} value={idOf(item)}>{item.className || item.name || idOf(item)}</option>
                  ))}
                </select>
              </FeeNewField>
              <FeeNewField label="Section">
                <input className={feeNewFieldClass} value={form.sectionId} onChange={(event) => setForm({ ...form, sectionId: event.target.value })} placeholder="Section id (optional)" />
              </FeeNewField>
              <FeeNewField label="Effective from">
                <input type="date" className={feeNewFieldClass} value={form.effectiveFrom} onChange={(event) => setForm({ ...form, effectiveFrom: event.target.value })} />
              </FeeNewField>
              <FeeNewField label="Effective to">
                <input type="date" className={feeNewFieldClass} value={form.effectiveTo} onChange={(event) => setForm({ ...form, effectiveTo: event.target.value })} />
              </FeeNewField>
              <FeeNewField label="Based on version" className="sm:col-span-2">
                <select className={feeNewFieldClass} value={form.basedOnVersionId} onChange={(event) => setForm({ ...form, basedOnVersionId: event.target.value })}>
                  <option value="">None</option>
                  {rows.map((item) => (
                    <option key={idOf(item)} value={idOf(item)}>{item.name} · {item.academicYear || ""}</option>
                  ))}
                </select>
              </FeeNewField>
            </div>

            <div className="border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-3 py-2 bg-slate-50 flex items-center justify-between">
                <span className="text-[11px] font-bold text-slate-700">Structure lines</span>
                <FeeNewButton size="sm" onClick={() => setForm({ ...form, lines: [...form.lines, { ...emptyLine }] })}>
                  <Plus size={12} /> Add line
                </FeeNewButton>
              </div>
              <div className="divide-y divide-slate-100">
                {form.lines.map((line, index) => (
                  <div key={index} className="p-3 grid sm:grid-cols-[2fr_1fr_1fr_1fr_auto_auto] gap-2 items-end">
                    <FeeNewField label="Head" required>
                      <select className={feeNewFieldClass} value={line.headId} onChange={(event) => updateLine(index, { headId: event.target.value })}>
                        <option value="">Select head</option>
                        {meta.heads.map((head) => (
                          <option key={idOf(head)} value={idOf(head)}>{head.name}</option>
                        ))}
                      </select>
                    </FeeNewField>
                    <FeeNewField label="Amount (₹)" required>
                      <input type="number" min="0" step="0.01" className={feeNewFieldClass} value={line.amountRupees} onChange={(event) => updateLine(index, { amountRupees: event.target.value })} />
                    </FeeNewField>
                    <FeeNewField label="Applies to">
                      <select className={feeNewFieldClass} value={line.appliesTo} onChange={(event) => updateLine(index, { appliesTo: event.target.value })}>
                        {["All", "New", "Old"].map((value) => <option key={value}>{value}</option>)}
                      </select>
                    </FeeNewField>
                    <FeeNewField label="Service">
                      <select className={feeNewFieldClass} value={line.serviceType} onChange={(event) => updateLine(index, { serviceType: event.target.value })}>
                        <option value="">None</option>
                        <option value="transport">Transport</option>
                        <option value="hostel">Hostel</option>
                      </select>
                    </FeeNewField>
                    <label className="flex items-center gap-1.5 pb-2 text-[11px] text-slate-600 cursor-pointer whitespace-nowrap">
                      <input type="checkbox" className="accent-[#4834b8]" checked={line.isOptional} onChange={(event) => updateLine(index, { isOptional: event.target.checked })} />
                      Optional
                    </label>
                    <FeeNewButton size="sm" variant="danger" className="mb-0.5" disabled={form.lines.length === 1} onClick={() => setForm({ ...form, lines: form.lines.filter((_, itemIndex) => itemIndex !== index) })}>
                      <Trash2 size={12} />
                    </FeeNewButton>
                  </div>
                ))}
              </div>
            </div>
          </form>
        )}
      </FeeNewModal>

      <FeeNewModal
        open={Boolean(detail)}
        title={detail?.name || "Fee structure"}
        description={`${detail?.academicYear || ""} · ${labelFor(meta.classes, detail?.classId)}`}
        onClose={() => setDetail(null)}
        width="max-w-3xl"
      >
        <FeeNewTable headers={["Head", "Amount", "Optional", "Applies To", "Service"]} minWidth="min-w-[560px]">
          {detailLines.map((line, index) => (
            <tr key={index} className="hover:bg-slate-50/60">
              <td className="px-3 py-2.5">{labelFor(meta.heads, line.headId)}</td>
              <td className="px-3 py-2.5">{formatPaise(line.amountPaise)}</td>
              <td className="px-3 py-2.5">{line.isOptional ? "Yes" : "No"}</td>
              <td className="px-3 py-2.5">{line.appliesTo || "All"}</td>
              <td className="px-3 py-2.5 capitalize">{line.serviceType || "—"}</td>
            </tr>
          ))}
        </FeeNewTable>
        {detailLines.length === 0 && <p className="text-xs text-slate-400 py-4">No lines on this version.</p>}
      </FeeNewModal>
    </FeeNewCard>
  );
}

const emptyPlanLine = { headId: "", label: "", dueDate: "", amountRupees: "", serviceStart: "", serviceEnd: "", prorate: false, installmentNo: "" };

function PlansScreen({ meta, session }) {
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
      description="Overall or head-wise schedules with due dates, service windows and proration."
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
                <span className="text-[11px] font-bold text-slate-700">Installment lines</span>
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
                            <option key={idOf(head)} value={idOf(head)}>{head.name}</option>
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
            <td className="px-3 py-2.5">{row.headId ? labelFor(meta.heads, row.headId) : "All heads"}</td>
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
            <select className={feeNewFieldClass} value={form.categoryId} onChange={(event) => setForm({ ...form, categoryId: event.target.value })}>
              <option value="">All categories</option>
              {meta.categories.map((category) => (
                <option key={idOf(category)} value={idOf(category)}>{category.name}</option>
              ))}
            </select>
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

export default function FeeNewConfiguration({ screen, meta, session, refreshMeta }) {
  switch (screen) {
    case "heads":
      return <HeadsScreen meta={meta} refreshMeta={refreshMeta} />;
    case "structure":
      return <StructureScreen meta={meta} session={session} refreshMeta={refreshMeta} />;
    case "plans":
      return <PlansScreen meta={meta} session={session} />;
    case "discounts":
      return <DiscountsScreen meta={meta} refreshMeta={refreshMeta} />;
    case "enrollments":
      return <EnrollmentsScreen meta={meta} refreshMeta={refreshMeta} />;
    case "categories":
    default:
      return <CategoriesScreen meta={meta} refreshMeta={refreshMeta} />;
  }
}
