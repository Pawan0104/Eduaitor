/**
 * Shared helpers for the isolated "fee-new" backend module.
 * Nothing here imports or modifies the legacy fee module.
 */
import mongoose from "mongoose";

export const FEE_NEW_MAX_LIMIT = 100;

/** Domain error carrying an HTTP status. Controller wrapper maps it to JSON. */
export class FeeNewError extends Error {
  constructor(status, message) {
    super(message);
    this.name = "FeeNewError";
    this.status = status;
  }
}

export const badRequest = (message) => new FeeNewError(400, message);
export const notFound = (message) => new FeeNewError(404, message);
export const conflict = (message) => new FeeNewError(409, message);
export const forbidden = (message) => new FeeNewError(403, message);

/** Wrap async handlers and return the contract's error envelope. */
export const feeNewAsyncHandler = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch((error) => {
    if (res.headersSent) return next(error);

    if (error instanceof FeeNewError) {
      return res.status(error.status).json({
        success: false,
        message: error.message,
      });
    }

    if (error?.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "A record with these values already exists.",
      });
    }

    if (error?.name === "ValidationError" || error?.name === "CastError") {
      return res.status(400).json({
        success: false,
        message: "Invalid input.",
      });
    }

    // The strict money helpers deliberately throw plain Errors. Those messages
    // are validation-safe; surface them as 400 instead of an opaque 500.
    if (
      error instanceof Error &&
      /\b(required|valid|decimal|negative|too large|at most|integer|non-negative|positive|amount|paise|count|total)\b/i.test(
        error.message,
      )
    ) {
      return res.status(400).json({
        success: false,
        message: error.message,
      });
    }

    if (error instanceof TypeError) {
      return res.status(400).json({
        success: false,
        message: "Invalid fee data. Please refresh and retry.",
      });
    }

    // Never expose internal errors / connection details to the client.
    console.error("[fee-new] unhandled error:", {
      name: error?.name || "Error",
      code: error?.code,
      message: error?.message,
    });
    return res.status(500).json({
      success: false,
      message: "Fee Management (New) request failed.",
    });
  });

export const feeNewSuccess = (res, data, status = 200) =>
  res.status(status).json({ success: true, data });

export const feeNewMessage = (res, message, data, status = 200) =>
  res.status(status).json({
    success: true,
    message,
    ...(data !== undefined ? { data } : {}),
  });

/** Parse page/limit with a hard cap of 100 (no "limit=all" escape hatch). */
export const parseFeeNewPagination = (query = {}, defaultLimit = 20) => {
  const parsedPage = Number.parseInt(query.page, 10);
  const parsedLimit = Number.parseInt(query.limit, 10);
  const page = Number.isFinite(parsedPage) && parsedPage > 0 ? parsedPage : 1;
  const limit =
    Number.isFinite(parsedLimit) && parsedLimit > 0
      ? Math.min(parsedLimit, FEE_NEW_MAX_LIMIT)
      : Math.min(defaultLimit, FEE_NEW_MAX_LIMIT);

  return { page, limit, skip: (page - 1) * limit };
};

/** Exact paginated envelope required by the fee-new API contract. */
export const feeNewPaginated = (res, { data, total, page, limit }) => {
  const safeTotal = Number(total) || 0;
  return res.status(200).json({
    success: true,
    data,
    page,
    limit,
    total: safeTotal,
    totalPages: limit > 0 ? Math.ceil(safeTotal / limit) : 0,
  });
};

export const requireObjectId = (value, label = "id") => {
  const id = String(value || "");
  if (!mongoose.Types.ObjectId.isValid(id)) throw badRequest(`Invalid ${label}`);
  return new mongoose.Types.ObjectId(id);
};

export const optionalObjectId = (value, label = "id") => {
  if (value === undefined || value === null || value === "") return null;
  return requireObjectId(value, label);
};

export const requireString = (value, label, { max = 200 } = {}) => {
  const text = String(value || "").trim();
  if (!text) throw badRequest(`${label} is required`);
  if (text.length > max) throw badRequest(`${label} is too long`);
  return text;
};

export const optionalString = (value, { max = 500 } = {}) => {
  if (value === undefined || value === null) return "";
  const text = String(value).trim();
  if (text.length > max) throw badRequest("Text value is too long");
  return text;
};

export const parseDateStrict = (value, label) => {
  if (!value) throw badRequest(`${label} is required`);
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw badRequest(`Invalid ${label}`);
  return date;
};

export const optionalDate = (value, label) => {
  if (value === undefined || value === null || value === "") return null;
  return parseDateStrict(value, label);
};

export const dateRangeFilter = (query, field = "createdAt") => {
  const filter = {};
  if (query.from) {
    const from = parseDateStrict(query.from, "from date");
    from.setHours(0, 0, 0, 0);
    filter.$gte = from;
  }
  if (query.to) {
    const to = parseDateStrict(query.to, "to date");
    to.setHours(23, 59, 59, 999);
    filter.$lte = to;
  }
  return Object.keys(filter).length ? { [field]: filter } : {};
};

/** Actor summary stored in audit logs — deliberately excludes secrets. */
export const actorFromReq = (req) => ({
  id: req?.user?._id || req?.user?.staff_id || req?.user?.student_id || null,
  role: req?.user?.role || "",
  email: req?.user?.email || "",
  name: req?.user?.name || "",
});

/** Only the active session label is trusted; body schoolId is never read. */
export const schoolIdFromReq = (req) => {
  const schoolId = req?.user?.school_id;
  if (!schoolId || !mongoose.Types.ObjectId.isValid(String(schoolId))) {
    throw forbidden("School not identified. Access denied.");
  }
  return new mongoose.Types.ObjectId(String(schoolId));
};

export const academicYearFromReq = (req) => {
  const year = String(req?.academicYear || "").trim();
  if (!year) throw badRequest("Academic session is not available");
  return year;
};

export const uniqueIds = (values, label) => {
  if (!Array.isArray(values)) throw badRequest(`${label} must be an array`);
  const ids = values.map((value) => String(value || ""));
  if (ids.some((id) => !mongoose.Types.ObjectId.isValid(id))) {
    throw badRequest(`Invalid ${label}`);
  }
  const unique = [...new Set(ids)];
  if (unique.length !== ids.length) throw badRequest(`Duplicate ${label}`);
  return unique.map((id) => new mongoose.Types.ObjectId(id));
};

/** True when an enrollment covers the requested service window. */
export const windowsOverlap = (startA, endA, startB, endB) => {
  const aStart = startA ? new Date(startA).getTime() : -Infinity;
  const aEnd = endA ? new Date(endA).getTime() : Infinity;
  const bStart = startB ? new Date(startB).getTime() : -Infinity;
  const bEnd = endB ? new Date(endB).getTime() : Infinity;
  return aStart <= bEnd && bStart <= aEnd;
};

/** Remaining fraction of [serviceStart, serviceEnd] from a later start date. */
export const prorateRatio = ({ serviceStart, serviceEnd, startDate }) => {
  if (!serviceStart || !serviceEnd || !startDate) return 1;
  const start = new Date(serviceStart).getTime();
  const end = new Date(serviceEnd).getTime();
  const from = new Date(startDate).getTime();
  if ([start, end, from].some((v) => Number.isNaN(v))) return 1;
  if (end <= start) return 1;
  if (from <= start) return 1;
  if (from >= end) return 0;
  return (end - from) / (end - start);
};
