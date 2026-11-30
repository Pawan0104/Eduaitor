/**
 * Browser-side helpers for the optional prospectus / application form fee.
 * The backend remains the source of truth for the configured amount.
 */

export const PROSPECTUS_FEE_MODES = [
  "Cash",
  "UPI",
  "Cheque",
  "Online",
  "Bank Transfer",
  "Other",
];

export const emptyProspectusFeeDraft = () => ({
  collected: false,
  collectedAmount: "",
  paymentMode: "Cash",
  referenceNo: "",
  remarks: "",
});

export const draftFromRegistrationFee = (fee) => ({
  collected: fee?.status === "collected",
  collectedAmount:
    fee?.collectedAmount === undefined || fee?.collectedAmount === null
      ? ""
      : String(fee.collectedAmount),
  paymentMode: fee?.paymentMode || "Cash",
  referenceNo: fee?.referenceNo || "",
  remarks: fee?.remarks || "",
});

/** Accepts either the admin link config or the public form config. */
export const normalizeFeeConfig = (config) => {
  const source = config?.prospectusFee ? config.prospectusFee : config || {};
  const enabled = Boolean(
    source.enabled !== undefined
      ? source.enabled
      : source.prospectusFeeEnabled,
  );
  const rawAmount =
    source.amount !== undefined ? source.amount : source.prospectusFeeAmount;
  const parsed = Number(rawAmount);
  return {
    enabled,
    label:
      source.label ||
      source.prospectusFeeLabel ||
      "Prospectus / Form Fee",
    amount: Number.isFinite(parsed) && parsed > 0 ? parsed : 0,
  };
};

export const formatINR = (amount) =>
  `₹${Number(amount || 0).toFixed(2)}`;

export const referenceLabel = (mode) => {
  if (mode === "UPI") return "UTR";
  if (mode === "Online") return "Transaction ID";
  if (mode === "Cheque") return "Cheque number";
  if (mode === "Bank Transfer") return "Reference number";
  return "Reference number";
};

/** Returns an error string, or an empty string when the fee is ready. */
export const validateFeeDraft = (config, draft) => {
  if (!config?.enabled) return "";
  const fee = draft || {};
  if (!fee.collected) {
    return `Collect the ${config.label} before submitting this form.`;
  }
  const amount = Number(fee.collectedAmount);
  if (!Number.isFinite(amount) || Math.abs(amount - config.amount) > 0.009) {
    return `Collected amount must be ${formatINR(config.amount)}.`;
  }
  if (!PROSPECTUS_FEE_MODES.includes(fee.paymentMode)) {
    return "Choose a valid payment mode for this fee.";
  }
  if (fee.paymentMode !== "Cash" && !String(fee.referenceNo || "").trim()) {
    return `Enter the ${referenceLabel(fee.paymentMode)} for this payment.`;
  }
  return "";
};
