import { financeHttp } from "./financeApi";

/**
 * Isolated client for the new Fee Management workspace.
 * Every call goes through the shared auth-aware axios instance; all errors are
 * normalised to Error objects so screens can show one consistent toast.
 */
const BASE_PATH = "/fee-new";

const cleanParams = (params = {}) =>
  Object.fromEntries(
    Object.entries(params || {}).filter(
      ([, value]) => value !== undefined && value !== null && value !== "",
    ),
  );

async function request(method, path, { params, data } = {}) {
  const config = {
    method,
    url: `${BASE_PATH}${path}`,
    ...(params ? { params: cleanParams(params) } : {}),
    ...(data !== undefined ? { data } : {}),
  };

  let response;
  try {
    response = await financeHttp.request(config);
  } catch (error) {
    const status = error?.response?.status;
    const serverMessage =
      error?.response?.data?.message || error?.response?.data?.error;
    const message = serverMessage || error?.message || "Fee request failed";
    throw new Error(
      status && !String(message).includes(String(status))
        ? `${message} (HTTP ${status})`
        : message,
    );
  }

  const body = response?.data;
  if (body && body.success === false) {
    throw new Error(body.message || body.error || "Fee request failed");
  }
  return body;
}

const get = (path, params) => request("get", path, { params });
const post = (path, data) => request("post", path, { data });
const put = (path, data) => request("put", path, { data });
const remove = (path) => request("delete", path);

export const feeNewApi = {
  getMeta: () => get("/meta"),
  updatePaymentModes: (paymentModes) =>
    put("/settings/payment-modes", { paymentModes }),
  getLateFeePolicy: () => get("/late-fee-policy"),
  updateLateFeePolicy: (payload) => put("/late-fee-policy", payload),
  seedDemoData: () => post("/demo/seed"),

  listCategories: () => get("/categories"),
  createCategory: (payload) => post("/categories", payload),
  updateCategory: (id, payload) => put(`/categories/${id}`, payload),
  deleteCategory: (id) => remove(`/categories/${id}`),

  listGroups: () => get("/groups"),
  createGroup: (payload) => post("/groups", payload),
  updateGroup: (id, payload) => put(`/groups/${id}`, payload),
  deleteGroup: (id) => remove(`/groups/${id}`),

  listStudentGroups: (params) => get("/student-groups", params),
  generateStudentGroups: (payload) =>
    post("/student-groups/generate", payload),
  getStudentGroupSettings: () => get("/student-groups/settings"),
  updateStudentGroupSettings: (payload) =>
    put("/student-groups/settings", payload),
  listStudentGroupStudents: (params) =>
    get("/student-groups/students", params),
  assignStudentToGroup: (studentId, payload) =>
    post(`/student-groups/students/${studentId}/assign`, payload),
  updateStudentPreferences: (studentId, payload) =>
    put(`/student-groups/students/${studentId}/preferences`, payload),
  bulkAssignStudentGroups: (payload) =>
    post("/student-groups/assign-bulk", payload),
  reconcileStudentGroups: (payload) =>
    post("/student-groups/reconcile", payload),

  listHeads: () => get("/heads"),
  createHead: (payload) => post("/heads", payload),
  updateHead: (id, payload) => put(`/heads/${id}`, payload),
  deleteHead: (id) => remove(`/heads/${id}`),

  listStructures: () => get("/structures"),
  getStructure: (id) => get(`/structures/${id}`),
  createStructure: (payload) => post("/structures", payload),
  updateStructure: (id, payload) => put(`/structures/${id}`, payload),
  reviseStructure: (id) => post(`/structures/${id}/revise`, {}),
  publishStructure: (id, payload = {}) =>
    post(`/structures/${id}/publish`, payload),
  archiveStructure: (id) => post(`/structures/${id}/archive`, {}),
  restoreStructure: (id) => post(`/structures/${id}/restore`, {}),
  deleteStructure: (id) => remove(`/structures/${id}`),

  listPlans: () => get("/plans"),
  createPlan: (payload) => post("/plans", payload),
  updatePlan: (id, payload) => put(`/plans/${id}`, payload),
  deletePlan: (id) => remove(`/plans/${id}`),

  listDiscountRules: () => get("/discount-rules"),
  createDiscountRule: (payload) => post("/discount-rules", payload),
  updateDiscountRule: (id, payload) => put(`/discount-rules/${id}`, payload),
  deleteDiscountRule: (id) => remove(`/discount-rules/${id}`),

  listDiscountApprovals: (params) => get("/discount-approvals", params),
  createDiscountApproval: (payload) => post("/discount-approvals", payload),
  getDiscountApproval: (id) => get(`/discount-approvals/${id}`),
  approveDiscountApproval: (id, payload = {}) =>
    post(`/discount-approvals/${id}/approve`, payload),
  verifyDiscountApproval: (id, payload = {}) =>
    post(`/discount-approvals/${id}/verify`, payload),
  rejectDiscountApproval: (id, payload = {}) =>
    post(`/discount-approvals/${id}/reject`, payload),

  listConcessions: (params) => get("/concessions", params),
  createConcession: (payload) => post("/concessions", payload),
  updateConcession: (id, payload) => put(`/concessions/${id}`, payload),
  cancelConcession: (id, payload) => post(`/concessions/${id}/cancel`, payload),

  listAssignments: (params) => get("/assignments", params),
  getAssignment: (id) => get(`/assignments/${id}`),
  createAssignment: (payload) => post("/assignments", payload),
  bulkAssignAssignments: (payload) => post("/assignments/bulk", payload),
  approveAssignment: (id) => post(`/assignments/${id}/approve`, {}),
  updateAssignment: (id, payload) => put(`/assignments/${id}`, payload),

  generateDues: (payload) => post("/dues/generate", payload),
  listDues: (params) => get("/dues", params),

  getLedger: (studentId) => get(`/ledger/${studentId}`),

  createCollection: (payload) => post("/collections", payload),
  listCollections: (params) => get("/collections", params),

  getReceipt: (id) => get(`/receipts/${id}`),
  cancelReceipt: (id, payload) => post(`/receipts/${id}/cancel`, payload),

  createRefund: (payload) => post("/refunds", payload),
  listRefunds: (params) => get("/refunds", params),
  approveRefund: (id, payload = {}) => post(`/refunds/${id}/approve`, payload),
  rejectRefund: (id, payload = {}) => post(`/refunds/${id}/reject`, payload),

  listReports: (params) => get("/reports", params),
  listAudit: (params) => get("/audit", params),
};

/** Accept both `{success, data: [...]}` and bare-array payloads. */
export function feeNewList(body, fallback = []) {
  const data = body?.data ?? body;
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.items)) return data.items;
  if (Array.isArray(data?.rows)) return data.rows;
  if (Array.isArray(data?.records)) return data.records;
  return fallback;
}

/** Normalise server-side pagination metadata from either envelope level. */
export function feeNewPage(body) {
  const rows = feeNewList(body, []);
  const data = body?.data;
  const envelope = data && !Array.isArray(data) ? data : body || {};
  const total = Number(envelope.total ?? rows.length ?? 0);
  const limit = Number(envelope.limit ?? rows.length ?? 20);
  const totalPages = Number(
    envelope.totalPages ?? Math.max(1, Math.ceil(total / (limit || 20))),
  );
  return {
    rows,
    total,
    limit,
    page: Number(envelope.page ?? 1),
    totalPages: Math.max(1, totalPages),
  };
}

export default feeNewApi;
