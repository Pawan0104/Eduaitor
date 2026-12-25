import { toast } from "react-toastify";

export const getApiError = (err, fallback = "Something went wrong") => {
  const data = err?.response?.data || {};
  const message = data?.message || err?.message || fallback;
  const field = typeof data?.field === "string" ? data.field : null;
  // Support optional { errors: { field: "msg" } } or { fieldErrors: { ... } }
  const errors =
    (data?.errors && typeof data.errors === "object" && data.errors) ||
    (data?.fieldErrors && typeof data.fieldErrors === "object" && data.fieldErrors) ||
    null;
  return { message, field, errors, data };
};

/**
 * Show an API error: if it's linked to a form field, set field error(s) only.
 * Otherwise show a toast. This keeps field-specific errors next to the field.
 */
export const applyApiError = (
  err,
  {
    setFieldErrors,
    fallback = "Something went wrong",
    toastFn = toast.error,
  } = {},
) => {
  const { message, field, errors } = getApiError(err, fallback);
  const fieldMap = {};
  if (field) fieldMap[field] = message;
  if (errors) {
    for (const [k, v] of Object.entries(errors)) {
      if (typeof v === "string" && v.trim()) fieldMap[k] = v;
    }
  }

  if (Object.keys(fieldMap).length > 0 && typeof setFieldErrors === "function") {
    setFieldErrors((prev) => ({ ...(prev && typeof prev === "object" ? prev : {}), ...fieldMap }));
    return { message, fieldMap, handledByField: true };
  }

  toastFn(message);
  return { message, fieldMap: null, handledByField: false };
};
