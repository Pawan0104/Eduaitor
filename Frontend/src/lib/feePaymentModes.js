/**
 * Payment modes configured by the school for manual fee collection.
 * Fresh schools start with Cash, UPI, Bank Transfer, Other and Cash+UPI.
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

export const feePaymentModeLabel = (mode) =>
  mode === "Cash+UPI" ? "Cash + UPI" : mode;

export const paymentModeRequiresUtr = (mode) =>
  /upi/i.test(String(mode || ""));

export const normalizeFeePaymentModes = (value) => {
  if (!Array.isArray(value)) return [...DEFAULT_FEE_PAYMENT_MODES];
  const modes = [
    ...new Set(
      value
        .map((item) => String(item ?? "").trim())
        .filter((mode) => SUPPORTED_FEE_PAYMENT_MODES.includes(mode)),
    ),
  ];
  return modes.length ? modes : [...DEFAULT_FEE_PAYMENT_MODES];
};
