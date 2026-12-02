import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import api from "../config/axios";
import { useAuth } from "./AuthContext";
import {
  DASHBOARD_ROLE_MATRIX,
  buildDashboardOverridesForSchoolRole,
  buildDashboardOverridesFromPermissions,
  getDashboardRole,
  getDefaultDashboardRoleId,
  inferDashboardRoleForStaff,
} from "../constants/referenceDashboard.js";

const DashboardRoleContext = createContext(null);

const storageKeyForUser = (userId) =>
  `eduaitor_active_dashboard_actor:${userId || "anonymous"}`;

const normalizeStaffMember = (member) => {
  const id = String(member?._id || member?.id || "");
  if (!id) return null;
  return {
    ...member,
    _id: id,
    dashboardRoleId: inferDashboardRoleForStaff(member),
    displayCode:
      member.staffId ||
      member.teacherId ||
      member.driverId ||
      member.code ||
      member.staffCode ||
      "",
  };
};

const normalizeSchoolRole = (role) => {
  const id = String(role?._id || role?.id || "");
  if (!id) return null;
  return {
    ...role,
    _id: id,
    name: String(role?.name || role?.title || "School Role"),
    department: String(role?.department || ""),
    description: String(role?.description || ""),
    permissions: (Array.isArray(role?.permissions) ? role.permissions : []).map(
      String,
    ),
    submodulePermissions: (
      Array.isArray(role?.submodulePermissions)
        ? role.submodulePermissions
        : []
    ).map(String),
  };
};

export const DashboardRoleProvider = ({ children }) => {
  const { user } = useAuth();
  const sessionUserId = String(
    user?._id || user?.id || user?.teacher_id || user?.staff_id || "anonymous",
  );
  const sessionSchoolId = String(user?.school_id || user?.schoolId || "");
  const sessionIdentity = `${sessionUserId}:${sessionSchoolId}`;
  const storageKey = useMemo(
    () => storageKeyForUser(sessionIdentity),
    [sessionIdentity],
  );
  const userRef = useRef(user);
  userRef.current = user;
  const role = String(user?.role || "");

  const [staffMembers, setStaffMembers] = useState([]);
  const [schoolRoles, setSchoolRoles] = useState([]);
  const [activeActorKey, setActiveActorKey] = useState("");

  // Select the signed-in user's matching reference role on first load. A saved
  // preview choice is kept per browser session but never changes auth/session.
  useEffect(() => {
    let saved = "";
    try {
      saved = localStorage.getItem(storageKey) || "";
    } catch {
      saved = "";
    }
    setActiveActorKey(saved || getDefaultDashboardRoleId(userRef.current));
  }, [storageKey]);

  useEffect(() => {
    let cancelled = false;
    // Clear the previous school's preview data immediately; API results from
    // the old school must never remain visible while the new school loads.
    setStaffMembers([]);
    setSchoolRoles([]);

    // Teacher/student/parent dashboards render their own role view. Role
    // catalogs are school-admin only; staff admins (e.g. accountant) get 403.
    const canLoadStaff = ["school_admin", "staff_admin"].includes(role);
    const canLoadRoles = role === "school_admin";
    if (!canLoadStaff && !canLoadRoles) return;

    const load = async () => {
      const [staffResult, rolesResult] = await Promise.allSettled([
        canLoadStaff ? api.get("/staff") : Promise.resolve(null),
        canLoadRoles ? api.get("/school-staff-roles") : Promise.resolve(null),
      ]);

      if (cancelled) return;

      if (staffResult.status === "fulfilled") {
        const list =
          staffResult.value.data?.data ||
          staffResult.value.data?.staff ||
          staffResult.value.data;
        if (Array.isArray(list)) {
          setStaffMembers(list.map(normalizeStaffMember).filter(Boolean));
        }
      }

      if (rolesResult.status === "fulfilled") {
        const list =
          rolesResult.value.data?.data ||
          rolesResult.value.data?.roles ||
          rolesResult.value.data;
        if (Array.isArray(list)) {
          setSchoolRoles(
            list
              .filter((role) => role?.isActive !== false)
              .map(normalizeSchoolRole)
              .filter(Boolean),
          );
        }
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [sessionIdentity, role]);

  const setActiveActor = useCallback(
    (nextActorKey) => {
      setActiveActorKey(nextActorKey);
      try {
        localStorage.setItem(storageKey, nextActorKey);
      } catch {
        // Ignore storage failures; the preview still works for this session.
      }
    },
    [storageKey],
  );

  const activeStaffMember = useMemo(() => {
    if (!activeActorKey.startsWith("staff:")) return null;
    const staffId = activeActorKey.slice(6);
    return staffMembers.find((member) => member._id === staffId) || null;
  }, [activeActorKey, staffMembers]);

  const activeSchoolRole = useMemo(() => {
    if (!activeActorKey.startsWith("role:")) return null;
    const roleId = activeActorKey.slice(5);
    return schoolRoles.find((role) => role._id === roleId) || null;
  }, [activeActorKey, schoolRoles]);

  // Keep saved selections pointed at roles the school still defines. Generic
  // ids and old staff previews are mapped to the matching school role when
  // possible, so the topbar never offers a template the school did not create.
  useEffect(() => {
    if (schoolRoles.length === 0) return;

    if (activeActorKey.startsWith("role:")) {
      if (!activeSchoolRole) {
        setActiveActor(getDefaultDashboardRoleId(userRef.current));
      }
      return;
    }

    const inferredId = activeStaffMember
      ? activeStaffMember.dashboardRoleId
      : activeActorKey;
    const normalizedId = String(inferredId || "").toLowerCase();
    const match =
      schoolRoles.find(
        (role) => String(role.name).toLowerCase() === normalizedId,
      ) ||
      schoolRoles.find(
        (role) =>
          String(role.name).toLowerCase() === normalizedId.replaceAll("_", " "),
      ) ||
      schoolRoles.find(
        (role) =>
          inferDashboardRoleForStaff({ customRoleName: role.name }) ===
          inferredId,
      );

    if (match) {
      setActiveActor(`role:${match._id}`);
    } else if (activeActorKey.startsWith("staff:")) {
      setActiveActor(getDefaultDashboardRoleId(userRef.current));
    }
  }, [
    activeActorKey,
    activeSchoolRole,
    activeStaffMember,
    schoolRoles,
    setActiveActor,
  ]);

  const inferredSchoolRoleId = activeSchoolRole
    ? inferDashboardRoleForStaff({ customRoleName: activeSchoolRole.name })
    : null;

  const activeRoleId = activeSchoolRole
    ? inferredSchoolRoleId || "office_assistant"
    : activeStaffMember
      ? activeStaffMember.dashboardRoleId
      : activeActorKey || getDefaultDashboardRoleId(user);

  const baseRole = useMemo(() => getDashboardRole(activeRoleId), [activeRoleId]);

  const activeRole = useMemo(
    () =>
      activeSchoolRole
        ? {
            ...baseRole,
            title: activeSchoolRole.name,
            category: "School Role",
            description: activeSchoolRole.description || baseRole.description,
          }
        : baseRole,
    [activeSchoolRole, baseRole],
  );

  const activePermissionKey = activeSchoolRole
    ? activeActorKey
    : activeStaffMember?._id || null;

  const userOverrides = useMemo(() => {
    if (activeSchoolRole) {
      return buildDashboardOverridesForSchoolRole({
        permissions: activeSchoolRole.permissions,
        actorKey: activePermissionKey,
        roleId: activeRoleId,
      });
    }
    if (!activeStaffMember) return {};
    return buildDashboardOverridesFromPermissions({
      permissions: activeStaffMember.permissions || [],
      roleId: activeStaffMember.dashboardRoleId,
      staffId: activeStaffMember._id,
    });
  }, [activeSchoolRole, activeRoleId, activePermissionKey, activeStaffMember]);

  const value = useMemo(
    () => ({
      activeActorKey: activeActorKey || activeRole.id,
      setActiveActor,
      activeRole,
      activeRoleId: activeRole.id,
      activeStaffMember,
      activeSchoolRole,
      schoolRoles,
      activeActorStaffId: activePermissionKey,
      activePermissionKey,
      userOverrides,
      roleMatrix: DASHBOARD_ROLE_MATRIX,
      staffMembers,
      isPreviewingRole: activeRole.id !== getDefaultDashboardRoleId(user),
    }),
    [
      activeActorKey,
      setActiveActor,
      activeRole,
      activeStaffMember,
      activeSchoolRole,
      schoolRoles,
      activePermissionKey,
      userOverrides,
      staffMembers,
      user,
    ],
  );

  return (
    <DashboardRoleContext.Provider value={value}>
      {children}
    </DashboardRoleContext.Provider>
  );
};

const emptyDashboardRoleValue = (user) => {
  const roleId = getDefaultDashboardRoleId(user);
  const role = getDashboardRole(roleId);
  return {
    activeActorKey: role.id,
    setActiveActor: () => {},
    activeRole: role,
    activeRoleId: role.id,
    activeStaffMember: null,
    activeSchoolRole: null,
    schoolRoles: [],
    activeActorStaffId: null,
    activePermissionKey: null,
    userOverrides: {},
    roleMatrix: DASHBOARD_ROLE_MATRIX,
    staffMembers: [],
    isPreviewingRole: false,
  };
};

export const useDashboardRole = () => {
  const context = useContext(DashboardRoleContext);
  const { user } = useAuth();
  // A dev hot-update can briefly mount a consumer (Topbar/Sidebar) before the
  // provider is recreated, which used to blank the whole UI. Fall back to the
  // signed-in user's default role instead of throwing.
  const fallback = useMemo(() => emptyDashboardRoleValue(user), [user]);
  return context || fallback;
};

export default DashboardRoleContext;
