import { useEffect, useState } from "react";
import axios from "axios";
import { FaEdit, FaPlus, FaStream } from "react-icons/fa";
import { toast } from "react-toastify";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import AcademicHeaderActions from "../components/AcademicHeaderActions";
import AcademicSetupNav from "../components/AcademicSetupNav";

const API = import.meta.env.VITE_API_URL;

const emptyForm = () => ({
  name: "",
  code: "",
  description: "",
});

export default function StreamManagement() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const canManage =
    user?.role === "school_admin" || user?.role === "super_admin";

  const [streams, setStreams] = useState([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [togglingId, setTogglingId] = useState("");
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(emptyForm());

  const fetchStreams = async () => {
    try {
      setLoading(true);
      // No status filter: Stream Master must list every stream, including inactive ones.
      const { data } = await axios.get(`${API}/streams/all`, {
        withCredentials: true,
      });
      setStreams(data?.streams || data?.data || []);
    } catch (error) {
      toast.error(error.response?.data?.message || "Failed to load streams");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStreams();
  }, []);

  const openCreate = () => {
    setEditing(null);
    setForm(emptyForm());
    setShowModal(true);
  };

  const openEdit = (stream) => {
    setEditing(stream);
    setForm({
      name: stream.name || "",
      code: stream.code || "",
      description: stream.description || "",
    });
    setShowModal(true);
  };

  const closeModal = () => {
    setShowModal(false);
    setEditing(null);
    setForm(emptyForm());
  };

  const saveStream = async () => {
    if (!form.name.trim()) {
      toast.error("Stream name is required");
      return;
    }
    try {
      setSaving(true);
      const payload = {
        name: form.name.trim(),
        code: form.code.trim(),
        description: form.description.trim(),
      };
      if (!editing?._id) {
        // Streams are created here first; classes assign from this master list.
        payload.status = "Active";
        payload.compulsorySubjectIds = [];
        payload.allowEmptyCompulsorySubjects = true;
      }
      if (editing?._id) {
        await axios.put(`${API}/streams/update/${editing._id}`, payload, {
          withCredentials: true,
        });
        toast.success("Stream updated");
      } else {
        await axios.post(`${API}/streams/create`, payload, {
          withCredentials: true,
        });
        toast.success("Stream created");
      }
      closeModal();
      fetchStreams();
    } catch (error) {
      toast.error(error.response?.data?.message || "Could not save stream");
    } finally {
      setSaving(false);
    }
  };

  const toggleStreamStatus = async (stream) => {
    const nextStatus = stream.status === "Inactive" ? "Active" : "Inactive";
    try {
      setTogglingId(stream._id);
      await axios.put(
        `${API}/streams/update/${stream._id}`,
        { status: nextStatus },
        { withCredentials: true },
      );
      toast.success(
        nextStatus === "Inactive"
          ? "Stream deactivated"
          : "Stream reactivated",
      );
      fetchStreams();
    } catch (error) {
      toast.error(error.response?.data?.message || "Could not update status");
    } finally {
      setTogglingId("");
    }
  };

  const subjectLabel = (stream) => {
    const names =
      stream.compulsorySubjectNames ||
      stream.compulsorySubjects?.map((s) => s.name) ||
      [];
    return names.length ? names.join(", ") : "None";
  };

  return (
    <div className="min-h-screen bg-[rgb(var(--bg))] p-4 text-[rgb(var(--text))] md:p-6">
      <div className="space-y-6">
        {/* Wizard header */}
        <div className="bg-white border border-slate-200 rounded-xl px-5 py-4 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-lg font-bold text-slate-900 tracking-tight">
                Academic Curriculum &amp; Class Setup
              </h2>
              <span className="text-xs font-mono text-slate-400">·</span>
              <span className="text-xs font-semibold text-[#4834b8]">
                Subjects Master → Stream Master → Class → Stream Assignment → Sections
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Create and maintain the school-wide stream catalog here. Classes
              only assign streams that already exist in this master list.
            </p>
          </div>
          <AcademicHeaderActions />
        </div>

        <AcademicSetupNav active="streams" />

        {/* Stream Master repository */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <FaStream className="text-[#4834b8]" />
                Stream Master
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Add, edit, or deactivate streams. All streams are listed here,
                including inactive ones.
              </p>
            </div>
            {canManage && (
              <button
                type="button"
                onClick={openCreate}
                className="px-3.5 py-1.5 rounded-lg bg-[#4834b8] hover:bg-[#3a289c] text-white font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer text-xs"
              >
                <FaPlus size={12} /> Add Stream
              </button>
            )}
          </div>

          {loading ? (
            <p className="py-10 text-center text-sm text-slate-400">
              Loading streams…
            </p>
          ) : streams.length === 0 ? (
            <p className="py-10 text-center text-sm text-slate-400">
              No streams yet. Use <span className="font-semibold">Add Stream</span>{" "}
              to create the first one.
            </p>
          ) : (
            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-left border-collapse text-[rgb(var(--text))]">
                <thead>
                  <tr className="bg-[#5c5987] text-white font-semibold text-[11.5px]">
                    <th className="py-2.5 px-3 w-12">#</th>
                    <th className="py-2.5 px-3">Stream Name</th>
                    <th className="py-2.5 px-3">Code</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3">Compulsory Subjects</th>
                    <th className="py-2.5 px-3">Description</th>
                    <th className="py-2.5 px-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {streams.map((stream, index) => {
                    const isInactive = stream.status === "Inactive";
                    return (
                      <tr key={stream._id} className="hover:bg-slate-50/80 align-top">
                        <td className="py-2.5 px-3 font-mono tabular-nums text-slate-500">
                          {index + 1}
                        </td>
                        <td className="py-2.5 px-3 font-bold text-slate-900">
                          {stream.name}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-slate-600 whitespace-nowrap">
                          {stream.code || "—"}
                        </td>
                        <td className="py-2.5 px-3">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                              isInactive
                                ? "bg-slate-200 text-slate-600"
                                : "bg-emerald-100 text-emerald-700"
                            }`}
                          >
                            {isInactive ? "Inactive" : "Active"}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-[11px] text-slate-700 max-w-[220px]">
                          <span className="line-clamp-2">{subjectLabel(stream)}</span>
                        </td>
                        <td className="py-2.5 px-3 text-[11px] text-slate-500 max-w-[220px]">
                          <span className="line-clamp-2">{stream.description || "—"}</span>
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {canManage && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openEdit(stream)}
                                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-700 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer hover:bg-slate-50"
                                >
                                  <FaEdit size={11} /> Edit
                                </button>
                                <button
                                  type="button"
                                  disabled={togglingId === stream._id}
                                  onClick={() => toggleStreamStatus(stream)}
                                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer disabled:opacity-50 ${
                                    isInactive
                                      ? "border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                                      : "border border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100"
                                  }`}
                                >
                                  {togglingId === stream._id
                                    ? "Updating…"
                                    : isInactive
                                      ? "Reactivate"
                                      : "Deactivate"}
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Step navigation */}
        <div className="bg-white border border-slate-200 rounded-xl px-5 py-3 flex items-center justify-between gap-3 text-xs">
          <button
            type="button"
            onClick={() => navigate("/school/subjects-master")}
            className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:bg-slate-50"
          >
            <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m12 19-7-7 7-7"></path><path d="M19 12H5"></path></svg>
            Previous: Subjects Master
          </button>
          <button
            type="button"
            onClick={() => navigate("/school/classes-subjects")}
            className="px-4 py-2 rounded-lg bg-[#4834b8] hover:bg-[#3a289c] text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            Next: Class &amp; Sections
            <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14"></path><path d="m12 5 7 7-7 7"></path></svg>
          </button>
        </div>
      </div>

      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto">
          <div className="flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl bg-[rgb(var(--surface))] text-[rgb(var(--text))] shadow-2xl">
            <div className="border-b border-[rgb(var(--border))] px-6 py-4">
              <h2 className="text-lg font-semibold">
                {editing ? "Edit Stream" : "Add Stream"}
              </h2>
              <p className="mt-0.5 text-xs text-[rgb(var(--text-muted))]">
                Streams created here become available for class assignment.
              </p>
            </div>
            <div className="grid flex-1 grid-cols-1 gap-4 overflow-y-auto p-6 sm:grid-cols-2">
              <label className="flex flex-col gap-2 text-sm font-medium sm:col-span-2">
                Stream Name *
                <input
                  value={form.name}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, name: e.target.value }))
                  }
                  className="rounded-xl border border-[rgb(var(--border))] bg-[rgb(var(--bg))] px-3 py-2.5"
                  placeholder="e.g. Science"
                />
              </label>
              <label className="flex flex-col gap-2 text-sm font-medium">
                Code
                <input
                  value={form.code}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, code: e.target.value }))
                  }
                  className="rounded-xl border border-[rgb(var(--border))] bg-[rgb(var(--bg))] px-3 py-2.5"
                  placeholder="e.g. SCI"
                />
              </label>
              <label className="flex flex-col gap-2 text-sm font-medium sm:col-span-2">
                Description
                <textarea
                  value={form.description}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      description: e.target.value,
                    }))
                  }
                  rows={3}
                  className="rounded-xl border border-[rgb(var(--border))] bg-[rgb(var(--bg))] px-3 py-2.5"
                  placeholder="Optional notes"
                />
              </label>
            </div>
            <div className="flex justify-end gap-3 border-t border-[rgb(var(--border))] px-6 py-4">
              <button
                type="button"
                onClick={closeModal}
                className="rounded-xl border border-[rgb(var(--border))] px-4 py-2.5 text-sm font-medium"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={saveStream}
                disabled={saving}
                className="rounded-xl bg-[rgb(var(--primary))] px-4 py-2.5 text-sm font-medium text-white disabled:opacity-60"
              >
                {saving ? "Saving…" : editing ? "Update" : "Create"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
