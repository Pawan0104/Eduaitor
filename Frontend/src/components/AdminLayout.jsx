import { useState, useEffect } from "react";
import { Outlet, useLocation, useNavigate } from "react-router-dom";
import axios from "axios";
import {
  FaArrowLeft,
  FaBars,
  FaThLarge,
  FaUserGraduate,
  FaChalkboardTeacher,
  FaComments,
  FaUserAlt,
  FaClipboardCheck,
  FaWallet,
  FaClock,
  FaSchool,
  FaShieldAlt,
  FaChartLine,
} from "react-icons/fa";
import { GiSchoolBag } from "react-icons/gi";
import { HiAcademicCap } from "react-icons/hi2";
import Sidebar from "./Sidebar";
import Topbar from "./Topbar";
import BottomNav from "./BottomNav";
import ProfileSheet from "./ProfileSheet";
import DomI18n from "./DomI18n";
import { useAuth } from "../context/AuthContext";
import { useLanguage } from "../context/LanguageContext";
import { DashboardRoleProvider } from "../context/DashboardRoleContext.jsx";
import { API } from "../config/api";

/* ─── Role → menu hub path ──────────────────────────────────── */
export const getMenuPath = (role, loginAs) => {
  switch (role) {
    case "super_admin":
      return "/menu";
    case "school_admin":
      return "/school/menu";
    case "teacher_admin":
      return "/teacher/menu";
    case "staff_admin":
      return "/staff/menu";
    case "student_admin":
      return loginAs === "parent" ? "/parent/menu" : "/student/menu";
    default:
      return "/login";
  }
};

/* ─── Bottom nav items per role ─────────────────────────────── */
const getNavItems = (role, loginAs, openProfile, tn) => {
  const profileItem = {
    label: tn("Profile"),
    icon: <FaUserAlt />,
    onClick: openProfile,
  };
  const menuItem = (path) => ({
    label: tn("Menu"),
    icon: <FaThLarge />,
    path,
  });

  switch (role) {
    case "teacher_admin":
      return [
        menuItem("/teacher/menu"),
        { label: tn("Classes"), icon: <HiAcademicCap />, path: "/teacher/class" },
        { label: tn("Tasks"), icon: <GiSchoolBag />, path: "/teacher/assignment" },
        { label: tn("Chat"), icon: <FaComments />, path: "/teacher/messages" },
        profileItem,
      ];

    case "school_admin":
      return [
        menuItem("/school/menu"),
        {
          label: tn("Students"),
          icon: <FaUserGraduate />,
          path: "/school/students",
        },
        {
          label: tn("Staff & Teachers"),
          icon: <FaChalkboardTeacher />,
          path: "/school/staff-and-teachers",
        },
        { label: tn("Chat"), icon: <FaComments />, path: "/school/messages" },
        profileItem,
      ];

    case "staff_admin":
      return [
        menuItem("/staff/menu"),
        {
          label: tn("Students"),
          icon: <FaUserGraduate />,
          path: "/staff/students",
        },
        {
          label: tn("Attendance"),
          icon: <FaClipboardCheck />,
          path: "/staff/attendance",
        },
        { label: tn("Chat"), icon: <FaComments />, path: "/staff/messages" },
        profileItem,
      ];

    case "student_admin":
      if (loginAs === "parent") {
        return [
          menuItem("/parent/menu"),
          { label: tn("Child"), icon: <FaUserGraduate />, path: "/parent/student" },
          { label: tn("Fees"), icon: <FaWallet />, path: "/parent/fees" },
          { label: tn("Chat"), icon: <FaComments />, path: "/parent/messages" },
          profileItem,
        ];
      }
      return [
        menuItem("/student/menu"),
        { label: tn("Timetable"), icon: <FaClock />, path: "/student/timetable" },
        { label: tn("Tasks"), icon: <GiSchoolBag />, path: "/student/assignment" },
        { label: tn("Chat"), icon: <FaComments />, path: "/student/messages" },
        profileItem,
      ];

    case "super_admin":
      return [
        menuItem("/menu"),
        { label: tn("Schools"), icon: <FaSchool />, path: "/schools" },
        {
          label: tn("Access"),
          icon: <FaShieldAlt />,
          path: "/access-control",
        },
        {
          label: tn("Analytics"),
          icon: <FaChartLine />,
          path: "/platform-analytics",
        },
        profileItem,
      ];

    default:
      return [profileItem];
  }
};

const AdminLayout = () => {
  const [showProfile, setShowProfile] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [unreadMessages, setUnreadMessages] = useState(0);
  const { user } = useAuth();
  const { tn } = useLanguage();
  const location = useLocation();
  const navigate = useNavigate();
  const feeDeskFocus = location.pathname.startsWith("/school/fee-management-new");

  const menuPath = getMenuPath(user?.role, user?.loginAs);
  const goBack = () => {
    if (location.key !== "default") navigate(-1);
    else navigate(menuPath || "/school/menu");
  };
  const navItems = getNavItems(user?.role, user?.loginAs, () =>
    setShowProfile(true), tn
  ).map((item) =>
    item.path &&
    item.path.endsWith("/messages") &&
    unreadMessages > 0
      ? { ...item, badge: unreadMessages }
      : item,
  );

  // Poll the messages inbox so the Chat nav item shows an unread badge
  // (bell notifications are handled separately by the Topbar).
  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      if (document.hidden) return;
      try {
        const res = await axios.get(`${API}/message-signal/threads`, {
          withCredentials: true,
        });
        const total = (res.data?.threads || []).reduce(
          (sum, t) => sum + (Number(t?.unreadCount) || 0),
          0,
        );
        if (!cancelled) setUnreadMessages(total);
      } catch {
        // best-effort badge — ignore network/permission errors
      }
    };

    load();
    const id = setInterval(load, 30000);
    const onFocus = () => load();
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      cancelled = true;
      clearInterval(id);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, []);

  const closeSidebar = () => setSidebarOpen(false);

  return (
    <DashboardRoleProvider>
      <div className="app-shell h-screen bg-[rgb(var(--bg))] overflow-hidden flex flex-col">
        {feeDeskFocus ? (
          <header className="flex h-12 shrink-0 items-center gap-2 border-b border-slate-200 bg-white px-3 print:hidden">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
              title="Open menu"
              aria-label="Open menu"
            >
              <FaBars size={18} />
            </button>
            <button
              type="button"
              onClick={goBack}
              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
              title="Back to previous screen"
              aria-label="Back to previous screen"
            >
              <FaArrowLeft size={16} />
            </button>
          </header>
        ) : (
          <Topbar
            menuPath={menuPath}
            onMenuClick={() => setSidebarOpen(true)}
          />
        )}

        <div className="flex flex-1 overflow-hidden min-h-0 relative">
          {/* Slide-in sidebar drawer (also opened by the focus header hamburger) */}
          <div
            className={`fixed inset-0 z-40 transition-opacity duration-300 ${
              sidebarOpen ? "opacity-100" : "pointer-events-none opacity-0"
            }`}
          >
            <div
              className="absolute inset-0 bg-black/45"
              onClick={closeSidebar}
            />
            <aside
              className={`absolute left-0 top-0 h-full w-[236px] max-w-[85vw] bg-white shadow-2xl transform transition-transform duration-300 ease-out ${
                sidebarOpen ? "translate-x-0" : "-translate-x-full"
              }`}
            >
              <Sidebar closeSidebar={closeSidebar} unreadMessages={unreadMessages} />
            </aside>
          </div>

          {/* Persistent reference-style sidebar on desktop */}
          {!feeDeskFocus && (
            <div className="hidden lg:block lg:fixed lg:left-0 lg:top-16 lg:bottom-0 lg:z-30 lg:w-[236px] print:hidden">
              <Sidebar closeSidebar={closeSidebar} unreadMessages={unreadMessages} />
            </div>
          )}

          <main
            className={`app-main flex-1 overflow-y-auto overscroll-y-contain ${
              feeDeskFocus ? "" : "lg:ml-[236px]"
            }`}
          >
            <div
              className={
                feeDeskFocus
                  ? "min-h-full"
                  : "app-main-pad erp-design px-3 sm:px-4 md:px-6 lg:px-8 py-3 lg:py-6 pb-[calc(5.75rem+env(safe-area-inset-bottom))] lg:pb-8"
              }
            >
              <DomI18n className={feeDeskFocus ? "" : "max-w-400 mx-auto"}>
                <Outlet />
              </DomI18n>
            </div>
          </main>
        </div>

        {!feeDeskFocus && <BottomNav items={navItems} className="lg:hidden" />}
        {showProfile && <ProfileSheet onClose={() => setShowProfile(false)} />}
      </div>
    </DashboardRoleProvider>
  );
};

export default AdminLayout;
