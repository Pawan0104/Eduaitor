/**
 * Shared identifier normalization for the unified login.
 *
 * The ERP stores identifiers in several legacy formats (plain 10-digit
 * mobiles, +91 prefixed numbers, emails with mixed case). Login must match
 * all of them without rewriting existing records.
 */

export const escapeRegex = (value) =>
  String(value || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Trimmed, lower-cased email (empty string when missing). */
export const normalizeEmail = (value) =>
  String(value || "").trim().toLowerCase();

/**
 * Canonical international mobile number.
 * India (+91) is fully supported; other country codes are kept as +<digits>.
 * Returns "" when the value does not contain a usable number.
 */
export function normalizeMobile(value) {
  const raw = String(value || "").trim();
  if (!raw) return "";
  const digits = raw.replace(/\D/g, "");
  if (!digits) return "";

  // India: 10 digits, 0 + 10 digits, or 91 + 10 digits.
  const india10 =
    digits.length === 10
      ? digits
      : digits.length === 11 && digits.startsWith("0")
        ? digits.slice(1)
        : digits.length === 12 && digits.startsWith("91")
          ? digits.slice(2)
          : "";
  if (india10 && /^[6-9]/.test(india10)) return `+91${india10}`;

  if (digits.length >= 8 && digits.length <= 15) return `+${digits}`;
  return "";
}

/**
 * Every stored format we may need to match for a mobile number:
 * raw input, digits only, last 10 digits, 0-prefixed, 91-prefixed, +91.
 */
export function mobileLookupVariants(value) {
  const raw = String(value || "").trim();
  const digits = raw.replace(/\D/g, "");
  const last10 = digits.slice(-10);
  const set = new Set();
  if (raw) set.add(raw);
  if (digits) set.add(digits);
  if (last10) {
    set.add(last10);
    set.add(`0${last10}`);
    set.add(`91${last10}`);
    set.add(`+91${last10}`);
  }
  const normalized = normalizeMobile(raw);
  if (normalized) {
    set.add(normalized);
    set.add(normalized.replace(/^\+/, ""));
  }
  return [...set];
}

/**
 * Regex that tolerates spaces/dashes/dots inside a 10-digit Indian number
 * and an optional +91 / 91 / 0 prefix. Returns null for non-10-digit values.
 */
export function mobileFlexibleRegex(value) {
  const digits = String(value || "").replace(/\D/g, "");
  const last10 = digits.slice(-10);
  if (last10.length !== 10) return null;
  const body = last10.split("").join("[\\s.-]?");
  return new RegExp(`^(?:\\+?91[\\s.-]?|0)?${body}$`);
}

/** "email" | "mobile" | "username" (legacy student/teacher login ids). */
export function detectIdentifierType(value) {
  const v = String(value || "").trim();
  if (!v) return "";
  if (v.includes("@")) return "email";
  const digits = v.replace(/\D/g, "");
  if (digits.length >= 10 && /^[+\d][\d\s().-]*$/.test(v)) return "mobile";
  return "username";
}
