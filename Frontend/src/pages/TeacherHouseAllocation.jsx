import { useEffect, useMemo, useState } from "react";
import axios from "axios";
import { toast } from "react-toastify";
import { useNavigate } from "react-router-dom";
import { FaArrowLeft, FaSearch, FaUsers } from "react-icons/fa";
import { useAuth } from "../context/AuthContext";

const API = import.meta.env.VITE_API_URL;

export default function TeacherHouseAllocation() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const isMobile = window.innerWidth <= 768;

  const [houses, setHouses] = useState([]);
  const [students, setStudents] = useState([]);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState(null);
  const [search, setSearch] = useState("");
  const [onlyUnassigned, setOnlyUnassigned] = useState(false);

  const loadData = async () => {
    try {
      setLoading(true);
      const [housesRes, studentsRes] = await Promise.all([
        axios.get(`${API}/house`, { withCredentials: true }),
        axios.get(`${API}/house/students`, { withCredentials: true }),
      ]);
      setHouses(housesRes.data?.data || []);
      setStudents(studentsRes.data?.data || []);
      setMessage(studentsRes.data?.message || "");
    } catch (err) {
      toast.error(err?.response?.data?.message || "Failed to load house data");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const activeHouses = useMemo(
    () => houses.filter((h) => h.status === "Active"),
    [houses],
  );

  const houseById = useMemo(() => {
    const map = new Map();
    houses.forEach((h) => map.set(String(h._id), h));
    return map;
  }, [houses]);

  const visibleStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return students.filter((stu) => {
      if (onlyUnassigned && (stu.houseId?._id || stu.houseId)) return false;
      if (!q) return true;
      const name = `${stu.firstName || ""} ${stu.lastName || ""}`.toLowerCase();
      const roll = String(stu.studentId || stu.rollNo || "").toLowerCase();
      return name.includes(q) || roll.includes(q);
    });
  }, [students, search, onlyUnassigned]);

  const assignedCount = students.filter(
    (s) => Boolean(s.houseId?._id || s.houseId),
  ).length;

  const assignStudent = async (student, houseId) => {
    const currentHouseId = String(
      student.houseId?._id || student.houseId || "",
    );
    if (String(houseId || "") === currentHouseId) return;
    try {
      setSavingId(String(student._id));
      await axios.post(
        `${API}/house/assign`,
        { studentId: student._id, houseId: houseId || null },
        { withCredentials: true },
      );
      const houseName = houseById.get(String(houseId))?.name;
      toast.success(
        houseName
          ? `${student.firstName || "Student"} assigned to ${houseName}`
          : `${student.firstName || "Student"} house cleared`,
      );
      const studentsRes = await axios.get(`${API}/house/students`, {
        withCredentials: true,
      });
      setStudents(studentsRes.data?.data || []);
    } catch (err) {
      toast.error(err?.response?.data?.message || "Failed to update house");
    } finally {
      setSavingId(null);
    }
  };

  const renderHouseBadge = (student) => {
    const house = student.houseId;
    if (!house || !house._id) {
      return (
        <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-500">
          Unassigned
        </span>
      );
    }
    return (
      <span
        className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold text-white"
        style={{ backgroundColor: house.color || "#6366F1" }}
      >
        {house.name}
        {house.code ? ` (${house.code})` : ""}
      </span>
    );
  };

  if (loading) {
    return (
      <div className="p-8 text-center text-sm text-[rgb(var(--text-muted))]">
        Loading your class house allocation…
      </div>
    );
  }

  return (
    <div className="min-h-screen p-4 sm:p-6 lg:p-8 text-[rgb(var(--text))]">
      {isMobile && (
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="flex items-center gap-2 px-3 py-1.5 mb-4 rounded-xl bg-[rgb(var(--surface))] shadow-sm border border-slate-100 text-sm font-bold text-slate-600"
        >
          <FaArrowLeft size={14} /> Back
        </button>
      )}

      <div className="mb-5">
        <h1 className="text-2xl sm:text-3xl font-bold flex items-center gap-2">
          <FaUsers className="text-[rgb(var(--primary))]" /> House Allocation
        </h1>
        <p className="text-sm text-[rgb(var(--text-muted))] mt-1">
          Assign or update the house for students in your class. Changes are
          shared with their parents.
        </p>
      </div>

      <div className="grid grid-cols-3 gap-3 mb-5 max-w-2xl">
        <div className="rounded-xl border border-slate-200 bg-[rgb(var(--surface))] p-3">
          <p className="text-[10px] font-bold uppercase text-slate-500">
            My Students
          </p>
          <p className="text-xl font-black mt-0.5">{students.length}</p>
        </div>
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3">
          <p className="text-[10px] font-bold uppercase text-emerald-700">
            Assigned
          </p>
          <p className="text-xl font-black mt-0.5 text-emerald-700">
            {assignedCount}
          </p>
        </div>
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3">
          <p className="text-[10px] font-bold uppercase text-amber-700">
            Unassigned
          </p>
          <p className="text-xl font-black mt-0.5 text-amber-700">
            {students.length - assignedCount}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 mb-4">
        <div className="relative min-w-[220px] flex-1 max-w-sm">
          <FaSearch
            size={12}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
          />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search student by name or ID…"
            className="w-full rounded-lg border border-slate-200 bg-[rgb(var(--surface))] py-2 pl-8 pr-3 text-sm"
          />
        </div>
        <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-600">
          <input
            type="checkbox"
            checked={onlyUnassigned}
            onChange={(e) => setOnlyUnassigned(e.target.checked)}
          />
          Unassigned only
        </label>
      </div>

      {students.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-[rgb(var(--surface))] p-8 text-center text-sm text-slate-500">
          {message ||
            "No students found. You must be assigned as a class teacher of a section to allocate houses."}
        </div>
      ) : (
        <div className="rounded-2xl border border-slate-200 bg-[rgb(var(--surface))] overflow-x-auto">
          <table className="erp-raw-table w-full min-w-[720px] border-collapse text-[13px] text-slate-700">
            <thead>
              <tr className="border-b border-slate-200 bg-[rgb(var(--surface))]">
                <th className="px-3 py-3 text-left text-[12px] font-bold text-slate-600">
                  Student
                </th>
                <th className="px-3 py-3 text-left text-[12px] font-bold text-slate-600">
                  Class / Section
                </th>
                <th className="px-3 py-3 text-left text-[12px] font-bold text-slate-600">
                  Current House
                </th>
                <th className="px-3 py-3 text-left text-[12px] font-bold text-slate-600">
                  Assign / Update House
                </th>
              </tr>
            </thead>
            <tbody>
              {visibleStudents.length === 0 ? (
                <tr>
                  <td
                    colSpan={4}
                    className="px-3 py-8 text-center text-sm text-slate-500"
                  >
                    No students match your filters.
                  </td>
                </tr>
              ) : (
                visibleStudents.map((stu) => {
                  const currentId = String(
                    stu.houseId?._id || stu.houseId || "",
                  );
                  const saving = savingId === String(stu._id);
                  return (
                    <tr
                      key={stu._id}
                      className="border-b border-slate-100 align-top"
                    >
                      <td className="px-3 py-3">
                        <p className="font-semibold">
                          {stu.firstName} {stu.lastName}
                        </p>
                        <p className="text-[11px] text-slate-400">
                          {stu.studentId || "—"}
                        </p>
                      </td>
                      <td className="px-3 py-3">
                        {stu.classId?.name || "—"}
                        {stu.sectionId?.name
                          ? ` - ${stu.sectionId.name}`
                          : ""}
                      </td>
                      <td className="px-3 py-3">{renderHouseBadge(stu)}</td>
                      <td className="px-3 py-3">
                        <select
                          value={currentId}
                          disabled={saving}
                          onChange={(e) =>
                            assignStudent(stu, e.target.value)
                          }
                          className="w-full max-w-[220px] rounded-lg border border-slate-200 bg-[rgb(var(--surface))] px-2.5 py-2 text-sm disabled:opacity-60"
                        >
                          <option value="">Unassigned</option>
                          {activeHouses.map((h) => (
                            <option key={h._id} value={h._id}>
                              {h.name}
                              {h.code ? ` (${h.code})` : ""}
                            </option>
                          ))}
                          {currentId &&
                            !activeHouses.some(
                              (h) => String(h._id) === currentId,
                            ) && (
                              <option value={currentId}>
                                {houseById.get(currentId)?.name || "Current house"}
                              </option>
                            )}
                        </select>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
