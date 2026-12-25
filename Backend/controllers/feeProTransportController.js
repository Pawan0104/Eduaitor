/**
 * HTTP layer for Transport Master + student transport assignment (Fee Pro).
 */
import {
  TransportError,
  assignStudentTransport,
  changeStudentTransport,
  createTransportBus,
  createTransportRoute,
  createTransportStop,
  discontinueStudentTransport,
  getStudentTransport,
  importTransportFromModule,
  listTransportAssignments,
  listTransportRateHistory,
  listTransportRoutes,
  updateTransportRoute,
  updateTransportBus,
  updateTransportStop,
} from "../services/feeProTransportService.js";

const asyncHandler = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch((error) => {
    if (error instanceof TransportError) {
      return res.status(error.status).json({ success: false, message: error.message });
    }
    if (error?.code === 11000) {
      return res.status(409).json({ success: false, message: "A record with these values already exists." });
    }
    if (error?.name === "ValidationError" || error?.name === "CastError") {
      return res.status(400).json({ success: false, message: "Invalid input." });
    }
    console.error("[fee-pro-transport] unhandled error:", { name: error?.name, message: error?.message });
    return res.status(500).json({ success: false, message: "Transport request failed." });
  });

const ok = (res, data, message = "Success", status = 200) =>
  res.status(status).json({ success: true, message, data });

export const transportRoutesList = asyncHandler(async (req, res) => ok(res, await listTransportRoutes(req, req.query)));
export const transportImport = asyncHandler(async (req, res) => ok(res, await importTransportFromModule(req), "Transport data imported"));
export const transportRoutesCreate = asyncHandler(async (req, res) => ok(res, await createTransportRoute(req, req.body), "Transport route created", 201));
export const transportRoutesUpdate = asyncHandler(async (req, res) => ok(res, await updateTransportRoute(req, req.params.id, req.body), "Transport route updated"));
export const transportBusesCreate = asyncHandler(async (req, res) => ok(res, await createTransportBus(req, req.body), "Transport bus created", 201));
export const transportBusesUpdate = asyncHandler(async (req, res) => ok(res, await updateTransportBus(req, req.params.id, req.body), "Transport bus updated"));
export const transportStopsCreate = asyncHandler(async (req, res) => ok(res, await createTransportStop(req, req.body), "Transport stop created", 201));
export const transportStopsUpdate = asyncHandler(async (req, res) => ok(res, await updateTransportStop(req, req.params.id, req.body), "Transport stop updated"));
export const transportRatesList = asyncHandler(async (req, res) => ok(res, await listTransportRateHistory(req, req.params.id)));
export const transportAssign = asyncHandler(async (req, res) => ok(res, await assignStudentTransport(req, req.body), "Transport assigned", 201));
export const transportChange = asyncHandler(async (req, res) => ok(res, await changeStudentTransport(req, req.body), "Transport changed"));
export const transportDiscontinue = asyncHandler(async (req, res) => ok(res, await discontinueStudentTransport(req, req.body), "Transport discontinued"));
export const transportStudentGet = asyncHandler(async (req, res) => ok(res, await getStudentTransport(req, req.params.studentId)));
export const transportAssignmentsList = asyncHandler(async (req, res) => ok(res, await listTransportAssignments(req, req.query)));
