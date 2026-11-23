import { useEffect, useState } from "react";
import axios from "axios";
import {
  FaPlus,
  FaTrash,
  FaEdit,
  FaHotel,
  FaArrowLeft,
} from "react-icons/fa";
import { toast } from "react-toastify";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import LoadingSpinner from "../components/LoadingSpinner";

const API = import.meta.env.VITE_API_URL;

const EMPTY_FORM = {
  name: "",
  code: "",
  type: "Boys",
  address: "",
  totalFloors: "1",
  capacity: "",
  wardens: [],
  description: "",
  status: "Active",
};

/** Old hostels only have the flat warden* fields; treat them as one warden. */
const wardensOf = (hostel) => {
  const list = Array.isArray(hostel?.wardens)
    ? hostel.wardens.filter(Boolean)
    : [];
  if (list.length) return list;
  if (hostel?.wardenName || hostel?.wardenId) {
    return [
      {
        wardenId: hostel.wardenId?._id || hostel.wardenId || null,
        wardenType: hostel.wardenType || "staff",
        name: hostel.wardenName || "",
        phone: hostel.wardenPhone || "",
        assignedAt: hostel.createdAt || null,
      },
    ];
  }
  return [];
};

const formatJoined = (value) => {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
};


const HostelBuildings = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const basePath = user?.role === "staff_admin" ? "/staff" : "/school";
  const isMobile = window.innerWidth <= 768;

  const [hostels, setHostels] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  const [filterType, setFilterType] = useState("");

  const [formModal, setFormModal] = useState(false);
  const [isEdit, setIsEdit] = useState(false);
  const [editId, setEditId] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [formLoading, setFormLoading] = useState(false);

  const [deleteModal, setDeleteModal] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [staffList, setStaffList] = useState([]);

  const fetchStaff = async () => {
    try {
      // Wardens can be staff members or teachers flagged as hostel wardens.
      const [staffRes, teacherRes] = await Promise.all([
        axios.get(`${API}/staff`, { withCredentials: true }),
        axios
          .get(`${API}/teachers`, { withCredentials: true })
          .catch(() => ({ data: { data: [] } })),
      ]);

      const all = staffRes.data.data || [];
      const staffWardens = all.filter(
        (s) => s.staffRole === "hostel_warden" || s.isHostelWarden,
      );

      const teacherWardens = (teacherRes.data.data || [])
        .filter((t) => t.isHostelWarden)
        .map((t) => ({
          ...t,
          staffRole: "hostel_warden",
          wardenSource: "teacher",
        }));

      const wardens = [...staffWardens, ...teacherWardens];

      setStaffList(wardens.length > 0 ? wardens : all);
    } catch {
      setStaffList([]);
    }
  };

  const fetchHostels = async () => {
    try {
      setLoading(true);
      const res = await axios.get(`${API}/hostel`, {
        withCredentials: true,
      });
      setHostels(res.data.data || []);
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to load hostels");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchHostels();
  }, []);

  const openAdd = () => {
    setIsEdit(false);
    setEditId(null);
    setForm({ ...EMPTY_FORM });
    fetchStaff();
    setFormModal(true);
  };

  const openEdit = (hostel) => {
    setIsEdit(true);
    setEditId(hostel._id);
    fetchStaff();
    setForm({
      name: hostel.name || "",
      code: hostel.code || "",
      type: hostel.type || "Boys",
      address: hostel.address || "",
      totalFloors: String(hostel.totalFloors ?? 1),
      capacity: hostel.capacity ? String(hostel.capacity) : "",
      wardens: wardensOf(hostel),
      description: hostel.description || "",
      status: hostel.status || "Active",
    });
    setFormModal(true);
  };

  const handleFormSubmit = async () => {
    if (!form.name.trim()) {
      return toast.error("Hostel name is required");
    }

    const floors = Number(form.totalFloors);
    if (form.totalFloors !== "" && (Number.isNaN(floors) || floors < 0)) {
      return toast.error("Total floors must be 0 or more");
    }

    const capacityNum = form.capacity === "" ? 0 : Number(form.capacity);
    if (Number.isNaN(capacityNum) || capacityNum < 0) {
      return toast.error("Capacity must be 0 or more");
    }

    const primaryWarden = form.wardens[0];

    const payload = {
      name: form.name.trim(),
      code: form.code.trim(),
      type: form.type,
      address: form.address.trim(),
      totalFloors: floors || 0,
      capacity: capacityNum,
      wardens: form.wardens.map((w) => ({
        wardenId: w.wardenId || null,
        wardenType: w.wardenType === "teacher" ? "teacher" : "staff",
        name: (w.name || "").trim(),
        phone: (w.phone || "").trim(),
        assignedAt: w.assignedAt || new Date().toISOString(),
      })),
      // Legacy mirror of the first warden (older screens still read these).
      wardenId: primaryWarden?.wardenId || null,
      wardenType: primaryWarden?.wardenType || "staff",
      wardenName: (primaryWarden?.name || "").trim(),
      wardenPhone: (primaryWarden?.phone || "").trim(),
      description: form.description.trim(),
      status: form.status,
    };

    try {
      setFormLoading(true);
      if (isEdit) {
        await axios.put(`${API}/hostel/${editId}`, payload, {
          withCredentials: true,
        });
        toast.success("Hostel updated successfully");
      } else {
        await axios.post(`${API}/hostel`, payload, {
          withCredentials: true,
        });
        toast.success("Hostel created successfully");
      }
      setFormModal(false);
      fetchHostels();
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to save hostel");
    } finally {
      setFormLoading(false);
    }
  };

  const handleDeleteClick = (hostel) => {
    setDeleteTarget(hostel);
    setDeleteModal(true);
  };

  const confirmDelete = async () => {
    try {
      await axios.delete(`${API}/hostel/${deleteTarget._id}`, {
        withCredentials: true,
      });
      toast.success("Hostel deleted successfully");
      setDeleteModal(false);
      setDeleteTarget(null);
      fetchHostels();
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to delete hostel");
    }
  };

  const filtered = hostels.filter((h) => {
    const s = search.toLowerCase();
    const wardenNames = wardensOf(h)
      .map((w) => w.name?.toLowerCase())
      .filter(Boolean);
    const matchSearch =
      !s ||
      h.name?.toLowerCase().includes(s) ||
      h.code?.toLowerCase().includes(s) ||
      h.wardenName?.toLowerCase().includes(s) ||
      wardenNames.some((n) => n.includes(s)) ||
      h.address?.toLowerCase().includes(s);
    const matchStatus = filterStatus ? h.status === filterStatus : true;
    const matchType = filterType ? h.type === filterType : true;
    return matchSearch && matchStatus && matchType;
  });

  const total = hostels.length;
  const active = hostels.filter((h) => h.status === "Active").length;
  const inactive = hostels.filter((h) => h.status === "Inactive").length;
  const totalCapacity = hostels.reduce(
    (sum, h) => sum + (Number(h.capacity) || 0),
    0
  );

  if (loading) {
    return (
      <div className="p-8 flex items-center justify-center min-h-screen">
        <LoadingSpinner label="Loading hostels…" />
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 lg:p-8 text-[rgb(var(--text))] min-h-screen">
      {isMobile && (
        <div className="pt-4">
          <button
            onClick={() => navigate(`${basePath}/hostel`)}
            className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white shadow-sm border border-slate-100 text-sm font-bold text-slate-600 active:scale-95 transition-transform mb-2.5"
          >
            <FaArrowLeft size={16} />
            Back
          </button>
        </div>
      )}

      <div className="mb-6 flex flex-col md:flex-row md:justify-between md:items-center gap-3">
        <div>
          {!isMobile && (
            <button
              onClick={() => navigate(`${basePath}/hostel`)}
              className="flex items-center gap-2 text-sm text-[rgb(var(--text-muted))] hover:text-[rgb(var(--text))] mb-2"
            >
              <FaArrowLeft size={12} /> Hostel Management
            </button>
          )}
          <h1 className="text-2xl sm:text-3xl font-bold">Hostels</h1>
          <p className="text-sm sm:text-base text-[rgb(var(--text-muted))]">
            Create and manage hostel buildings
          </p>
        </div>
        <button
          onClick={openAdd}
          className="text-[rgb(var(--text))] bg-[rgb(var(--primary))] px-4 py-2 rounded-lg flex items-center gap-2 shadow transition"
        >
          <FaPlus />
          Add Hostel
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        <StatCard title="TOTAL HOSTELS" value={total} color="blue" />
        <StatCard title="ACTIVE" value={active} color="green" />
        <StatCard title="INACTIVE" value={inactive} color="gray" />
        <StatCard title="TOTAL CAPACITY" value={totalCapacity} color="indigo" />
      </div>

      <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-3 mb-4">
        <h2 className="text-lg font-semibold">Hostel Directory</h2>
        <div className="flex gap-2 flex-wrap">
          <input
            type="text"
            placeholder="Search name, code, warden..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="border rounded-lg px-3 py-2 w-full sm:w-64 focus:ring-2 focus:ring-indigo-500 outline-none text-sm text-[rgb(var(--text))] bg-[rgb(var(--surface))]"
          />
          <select
            value={filterType}
            onChange={(e) => setFilterType(e.target.value)}
            className="border rounded-lg px-3 py-2 focus:ring-2 focus:ring-indigo-500 outline-none text-sm text-[rgb(var(--text))] bg-[rgb(var(--surface))]"
          >
            <option value="">All Types</option>
            <option value="Boys">Boys</option>
            <option value="Girls">Girls</option>
            <option value="Co-ed">Co-ed</option>
          </select>
          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            className="border rounded-lg px-3 py-2 focus:ring-2 focus:ring-indigo-500 outline-none text-sm text-[rgb(var(--text))] bg-[rgb(var(--surface))]"
          >
            <option value="">All Status</option>
            <option value="Active">Active</option>
            <option value="Inactive">Inactive</option>
          </select>
        </div>
      </div>

      <div className="bg-[rgb(var(--surface))] text-[rgb(var(--text))] rounded-xl shadow">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr>
                <th className="p-4 text-left">Hostel</th>
                <th className="p-4 text-left">Type</th>
                <th className="p-4 text-left">Warden</th>
                <th className="p-4 text-left">Floors</th>
                <th className="p-4 text-left">Capacity</th>
                <th className="p-4 text-left">Status</th>
                <th className="p-4 text-center">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((hostel) => (
                <tr key={hostel._id} className="border-t">
                  <td className="p-4">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 bg-indigo-100 text-indigo-600 rounded-full flex items-center justify-center shrink-0">
                        <FaHotel />
                      </div>
                      <div>
                        <p className="font-bold text-[rgb(var(--primary))]">
                          {hostel.name}
                        </p>
                        <p className="text-xs text-[rgb(var(--text-muted))]">
                          {hostel.code || "No code"}
                          {hostel.address ? ` · ${hostel.address}` : ""}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="p-4">{hostel.type || "-"}</td>
                  <td className="p-4">
                    {(() => {
                      const list = wardensOf(hostel);
                      if (!list.length) {
                        return <span className="text-[rgb(var(--text-muted))]">Unassigned</span>;
                      }
                      return (
                        <ul className="space-y-1.5">
                          {list.map((w, idx) => {
                            const joined = formatJoined(w.assignedAt);
                            return (
                              <li key={`${w.wardenId || w.name}-${idx}`}>
                                <p className="font-medium leading-tight">
                                  {w.name || "Unnamed warden"}
                                  {list.length > 1 && (
                                    <span className="ml-2 text-[10px] uppercase tracking-wide text-indigo-600 bg-indigo-50 px-1.5 py-0.5 rounded">
                                      Warden {idx + 1}
                                    </span>
                                  )}
                                </p>
                                <p className="text-xs text-[rgb(var(--text-muted))]">
                                  {w.phone || "—"}
                                  {joined ? ` · Since ${joined}` : ""}
                                </p>
                              </li>
                            );
                          })}
                        </ul>
                      );
                    })()}
                  </td>
                  <td className="p-4">{hostel.totalFloors ?? 0}</td>
                  <td className="p-4">
                    {hostel.capacity ?? 0}
                    <span className="text-[rgb(var(--text-muted))] text-xs">
                      {" "}
                      beds
                    </span>
                  </td>
                  <td className="p-4">
                    <span
                      className={`px-3 py-1 text-xs font-medium rounded-full ${
                        hostel.status === "Active"
                          ? "bg-green-100 text-green-600"
                          : "bg-gray-100 text-gray-500"
                      }`}
                    >
                      {hostel.status || "Active"}
                    </span>
                  </td>
                  <td className="p-4">
                    <div className="flex items-center justify-center gap-2 flex-wrap">
                      <button
                        onClick={() => openEdit(hostel)}
                        className="px-3 py-1 bg-gray-100 text-gray-700 rounded hover:bg-gray-200 transition text-xs font-medium flex items-center gap-1"
                      >
                        <FaEdit className="text-xs" />
                        Edit
                      </button>
                      <button
                        onClick={() => handleDeleteClick(hostel)}
                        className="px-3 py-1 bg-red-100 text-red-600 rounded hover:bg-red-200 transition text-xs font-medium flex items-center gap-1"
                      >
                        <FaTrash className="text-xs" />
                        Delete
                      </button>
                    </div>
                  </td>
                </tr>
              ))}

              {filtered.length === 0 && (
                <tr>
                  <td
                    colSpan="7"
                    className="text-center py-10 text-[rgb(var(--text-muted))]"
                  >
                    No hostels found. Click &quot;Add Hostel&quot; to create one.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {formModal && (
        <HostelFormModal
          isEdit={isEdit}
          form={form}
          setForm={setForm}
          staffList={staffList}
          onClose={() => {
            setFormModal(false);
            setForm({ ...EMPTY_FORM });
          }}
          onSubmit={handleFormSubmit}
          loading={formLoading}
        />
      )}

      {deleteModal && deleteTarget && (
        <DeleteModal
          hostel={deleteTarget}
          onCancel={() => {
            setDeleteModal(false);
            setDeleteTarget(null);
          }}
          onConfirm={confirmDelete}
        />
      )}
    </div>
  );
};

export default HostelBuildings;

const StatCard = ({ title, value, color = "blue" }) => {
  const colors = {
    blue: "border-l-blue-500",
    green: "border-l-green-500",
    gray: "border-l-gray-400",
    indigo: "border-l-indigo-500",
  };
  return (
    <div
      className={`text-[rgb(var(--text))] bg-[rgb(var(--surface))] rounded-xl shadow p-5 border-l-4 ${colors[color]}`}
    >
      <p className="text-xs sm:text-sm font-medium">{title}</p>
      <p className="text-xl sm:text-2xl font-bold mt-1">{value}</p>
    </div>
  );
};

const HostelFormModal = ({ isEdit, form, setForm, staffList, onClose, onSubmit, loading }) => {
  const set = (key) => (e) =>
    setForm((p) => ({ ...p, [key]: e.target.value }));

  const addWarden = (e) => {
    const id = e.target.value;
    if (!id) return;
    const staff = staffList.find((s) => String(s._id) === String(id));
    if (!staff) return;
    setForm((p) => {
      if (p.wardens.some((w) => String(w.wardenId) === String(id))) return p;
      return {
        ...p,
        wardens: [
          ...p.wardens,
          {
            wardenId: staff._id,
            wardenType: staff.wardenSource === "teacher" ? "teacher" : "staff",
            name: staff.fullName || "",
            phone: staff.phone || "",
            assignedAt: new Date().toISOString(),
          },
        ],
      };
    });
    e.target.value = "";
  };

  const addManualWarden = () =>
    setForm((p) => ({
      ...p,
      wardens: [
        ...p.wardens,
        {
          wardenId: null,
          wardenType: "staff",
          name: "",
          phone: "",
          assignedAt: new Date().toISOString(),
        },
      ],
    }));

  const updateWarden = (index, key, value) =>
    setForm((p) => ({
      ...p,
      wardens: p.wardens.map((w, i) =>
        i === index ? { ...w, [key]: value } : w
      ),
    }));

  const removeWarden = (index) => {
    if (!window.confirm("Remove this warden from the hostel? This cannot be undone.")) return;
    setForm((p) => ({
      ...p,
      wardens: p.wardens.filter((_, i) => i !== index),
    }));
  };

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 overflow-y-auto">
      <div className="text-[rgb(var(--text))] bg-[rgb(var(--surface))] rounded-xl p-6 w-full max-w-lg mx-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-indigo-100 rounded-full flex items-center justify-center">
              <FaHotel className="text-indigo-600" />
            </div>
            <div>
              <h3 className="text-lg font-semibold">
                {isEdit ? "Edit Hostel" : "Add Hostel Building"}
              </h3>
              <p className="text-sm text-[rgb(var(--text-muted))]">
                {isEdit
                  ? "Update hostel building details"
                  : "Create a new hostel building"}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-[rgb(var(--primary))] text-xl font-bold"
          >
            ✕
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-[rgb(var(--text-muted))] uppercase tracking-wide mb-1">
              Hostel Name *
            </label>
            <input
              type="text"
              placeholder="e.g. Boys Hostel A"
              value={form.name}
              onChange={set("name")}
              className="w-full border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none bg-[rgb(var(--surface))]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[rgb(var(--text-muted))] uppercase tracking-wide mb-1">
              Code
            </label>
            <input
              type="text"
              placeholder="e.g. HST-A"
              value={form.code}
              onChange={set("code")}
              className="w-full border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none bg-[rgb(var(--surface))]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[rgb(var(--text-muted))] uppercase tracking-wide mb-1">
              Type
            </label>
            <select
              value={form.type}
              onChange={set("type")}
              className="w-full border rounded-lg px-3 py-2 text-sm bg-[rgb(var(--surface))]"
            >
              <option value="Boys">Boys</option>
              <option value="Girls">Girls</option>
              <option value="Co-ed">Co-ed</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[rgb(var(--text-muted))] uppercase tracking-wide mb-1">
              Total Floors
            </label>
            <input
              type="number"
              min="0"
              placeholder="e.g. 3"
              value={form.totalFloors}
              onChange={set("totalFloors")}
              className="w-full border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none bg-[rgb(var(--surface))]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[rgb(var(--text-muted))] uppercase tracking-wide mb-1">
              Capacity (beds)
            </label>
            <input
              type="number"
              min="0"
              placeholder="e.g. 120"
              value={form.capacity}
              onChange={set("capacity")}
              className="w-full border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none bg-[rgb(var(--surface))]"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-[rgb(var(--text-muted))] uppercase tracking-wide mb-1">
              Wardens (Staff / Teachers)
            </label>
            <p className="text-xs text-[rgb(var(--text-muted))] mb-2">
              A hostel can have more than one warden — add as many as needed.
            </p>

            {form.wardens.length > 0 && (
              <ul className="space-y-2 mb-2">
                {form.wardens.map((w, index) => (
                  <li
                    key={`${w.wardenId || "manual"}-${index}`}
                    className="border rounded-lg p-2 bg-[rgb(var(--surface))]"
                  >
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-[10px] uppercase tracking-wide text-indigo-600 bg-indigo-50 px-1.5 py-0.5 rounded shrink-0">
                          Warden {index + 1}
                        </span>
                        {w.wardenType === "teacher" && (
                          <span className="text-[10px] uppercase tracking-wide text-emerald-600 bg-emerald-50 px-1.5 py-0.5 rounded shrink-0">
                            Teacher
                          </span>
                        )}
                        <span className="text-xs text-[rgb(var(--text-muted))] truncate">
                          {formatJoined(w.assignedAt) ? `Since ${formatJoined(w.assignedAt)}` : ""}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeWarden(index)}
                        className="text-red-500 hover:text-red-700 text-xs font-semibold shrink-0"
                        title="Remove warden"
                      >
                        Remove
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="text"
                        placeholder="Warden name"
                        value={w.name || ""}
                        onChange={(e) => updateWarden(index, "name", e.target.value)}
                        className="w-full border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none bg-[rgb(var(--surface))]"
                      />
                      <input
                        type="text"
                        placeholder="Phone"
                        value={w.phone || ""}
                        onChange={(e) => updateWarden(index, "phone", e.target.value)}
                        className="w-full border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none bg-[rgb(var(--surface))]"
                      />
                    </div>
                  </li>
                ))}
              </ul>
            )}

            <div className="flex flex-col sm:flex-row gap-2">
              <select
                value=""
                onChange={addWarden}
                className="w-full border rounded-lg px-3 py-2 text-sm bg-[rgb(var(--surface))]"
              >
                <option value="">+ Add warden from staff</option>
                {staffList
                  .filter(
                    (s) =>
                      !form.wardens.some(
                        (w) => String(w.wardenId) === String(s._id)
                      )
                  )
                  .map((s) => (
                    <option key={s._id} value={s._id}>
                      {s.fullName}
                      {s.staffRole === "hostel_warden" || s.isHostelWarden
                        ? " (Warden)"
                        : ""}
                      {s.wardenSource === "teacher" ? " · Teacher" : ""}
                    </option>
                  ))}
              </select>
              <button
                type="button"
                onClick={addManualWarden}
                className="px-3 py-2 rounded-lg border text-sm font-medium whitespace-nowrap hover:bg-gray-50"
              >
                + Manual entry
              </button>
            </div>
            {staffList.length === 0 && (
              <p className="text-xs text-[rgb(var(--text-muted))] mt-2">
                No staff or teachers marked as wardens yet. Use “Manual entry” or
                flag a staff member as a hostel warden.
              </p>
            )}
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-[rgb(var(--text-muted))] uppercase tracking-wide mb-1">
              Address / Location
            </label>
            <input
              type="text"
              placeholder="e.g. North Campus, Block B"
              value={form.address}
              onChange={set("address")}
              className="w-full border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none bg-[rgb(var(--surface))]"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-[rgb(var(--text-muted))] uppercase tracking-wide mb-1">
              Description
            </label>
            <textarea
              rows={2}
              placeholder="Optional notes"
              value={form.description}
              onChange={set("description")}
              className="w-full border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none bg-[rgb(var(--surface))] resize-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[rgb(var(--text-muted))] uppercase tracking-wide mb-1">
              Status
            </label>
            <select
              value={form.status}
              onChange={set("status")}
              className="w-full border rounded-lg px-3 py-2 text-sm bg-[rgb(var(--surface))]"
            >
              <option value="Active">Active</option>
              <option value="Inactive">Inactive</option>
            </select>
          </div>
        </div>

        <div className="flex justify-end gap-2 mt-6">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border text-sm font-medium hover:bg-gray-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onSubmit}
            disabled={loading}
            className="px-4 py-2 rounded-lg bg-[rgb(var(--primary))] text-sm font-medium text-[rgb(var(--text))] disabled:opacity-60"
          >
            {loading ? "Saving..." : isEdit ? "Update Hostel" : "Create Hostel"}
          </button>
        </div>
      </div>
    </div>
  );
};

const DeleteModal = ({ hostel, onCancel, onConfirm }) => (
  <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 overflow-y-auto">
    <div className="bg-[rgb(var(--surface))] text-[rgb(var(--text))] rounded-xl p-6 w-full max-w-md mx-4 my-auto max-h-[min(92vh,880px)] overflow-y-auto">
      <h3 className="text-lg font-semibold mb-2">Delete Hostel?</h3>
      <p className="text-sm text-[rgb(var(--text-muted))] mb-5">
        Are you sure you want to delete{" "}
        <span className="font-semibold text-[rgb(var(--text))]">
          {hostel.name}
        </span>
        ? This action cannot be undone.
      </p>
      <div className="flex justify-end gap-2">
        <button
          onClick={onCancel}
          className="px-4 py-2 rounded-lg border text-sm font-medium"
        >
          Cancel
        </button>
        <button
          onClick={onConfirm}
          className="px-4 py-2 rounded-lg bg-red-600 text-white text-sm font-medium"
        >
          Delete
        </button>
      </div>
    </div>
  </div>
);
