/**
 * Government ID parsing shared by teacher create/update.
 * Supported IDs: Aadhaar (12 digits) and PAN (AAAAA9999A).
 */
export const AADHAAR_RE = /^\d{12}$/;
export const PAN_RE = /^[A-Z]{5}\d{4}[A-Z]$/;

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
