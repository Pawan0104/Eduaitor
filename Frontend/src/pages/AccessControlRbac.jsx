import { useEffect, useMemo, useState } from "react";
import { toast } from "react-toastify";
import {
  Check,
  Loader2,
  Plus,
  RotateCcw,
  Save,
  Search,
  Shield,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import api from "../config/axios";
import { useAuth } from "../context/AuthContext";
import { MODULES } from "../constants/module.js";
import ModulePermissionTree from "../components/ModulePermissionTree.jsx";
import {
  SUBMODULE_BY_ID,
  getSubmoduleIdsForModule,
} from "../constants/submodules.js";
import { expandSubmoduleIds } from "../utils/submodulePermissions.js";

const emptyPermissionForm = {
  name: "",
  description: "",
  permissions: [],
  submodulePermissions: [],
};

/** Backend treats an empty submodule list as "all under selected modules". */
const normalizePermissionState = (permissions = [], submodulePermissions = null) => {
  const modules = Array.isArray(permissions) ? permissions : [];
  return {
    permissions: [...modules],
    submodulePermissions: expandSubmoduleIds(
      modules,
      Array.isArray(submodulePermissions) && submodulePermissions.length > 0
        ? submodulePermissions
        : null,
    ),
  };
};

const toggleModuleFor = (state, key) => {
  const enabled = state.permissions.includes(key);
  const children = getSubmoduleIdsForModule(key);

  return {
    ...state,
    permissions: enabled
      ? state.permissions.filter((item) => item !== key)
      : [...state.permissions, key],
    submodulePermissions: enabled
      ? state.submodulePermissions.filter((id) => !children.includes(id))
      : [...new Set([...state.submodulePermissions, ...children])],
  };
};

const toggleSubmoduleFor = (state, id) => {
  const parent = SUBMODULE_BY_ID[id]?.module;
  const nextSubmodules = state.submodulePermissions.includes(id)
    ? state.submodulePermissions.filter((item) => item !== id)
    : [...state.submodulePermissions, id];
  const parentStillGranted =
    !parent ||
    nextSubmodules.some((item) => SUBMODULE_BY_ID[item]?.module === parent);

  return {
    ...state,
    permissions: parentStillGranted
      ? state.permissions
      : state.permissions.filter((key) => key !== parent),
    submodulePermissions: nextSubmodules,
  };
};

const applyAllFor = (modules, enabled) => {
  const keys = enabled ? modules.map((m) => m.key) : [];
  return {
    permissions: keys,
    submodulePermissions: enabled
      ? keys.flatMap((key) => getSubmoduleIdsForModule(key))
      : [],
  };
};

const sameList = (a = [], b = []) =>
  JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());

const AccessControlRbac = () => {
  const { user } = useAuth();
  const authModules = useMemo(
    () => MODULES.filter((m) => user?.subscribed_modules?.includes(m.key)),
    [user?.subscribed_modules],
  );

  const [activeTab, setActiveTab] = useState("roles");
  const [roles, setRoles] = useState([]);
  const [modules, setModules] = useState(authModules);
  const [staff, setStaff] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [selectedRoleId, setSelectedRoleId] = useState("");
  const [roleForm, setRoleForm] = useState(emptyPermissionForm);

  const [createOpen, setCreateOpen] = useState(false);
  const [newRole, setNewRole] = useState({ name: "", description: "", basedOn: "" });

  const [staffQuery, setStaffQuery] = useState("");
  const [accessModal, setAccessModal] = useState(null);

  const selectedRole = roles.find((r) => String(r._id) === String(selectedRoleId));

  const load = async () => {
    try {
      setLoading(true);
      const [rolesRes, modulesRes, staffRes] = await Promise.all([
        api.get("/school-staff-roles"),
        api.get("/school-staff-roles/modules"),
        api.get("/staff").catch(() => ({ data: { data: [] } })),
      ]);

      const apiRoles = rolesRes.data?.data || [];
      const apiModules = modulesRes.data?.data || [];
      setRoles(apiRoles);
      setModules(apiModules.length ? apiModules : authModules);
      setStaff(staffRes.data?.data || []);
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to load access control data");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!roles.length) {
      setSelectedRoleId("");
      return;
    }
    if (!roles.some((role) => String(role._id) === String(selectedRoleId))) {
      setSelectedRoleId(String(roles[0]._id));
    }
  }, [roles, selectedRoleId]);

  useEffect(() => {
    if (!selectedRole) {
      setRoleForm(emptyPermissionForm);
      return;
    }
    setRoleForm({
      name: selectedRole.name || "",
      description: selectedRole.description || "",
      ...normalizePermissionState(
        selectedRole.permissions || [],
        selectedRole.submodulePermissions || [],
      ),
    });
  }, [selectedRole]);

  const roleDirty = useMemo(() => {
    if (!selectedRole) return false;
    const baseline = normalizePermissionState(
      selectedRole.permissions || [],
      selectedRole.submodulePermissions || [],
    );
    return (
      roleForm.name !== (selectedRole.name || "") ||
      roleForm.description !== (selectedRole.description || "") ||
      !sameList(roleForm.permissions, baseline.permissions) ||
      !sameList(roleForm.submodulePermissions, baseline.submodulePermissions)
    );
  }, [selectedRole, roleForm]);

  const filteredStaff = useMemo(() => {
    const q = staffQuery.trim().toLowerCase();
    if (!q) return staff;
    return staff.filter((member) =>
      `${member.fullName || ""} ${member.staffId || ""} ${member.email || ""} ${member.customRoleName || ""}`
        .toLowerCase()
        .includes(q),
    );
  }, [staff, staffQuery]);

  const individualOverrides = staff.filter(
    (member) =>
      member.model !== "Driver" &&
      !member.customRoleId &&
      Array.isArray(member.permissions) &&
      member.permissions.length > 0,
  ).length;

  const selectRole = (role) => {
    setSelectedRoleId(String(role._id));
  };

  const saveRole = async () => {
    if (!selectedRole) return toast.error("Select a role first");
    if (!roleForm.name.trim()) return toast.error("Role name is required");
    if (roleForm.permissions.length === 0) {
      return toast.error("Select at least one module permission");
    }

    try {
      setSaving(true);
      await api.put(`/school-staff-roles/${selectedRole._id}`, {
        name: roleForm.name.trim(),
        description: roleForm.description.trim(),
        permissions: roleForm.permissions,
        submodulePermissions: roleForm.submodulePermissions,
      });
      toast.success("Role permissions saved — assigned staff were updated");
      await load();
    } catch (err) {
      toast.error(err.response?.data?.message || "Could not save role permissions");
    } finally {
      setSaving(false);
    }
  };

  const resetRole = () => {
    if (!selectedRole) return;
    setRoleForm({
      name: selectedRole.name || "",
      description: selectedRole.description || "",
      ...normalizePermissionState(
        selectedRole.permissions || [],
        selectedRole.submodulePermissions || [],
      ),
    });
  };

  const openCreateRole = () => {
    setNewRole({
      name: "",
      description: "",
      basedOn: selectedRole ? String(selectedRole._id) : String(roles[0]?._id || ""),
    });
    setCreateOpen(true);
  };

  const createRole = async () => {
    const name = newRole.name.trim();
    if (!name) return toast.error("Role name is required");
    if (modules.length === 0) return toast.error("No modules are available for this school");

    const baseRole = roles.find((r) => String(r._id) === String(newRole.basedOn));
    const baseState = baseRole
      ? normalizePermissionState(baseRole.permissions || [], baseRole.submodulePermissions || [])
      : applyAllFor(modules, true);
    const permissions = baseState.permissions.length
      ? baseState.permissions
      : modules.map((m) => m.key);
    const submodulePermissions = permissions.length
      ? baseState.submodulePermissions
      : permissions.flatMap((key) => getSubmoduleIdsForModule(key));

    try {
      setSaving(true);
      const res = await api.post("/school-staff-roles", {
        name,
        description: newRole.description.trim(),
        permissions,
        submodulePermissions,
        isActive: true,
      });
      const createdId = String(res.data?.data?._id || "");
      toast.success("Role created");
      setCreateOpen(false);
      await load();
      if (createdId) setSelectedRoleId(createdId);
    } catch (err) {
      toast.error(err.response?.data?.message || "Could not create role");
    } finally {
      setSaving(false);
    }
  };

  const openManageAccess = (member) => {
    if (member.model === "Driver") {
      toast.info("Drivers do not carry ERP module permissions.");
      return;
    }
    setAccessModal({
      member,
      customRoleId: member.customRoleId ? String(member.customRoleId) : "",
      ...normalizePermissionState(member.permissions || [], member.submodulePermissions || []),
    });
  };

  const selectedAccessRole = roles.find(
    (role) => String(role._id) === String(accessModal?.customRoleId),
  );

  const handleAccessRoleSelect = (roleId) => {
    if (!roleId) {
      setAccessModal((state) => ({ ...state, customRoleId: "" }));
      return;
    }
    const role = roles.find((item) => String(item._id) === String(roleId));
    setAccessModal((state) => ({
      ...state,
      customRoleId: roleId,
      ...(role
        ? normalizePermissionState(
            role.permissions || [],
            role.submodulePermissions || [],
          )
        : {}),
    }));
  };

  const saveAccess = async () => {
    if (!accessModal) return;
    if (!accessModal.customRoleId && accessModal.permissions.length === 0) {
      return toast.error("Select a role or at least one module permission");
    }

    const { member } = accessModal;
    const payload = accessModal.customRoleId
      ? { customRoleId: accessModal.customRoleId }
      : {
          permissions: accessModal.permissions,
          submodulePermissions: accessModal.submodulePermissions,
          // Direct per-person access must win over any legacy role link.
          customRoleId: "",
        };

    if (member.model === "Teacher") {
      payload.subjects = member.subjects || [];
      payload.assignedClasses = (member.assignedClasses || []).map((item) =>
        typeof item === "object" ? item._id : item,
      );
    }

    try {
      setSaving(true);
      const url =
        member.model === "Teacher"
          ? `/teachers/${member._id}`
          : `/staff/${member._id}`;
      await api.put(url, payload);
      toast.success(`Access saved for ${member.fullName || member.email || "user"}`);
      setAccessModal(null);
      await load();
    } catch (err) {
      toast.error(err.response?.data?.message || "Could not save user access");
    } finally {
      setSaving(false);
    }
  };

  const tabButton = (active) =>
    `px-3.5 py-1.5 rounded-md font-bold inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap ${
      active ? "bg-white text-[#4834b8] shadow-xs" : "text-slate-600 hover:text-slate-900"
    }`;

  const permissionCountLabel = (state) =>
    `${state.permissions.length}/${modules.length} modules · ${state.submodulePermissions.length} sub-modules`;

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="max-w-[260px] sm:max-w-2xl">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-[#4834b8]" />
            <h2 className="text-lg font-bold text-slate-900">
              Access Control - Role &amp; Staff User Management
            </h2>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Save role templates and individual staff overrides. Changes apply
            immediately to menus and API access.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={openCreateRole}
            disabled={modules.length === 0}
            className="px-4 py-2 rounded-lg bg-[#4834b8] hover:bg-[#3a289c] disabled:bg-slate-300 disabled:cursor-not-allowed text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Create Role</span>
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" className="inline-flex items-center gap-1 bg-slate-100 p-1 rounded-lg text-xs">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "roles"}
            onClick={() => setActiveTab("roles")}
            className={tabButton(activeTab === "roles")}
          >
            <Shield className="w-3.5 h-3.5" />
            <span>Role-Based Access ({roles.length})</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "staff"}
            onClick={() => setActiveTab("staff")}
            className={tabButton(activeTab === "staff")}
          >
            <Users className="w-3.5 h-3.5" />
            <span>Staff / User-Based Access ({staff.length})</span>
          </button>
        </div>
        <div className="text-[11.5px] text-slate-500 flex items-center gap-2">
          <span>
            Individual staff overrides:{" "}
            <strong className="font-mono tabular-nums text-slate-900">{individualOverrides}</strong>{" "}
            / <span className="font-mono tabular-nums">{staff.filter((s) => s.model !== "Driver").length}</span>
          </span>
        </div>
      </div>

      {loading ? (
        <div className="bg-white border border-slate-200 rounded-xl py-16 flex items-center justify-center gap-2 text-sm text-slate-500">
          <Loader2 className="w-4 h-4 animate-spin" />
          Loading access control…
        </div>
      ) : activeTab === "roles" ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Defined roles */}
          <div className="lg:col-span-4 xl:col-span-3 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="p-3.5 border-b border-slate-200 bg-slate-50/70">
              <span className="text-xs font-bold text-slate-800">
                Defined Roles ({roles.length})
              </span>
            </div>
            <div className="divide-y divide-slate-100 max-h-[640px] overflow-y-auto">
              {roles.map((role) => {
                const active = String(role._id) === String(selectedRoleId);
                return (
                  <button
                    key={role._id}
                    type="button"
                    onClick={() => selectRole(role)}
                    className={`w-full text-left px-3.5 py-3 transition cursor-pointer flex flex-col gap-1 ${
                      active
                        ? "bg-indigo-50/80 text-slate-900"
                        : "bg-white hover:bg-slate-50 text-slate-700"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`text-xs font-bold truncate ${active ? "text-[#4834b8]" : "text-slate-900"}`}
                      >
                        {role.name}
                      </span>
                      <span className="text-[10.5px] font-mono font-semibold text-slate-500 tabular-nums shrink-0">
                        {role.permissions?.length || 0}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                      <span>{role.isSystem ? "System role" : "Custom role"}</span>
                      {role.staffCount > 0 && (
                        <span className="font-semibold text-emerald-700">
                          {role.staffCount} assigned
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
              {roles.length === 0 && (
                <div className="px-4 py-8 text-center text-xs text-slate-400">
                  No roles yet. Create one to get started.
                </div>
              )}
            </div>
          </div>

          {/* Role detail + permission tree */}
          <div className="lg:col-span-8 xl:col-span-9 space-y-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1 max-w-2xl">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <Shield className="w-4 h-4 text-[#4834b8]" />
                    <h3 className="text-base font-bold text-slate-900">
                      {roleForm.name || "Select a role"}
                    </h3>
                    {roleDirty && (
                      <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200 text-[10px] font-bold">
                        Unsaved changes
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    {roleForm.description || "Choose modules and sub-modules, then save."}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={resetRole}
                    disabled={!selectedRole}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-50 text-slate-700 font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Reset
                  </button>
                  <button
                    type="button"
                    onClick={saveRole}
                    disabled={saving || !selectedRole}
                    className="px-4 py-1.5 rounded-lg bg-[#4834b8] hover:bg-[#3a289c] disabled:bg-slate-300 disabled:cursor-not-allowed text-white font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    {saving ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Save className="w-3.5 h-3.5" />
                    )}
                    Save Changes
                  </button>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="text-[11px] text-slate-500">
                  <strong className="font-mono tabular-nums text-slate-900">
                    {permissionCountLabel(roleForm)}
                  </strong>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setRoleForm((state) => ({
                        ...state,
                        ...applyAllFor(modules, true),
                      }))
                    }
                    disabled={!selectedRole}
                    className="px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 disabled:opacity-50 text-emerald-800 font-semibold cursor-pointer whitespace-nowrap"
                  >
                    Grant All
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setRoleForm((state) => ({
                        ...state,
                        ...applyAllFor(modules, false),
                      }))
                    }
                    disabled={!selectedRole}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-50 text-slate-700 font-semibold cursor-pointer whitespace-nowrap"
                  >
                    Clear All
                  </button>
                </div>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="mb-3 flex items-center justify-between">
                <div className="text-xs font-bold text-slate-800">
                  Module &amp; Sub-module Permissions
                </div>
                <div className="text-[11px] text-slate-500">
                  Expand a module to fine-tune its screens.
                </div>
              </div>
              {selectedRole ? (
                <ModulePermissionTree
                  modules={modules}
                  permissions={roleForm.permissions}
                  submodulePermissions={roleForm.submodulePermissions}
                  onToggleModule={(key) => setRoleForm((state) => toggleModuleFor(state, key))}
                  onToggleSubmodule={(id) =>
                    setRoleForm((state) => toggleSubmoduleFor(state, id))
                  }
                />
              ) : (
                <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-10 text-center text-xs text-slate-500">
                  Create or select a role to configure permissions.
                </div>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs font-bold text-slate-800">
              Staff / User-Based Access ({staff.length})
            </div>
            <div className="relative w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={staffQuery}
                onChange={(e) => setStaffQuery(e.target.value)}
                placeholder="Search staff, code or role…"
                aria-label="Search staff users"
                className="w-full pl-8 pr-2.5 py-1.5 border border-slate-200 rounded-lg bg-white text-xs text-slate-900 focus:outline-none focus:border-[#4834b8]"
              />
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#5c5987] text-white font-semibold">
                  <th className="py-2.5 px-3.5">Code</th>
                  <th className="py-2.5 px-3">Staff Name</th>
                  <th className="py-2.5 px-3">Access Source</th>
                  <th className="py-2.5 px-3">Modules</th>
                  <th className="py-2.5 px-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredStaff.map((member) => {
                  const isDriver = member.model === "Driver";
                  return (
                    <tr key={`${member.model}-${member._id}`} className="hover:bg-indigo-50/25 transition">
                      <td className="py-2.5 px-3.5 font-mono font-bold text-slate-700">
                        {member.staffId || member.email || "-"}
                      </td>
                      <td className="py-2.5 px-3 font-semibold text-slate-900">
                        {member.fullName || "-"}
                        <div className="text-[10.5px] font-normal text-slate-500">
                          {member.model || "Staff"}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-slate-600">
                        {isDriver
                          ? "Transport record"
                          : member.customRoleName || "Individual permissions"}
                      </td>
                      <td className="py-2.5 px-3">
                        <span
                          className={`text-[11px] font-bold ${
                            member.permissions?.length ? "text-[#4834b8]" : "text-slate-400"
                          }`}
                        >
                          {isDriver ? "N/A" : `${member.permissions?.length || 0} enabled`}
                        </span>
                      </td>
                      <td className="py-2.5 px-3.5 text-right">
                        <button
                          type="button"
                          onClick={() => openManageAccess(member)}
                          disabled={isDriver}
                          title={isDriver ? "Drivers do not have ERP module permissions" : undefined}
                          className="px-2.5 py-1.5 rounded-lg border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 disabled:bg-slate-100 disabled:border-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed text-[#4834b8] text-[11px] font-bold cursor-pointer"
                        >
                          Manage Access
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {filteredStaff.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-slate-400">
                      {staff.length === 0
                        ? "No staff users found."
                        : "No staff users match your search."}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Manage access modal */}
      {accessModal && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-3xl max-h-[90vh] overflow-hidden flex flex-col">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Users size={18} className="text-[#4834b8]" />
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    Manage Access — {accessModal.member.fullName || accessModal.member.email}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {accessModal.member.customRoleName || "Individual permissions"} ·{" "}
                    {accessModal.member.staffId || accessModal.member.model}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAccessModal(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                aria-label="Close"
              >
                <X size={16} />
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Access Role
                </label>
                <select
                  value={accessModal.customRoleId}
                  onChange={(event) => handleAccessRoleSelect(event.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-xs text-slate-900 focus:outline-none focus:border-[#4834b8] cursor-pointer"
                >
                  <option value="">Individual permissions (custom to this user)</option>
                  {roles
                    .filter((role) => role.isActive !== false)
                    .map((role) => (
                      <option key={role._id} value={String(role._id)}>
                        {role.name}
                        {role.department ? ` · ${role.department}` : ""}
                      </option>
                    ))}
                </select>
                <p className="text-[11px] text-slate-500 mt-1">
                  {accessModal.customRoleId
                    ? "Permissions follow this role and update automatically when the role changes."
                    : "Grant modules directly to this user. This overrides any previously assigned role."}
                </p>
              </div>

              {accessModal.customRoleId ? (
                <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-4 space-y-2">
                  <div className="flex items-center gap-2 font-bold text-[#4834b8]">
                    <ShieldCheck className="w-4 h-4" />
                    {selectedAccessRole?.name || "School role"}
                  </div>
                  <p className="text-[11px] text-slate-600">
                    {selectedAccessRole?.description ||
                      "This user inherits every module allowed by the selected role."}
                  </p>
                  <p className="text-[11px] font-semibold text-slate-700">
                    {selectedAccessRole?.permissions?.length || 0} modules ·{" "}
                    {selectedAccessRole?.submodulePermissions?.length || 0} sub-modules
                  </p>
                  <button
                    type="button"
                    onClick={() => handleAccessRoleSelect("")}
                    className="text-[11px] font-bold text-[#4834b8] hover:underline cursor-pointer"
                  >
                    Switch to individual permissions
                  </button>
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-[11px] text-slate-500 font-semibold">
                      {permissionCountLabel(accessModal)}
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setAccessModal((state) => ({ ...state, ...applyAllFor(modules, true) }))
                        }
                        className="px-2.5 py-1 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-800 font-semibold cursor-pointer"
                      >
                        Grant All
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setAccessModal((state) => ({ ...state, ...applyAllFor(modules, false) }))
                        }
                        className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-slate-700 font-semibold cursor-pointer"
                      >
                        Clear All
                      </button>
                    </div>
                  </div>
                  <ModulePermissionTree
                    modules={modules}
                    permissions={accessModal.permissions}
                    submodulePermissions={accessModal.submodulePermissions}
                    onToggleModule={(key) =>
                      setAccessModal((state) => toggleModuleFor(state, key))
                    }
                    onToggleSubmodule={(id) =>
                      setAccessModal((state) => toggleSubmoduleFor(state, id))
                    }
                  />
                </>
              )}
            </div>
            <div className="px-5 py-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div className="text-[11px] text-slate-500 inline-flex items-center gap-1">
                <Check className="w-3.5 h-3.5 text-emerald-600" />
                {accessModal.customRoleId
                  ? "Saving links this user to the selected school role."
                  : "Saving creates an individual override for this user."}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setAccessModal(null)}
                  className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={saveAccess}
                  disabled={
                    saving ||
                    (!accessModal.customRoleId && accessModal.permissions.length === 0)
                  }
                  className="px-4 py-2 rounded-lg bg-[#4834b8] hover:bg-[#3a289c] disabled:bg-slate-300 disabled:cursor-not-allowed text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {saving ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Save className="w-3.5 h-3.5" />
                  )}
                  Save Access
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Create role modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldCheck size={18} className="text-[#4834b8]" />
                <h3 className="text-base font-bold text-slate-900">Create Custom ERP Role</h3>
              </div>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                aria-label="Close"
              >
                <X size={16} />
              </button>
            </div>
            <div className="p-5 text-xs space-y-4">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Role Name <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  value={newRole.name}
                  onChange={(e) => setNewRole((p) => ({ ...p, name: e.target.value }))}
                  placeholder="e.g. Exam Cell Coordinator"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-[#4834b8]"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Start Permissions From
                </label>
                <select
                  value={newRole.basedOn}
                  onChange={(e) => setNewRole((p) => ({ ...p, basedOn: e.target.value }))}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:border-[#4834b8] cursor-pointer"
                >
                  {roles.map((role) => (
                    <option key={role._id} value={role._id}>
                      {role.name}
                    </option>
                  ))}
                  {roles.length === 0 && <option value="">All available modules</option>}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Role Description</label>
                <textarea
                  rows={3}
                  value={newRole.description}
                  onChange={(e) => setNewRole((p) => ({ ...p, description: e.target.value }))}
                  placeholder="Describe operational responsibilities for this role."
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-[#4834b8] resize-y"
                />
              </div>
            </div>
            <div className="px-5 pb-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving || !newRole.name.trim() || modules.length === 0}
                onClick={createRole}
                className={`px-4 py-2 rounded-lg text-white text-xs font-bold inline-flex items-center gap-1.5 ${
                  saving || !newRole.name.trim() || modules.length === 0
                    ? "bg-slate-300 cursor-not-allowed"
                    : "bg-[#4834b8] hover:bg-[#3a289c] cursor-pointer"
                }`}
              >
                {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Create Role
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AccessControlRbac;
