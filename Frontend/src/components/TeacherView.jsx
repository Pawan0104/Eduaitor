import { useEffect, useState } from "react";
import { sortClassesByName } from "../utils/sortClasses";
import axios from "axios";
import { useParams, useNavigate } from "react-router-dom";
import { toast } from "react-toastify";
import { FaArrowLeft, FaCalendarCheck, FaHome, FaIdCard, FaPhone, FaEnvelope, FaTasks } from "react-icons/fa";
import MessageButton from "./MessageButton";

const API = import.meta.env.VITE_API_URL;

const TeacherView = () => {
  const { id } = useParams();
  const navigate = useNavigate();

  const [teacher, setTeacher] = useState(null);
  const [loading, setLoading] = useState(true);

  const fetchTeacher = async () => {
    try {
      const res = await axios.get(`${API}/teachers/${id}`, {
        withCredentials: true,
      });

      setTeacher(res.data.data);
    } catch {
      toast.error("Failed to load teacher");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTeacher();
  }, []);

  if (loading) return <div className="p-6 sm:p-10">Loading...</div>;

  if (!teacher) return <div className="p-6 sm:p-10">Teacher not found</div>;

  return (
    <div className="p-4 sm:p-6 lg:p-8 bg-[rgb(var(--bg))] min-h-screen">
      {/* HEADER */}
      <button
        onClick={() => navigate("/school/teachers")}
        className="flex items-center gap-2 text-[rgb(var(--text))] mb-4"
      >
        <FaArrowLeft />
        Back to Teachers
      </button>
      <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-4 mb-6">
        <h1 className="text-2xl sm:text-3xl font-bold">Teacher Profile</h1>

        <button
          onClick={() => navigate(`/school/teacher-manage/${teacher._id}`)}
          className="px-4 py-2 bg-[rgb(var(--primary))]  rounded-lg  text-[rgb(var(--text))] transition"
        >
          Edit
        </button>
      </div>

      {/* PROFILE CARD */}

      <div className="bg-[rgb(var(--surface))]  text-[rgb(var(--text))]  rounded-xl shadow p-6 mb-6 flex flex-col sm:flex-row gap-6 items-center">
        <img
          src={teacher.photo?.url || "https://i.pravatar.cc"}
          className="w-24 h-24 sm:w-28 sm:h-28 rounded-full object-cover border"
          alt="Profile"
        />

        <div className="flex-1 text-center sm:text-left">
          <h2 className="text-xl sm:text-2xl font-semibold">
            {teacher.fullName}
          </h2>

          <p className="text-[rgb(var(--text))]">{teacher.designation}</p>

          <p className="text-[rgb(var(--text))]">{teacher.department}</p>
        </div>

        <MessageButton
          targetId={teacher._id}
          targetModel="Teacher"
          label="Message"
          className="!bg-[rgb(var(--primary))] !text-[rgb(var(--text))] !rounded-lg !px-4 !py-2"
        />
      </div>

      {/* LOGIN CREDENTIALS */}
      <div className="bg-[rgb(var(--surface))] text-[rgb(var(--text))] rounded-xl shadow p-5 mb-6 grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
        <div>
          <p className="text-xs uppercase tracking-wide text-[rgb(var(--text-muted))]">
            Portal Login ID
          </p>
          <p className="font-mono font-semibold mt-0.5">
            {teacher.username || "—"}
          </p>
        </div>
        <div>
          <p className="text-xs uppercase tracking-wide text-[rgb(var(--text-muted))]">
            Password (initial)
          </p>
          <p className="font-mono font-semibold mt-0.5">
            {teacher.temp_password || "—"}
          </p>
        </div>
      </div>

      {/* QUICK ACTIONS */}
      <div className="bg-[rgb(var(--surface))] text-[rgb(var(--text))] rounded-xl shadow p-5 mb-6">
        <h3 className="text-base font-semibold flex items-center gap-2 mb-1">
          <FaTasks className="text-[rgb(var(--primary))]" /> Quick Actions for {teacher.fullName}
        </h3>
        <p className="text-xs text-[rgb(var(--text-muted))] mb-3">
          Everything an admin needs for this staff member in one place.
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-xl border border-teal-100 bg-teal-50/50 p-3">
            <p className="text-[11px] font-extrabold uppercase text-teal-800 mb-2 flex items-center gap-1.5">
              <FaCalendarCheck /> Attendance &amp; Leave
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => navigate("/school/staff-attendance")}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold hover:bg-teal-50"
              >
                Staff Attendance
              </button>
              <button
                type="button"
                onClick={() => navigate("/school/staff-leave")}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold hover:bg-teal-50"
              >
                Staff Leave
              </button>
              <button
                type="button"
                onClick={() => navigate("/school/leave-request")}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold hover:bg-teal-50"
              >
                Student Leave Requests
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-indigo-100 bg-indigo-50/50 p-3">
            <p className="text-[11px] font-extrabold uppercase text-indigo-800 mb-2 flex items-center gap-1.5">
              <FaHome /> Profile &amp; Access
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => navigate(`/school/teacher-manage/${teacher._id}`)}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold hover:bg-indigo-50"
              >
                Edit Profile
              </button>
              <button
                type="button"
                onClick={() => navigate(`/school/id-card/staff/${teacher._id}`)}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold hover:bg-indigo-50 flex items-center gap-1"
              >
                <FaIdCard size={10} /> ID Card
              </button>
              <button
                type="button"
                onClick={() => navigate("/school/teachers")}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold hover:bg-indigo-50"
              >
                All Teachers
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-pink-100 bg-pink-50/50 p-3">
            <p className="text-[11px] font-extrabold uppercase text-pink-800 mb-2 flex items-center gap-1.5">
              <FaEnvelope /> Communication
            </p>
            <div className="flex flex-wrap gap-2 items-center">
              <MessageButton
                targetId={teacher._id}
                targetModel="Teacher"
                label="Message Teacher"
                className="!rounded-lg !border !border-slate-200 !bg-white !px-2.5 !py-1.5 !text-[11px] !font-semibold !text-slate-700 hover:!bg-pink-50"
              />
              {teacher.phone && (
                <a
                  href={`tel:${teacher.phone}`}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold hover:bg-pink-50"
                >
                  <FaPhone size={10} /> {teacher.phone}
                </a>
              )}
              {teacher.email && (
                <a
                  href={`mailto:${teacher.email}`}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold hover:bg-pink-50"
                >
                  <FaEnvelope size={10} /> Email
                </a>
              )}
            </div>
          </div>

          <div className="rounded-xl border border-amber-100 bg-amber-50/50 p-3">
            <p className="text-[11px] font-extrabold uppercase text-amber-800 mb-2">
              Academic Setup
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => navigate("/school/teachers-assignment")}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold hover:bg-amber-50"
              >
                Teachers Assignment
              </button>
              <button
                type="button"
                onClick={() => navigate("/school/timetable")}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold hover:bg-amber-50"
              >
                Timetable
              </button>
              <button
                type="button"
                onClick={() => navigate("/school/students")}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold hover:bg-amber-50"
              >
                Students Directory
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* STATS */}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6 mb-6">
        <Stat title="Teacher ID" value={teacher.teacherId} />
        <Stat title="Experience" value={`${teacher.experience} yrs`} />
        <Stat
          title="Subject"
          value={
            teacher.subjects?.length
              ? teacher.subjects.map((s) => s.name).join(", ")
              : "-"
          }
        />
        <Stat title="Status" value={teacher.status} />
      </div>

      {/* DETAILS */}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <Card title="Personal Information">
          <Info label="Full Name" value={teacher.fullName} />
          <Info label="DOB" value={teacher.dob?.slice(0, 10)} />
          <Info label="Gender" value={teacher.gender} />
          <Info label="Phone" value={teacher.phone} />
          <Info label="Email" value={teacher.email} />
          <Info label="Address" value={teacher.address} />
        </Card>

        <Card title="Professional Details">
          <Info label="Qualification" value={teacher.qualification} />
          <Info label="Experience" value={`${teacher.experience} years`} />
          <Info
            label="Subject"
            value={
              teacher.subjects?.length
                ? teacher.subjects.map((s) => s.name).join(", ")
                : "-"
            }
          />
          <Info label="Department" value={teacher.department} />
        </Card>

        <Card title="Employment Information">
          <Info label="Designation" value={teacher.designation} />
          <Info
            label="Joining Date"
            value={teacher.joiningDate?.slice(0, 10)}
          />
          <Info label="Employment Type" value={teacher.employmentType} />
          <Info label="Salary" value={`₹ ${teacher.salary}`} />
        </Card>

        <Card title="ERP Details">
          <Info
            label="Assigned Classes"
            value={
              teacher.assignedClasses?.length
                ? sortClassesByName(teacher.assignedClasses)
                    .map((c) => c.name || c.className)
                    .join(", ")
                : "-"
            }
          />
          <Info label="Role" value={teacher.role} />
          <Info label="Username" value={teacher.username} />
        </Card>
      </div>

    </div>
  );
};

export default TeacherView;

/* COMPONENTS */

const Card = ({ title, children }) => (
  <div className="bg-[rgb(var(--surface))]  text-[rgb(var(--text))]  rounded-xl shadow p-6">
    <h3 className="text-lg font-semibold mb-4">{title}</h3>

    <div className="space-y-2">{children}</div>
  </div>
);

const Info = ({ label, value }) => (
  <div className="flex justify-between text-sm bg-[rgb(var(--surface))]" >
    <span className="text-[rgb(var(--text))]">{label}</span>

    <span className="font-medium">{value || "-"}</span>
  </div>
);

const Stat = ({ title, value }) => (
  <div className="bg-[rgb(var(--surface))]  rounded-xl shadow p-6 text-center">
    <p className="text-sm text-[rgb(var(--text))]">{title}</p>

    <p className="text-xl font-semibold">{value}</p>
  </div>
);
