import { useEffect, useState } from "react";
import axios from "axios";
import { toast } from "react-toastify";
import { Edit2, Plus, Power, RefreshCw, X } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import {
  DEFAULT_STAFF_LEAVE_TYPES,
  defaultQuotaForCode,
  ensureDefaultStaffLeaveTypes,
  ensureDefaultStaffLeavePolicy,
  fetchStaffLeavePolicy,
  formatStaffLeaveTypeLabel,
  staffLeaveTypeCode,
  staffLeaveTypeId,
  staffLeaveTypeName,
} from "../lib/staffLeaveTypes";

const API = import.meta.env.VITE_API_URL;

const emptyForm = {
  name: "",
  code: "",
  description: "",
  isPaid: true,
  isActive: true,
  quota: 0,
};

export default function StaffLeaveTypeManager({ onClose, onSaved }) {
  const { user } = useAuth();
  const schoolId = user?.school_id;
  const [types, setTypes] = useState([]);
  const [policy, setPolicy] = useState({});
  const [quotaById, setQuotaById] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState("");
  const [form, setForm] = useState(emptyForm);

  const load = async () => {
    setLoading(true);
    try {
      await ensureDefaultStaffLeaveTypes();
      await ensureDefaultStaffLeavePolicy();
      const snapshot = await fetchStaffLeavePolicy();
      setTypes(snapshot.types);
      setPolicy(snapshot.policy);
      setQuotaById(snapshot.quotaById);
    } catch (error) {
      toast.error(
        error?.response?.data?.message || "Failed to load leave types",
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const canManage = (type) => {
    if (user?.role === "super_admin") return true;
    if (!schoolId || !type?.schoolId) return false;
    return String(type.schoolId) === String(schoolId);
  };

  const openCreate = () => {
    setEditingId("");
    setForm(emptyForm);
    setShowForm(true);
  };

  const openEdit = (type) => {
    const id = staffLeaveTypeId(type);
    setEditingId(id);
    setForm({
      name: staffLeaveTypeName(type),
      code: staffLeaveTypeCode(type),
      description: String(type?.description || ""),
      isPaid: type?.isPaid !== false,
      isActive: type?.isActive !== false,
      quota: Number(quotaById[id]) || defaultQuotaForCode(type?.code) || 0,
    });
    setShowForm(true);
  };

  const persistQuota = async (typeId, days) => {
    const allotments = Object.entries(quotaById)
      .map(([id, value]) => ({
        leaveTypeId: id,
        daysPerPeriod: Number(value) || 0,
      }))
      .filter((item) => String(item.leaveTypeId) !== String(typeId));
    if (Number(days) > 0) {
      allotments.push({
        leaveTypeId: String(typeId),
        daysPerPeriod: Number(days),
      });
    }
    await axios.put(
      `${API}/staff-leave/policy`,
      {
        creditFrequency: policy.creditFrequency || "yearly",
        allotments,
        allowCarryForward: !!policy.allowCarryForward,
        maxCarryForwardDays: Number(policy.maxCarryForwardDays) || 0,
      },
      { withCredentials: true },
    );
  };

  const saveType = async () => {
    const name = form.name.trim();
    const code = form.code.trim().toUpperCase();
    if (!name || !code) {
      toast.warning("Leave type name and code are required.");
      return;
    }
    setSaving(true);
    try {
      const payload = {
        name,
        code,
        description: form.description.trim(),
        isPaid: !!form.isPaid,
        isActive: !!form.isActive,
        sortOrder: Number(form.quota) > 0 ? 0 : 10,
      };
      let typeId = editingId;
      if (editingId) {
        await axios.put(`${API}/staff-leave/types/${editingId}`, payload, {
          withCredentials: true,
        });
      } else {
        const { data } = await axios.post(`${API}/staff-leave/types`, payload, {
          withCredentials: true,
        });
        typeId = staffLeaveTypeId(data?.data);
      }
      if (typeId) await persistQuota(typeId, form.quota);
      toast.success(
        editingId ? "Leave type updated." : "Leave type created.",
      );
      setShowForm(false);
      await load();
      onSaved?.();
    } catch (error) {
      toast.error(error?.response?.data?.message || "Save failed");
    } finally {
      setSaving(false);
    }
  };

  const deactivate = async (type) => {
    if (!window.confirm(`Deactivate leave type ${staffLeaveTypeCode(type)}?`)) {
      return;
    }
    try {
      await axios.delete(`${API}/staff-leave/types/${staffLeaveTypeId(type)}`, {
        withCredentials: true,
      });
      toast.success("Leave type deactivated.");
      await load();
      onSaved?.();
    } catch (error) {
      toast.error(error?.response?.data?.message || "Failed to deactivate");
    }
  };

  const reactivate = async (type) => {
    try {
      await axios.put(
        `${API}/staff-leave/types/${staffLeaveTypeId(type)}`,
        { isActive: true },
        { withCredentials: true },
      );
      toast.success("Leave type reactivated.");
      await load();
      onSaved?.();
    } catch (error) {
      toast.error(error?.response?.data?.message || "Failed to reactivate");
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Manage staff leave types"
        data-testid="staff-leave-type-manager"
        className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
      >
        <div className="flex shrink-0 items-start justify-between gap-3 bg-[#4834b8] px-5 py-4 text-white">
          <div>
            <h3 className="text-sm font-bold sm:text-base">
              Manage Staff Leave Types
            </h3>
            <p className="mt-0.5 text-[11.5px] text-white/80">
              Changes are shared with Staff Attendance and Leave Management.
            </p>
          </div>
          <button
            type="button"
            aria-label="Close modal"
            onClick={onClose}
            className="shrink-0 cursor-pointer rounded-lg p-1.5 text-white/80 hover:bg-white/10 hover:text-white"
          >
            <X size={16} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 text-xs text-slate-800">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <p className="font-semibold text-slate-600">
              Available leave types ({types.length}) · Quota follows the Leave
              Management credit policy.
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={load}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-semibold text-slate-600 hover:bg-slate-50"
              >
                <RefreshCw size={13} /> Refresh
              </button>
              <button
                type="button"
                data-testid="staff-leave-type-add"
                onClick={openCreate}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#4834b8] px-2.5 py-1.5 font-bold text-white hover:bg-[#3a289c]"
              >
                <Plus size={13} /> Add leave type
              </button>
            </div>
          </div>

          {loading ? (
            <p className="py-8 text-center text-slate-400">Loading…</p>
          ) : (
            <div className="overflow-hidden rounded-xl border border-slate-200">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 font-bold text-slate-600">
                    <th className="px-3 py-2.5">TYPE</th>
                    <th className="px-3 py-2.5">QUOTA</th>
                    <th className="px-3 py-2.5">STATUS</th>
                    <th className="px-3 py-2.5 text-right">ACTIONS</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {types.map((type) => {
                    const id = staffLeaveTypeId(type);
                    const code = staffLeaveTypeCode(type);
                    const editable = canManage(type);
                    const active = type?.isActive !== false;
                    return (
                      <tr key={id || code} className="hover:bg-slate-50/70">
                        <td className="px-3 py-2.5">
                          <div className="font-semibold text-slate-900">
                            {formatStaffLeaveTypeLabel(type)}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {type?.description || "—"} ·{" "}
                            {editable ? "School type" : "Platform type"}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 font-mono tabular-nums text-slate-700">
                          {Number(quotaById[id]) || 0} days
                        </td>
                        <td className="px-3 py-2.5">
                          <span
                            className={`inline-flex rounded border px-2 py-0.5 text-[11px] font-semibold ${
                              active
                                ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                                : "border-slate-200 bg-slate-100 text-slate-500"
                            }`}
                          >
                            {active ? "Active" : "Inactive"}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          {editable ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => openEdit(type)}
                                className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 font-semibold text-slate-700 hover:bg-slate-50"
                              >
                                <Edit2 size={12} /> Edit
                              </button>
                              {active ? (
                                <button
                                  type="button"
                                  data-testid={`staff-leave-type-deactivate-${code}`}
                                  onClick={() => deactivate(type)}
                                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 font-semibold text-rose-700 hover:bg-rose-100"
                                >
                                  <Power size={12} /> Deactivate
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => reactivate(type)}
                                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-1 font-semibold text-emerald-700 hover:bg-emerald-100"
                                >
                                  <RefreshCw size={12} /> Reactivate
                                </button>
                              )}
                            </div>
                          ) : (
                            <span className="text-[11px] text-slate-400">
                              Managed by Super Admin
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {showForm && (
            <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
              <h4 className="font-bold text-slate-900">
                {editingId ? "Edit leave type" : "Add leave type"}
              </h4>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <label className="space-y-1">
                  <span className="block font-semibold text-slate-600">
                    Name
                  </span>
                  <input
                    value={form.name}
                    onChange={(event) =>
                      setForm((current) => ({
                        ...current,
                        name: event.target.value,
                      }))
                    }
                    placeholder="Casual Leave"
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 outline-none focus:border-[#4834b8]"
                  />
                </label>
                <label className="space-y-1">
                  <span className="block font-semibold text-slate-600">
                    Code
                  </span>
                  <input
                    value={form.code}
                    onChange={(event) =>
                      setForm((current) => ({
                        ...current,
                        code: event.target.value.toUpperCase(),
                      }))
                    }
                    placeholder="CL"
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono uppercase outline-none focus:border-[#4834b8]"
                  />
                </label>
                <label className="space-y-1 sm:col-span-2">
                  <span className="block font-semibold text-slate-600">
                    Description
                  </span>
                  <input
                    value={form.description}
                    onChange={(event) =>
                      setForm((current) => ({
                        ...current,
                        description: event.target.value,
                      }))
                    }
                    placeholder="Optional"
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 outline-none focus:border-[#4834b8]"
                  />
                </label>
                <label className="space-y-1">
                  <span className="block font-semibold text-slate-600">
                    Annual quota / days
                  </span>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    value={form.quota}
                    onChange={(event) =>
                      setForm((current) => ({
                        ...current,
                        quota: event.target.value,
                      }))
                    }
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 outline-none focus:border-[#4834b8]"
                  />
                </label>
                <div className="flex items-end gap-4 pb-2">
                  <label className="flex items-center gap-2 font-semibold text-slate-700">
                    <input
                      type="checkbox"
                      checked={form.isPaid}
                      onChange={(event) =>
                        setForm((current) => ({
                          ...current,
                          isPaid: event.target.checked,
                        }))
                      }
                    />
                    Paid
                  </label>
                  <label className="flex items-center gap-2 font-semibold text-slate-700">
                    <input
                      type="checkbox"
                      checked={form.isActive}
                      onChange={(event) =>
                        setForm((current) => ({
                          ...current,
                          isActive: event.target.checked,
                        }))
                      }
                    />
                    Active
                  </label>
                </div>
              </div>
              <div className="mt-4 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="cursor-pointer rounded-lg border border-slate-200 bg-white px-3 py-2 font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  data-testid="staff-leave-type-save"
                  disabled={saving}
                  onClick={saveType}
                  className="cursor-pointer rounded-lg bg-[#4834b8] px-3 py-2 font-bold text-white hover:bg-[#3a289c] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {saving ? "Saving…" : "Save Leave Type"}
                </button>
              </div>
            </div>
          )}

          <p className="mt-4 text-[11px] text-slate-500">
            Standard types:{" "}
            {DEFAULT_STAFF_LEAVE_TYPES.map((type) => type.code).join(", ")}.
            Missing types are added automatically from Leave Management.
          </p>
        </div>
      </div>
    </div>
  );
}
