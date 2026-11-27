import { getAuthToken } from "../config/axios";

/**
 * School id used to isolate browser caches between schools.
 *
 * The JWT is already available in localStorage before the React tree mounts,
 * so this works synchronously without waiting for `/auth/me`. The token is not
 * verified here — verification always happens on the server — this only
 * prevents one school's cached UI state from appearing for another school.
 */
export const getSchoolStorageScope = () => {
  const token = getAuthToken();
  if (!token) return "anonymous";

  try {
    const encoded = String(token.split(".")[1] || "")
      .replace(/-/g, "+")
      .replace(/_/g, "/");
    if (!encoded) return "anonymous";
    const normalized = encoded.padEnd(Math.ceil(encoded.length / 4) * 4, "=");
    const payload = JSON.parse(
      typeof atob === "function"
        ? atob(normalized)
        : Buffer.from(normalized, "base64").toString("utf8"),
    );
    return String(
      payload.school_id ||
        payload.schoolId ||
        payload.school_code ||
        payload.schoolCode ||
        payload.username ||
        "anonymous",
    );
  } catch {
    return "anonymous";
  }
};

export const scopedStorageKey = (prefix, key) =>
  `${prefix}${getSchoolStorageScope()}.${key}`;
