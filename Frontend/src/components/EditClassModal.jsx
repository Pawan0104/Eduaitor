import { useEffect, useState } from "react";
import axios from "axios";
import { toast } from "react-toastify";

const API = import.meta.env.VITE_API_URL;

export default function EditClassModal({
  open,
  classData,
  onClose,
  onSaved,
}) {
  const [className, setClassName] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open || !classData) return;
    setClassName(classData.name || "");
  }, [open, classData]);

  if (!open || !classData) return null;

  const save = async () => {
    if (!className.trim()) {
      toast.error("Class name is required");
      return;
    }
    setSaving(true);
    try {
      // Keep the existing class structure intact; only the name changes here.
      await axios.put(
        `${API}/classes/update/${classData._id}`,
        {
          name: className.trim(),
          status: classData.status || "Active",
          streamIds: (classData.streamIds || []).map((s) => String(s?._id || s)),
          details: classData.details || [],
        },
        { withCredentials: true },
      );
      toast.success("Class name updated successfully!");
      if (onSaved) await onSaved();
      if (onClose) onClose();
    } catch (err) {
      toast.error(err?.response?.data?.message || "Failed to update class.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl w-full max-w-md shadow-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
          <div>
            <h3 className="text-base font-bold text-slate-900">Edit Class Name</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Change the display name of this class.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600"
          >
            ✕
          </button>
        </div>

        <div className="p-5">
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Class Name *
          </label>
          <input
            type="text"
            autoFocus
            value={className}
            onChange={(e) => setClassName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                save();
              }
            }}
            className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
          />
        </div>

        <div className="px-5 py-4 border-t border-slate-200 flex justify-end gap-2 shrink-0 bg-white">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={save}
            disabled={saving}
            className="px-4 py-2 text-sm font-semibold text-white bg-[#4834b8] rounded-lg disabled:opacity-60"
          >
            {saving ? "Saving…" : "Save Changes"}
          </button>
        </div>
      </div>
    </div>
  );
}
