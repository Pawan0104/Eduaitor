/**
 * Money helpers for the isolated "fee-new" module.
 *
 * All monetary amounts in this module are INTEGER PAISE. Never use floats for
 * storage or arithmetic. String decimal input is validated strictly so a
 * value such as "12.345" cannot be silently rounded into money.
 */

const DECIMAL_PATTERN = /^-?\d+(?:\.\d{1,2})?$/;
const MAX_SAFE_PAISE = Number.MAX_SAFE_INTEGER;

/**
 * Convert a strict decimal string/number to integer paise.
 * By default negative values are rejected (use allowNegative for adjustments).
 */
export function toPaise(value, { allowNegative = false, field = "amount" } = {}) {
  if (value === undefined || value === null || value === "") {
    throw new Error(`${field} is required`);
  }

  // Numbers are only accepted when their canonical string form is a strict
  // 0-2 decimal value. This avoids exponent notation and hidden precision.
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new Error(`${field} must be a valid amount`);
    return toPaise(String(value), { allowNegative, field });
  }

  if (typeof value !== "string") {
    throw new Error(`${field} must be a decimal amount`);
  }

  const raw = value.trim();
  if (!DECIMAL_PATTERN.test(raw)) {
    throw new Error(`${field} must have at most 2 decimal places`);
  }

  const negative = raw.startsWith("-");
  if (negative && !allowNegative) {
    throw new Error(`${field} cannot be negative`);
  }

  const unsigned = negative ? raw.slice(1) : raw;
  const [rupees, paise = ""] = unsigned.split(".");
  const amount =
    Number(rupees) * 100 + Number(paise.padEnd(2, "0"));

  if (!Number.isSafeInteger(amount) || amount > MAX_SAFE_PAISE) {
    throw new Error(`${field} is too large`);
  }

  return negative ? -amount : amount;
}

/**
 * Validate a field that is already named `*Paise` (must be an integer).
 * Unlike toPaise(), this never multiplies by 100.
 */
export function requirePaise(value, { allowNegative = false, field = "amountPaise" } = {}) {
  let amount;
  if (typeof value === "number") {
    if (!Number.isSafeInteger(value)) throw new Error(`${field} must be an integer paise value`);
    amount = value;
  } else if (typeof value === "string") {
    const raw = value.trim();
    if (!/^-?\d+$/.test(raw)) throw new Error(`${field} must be an integer paise value`);
    amount = Number(raw);
    if (!Number.isSafeInteger(amount)) throw new Error(`${field} is too large`);
  } else {
    throw new Error(`${field} is required`);
  }
  if (!allowNegative && amount < 0) throw new Error(`${field} cannot be negative`);
  return amount;
}

/** Convert integer paise to a display number ( rupees. paise ). */
export function fromPaise(paise) {
  if (!Number.isInteger(paise) || !Number.isSafeInteger(paise)) {
    throw new Error("paise must be a safe integer");
  }
  return paise / 100;
}

/** Sum integer paise without ever introducing floating point drift. */
export function sumPaise(values, { allowNegative = false, field = "amount" } = {}) {
  if (!Array.isArray(values)) throw new Error(`${field} list is invalid`);
  let total = 0;
  for (const value of values) {
    const amount =
      typeof value === "number" && Number.isInteger(value)
        ? value
        : toPaise(value, { allowNegative, field });
    if (!Number.isSafeInteger(amount)) throw new Error(`${field} is too large`);
    total += amount;
  }
  if (!Number.isSafeInteger(total)) throw new Error(`${field} total is too large`);
  return total;
}

/** Format integer paise as Indian currency for UI/audit summaries. */
export function formatINR(paise) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(fromPaise(paise));
}

/** Split an integer paise amount across N buckets; remainder goes to earliest. */
export function splitPaise(totalPaise, count) {
  if (!Number.isSafeInteger(totalPaise) || totalPaise < 0) {
    throw new Error("totalPaise must be a non-negative integer");
  }
  const n = Number(count);
  if (!Number.isInteger(n) || n < 1) throw new Error("count must be a positive integer");

  const base = Math.floor(totalPaise / n);
  const remainder = totalPaise - base * n;
  return Array.from({ length: n }, (_, index) => base + (index < remainder ? 1 : 0));
}
