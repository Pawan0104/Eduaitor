import React, { useState, useEffect, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import {
  FaTachometerAlt,
  FaUserGraduate,
  FaUserAlt,
  FaWallet,
  FaHome,
  FaBusAlt,
  FaClock,
  FaBookDead,
  FaBookOpen,
  FaClipboardList,
  FaClipboardCheck,
  FaChartBar,
  FaChartPie,
  FaBell,
  FaCalendar,
  FaCalendarAlt,
  FaIdCard,
  FaHotel,
  FaBullhorn,
  FaFileAlt,
  FaCog,
} from "react-icons/fa";
import { FaBookJournalWhills, FaUserGroup } from "react-icons/fa6";
import { FiUsers } from "react-icons/fi";
import { GiOpenBook, GiSchoolBag } from "react-icons/gi";
import { toast } from "react-toastify";
import { useAuth } from "../context/AuthContext";
import axios from "axios";
import BlogFeed from "../components/BlogFeed";
import {
  GreetingHeader,
  ExitPopup,
  ModuleGrid,
  useMenuExitGuard,
} from "../components/RoleMenuShell";
import { COLOR_MAP as TEACHER_COLORS } from "./TeacherMenu";
import { clearSessionKeepPrefs } from "../utils/clearSessionKeepPrefs";
import { applyTheme, getTheme } from "../utils/theme";
import { filterMenuBySubmoduleAccess } from "../utils/submodulePermissions.js";

const COLOR_MAP = {
  Settings: { bg: "#F1F5F9", icon: "#64748B", dot: "#CBD5E1" },
  ...TEACHER_COLORS,
  Fees: { bg: "#FFFBEB", icon: "#D97706", dot: "#FDE68A" },
  "My ID Card": { bg: "#ECFDF5", icon: "#059669", dot: "#A7F3D0" },
  Documents: { bg: "#ECFDF5", icon: "#059669", dot: "#A7F3D0" },
  "House Allocation": { bg: "#F0FDF4", icon: "#22C55E", dot: "#BBF7D0" },
  Transport: { bg: "#F0FDFA", icon: "#0D9488", dot: "#99F6E4" },
  Assignments: { bg: "#F8FAFC", icon: "#64748B", dot: "#CBD5E1" },
  "Lead Management": { bg: "#EEF2FF", icon: "#4F46E5", dot: "#C7D2FE" },
  Registration: { bg: "#ECFDF5", icon: "#059669", dot: "#A7F3D0" },
  "Admission Reports": { bg: "#EEF2FF", icon: "#4F46E5", dot: "#C7D2FE" },
  Reports: { bg: "#EEF2FF", icon: "#4F46E5", dot: "#C7D2FE" },
  Groups: { bg: "#F0FDF4", icon: "#22C55E", dot: "#BBF7D0" },
  Staff: { bg: "#EFF6FF", icon: "#3B82F6", dot: "#BFDBFE" },
};

export default function StaffMenu() {
  const navigate = useNavigate();
  const [openItem, setOpenItem] = useState(null);
  const [showExit, setShowExit] = useState(false);
  const [isDark, setIsDark] = useState(false);
  const { user, setUser } = useAuth();
  const API = import.meta.env.VITE_API_URL;

  useEffect(() => {
    const saved = localStorage.getItem("theme") || "theme-light";
    applyTheme(saved);
    setIsDark(saved === "theme-dark");
    const onStorage = () => {
      const t = localStorage.getItem("theme") || "theme-light";
      applyTheme(t);
      setIsDark(t === "theme-dark");
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  useMenuExitGuard(setShowExit);

  const logout = async () => {
    try {
      await axios.post(`${API}/auth/logout`, {}, { withCredentials: true });
      toast.info("You have been logged out successfully.");
    } catch {
      toast.error("Logout failed. Please try again.");
    }
    setUser(null);
    clearSessionKeepPrefs();
    navigate("/login", { replace: true });
  };

  const menu = useMemo(() => {
    const all = [
      // Dashboard disabled — welcome/menu hub covers the same actions
      // { name: "Dashboard", icon: <FaTachometerAlt />, path: "/staff/dashboard" },
      { name: "My ID Card", icon: <FaIdCard />, path: "/staff/id-card" },
      { name: "Notifications", icon: <FaBell />, path: "/staff/notification" },
      { name: "Smart Notifications", icon: <FaBell />, path: "/staff/smart-notifications", module: "notices" },
      {
        name: "Academic Sessions",
        icon: <FaCalendarAlt />,
        path: "/staff/academic-sessions",
      },
      {
        name: "Students",
        icon: <FaUserGraduate />,
        path: "/staff/students",
        module: "students",
      },
      {
        name: "Documents",
        icon: <FaFileAlt />,
        path: "/staff/documents",
        module: "students",
      },
      {
        name: "Attendance",
        icon: <FaUserAlt />,
        module: "attendance",
        children: [
          { name: "Mark My Attendance", path: "/staff/attendance" },
          { name: "Staff Attendance", path: "/staff/attendance/manage" },
          { name: "Leave Request", path: "/staff/leave-request" },
        ],
      },
      {
        name: "Fees",
        icon: <FaWallet />,
        module: "fees",
        children: [
          { name: "Fee Management", path: "/staff/fee-management-new?tab=overview" },
          { name: "Fee History", path: "/staff/fee-management-new?tab=collection&screen=payments" },
          { name: "Financial Report", path: "/staff/financial-report" },
          { name: "Defaulters", path: "/staff/defaulters" },
        ],
      },
      {
        name: "Library",
        icon: <FaBookJournalWhills />,
        path: "/staff/library",
        module: "library",
      },
      {
        name: "House Allocation",
        icon: <FaHome />,
        path: "/staff/house",
        module: "house",
      },
      {
        name: "Transport",
        icon: <FaBusAlt />,
        module: "transport",
        children: [
          { name: "Transport", path: "/staff/transport" },
          { name: "Route Manage", path: "/staff/transport-route" },
          { name: "Bus Manage", path: "/staff/transport-bus" },
          { name: "Driver Manage", path: "/staff/transport-driver" },
          { name: "Stop Manage", path: "/staff/transport-stop" },
          { name: "Attendant Manage", path: "/staff/transport-attendant" },
          { name: "Vendor Manage", path: "/staff/transport-vendor" },
        ],
      },
      {
        name: "Hostel Management",
        icon: <FaHotel />,
        path: "/staff/hostel",
        module: "hostel",
      },
      {
        name: "Gate Pass",
        icon: <FaIdCard />,
        path: "/staff/gatepass",
        module: "gatepass",
      },
      {
        name: "Timetable",
        icon: <FaClock />,
        path: "/staff/timetable",
        module: "timetable",
      },
      {
        name: "Syllabus",
        icon: <FaBookDead />,
        path: "/staff/syllabus",
        module: "syllabus",
      },
      {
        name: "Diary",
        icon: <FaBookOpen />,
        path: "/staff/diary",
        module: "diary",
      },
      {
        name: "Exams",
        icon: <GiOpenBook />,
        module: "exams",
        children: [
          { name: "Schedule Exams", path: "/staff/exams" },
          { name: "Marks Entry", path: "/staff/exam-marks" },
        ],
      },
      {
        name: "Assignments",
        icon: <GiSchoolBag />,
        path: "/staff/assignments",
        module: "assignments",
      },
      {
        name: "Lead Management",
        icon: <FaClipboardList />,
        path: "/staff/leads",
        module: "leads",
      },
      {
        name: "Registration",
        icon: <FaClipboardCheck />,
        path: "/staff/registrations",
        module: "leads",
      },
      {
        name: "Reports",
        icon: <FaChartPie />,
        children: [
          { name: "All Reports", path: "/staff/reports" },
          { name: "Admission Reports", path: "/staff/admission-reports" },
          { name: "Fee Report", path: "/staff/financial-report" },
          { name: "Fee Defaulters", path: "/staff/defaulters" },
          { name: "Attendance Report", path: "/staff/attendance" },
        ],
      },
      {
        name: "Groups",
        icon: <FaUserGroup />,
        path: "/staff/group",
        module: "groups",
      },
      {
        name: "Staff",
        icon: <FiUsers />,
        module: "staff",
        children: [
          { name: "Staff Management", path: "/staff/staff" },
          { name: "Staff Roles", path: "/staff/staff-roles" },
        ],
      },
      { name: "Notices", icon: <FaBell />, path: "/staff/notice", module: "notices" },
      { name: "Events", icon: <FaCalendar />, path: "/staff/event", module: "events" },
      { name: "Marketing AI", icon: <FaBullhorn />, path: "/staff/marketing", module: "marketing" },
      { name: "Calendar", icon: <FaCalendarAlt />, path: "/staff/calendar", module: "events" },
      { name: "Settings", icon: <FaCog />, path: "/settings" },
    ];

    const moduleFiltered = all.filter((item) => {
      if (!item.module) return true;
      return user?.permissions?.includes(item.module);
    });
    return filterMenuBySubmoduleAccess(moduleFiltered, user);
  }, [user]);

  return (
    <div className="min-h-screen font-nunito" style={{ background: "rgb(var(--bg))" }}>
      <div className="flex flex-col gap-3">
        <GreetingHeader
          name={user?.name || user?.school_name || "User"}
          role={user?.role || "User"}
          loginAs={user?.loginAs}
        />
        <ModuleGrid
          menu={menu}
          colorMap={COLOR_MAP}
          openItem={openItem}
          setOpenItem={setOpenItem}
          isDark={isDark}
        />
      </div>
      <BlogFeed />
      {showExit && (
        <ExitPopup onConfirm={logout} onCancel={() => setShowExit(false)} />
      )}
    </div>
  );
}
