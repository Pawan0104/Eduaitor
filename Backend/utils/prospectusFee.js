/**
 * Shared helpers for the optional prospectus / application form fee.
 *
 * The fee is configured on School.registrationForm and recorded on each
 * Registration. All money values are rupees with at most two decimals; the
 * server always treats the school setting as the source of truth.
 */

const DEFAULT_LABEL = "Prospectus / Form Fee";

export const PROSPECTUS_FEE_MODES = [
  "Cash",
  "UPI",
  "Cheque",
  "Online",
  "Bank Transfer",
  "Other",
];

const sanitize = (value, max = 400) =>
  String(value ?? "")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .trim()
    .slice(0, max);

/** Returns a finite 2-decimal rupee amount, or null when the value is invalid. */
export const normalizeAmount = (value) => {
  if (value === undefined || value === null || value === "") return 0;
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0) return null;
  return Math.round(amount * 100) / 100;
};

/**
 * Accept either a School document (with registrationForm) or a plain config
 * object and return the normalized fee settings used by both form surfaces.
 */
export const readFeeConfig = (schoolOrConfig) => {
  const raw =
    schoolOrConfig && schoolOrConfig.registrationForm
      ? schoolOrConfig.registrationForm
      : schoolOrConfig || {};
  const enabled =
    raw.enabled !== undefined
      ? Boolean(raw.enabled)
      : Boolean(raw.prospectusFeeEnabled);
  const amount = normalizeAmount(
    raw.amount !== undefined ? raw.amount : raw.prospectusFeeAmount,
  );
  return {
    enabled,
    label:
      sanitize(raw.label || raw.prospectusFeeLabel, 120) || DEFAULT_LABEL,
    amount: amount === null ? 0 : amount,
  };
};

export const emptyFeeRecord = (config = {}) => ({
  enabled: Boolean(config.enabled),
  label: config.label || DEFAULT_LABEL,
  amount: Number(config.amount || 0),
  collectedAmount: 0,
  paymentMode: "",
  referenceNo: "",
  collectedAt: null,
  collectedBy: "",
  remarks: "",
  status: config.enabled ? "pending" : "not_required",
});

/**
 * Validate a fee collection submitted with a registration.
 *
 * The caller must send the full configured amount and a payment reference for
 * every non-cash mode. `collected` is an explicit acknowledgement from the
 * person filling the form; the stored amount still comes from the school
 * setting, never from the client.
 */
export const validateFeeSubmission = (raw, config, collectedBy = "") => {
  const feeConfig = readFeeConfig(config);
  if (!feeConfig.enabled) {
    return { fee: emptyFeeRecord(feeConfig) };
  }

  const input = raw && typeof raw === "object" ? raw : {};
  if (input.collected !== true) {
    return {
      error: `Collect the ${feeConfig.label} before submitting this form.`,
    };
  }

  const collectedAmount = normalizeAmount(input.collectedAmount);
  if (
    collectedAmount === null ||
    Math.abs(collectedAmount - feeConfig.amount) > 0.009
  ) {
    return {
      error: `Collected amount must be ₹${feeConfig.amount.toFixed(2)}.`,
    };
  }

  const paymentMode = sanitize(input.paymentMode, 40);
  if (!PROSPECTUS_FEE_MODES.includes(paymentMode)) {
    return { error: "Choose a valid payment mode for this fee." };
  }

  const referenceNo = sanitize(input.referenceNo, 120);
  if (paymentMode !== "Cash" && !referenceNo) {
    return {
      error:
        paymentMode === "UPI"
          ? "Enter the UTR for this payment."
          : "Enter the payment reference number.",
    };
  }

  return {
    fee: {
      enabled: true,
      label: feeConfig.label,
      amount: feeConfig.amount,
      collectedAmount,
      paymentMode,
      referenceNo,
      collectedAt: new Date(),
      collectedBy: sanitize(collectedBy, 120) || "School Office",
      remarks: sanitize(input.remarks, 300),
      status: "collected",
    },
  };
};

/** Validate the school-level setting edited from the registration link modal. */
export const parseFeeSetting = (body = {}, current = {}) => {
  const enabled =
    body.prospectusFeeEnabled !== undefined
      ? Boolean(body.prospectusFeeEnabled)
      : Boolean(current.prospectusFeeEnabled);

  const label =
    body.prospectusFeeLabel !== undefined
      ? sanitize(body.prospectusFeeLabel, 120) || DEFAULT_LABEL
      : sanitize(current.prospectusFeeLabel, 120) || DEFAULT_LABEL;

  const rawAmount =
    body.prospectusFeeAmount !== undefined
      ? body.prospectusFeeAmount
      : current.prospectusFeeAmount;
  const amount = normalizeAmount(rawAmount);

  if (enabled && (amount === null || amount <= 0)) {
    return { error: "Enter a fee amount greater than 0." };
  }

  return {
    value: {
      prospectusFeeEnabled: enabled,
      prospectusFeeLabel: label,
      prospectusFeeAmount: enabled ? amount : amount || 0,
    },
  };
};
