/**
 * School-configurable payment modes for manual fee collection.
 *
 * Defaults are Cash, UPI, Bank Transfer, Other and Cash+UPI. Existing schools
 * that relied on Cheque/Online can still enable those modes, but we never
 * silently add them to a fresh school's collection form.
 */
export const DEFAULT_FEE_PAYMENT_MODES = [
  "Cash",
  "UPI",
  "Bank Transfer",
  "Other",
  "Cash+UPI",
];

export const SUPPORTED_FEE_PAYMENT_MODES = [
  "Cash",
  "UPI",
  "Bank Transfer",
  "Other",
  "Cash+UPI",
  "Cheque",
  "Online",
];

/**
 * Normalise a school's configured modes. Returns null when the value cannot
 * produce a usable list, so API handlers can turn that into a clear 400.
 */
export const normalizeFeePaymentModes = (value) => {
  if (!Array.isArray(value)) return null;
  const modes = [
    ...new Set(
      value
        .map((item) => String(item ?? "").trim())
        .filter((item) => SUPPORTED_FEE_PAYMENT_MODES.includes(item)),
    ),
  ];
  return modes.length ? modes : null;
};

/** Cash+UPI and UPI both need a UTR before the collection can be recorded. */
export const paymentModeRequiresUtr = (mode) =>
  /upi/i.test(String(mode || ""));

/** Accept a School doc, `feeSettings`, or a raw mode array. */
export const readFeePaymentModes = (source) => {
  const raw =
    source && Array.isArray(source)
      ? source
      : source?.feeSettings?.paymentModes ??
        source?.paymentModes ??
        source?.feePaymentModes;
  return normalizeFeePaymentModes(raw) || [...DEFAULT_FEE_PAYMENT_MODES];
};
