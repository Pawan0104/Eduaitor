import { useEffect, useState } from "react";
import axios from "axios";
import { useNavigate } from "react-router-dom";
import { FaArrowLeft } from "react-icons/fa";
import { useAuth } from "../context/AuthContext";

const API = import.meta.env.VITE_API_URL;

export default function ParentHouse() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const isMobile = window.innerWidth <= 768;
  const studentId = user?.student_id || user?.activeChildId;
  const [student, setStudent] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!studentId) {
      setLoading(false);
      return;
    }
    (async () => {
      try {
        const { data } = await axios.get(`${API}/students/${studentId}`, {
          withCredentials: true,
        });
        if (data?.success) setStudent(data.data);
      } catch {
        setStudent(null);
      } finally {
        setLoading(false);
      }
    })();
  }, [studentId]);

  const house = student?.houseId;
  const color = house?.color || "#6366f1";

  return (
    <div className="min-h-screen p-4 sm:p-8 text-[rgb(var(--text))]">
      {isMobile && (
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[rgb(var(--surface))] shadow-sm border border-slate-100 text-sm font-bold mb-4"
        >
          <FaArrowLeft size={14} /> Back
        </button>
      )}
      <div className="max-w-xl mx-auto">
        <h1 className="text-xl font-bold">House</h1>
        <p className="text-sm text-[rgb(var(--text-muted))] mt-1 mb-5">
          House allocated to your child.
        </p>

        {loading ? (
          <div className="rounded-2xl border border-slate-200 bg-[rgb(var(--surface))] p-8 text-center text-sm text-slate-500">
            Loading…
          </div>
        ) : house ? (
          <div
            className="rounded-2xl border bg-[rgb(var(--surface))] p-6 shadow-sm"
            style={{ borderColor: color }}
          >
            <div className="flex items-center gap-4">
              <span
                className="h-14 w-14 rounded-2xl flex items-center justify-center text-white text-xl font-black shrink-0"
                style={{ backgroundColor: color }}
              >
                {(house.code || house.name || "H").slice(0, 2).toUpperCase()}
              </span>
              <div>
                <p className="text-lg font-bold">{house.name}</p>
                {house.code && (
                  <p className="text-xs font-semibold text-slate-500">
                    Code: {house.code}
                  </p>
                )}
              </div>
            </div>
            <div className="mt-5 grid grid-cols-2 gap-4 text-sm">
              <div>
                <p className="text-[10px] uppercase tracking-widest text-slate-500">
                  Student
                </p>
                <p className="font-semibold">
                  {`${student?.firstName || ""} ${student?.lastName || ""}`.trim() ||
                    "Student"}
                </p>
              </div>
              <div>
                <p className="text-[10px] uppercase tracking-widest text-slate-500">
                  Class / Section
                </p>
                <p className="font-semibold">
                  {student?.classId?.name || "—"}
                  {student?.sectionId?.name
                    ? ` - ${student.sectionId.name}`
                    : ""}
                </p>
              </div>
            </div>
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-[rgb(var(--surface))] p-8 text-center text-sm text-slate-500">
            No house has been allocated yet. Please contact the school admin.
          </div>
        )}
      </div>
    </div>
  );
}
