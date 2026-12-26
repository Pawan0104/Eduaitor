import React, { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import {
  FaTachometerAlt,
  FaUserGraduate,
  FaWallet,
  FaBusAlt,
  FaCalendarAlt,
  FaCalendarCheck,
  FaBell,
  FaCalendar,
  FaBlog,
  FaStore,
  FaIdCard,
  FaHeadset,
  FaBookDead,
  FaBookOpen,
  FaKey,
  FaHotel,
  FaCog,
} from "react-icons/fa";
import { GiOpenBook, GiSchoolBag } from "react-icons/gi";
import { toast } from "react-toastify";
import { useAuth } from "../context/AuthContext";
import axios from "axios";
import BlogFeed from "../components/BlogFeed";
import HomeAttendanceCard from "../components/HomeAttendanceCard";
import HomeFeeCard from "../components/HomeFeeCard";
import {
  GreetingHeader,
  ExitPopup,
  ModuleGrid,
  useMenuExitGuard,
} from "../components/RoleMenuShell";
import { clearSessionKeepPrefs } from "../utils/clearSessionKeepPrefs";
import { applyTheme } from "../utils/theme";
import { filterMenuBySubmoduleAccess } from "../utils/submodulePermissions.js";
import { findSubmoduleForRoute } from "../constants/submodules.js";

const COLOR_MAP = {
  Dashboard: { bg: "#FFF7ED", icon: "#F97316", dot: "#FED7AA" },
  "My Child": { bg: "#EFF6FF", icon: "#3B82F6", dot: "#BFDBFE" },
  "Fee Details": { bg: "#FDF4FF", icon: "#C026D3", dot: "#F5D0FE" },
  "Pay Fee": { bg: "#FDF4FF", icon: "#C026D3", dot: "#F5D0FE" },
  "School Store": { bg: "#EEF2FF", icon: "#4F46E5", dot: "#C7D2FE" },
  Transport: { bg: "#F0FDFA", icon: "#0D9488", dot: "#99F6E4" },
  Notices: { bg: "#FFF7ED", icon: "#EA580C", dot: "#FED7AA" },
  Events: { bg: "#FFF1F2", icon: "#E11D48", dot: "#FECDD3" },
  Calendar: { bg: "#EFF6FF", icon: "#0EA5E9", dot: "#BAE6FD" },
  Blogs: { bg: "#F0FDFA", icon: "#0D9488", dot: "#99F6E4" },
  "Student ID Card": { bg: "#ECFDF5", icon: "#059669", dot: "#A7F3D0" },
  "Report Card": { bg: "#FFF7ED", icon: "#EF4444", dot: "#FEE2E2" },
  "Exam Results": { bg: "#FFF7ED", icon: "#EF4444", dot: "#FEE2E2" },
  "Transport & GPS": { bg: "#F0FDFA", icon: "#0D9488", dot: "#99F6E4" },
  "Help / Support": { bg: "#FFFBEB", icon: "#D97706", dot: "#FDE68A" },
  Settings: { bg: "#F1F5F9", icon: "#64748B", dot: "#CBD5E1" },
  Attendance: { bg: "#F0FDF4", icon: "#10B981", dot: "#A7F3D0" },
  "Learned today": { bg: "#ECFDF5", icon: "#059669", dot: "#A7F3D0" },
  "Daily learning": { bg: "#EEF2FF", icon: "#4F46E5", dot: "#C7D2FE" },
  "Syllabus Books": { bg: "#F0FDF4", icon: "#10B981", dot: "#A7F3D0" },
  Credentials: { bg: "#EEF2FF", icon: "#4F46E5", dot: "#C7D2FE" },
  "Hostel Visit": { bg: "#EEF2FF", icon: "#6366F1", dot: "#C7D2FE" },
};

export default function ParentMenu() {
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

  const subscribed = user?.subscribed_modules || [];
  const hasHostel = !subscribed.length || subscribed.includes("hostel");
  const hasLeaveRequest = !subscribed.length || subscribed.includes("leaveRequest");

  const menu = [
    { name: "My Child", icon: <FaUserGraduate />, path: "/parent/student" },
    { name: "Diary", icon: <FaBookOpen />, path: "/parent/diary" },
    {
      name: "Credentials",
      icon: <FaKey />,
      path: "/parent/credentials",
    },
    { name: "Pay Fee", icon: <FaWallet />, path: "/parent/fees" },
    { name: "School Store", icon: <FaStore />, path: "/parent/store" },
    { name: "Transport & GPS", icon: <FaBusAlt />, path: "/parent/transport" },
    ...(hasHostel
      ? [{ name: "Hostel Visit", icon: <FaHotel />, path: "/parent/hostel-visit" }]
      : []),
    { name: "Exam Results", icon: <GiOpenBook />, path: "/parent/exam-result" },
    { name: "Report Card", icon: <GiOpenBook />, path: "/parent/report-card" },
    { name: "Student ID Card", icon: <FaIdCard />, path: "/parent/id-card" },
    { name: "Notices", icon: <FaBell />, path: "/parent/notice" },
    { name: "Events", icon: <FaCalendar />, path: "/parent/event" },
    { name: "Calendar", icon: <FaCalendarAlt />, path: "/parent/calendar" },
    ...(hasLeaveRequest
      ? [
          {
            name: "Attendance",
            icon: <FaCalendarCheck />,
            children: [
              { name: "Attendance", path: "/parent/attendance" },
              { name: "Leave Request", path: "/parent/leave-request" },
            ],
          },
        ]
      : [{ name: "Attendance", icon: <FaCalendarCheck />, path: "/parent/attendance" }]),
    { name: "Blogs", icon: <FaBlog />, path: "/parent/blogs" },
    {
      name: "Assignments",
      icon: <GiSchoolBag />,
      children: [
        { name: "My Assignments", path: "/parent/assignment" },
        { name: "Assignment Result", path: "/parent/assignment/result" },
      ],
    },
    { name: "Syllabus Books", icon: <FaBookDead />, path: "/parent/syllabus-books" },
    { name: "Help / Support", icon: <FaHeadset />, path: "/parent/help" },
    { name: "Settings", icon: <FaCog />, path: "/settings" },
  ];

  const hasSubscribedModule = (path) => {
    const moduleKey = findSubmoduleForRoute(path)?.module || null;
    if (!moduleKey) return true;
    if (!subscribed.length) return true;
    return subscribed.includes(moduleKey);
  };

  const moduleMenu = menu
    .map((item) =>
      item.children
        ? {
            ...item,
            children: item.children.filter((child) =>
              hasSubscribedModule(child.path),
            ),
          }
        : item,
    )
    .filter((item) =>
      item.children ? item.children.length > 0 : hasSubscribedModule(item.path),
    );

  const visibleMenu = filterMenuBySubmoduleAccess(moduleMenu, user);

  return (
    <div className="min-h-screen font-nunito" style={{ background: "rgb(var(--bg))" }}>
      <div className="flex flex-col gap-3">
        <GreetingHeader
          name={user?.name || user?.school_name || "User"}
          role={user?.role || "User"}
          loginAs={user?.loginAs}
        />
        <ModuleGrid
          menu={visibleMenu}
          colorMap={COLOR_MAP}
          openItem={openItem}
          setOpenItem={setOpenItem}
          isDark={isDark}
        />
        <HomeAttendanceCard />
        <HomeFeeCard />
      </div>
      <BlogFeed />
      {showExit && (
        <ExitPopup onConfirm={logout} onCancel={() => setShowExit(false)} />
      )}
    </div>
  );
}
