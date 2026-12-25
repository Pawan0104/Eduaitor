/**
 * Government ID parsing shared by teacher/staff create and update.
 * Both PAN (AAAAA9999A) and Aadhaar (12 digits) are required for staff/teachers.
 * parseGovernmentId stays for legacy callers sending a single Government ID.
 */
export const AADHAAR_RE = /^\d{12}$/;
export const PAN_RE = /^[A-Z]{5}\d{4}[A-Z]$/;

export const normalizePan = (value) =>
  String(value || "")
    .replace(/[\s-]/g, "")
    .toUpperCase();

export const normalizeAadhaar = (value) =>
  String(value || "").replace(/[\s-]/g, "");

/** Returns { ok, normalized, error } for a required PAN number. */
export function parsePan(value) {
  const normalized = normalizePan(value);
  if (!normalized) {
    return { ok: false, error: "PAN is required" };
  }
  if (!PAN_RE.test(normalized)) {
    return { ok: false, error: "PAN must be 10 characters (e.g. ABCDE1234F)" };
  }
  return { ok: true, normalized };
}

/** Returns { ok, normalized, error } for a required Aadhaar number. */
export function parseAadhaar(value) {
  const normalized = normalizeAadhaar(value);
  if (!normalized) {
    return { ok: false, error: "Aadhaar number is required" };
  }
  if (!/^\d+$/.test(normalized)) {
    return { ok: false, error: "Aadhaar number must contain only digits" };
  }
  if (!AADHAAR_RE.test(normalized)) {
    return { ok: false, error: "Aadhaar number must be exactly 12 digits" };
  }
  return { ok: true, normalized };
}

export function parseGovernmentId(value) {
  const raw = String(value || "").trim();
  if (!raw) {
    return { ok: false, error: "Government ID is required (Aadhaar or PAN)" };
  }
  const compact = raw.replace(/[\s-]/g, "").toUpperCase();

  if (/^\d+$/.test(compact)) {
    if (!AADHAAR_RE.test(compact)) {
      return { ok: false, error: "Aadhaar number must be exactly 12 digits" };
    }
    return { ok: true, type: "AADHAAR", normalized: compact, label: "Aadhaar" };
  }

  if (PAN_RE.test(compact)) {
    return { ok: true, type: "PAN", normalized: compact, label: "PAN" };
  }

  return {
    ok: false,
    error: "Enter a valid Aadhaar (12 digits) or PAN (e.g. ABCDE1234F)",
  };
}
