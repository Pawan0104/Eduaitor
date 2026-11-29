import axios from "axios";

const API = import.meta.env.VITE_API_URL;

export const DEFAULT_STAFF_LEAVE_TYPES = [
  {
    code: "CL",
    name: "Casual Leave",
    description: "Casual leave for short planned absences.",
    quota: 15,
    sortOrder: 1,
  },
  {
    code: "SL",
    name: "Medical / Sick Leave",
    description: "Leave for illness or medical treatment.",
    quota: 10,
    sortOrder: 2,
  },
  {
    code: "EL",
    name: "Earned Leave",
    description: "Leave earned through continuous service.",
    quota: 12,
    sortOrder: 3,
  },
  {
    code: "DL",
    name: "Official Board Duty Leave",
    description: "Leave for board examinations or official duty.",
    quota: 10,
    sortOrder: 4,
  },
  {
    code: "ML",
    name: "Medical Leave",
    description: "Extended medical leave.",
    quota: 10,
    sortOrder: 5,
  },
];

const get = (path, config = {}) =>
  axios.get(`${API}${path}`, { withCredentials: true, ...config });

export const staffLeaveTypeId = (type) =>
  type?._id || type?.id ? String(type._id || type.id) : "";

export const staffLeaveTypeCode = (type) =>
  String(type?.code || "").trim().toUpperCase();

export const staffLeaveTypeName = (type) => String(type?.name || "").trim();

export const formatStaffLeaveTypeLabel = (type) => {
  const code = staffLeaveTypeCode(type);
  const original = staffLeaveTypeName(type);
  let name = original;
  if (code) {
    name = name.replace(new RegExp(`^\\s*${code}\\s*[·:–—-]?\\s*`, "i"), "");
    name = name.replace(new RegExp(`\\s*\\(${code}\\)\\s*$`, "i"), "");
  }
  name = name.trim() || code || original || "Leave";
  return code ? `${code} · ${name} (${code})` : name;
};

export const defaultQuotaForCode = (code) =>
  DEFAULT_STAFF_LEAVE_TYPES.find(
    (type) => type.code === String(code || "").trim().toUpperCase(),
  )?.quota ?? 0;

export const fetchStaffLeaveTypes = async ({ activeOnly = false } = {}) => {
  const { data } = await get("/staff-leave/types", {
    // Bypass browser/axios caching so a stale empty catalog cannot trigger
    // duplicate default-type POSTs for a school that already has them.
    params: { ...(activeOnly ? { active: 1 } : {}), _: Date.now() },
  });
  return Array.isArray(data?.data) ? data.data : [];
};

export const fetchStaffLeavePolicy = async () => {
  const { data } = await get("/staff-leave/policy");
  const payload = data?.data || {};
  const types = Array.isArray(payload.leaveTypes) ? payload.leaveTypes : [];
  const policy = payload.policy || {};
  const quotaById = {};

  (Array.isArray(policy.allotments) ? policy.allotments : []).forEach(
    (allotment) => {
      const id =
        allotment?.leaveTypeId?._id ||
        allotment?.leaveTypeId ||
        allotment?.id;
      if (id) quotaById[String(id)] = Number(allotment.daysPerPeriod) || 0;
    },
  );

  return {
    types,
    policy,
    quotaById,
    periodLabel: payload.periodLabel || "",
  };
};

export const toAttendanceLeaveType = (
  type,
  quotaById = {},
  fallbackQuota = 0,
) => {
  const id = staffLeaveTypeId(type);
  const rawQuota = quotaById[String(id)];
  return {
    id,
    code: staffLeaveTypeCode(type),
    name: staffLeaveTypeName(type),
    label: formatStaffLeaveTypeLabel(type),
    quota: Number.isFinite(Number(rawQuota))
      ? Number(rawQuota)
      : fallbackQuota,
    paid: type?.isPaid !== false,
    active: type?.isActive !== false,
    schoolId: type?.schoolId || null,
  };
};

let defaultTypesSeedPromise = null;

/** Create the standard leave types that are not already in the catalog. */
const seedDefaultStaffLeaveTypes = async () => {
  try {
    const types = await fetchStaffLeaveTypes({ activeOnly: false });
    const codes = new Set(types.map(staffLeaveTypeCode).filter(Boolean));
    const missing = DEFAULT_STAFF_LEAVE_TYPES.filter(
      (type) => !codes.has(type.code),
    );

    for (const type of missing) {
      try {
        await axios.post(
          `${API}/staff-leave/types`,
          {
            name: type.name,
            code: type.code,
            description: type.description,
            isPaid: true,
            isActive: true,
            sortOrder: type.sortOrder,
          },
          { withCredentials: true },
        );
      } catch (error) {
        // Another admin may have created the code in parallel. Re-read the
        // catalog on the next pass and stop if it now contains the code; do
        // not keep POSTing every default and flooding the console with 400s.
        if (error?.response?.status !== 400) throw error;
        try {
          const refreshed = await fetchStaffLeaveTypes({ activeOnly: false });
          refreshed.forEach((type) => {
            const code = staffLeaveTypeCode(type);
            if (code) codes.add(code);
          });
        } catch {
          /* keep the codes already known */
        }
        if (codes.has(type.code)) continue;
        break;
      }
    }
    return missing.length;
  } catch {
    // Leave management should still open if seeding is unavailable.
    return 0;
  }
};

/**
 * Several leave screens mount at once. Share one in-flight seeding run so a
 * fresh school cannot fire duplicate create requests from each component.
 */
export const ensureDefaultStaffLeaveTypes = () => {
  if (!defaultTypesSeedPromise) {
    defaultTypesSeedPromise = seedDefaultStaffLeaveTypes().finally(() => {
      defaultTypesSeedPromise = null;
    });
  }
  return defaultTypesSeedPromise;
};

/** Give newly added standard types their default yearly quota once. */
export const ensureDefaultStaffLeavePolicy = async () => {
  try {
    const { types, policy, quotaById } = await fetchStaffLeavePolicy();
    const missing = DEFAULT_STAFF_LEAVE_TYPES.filter((type) => {
      const match = types.find(
        (item) => staffLeaveTypeCode(item) === type.code,
      );
      const id = staffLeaveTypeId(match);
      return match && !(Number(quotaById[id]) > 0);
    });
    if (!missing.length) return 0;

    const allotments = Object.entries(quotaById).map(([id, days]) => ({
      leaveTypeId: id,
      daysPerPeriod: Number(days) || 0,
    }));
    missing.forEach((type) => {
      const match = types.find(
        (item) => staffLeaveTypeCode(item) === type.code,
      );
      allotments.push({
        leaveTypeId: staffLeaveTypeId(match),
        daysPerPeriod: type.quota,
      });
    });

    await axios.put(
      `${API}/staff-leave/policy`,
      {
        creditFrequency: policy.creditFrequency || "yearly",
        allotments,
        allowCarryForward: !!policy.allowCarryForward,
        maxCarryForwardDays: Number(policy.maxCarryForwardDays) || 0,
      },
      { withCredentials: true },
    );
    return missing.length;
  } catch {
    return 0;
  }
};
