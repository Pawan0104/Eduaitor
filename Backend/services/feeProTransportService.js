/**
 * Transport Master + student transport assignment for Fee Pro.
 * Rates are snapshotted on assignment; fee records stay in the Fee Pro
 * assignment/installment/ledger collections so collection and receipts are the
 * same as every other fee head.
 */
import mongoose from "mongoose";
import Student from "../models/student.js";
import { TransportRoute } from "../models/transport/route.js";
import { TransportStop } from "../models/transport/stop.js";
import { Bus } from "../models/transport/vehicle.js";
import {
  FeeProAssignment,
  FeeProHead,
  FeeProInstallment,
  FeeProLedger,
} from "../models/feeProModels.js";
import {
  FeeProStudentTransport,
  FeeProTransportBus,
  FeeProTransportRate,
  FeeProTransportRoute,
  FeeProTransportStop,
} from "../models/feeProTransportModels.js";

const DAY_MS = 24 * 60 * 60 * 1000;

export class TransportError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
const badRequest = (m) => new TransportError(400, m);
const notFound = (m) => new TransportError(404, m);
const conflict = (m) => new TransportError(409, m);

const schoolIdFromReq = (req) => {
  const schoolId = req?.user?.school_id;
  if (!schoolId) throw badRequest("School context is missing");
  return new mongoose.Types.ObjectId(String(schoolId));
};
const academicYearFromReq = (req) => {
  const year = String(
    req?.academicYear || req?.headers?.["x-academic-year"] || "",
  ).trim();
  if (!year || year.toLowerCase() === "all") {
    throw badRequest("Select a single academic session first");
  }
  return year;
};
const actorFromReq = (req) => ({
  id: req?.user?.staff_id || req?.user?._id || null,
  role: req?.user?.role || "",
  name: req?.user?.name || req?.user?.fullName || req?.user?.email || "",
  email: req?.user?.email || "",
});
const objectId = (value, label) => {
  const id = String(value || "").trim();
  if (!mongoose.Types.ObjectId.isValid(id)) throw badRequest(`${label} is invalid`);
  return new mongoose.Types.ObjectId(id);
};
const optionalString = (value, max = 200) =>
  String(value ?? "").trim().slice(0, max);
const requiredString = (value, label, max = 200) => {
  const text = optionalString(value, max);
  if (!text) throw badRequest(`${label} is required`);
  return text;
};
const money = (value, label) => {
  const amount = Number(value);
  if (!Number.isSafeInteger(amount) || amount < 0) {
    throw badRequest(`${label} must be a non-negative integer amount in paise`);
  }
  return amount;
};
const asDate = (value, label, { endOfDay = false } = {}) => {
  let date;
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [year, month, day] = value.split("-").map(Number);
    date = endOfDay
      ? new Date(year, month - 1, day, 23, 59, 59, 999)
      : new Date(year, month - 1, day);
  } else {
    date = value ? new Date(value) : new Date();
  }
  if (Number.isNaN(date.getTime())) throw badRequest(`Invalid ${label}`);
  return date;
};
const toBool = (value) =>
  value === true || value === "true" || value === 1 || value === "1";

const withTransaction = async (fn) => {
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await fn(session);
    });
    return result;
  } finally {
    await session.endSession();
  }
};

const audit = async (req, action, entityType, entityId, summary) => {
  const { FeeProAudit } = await import("../models/feeProModels.js");
  await FeeProAudit.create({
    schoolId: schoolIdFromReq(req),
    action,
    entityType,
    entityId: entityId || null,
    summary,
    actor: actorFromReq(req),
  });
};

/** Academic year "2026-27" → last day (31 March 2027). */
const sessionEnd = (year) => {
  const startYear = Number(String(year).slice(0, 4));
  const safeStart = Number.isFinite(startYear) ? startYear : new Date().getFullYear();
  return new Date(safeStart + 1, 2, 31, 23, 59, 59, 999);
};
const sessionStart = (year) => {
  const startYear = Number(String(year).slice(0, 4));
  const safeStart = Number.isFinite(startYear) ? startYear : new Date().getFullYear();
  return new Date(safeStart, 3, 1);
};

/* ── Transport master ──────────────────────────────────────────────── */

/** Mirror a Fee Pro route into the operational Transport module. */
const pushRouteToTransport = async (route) => {
  if (!route) return null;
  let legacy = route.legacyRouteId
    ? await TransportRoute.findOne({ _id: route.legacyRouteId, schoolId: route.schoolId })
    : await TransportRoute.findOne({ schoolId: route.schoolId, routeCode: route.code });
  if (!legacy) {
    legacy = await TransportRoute.create({
      schoolId: route.schoolId,
      name: route.name,
      routeName: route.name,
      routeCode: route.code,
      status: route.active ? "Active" : "Suspended",
    });
  } else {
    legacy.name = route.name;
    legacy.routeName = route.name;
    legacy.routeCode = route.code;
    legacy.status = route.active ? "Active" : "Suspended";
    await legacy.save();
  }
  if (!route.legacyRouteId) {
    route.legacyRouteId = legacy._id;
    await route.save();
  }
  return legacy;
};

/** Mirror a Fee Pro stop into the operational route's stop sequence. */
const pushStopToTransport = async (stop, route) => {
  if (!stop || !route) return null;
  const legacyRoute = route.legacyRouteId
    ? await TransportRoute.findById(route.legacyRouteId)
    : await pushRouteToTransport(route);
  if (!legacyRoute) return null;

  let legacyStop = stop.legacyStopId
    ? await TransportStop.findOne({ _id: stop.legacyStopId, schoolId: stop.schoolId })
    : null;
  if (!legacyStop) {
    legacyStop = await TransportStop.create({
      schoolId: stop.schoolId,
      stopName: stop.name,
      pickupTime: stop.pickupTime || "",
      dropTime: stop.dropTime || "",
      status: stop.active ? "Active" : "Inactive",
    });
    stop.legacyStopId = legacyStop._id;
    await stop.save();
  } else {
    legacyStop.stopName = stop.name;
    legacyStop.pickupTime = stop.pickupTime || "";
    legacyStop.dropTime = stop.dropTime || "";
    legacyStop.status = stop.active ? "Active" : "Inactive";
    await legacyStop.save();
  }

  const sequences = Array.isArray(legacyRoute.stopSequences)
    ? legacyRoute.stopSequences
    : [];
  const existing = sequences.find(
    (item) => String(item.stop) === String(legacyStop._id),
  );
  if (existing) {
    existing.pickupTime = stop.pickupTime || "";
    existing.dropTime = stop.dropTime || "";
  } else {
    sequences.push({
      stop: legacyStop._id,
      sequence: sequences.length,
      pickupTime: stop.pickupTime || "",
      dropTime: stop.dropTime || "",
    });
  }
  legacyRoute.stopSequences = sequences;
  await legacyRoute.save();
  return legacyStop;
};

/**
 * Pull operational Transport changes into Fee Pro before listing.
 * Monthly fees are never pulled: Fee Pro stays the single rate source.
 */
const syncTransportFromOperational = async (schoolId) => {
  const legacyRoutes = await TransportRoute.find({ schoolId })
    .select("name routeName routeCode status stopSequences")
    .lean();

  for (const legacy of legacyRoutes) {
    let route = await FeeProTransportRoute.findOne({
      schoolId,
      legacyRouteId: legacy._id,
    });
    if (!route) {
      const codeBase = String(
        legacy.routeCode || `R${String(legacy._id).slice(-5)}`,
      )
        .toUpperCase()
        .slice(0, 30);
      let code = codeBase;
      if (await FeeProTransportRoute.findOne({ schoolId, code }).lean()) {
        code = `${codeBase}-${String(legacy._id).slice(-4)}`.slice(0, 30);
      }
      route = await FeeProTransportRoute.create({
        schoolId,
        name: legacy.routeName || legacy.name || code,
        code,
        description: "Synced from Transport module",
        active: legacy.status !== "Suspended",
        legacyRouteId: legacy._id,
      });
    } else {
      const name = legacy.routeName || legacy.name || route.name;
      const active = legacy.status !== "Suspended";
      if (route.name !== name || route.active !== active) {
        route.name = name;
        route.active = active;
        await route.save();
      }
    }

    const sequences = Array.isArray(legacy.stopSequences)
      ? legacy.stopSequences
      : [];
    if (!sequences.length) continue;
    const legacyStops = await TransportStop.find({
      schoolId,
      _id: { $in: sequences.map((item) => item.stop).filter(Boolean) },
    })
      .select("stopName pickupTime dropTime status")
      .lean();
    for (const sequence of sequences) {
      const legacyStop = legacyStops.find(
        (item) => String(item._id) === String(sequence.stop),
      );
      if (!legacyStop) continue;
      let stop = await FeeProTransportStop.findOne({
        schoolId,
        routeId: route._id,
        $or: [{ legacyStopId: legacyStop._id }, { name: legacyStop.stopName }],
      });
      if (!stop) {
        stop = await FeeProTransportStop.create({
          schoolId,
          routeId: route._id,
          name: legacyStop.stopName,
          monthlyFeePaise: 0,
          pickupTime: sequence.pickupTime || legacyStop.pickupTime || "",
          dropTime: sequence.dropTime || legacyStop.dropTime || "",
          active: legacyStop.status !== "Inactive",
          legacyStopId: legacyStop._id,
        });
        continue;
      }
      const nameClash =
        stop.name !== legacyStop.stopName &&
        (await FeeProTransportStop.findOne({
          schoolId,
          routeId: route._id,
          name: legacyStop.stopName,
          _id: { $ne: stop._id },
        }).lean());
      if (!nameClash) stop.name = legacyStop.stopName;
      stop.pickupTime = sequence.pickupTime || legacyStop.pickupTime || "";
      stop.dropTime = sequence.dropTime || legacyStop.dropTime || "";
      stop.active = legacyStop.status !== "Inactive";
      stop.legacyStopId = stop.legacyStopId || legacyStop._id;
      await stop.save();
    }
  }

  // Push the other way too: Fee Pro routes/stops created here must exist in
  // Transport & GPS Fleet (the admission form reads its route list).
  const feeRoutes = await FeeProTransportRoute.find({ schoolId });
  for (const feeRoute of feeRoutes) {
    const legacyExists = feeRoute.legacyRouteId
      ? await TransportRoute.exists({ _id: feeRoute.legacyRouteId, schoolId })
      : null;
    const legacyRoute = legacyExists
      ? await TransportRoute.findById(feeRoute.legacyRouteId)
      : await pushRouteToTransport(feeRoute);
    if (!legacyRoute) continue;
    const feeStops = await FeeProTransportStop.find({
      schoolId,
      routeId: feeRoute._id,
    });
    for (const feeStop of feeStops) {
      const already = feeStop.legacyStopId
        ? await TransportStop.exists({ _id: feeStop.legacyStopId, schoolId })
        : null;
      if (!already) await pushStopToTransport(feeStop, feeRoute);
    }
  }
};

export async function listTransportRoutes(req, query = {}) {
  const schoolId = schoolIdFromReq(req);
  // Two-way requirement: entries/changes made in Transport & GPS Fleet appear
  // here too. Rates stay Fee Pro-owned.
  try {
    await syncTransportFromOperational(schoolId);
  } catch (error) {
    console.error("[fee-pro-transport] sync from transport failed:", error?.message);
  }
  const routeFilter = { schoolId };
  if (query.active !== undefined) routeFilter.active = toBool(query.active);
  const routes = await FeeProTransportRoute.find(routeFilter)
    .sort({ name: 1 })
    .lean();
  const stops = await FeeProTransportStop.find({
    schoolId,
    routeId: { $in: routes.map((route) => route._id) },
  })
    .sort({ name: 1 })
    .lean();
  const buses = await FeeProTransportBus.find({
    schoolId,
    routeId: { $in: routes.map((route) => route._id) },
  })
    .sort({ busNumber: 1 })
    .lean();
  return routes.map((route) => ({
    ...route,
    stops: stops.filter((stop) => String(stop.routeId) === String(route._id)),
    buses: buses.filter((bus) => String(bus.routeId) === String(route._id)),
  }));
}

export async function createTransportRoute(req, body = {}) {
  const schoolId = schoolIdFromReq(req);
  const code = requiredString(body.code, "Route code", 30).toUpperCase();
  if (await FeeProTransportRoute.findOne({ schoolId, code })) {
    throw conflict("A route with this code already exists");
  }
  const doc = await FeeProTransportRoute.create({
    schoolId,
    name: requiredString(body.name, "Route name", 120),
    code,
    description: optionalString(body.description, 300),
    active: body.active !== false,
    createdBy: actorFromReq(req),
  });
  await audit(req, "transport_route_created", "FeeProTransportRoute", doc._id, doc.name);
  await pushRouteToTransport(doc);
  return doc;
}

export async function updateTransportRoute(req, id, body = {}) {
  const schoolId = schoolIdFromReq(req);
  const doc = await FeeProTransportRoute.findOne({
    _id: objectId(id, "routeId"),
    schoolId,
  });
  if (!doc) throw notFound("Transport route not found");
  if (body.name !== undefined) doc.name = requiredString(body.name, "Route name", 120);
  if (body.code !== undefined) {
    const code = requiredString(body.code, "Route code", 30).toUpperCase();
    const clash = await FeeProTransportRoute.findOne({
      schoolId,
      code,
      _id: { $ne: doc._id },
    }).lean();
    if (clash) throw conflict("A route with this code already exists");
    doc.code = code;
  }
  if (body.description !== undefined) doc.description = optionalString(body.description, 300);
  if (body.active !== undefined) doc.active = Boolean(body.active);
  doc.updatedBy = actorFromReq(req);
  await doc.save();
  await audit(req, "transport_route_updated", "FeeProTransportRoute", doc._id, doc.name);
  await pushRouteToTransport(doc);
  return doc;
}

/**
 * Pull the school's predefined operational routes, stops and buses into the
 * Transport Master. Only missing rows are created and stop fees stay as
 * configured here (new stops start at zero for the admin to set).
 */
export async function importTransportFromModule(req) {
  const schoolId = schoolIdFromReq(req);
  const actor = actorFromReq(req);
  const legacyRoutes = await TransportRoute.find({ schoolId })
    .select(
      "name routeName routeCode routeId status routeStatus stopSequences bus primaryVehicle",
    )
    .lean();
  let routesCreated = 0;
  let routesReactivated = 0;
  let stopsCreated = 0;
  let busesCreated = 0;

  for (const legacy of legacyRoutes) {
    const baseCode = String(
      legacy.routeCode || legacy.routeId || `R${String(legacy._id).slice(-5)}`,
    )
      .toUpperCase()
      .slice(0, 30);
    let route = await FeeProTransportRoute.findOne({
      schoolId,
      legacyRouteId: legacy._id,
    });
    if (!route) {
      let code = baseCode || "ROUTE";
      if (await FeeProTransportRoute.findOne({ schoolId, code }).lean()) {
        code = `${code}-${String(legacy._id).slice(-4)}`.slice(0, 30);
      }
      route = await FeeProTransportRoute.create({
        schoolId,
        name: legacy.routeName || legacy.name || code,
        code,
        description: "Imported from Transport module",
        active: legacy.status !== "Suspended",
        legacyRouteId: legacy._id,
        createdBy: actor,
      });
      routesCreated += 1;
    } else if (!route.active && legacy.status !== "Suspended") {
      route.active = true;
      await route.save();
      routesReactivated += 1;
    }

    const sequences = Array.isArray(legacy.stopSequences)
      ? legacy.stopSequences
      : [];
    const stopDocs = sequences.length
      ? await TransportStop.find({
          schoolId,
          _id: { $in: sequences.map((item) => item.stop).filter(Boolean) },
        })
          .select("stopName pickupTime dropTime")
          .lean()
      : [];
    for (const sequence of sequences) {
      const stopDoc = stopDocs.find(
        (item) => String(item._id) === String(sequence.stop),
      );
      if (!stopDoc) continue;
      const exists = await FeeProTransportStop.findOne({
        schoolId,
        routeId: route._id,
        name: stopDoc.stopName,
      }).lean();
      if (exists) continue;
      await FeeProTransportStop.create({
        schoolId,
        routeId: route._id,
        name: stopDoc.stopName,
        monthlyFeePaise: 0,
        pickupTime: sequence.pickupTime || stopDoc.pickupTime || "",
        dropTime: sequence.dropTime || stopDoc.dropTime || "",
        active: true,
        legacyStopId: stopDoc._id,
        createdBy: actor,
      });
      stopsCreated += 1;
    }

    const busIds = [legacy.bus, legacy.primaryVehicle].filter(Boolean);
    const busDocs = busIds.length
      ? await Bus.find({ schoolId, _id: { $in: busIds } })
          .select("registrationNumber capacity")
          .lean()
      : [];
    for (const busDoc of busDocs) {
      const busNumber = String(busDoc.registrationNumber || "")
        .trim()
        .toUpperCase();
      if (!busNumber) continue;
      if (await FeeProTransportBus.findOne({ schoolId, busNumber }).lean()) {
        continue;
      }
      await FeeProTransportBus.create({
        schoolId,
        routeId: route._id,
        busNumber,
        capacity: Number(busDoc.capacity) || 0,
        active: true,
        legacyBusId: busDoc._id,
        createdBy: actor,
      });
      busesCreated += 1;
    }
  }

  await audit(
    req,
    "transport_imported",
    "FeeProTransportRoute",
    null,
    `${routesCreated} route(s), ${stopsCreated} stop(s), ${busesCreated} bus(es) imported`,
  );
  return {
    legacyRoutes: legacyRoutes.length,
    routesCreated,
    routesReactivated,
    stopsCreated,
    busesCreated,
  };
}

export async function createTransportBus(req, body = {}) {
  const schoolId = schoolIdFromReq(req);
  const routeId = objectId(body.routeId, "routeId");
  const route = await FeeProTransportRoute.findOne({ _id: routeId, schoolId });
  if (!route) throw notFound("Transport route not found");
  const busNumber = requiredString(body.busNumber, "Bus number", 40).toUpperCase();
  if (await FeeProTransportBus.findOne({ schoolId, busNumber })) {
    throw conflict("A bus with this number already exists");
  }
  const doc = await FeeProTransportBus.create({
    schoolId,
    routeId,
    busNumber,
    capacity: Math.max(0, Number(body.capacity) || 0),
    driverName: optionalString(body.driverName, 120),
    driverMobile: optionalString(body.driverMobile, 20),
    active: body.active !== false,
    createdBy: actorFromReq(req),
  });
  await audit(req, "transport_bus_created", "FeeProTransportBus", doc._id, `${route.name} · ${busNumber}`);
  return doc;
}

export async function updateTransportBus(req, id, body = {}) {
  const schoolId = schoolIdFromReq(req);
  const doc = await FeeProTransportBus.findOne({
    _id: objectId(id, "busId"),
    schoolId,
  });
  if (!doc) throw notFound("Transport bus not found");
  if (body.busNumber !== undefined) {
    const busNumber = requiredString(body.busNumber, "Bus number", 40).toUpperCase();
    const clash = await FeeProTransportBus.findOne({
      schoolId,
      busNumber,
      _id: { $ne: doc._id },
    }).lean();
    if (clash) throw conflict("A bus with this number already exists");
    doc.busNumber = busNumber;
  }
  if (body.routeId !== undefined) {
    const routeId = objectId(body.routeId, "routeId");
    if (!(await FeeProTransportRoute.findOne({ _id: routeId, schoolId }).lean())) {
      throw notFound("Transport route not found");
    }
    doc.routeId = routeId;
  }
  if (body.capacity !== undefined) doc.capacity = Math.max(0, Number(body.capacity) || 0);
  if (body.driverName !== undefined) doc.driverName = optionalString(body.driverName, 120);
  if (body.driverMobile !== undefined) doc.driverMobile = optionalString(body.driverMobile, 20);
  if (body.active !== undefined) doc.active = Boolean(body.active);
  doc.updatedBy = actorFromReq(req);
  await doc.save();
  await audit(req, "transport_bus_updated", "FeeProTransportBus", doc._id, doc.busNumber);
  return doc;
}

export async function createTransportStop(req, body = {}) {
  const schoolId = schoolIdFromReq(req);
  const routeId = objectId(body.routeId, "routeId");
  const route = await FeeProTransportRoute.findOne({ _id: routeId, schoolId });
  if (!route) throw notFound("Transport route not found");
  const name = requiredString(body.name, "Stop name", 120);
  if (await FeeProTransportStop.findOne({ schoolId, routeId, name })) {
    throw conflict("This stop already exists on the route");
  }
  const monthlyFeePaise = money(body.monthlyFeePaise, "monthly fee");
  const doc = await FeeProTransportStop.create({
    schoolId,
    routeId,
    name,
    monthlyFeePaise,
    pickupTime: optionalString(body.pickupTime, 20),
    dropTime: optionalString(body.dropTime, 20),
    active: body.active !== false,
    createdBy: actorFromReq(req),
  });
  await FeeProTransportRate.create({
    schoolId,
    stopId: doc._id,
    routeId,
    monthlyFeePaise,
    effectiveFrom: new Date(),
    changedBy: actorFromReq(req),
    reason: "Initial rate",
  });
  await audit(req, "transport_stop_created", "FeeProTransportStop", doc._id, `${route.name} · ${name}`);
  await pushStopToTransport(doc, route);
  return doc;
}

export async function updateTransportStop(req, id, body = {}) {
  const schoolId = schoolIdFromReq(req);
  const doc = await FeeProTransportStop.findOne({
    _id: objectId(id, "stopId"),
    schoolId,
  });
  if (!doc) throw notFound("Transport stop not found");
  if (body.name !== undefined) doc.name = requiredString(body.name, "Stop name", 120);
  if (body.pickupTime !== undefined) doc.pickupTime = optionalString(body.pickupTime, 20);
  if (body.dropTime !== undefined) doc.dropTime = optionalString(body.dropTime, 20);
  if (body.active !== undefined) doc.active = Boolean(body.active);

  if (body.monthlyFeePaise !== undefined) {
    const monthlyFeePaise = money(body.monthlyFeePaise, "monthly fee");
    if (monthlyFeePaise !== Number(doc.monthlyFeePaise)) {
      // Append history; existing assignments keep their frozen snapshot.
      await FeeProTransportRate.create({
        schoolId,
        stopId: doc._id,
        routeId: doc.routeId,
        monthlyFeePaise,
        effectiveFrom: new Date(),
        changedBy: actorFromReq(req),
        reason: optionalString(body.rateReason, 200),
      });
      doc.monthlyFeePaise = monthlyFeePaise;
    }
  }
  doc.updatedBy = actorFromReq(req);
  await doc.save();
  await audit(req, "transport_stop_updated", "FeeProTransportStop", doc._id, doc.name);
  const route = await FeeProTransportRoute.findById(doc.routeId).lean();
  await pushStopToTransport(doc, route);
  return doc;
}

export async function listTransportRateHistory(req, stopId) {
  const schoolId = schoolIdFromReq(req);
  return FeeProTransportRate.find({
    schoolId,
    stopId: objectId(stopId, "stopId"),
  })
    .sort({ effectiveFrom: -1 })
    .lean();
}

/* ── Fee integration ───────────────────────────────────────────────── */
async function ensureTransportHead(schoolId) {
  let head = await FeeProHead.findOne({
    schoolId,
    name: { $regex: "^transport fee$", $options: "i" },
  });
  if (!head) {
    head = await FeeProHead.create({
      schoolId,
      name: "Transport Fee",
      category: "Transport",
      serviceType: "transport",
      collectionType: "Recurring",
      compulsory: false,
      active: true,
    });
  } else if (!head.active) {
    head.active = true;
    await head.save();
  }
  return head;
}

/**
 * Transport billing follows the calendar month (1st to last day).
 * Mid-month start: prorate the remaining days with a minimum of 15 days.
 * Following months: full monthly charge due on the 1st.
 */
const buildTransportCharges = (from, end, monthlyFeePaise) => {
  const start = new Date(from);
  const charges = [];
  const daysInMonth = new Date(start.getFullYear(), start.getMonth() + 1, 0).getDate();
  let index = 1;

  if (start.getDate() !== 1) {
    const remainingDays = daysInMonth - start.getDate() + 1;
    const chargeDays = Math.min(daysInMonth, Math.max(15, remainingDays));
    charges.push({
      dueDate: start,
      amountPaise: Math.max(
        1,
        Math.round((monthlyFeePaise * chargeDays) / daysInMonth),
      ),
      label: `Transport Fee #${index} (${chargeDays} days)`,
      periodIndex: index,
    });
    index += 1;
  }

  const cursor =
    start.getDate() === 1
      ? new Date(start.getFullYear(), start.getMonth(), 1)
      : new Date(start.getFullYear(), start.getMonth() + 1, 1);
  while (cursor <= end) {
    charges.push({
      dueDate: new Date(cursor),
      amountPaise: monthlyFeePaise,
      label: `Transport Fee #${index}`,
      periodIndex: index,
    });
    cursor.setMonth(cursor.getMonth() + 1);
    index += 1;
  }
  return charges;
};

async function createTransportFeeRecords(req, { student, assignmentRow, session }) {
  const schoolId = schoolIdFromReq(req);
  const year = assignmentRow.academicYear;
  const head = await ensureTransportHead(schoolId);
  const from = assignmentRow.effectiveFrom;
  const end = sessionEnd(year);
  const monthly = Number(assignmentRow.monthlyFeePaise);
  const charges = buildTransportCharges(from, end, monthly);
  if (!charges.length || monthly <= 0) throw badRequest("Transport effective date is outside the session");

  const total = charges.reduce((sum, charge) => sum + charge.amountPaise, 0);
  const feeAssignment = new FeeProAssignment({
    schoolId,
    academicYear: year,
    studentId: student._id,
    classId: student.classId,
    sectionId: student.sectionId || null,
    structureId: null,
    kind: "transport",
    structureVersion: 0,
    lines: [
      {
        headId: head._id,
        headName: head.name,
        serviceType: "transport",
        collectionType: "Recurring",
        amountPaise: total,
        frequency: "monthly",
        dueDay: 1,
        graceDays: 0,
        lateFeeType: "none",
        lateFeeValue: 0,
        lateFeeMaxPaise: 0,
      },
    ],
    totalPaise: total,
    concessionPaise: 0,
    payablePaise: total,
    status: "active",
    assignedBy: actorFromReq(req),
  });
  await feeAssignment.save({ session });

  await FeeProInstallment.insertMany(
    charges.map((charge) => ({
      schoolId,
      academicYear: year,
      assignmentId: feeAssignment._id,
      studentId: student._id,
      classId: student.classId,
      headId: head._id,
      headName: head.name,
      label: charge.label,
      periodIndex: charge.periodIndex,
      dueDate: charge.dueDate,
      graceDays: 0,
      lateFeeType: "none",
      lateFeeValue: 0,
      lateFeeMaxPaise: 0,
      amountPaise: charge.amountPaise,
      status: "pending",
    })),
    { session },
  );

  await FeeProLedger.create(
    [
      {
        schoolId,
        academicYear: year,
        studentId: student._id,
        entryDate: new Date(),
        kind: "charge",
        refType: "transport",
        refId: feeAssignment._id,
        debitPaise: total,
        note: `Transport fee (${assignmentRow.routeName} · ${assignmentRow.stopName})`,
      },
    ],
    { session },
  );

  return { feeAssignment, total };
}

const cancelFutureInstallments = async (
  feeAssignmentId,
  fromDate,
  session,
  { inclusive = true } = {},
) => {
  const rows = await FeeProInstallment.find(
    {
      assignmentId: feeAssignmentId,
      dueDate: inclusive ? { $gte: fromDate } : { $gt: fromDate },
      status: { $ne: "cancelled" },
      paidPaise: { $in: [0, null] },
      lateFeePaidPaise: { $in: [0, null] },
    },
    "_id amountPaise",
  ).session(session);
  if (!rows.length) return 0;
  await FeeProInstallment.updateMany(
    { _id: { $in: rows.map((row) => row._id) } },
    { $set: { status: "cancelled" } },
    { session },
  );
  return rows.reduce((sum, row) => sum + Number(row.amountPaise || 0), 0);
};

/* ── Student transport assignment ─────────────────────────────────── */
export async function assignStudentTransport(req, body = {}) {
  const schoolId = schoolIdFromReq(req);
  const year = academicYearFromReq(req);
  const studentId = objectId(body.studentId, "studentId");
  const student = await Student.findOne({ _id: studentId, schoolId })
    .select("_id classId sectionId")
    .lean();
  if (!student) throw notFound("Student not found");

  const routeId = objectId(body.routeId, "routeId");
  const stopId = objectId(body.stopId, "stopId");
  const route = await FeeProTransportRoute.findOne({ _id: routeId, schoolId, active: true }).lean();
  if (!route) throw badRequest("Select an active transport route");
  const stop = await FeeProTransportStop.findOne({
    _id: stopId,
    schoolId,
    routeId,
    active: true,
  }).lean();
  if (!stop) throw badRequest("Select an active stop under this route");
  if (Number(stop.monthlyFeePaise) <= 0) throw badRequest("This stop has no monthly fee configured");

  const existing = await FeeProStudentTransport.findOne({
    schoolId,
    academicYear: year,
    studentId,
    status: "active",
  }).lean();
  if (existing) {
    throw conflict("Transport is already active for this student. Use Change Transport instead.");
  }

  const effectiveFrom = asDate(body.effectiveFrom, "effective date");
  if (effectiveFrom < sessionStart(year) || effectiveFrom > sessionEnd(year)) {
    throw badRequest("Effective date must be inside the academic session");
  }
  const transportType = ["both", "pickup", "drop"].includes(body.transportType)
    ? body.transportType
    : "both";

  const result = await withTransaction(async (session) => {
    const row = new FeeProStudentTransport({
      schoolId,
      academicYear: year,
      studentId,
      routeId,
      stopId,
      routeName: route.name,
      stopName: stop.name,
      monthlyFeePaise: Number(stop.monthlyFeePaise),
      transportType,
      effectiveFrom,
      status: "active",
      createdBy: actorFromReq(req),
    });
    await row.save({ session });
    const { feeAssignment, total } = await createTransportFeeRecords(req, {
      student,
      assignmentRow: row,
      session,
    });
    row.feeAssignmentId = feeAssignment._id;
    row.generatedPaise = total;
    await row.save({ session });
    return { row, total };
  });

  await audit(req, "student_transport_assigned", "FeeProStudentTransport", result.row._id, `${route.name} · ${stop.name}`);
  return { transport: result.row, generatedPaise: result.total };
}

/** Assign transport from the admission form's operational route id. */
export async function assignStudentTransportByLegacyRoute(req, body = {}) {
  const schoolId = schoolIdFromReq(req);
  const legacyRouteId = objectId(body.legacyRouteId, "legacyRouteId");
  const route = await FeeProTransportRoute.findOne({
    schoolId,
    legacyRouteId,
  })
    .select("_id")
    .lean();
  if (!route) {
    throw badRequest("This transport route is not linked to Transport Master");
  }
  return assignStudentTransport(req, { ...body, routeId: String(route._id) });
}

export async function changeStudentTransport(req, body = {}) {
  const schoolId = schoolIdFromReq(req);
  const year = academicYearFromReq(req);
  const studentId = objectId(body.studentId, "studentId");
  const active = await FeeProStudentTransport.findOne({
    schoolId,
    academicYear: year,
    studentId,
    status: "active",
  });
  if (!active) throw notFound("No active transport assignment for this student");
  const effectiveFrom = asDate(body.effectiveFrom, "effective date");
  if (effectiveFrom < new Date(active.effectiveFrom)) {
    throw badRequest("Change date cannot be before the current transport start date");
  }
  if (effectiveFrom < sessionStart(year) || effectiveFrom > sessionEnd(year)) {
    throw badRequest("Effective date must be inside the academic session");
  }

  // Validate the new target before ending the current assignment.
  const routeId = objectId(body.routeId, "routeId");
  const stopId = objectId(body.stopId, "stopId");
  const route = await FeeProTransportRoute.findOne({ _id: routeId, schoolId, active: true }).lean();
  if (!route) throw badRequest("Select an active transport route");
  const stop = await FeeProTransportStop.findOne({ _id: stopId, schoolId, routeId, active: true }).lean();
  if (!stop) throw badRequest("Select an active stop under this route");
  if (Number(stop.monthlyFeePaise) <= 0) throw badRequest("This stop has no monthly fee configured");
  const student = await Student.findOne({ _id: studentId, schoolId })
    .select("_id classId sectionId")
    .lean();
  if (!student) throw notFound("Student not found");
  const transportType = ["both", "pickup", "drop"].includes(body.transportType)
    ? body.transportType
    : "both";

  const result = await withTransaction(async (session) => {
    const cancelledPaise = await cancelFutureInstallments(
      active.feeAssignmentId,
      effectiveFrom,
      session,
    );
    active.status = "ended";
    active.effectiveTo = new Date(effectiveFrom.getTime() - DAY_MS);
    active.endReason = optionalString(body.reason, 200) || "Transport changed";
    active.endedBy = actorFromReq(req);
    await active.save({ session });
    if (active.feeAssignmentId) {
      await FeeProAssignment.updateOne(
        { _id: active.feeAssignmentId, schoolId },
        { $set: { status: "cancelled" } },
        { session },
      );
    }
    if (cancelledPaise > 0) {
      await FeeProLedger.create(
        [
          {
            schoolId,
            academicYear: year,
            studentId,
            entryDate: new Date(),
            kind: "adjustment",
            refType: "transport",
            refId: active.feeAssignmentId,
            creditPaise: cancelledPaise,
            note: "Future transport installments cancelled after transport change",
          },
        ],
        { session },
      );
    }

    const row = new FeeProStudentTransport({
      schoolId,
      academicYear: year,
      studentId,
      routeId,
      stopId,
      routeName: route.name,
      stopName: stop.name,
      monthlyFeePaise: Number(stop.monthlyFeePaise),
      transportType,
      effectiveFrom,
      status: "active",
      createdBy: actorFromReq(req),
    });
    await row.save({ session });
    const { feeAssignment, total } = await createTransportFeeRecords(req, {
      student,
      assignmentRow: row,
      session,
    });
    row.feeAssignmentId = feeAssignment._id;
    row.generatedPaise = total;
    await row.save({ session });
    return { row, total, cancelledPaise };
  });

  await audit(req, "student_transport_changed", "FeeProStudentTransport", result.row._id, `Changed to ${route.name} · ${stop.name}`);
  return {
    transport: result.row,
    generatedPaise: result.total,
    cancelledPaise: result.cancelledPaise,
  };
}

export async function discontinueStudentTransport(req, body = {}) {
  const schoolId = schoolIdFromReq(req);
  const year = academicYearFromReq(req);
  const studentId = objectId(body.studentId, "studentId");
  const active = await FeeProStudentTransport.findOne({
    schoolId,
    academicYear: year,
    studentId,
    status: "active",
  });
  if (!active) throw notFound("No active transport assignment for this student");
  const effectiveTo = asDate(body.effectiveTo, "effective end date", { endOfDay: true });
  if (effectiveTo < new Date(active.effectiveFrom)) {
    throw badRequest("End date cannot be before the transport start date");
  }

  const cancelledPaise = await withTransaction(async (session) => {
    // Anything due after the end date is cancelled; a due on the end date is kept.
    const amount = await cancelFutureInstallments(
      active.feeAssignmentId,
      effectiveTo,
      session,
      { inclusive: false },
    );
    active.status = "ended";
    active.effectiveTo = effectiveTo;
    active.endReason = optionalString(body.reason, 200) || "Transport discontinued";
    active.endedBy = actorFromReq(req);
    await active.save({ session });
    if (active.feeAssignmentId) {
      await FeeProAssignment.updateOne(
        { _id: active.feeAssignmentId, schoolId },
        { $set: { status: "cancelled" } },
        { session },
      );
    }
    if (amount > 0) {
      await FeeProLedger.create(
        [
          {
            schoolId,
            academicYear: year,
            studentId,
            entryDate: new Date(),
            kind: "adjustment",
            refType: "transport",
            refId: active.feeAssignmentId,
            creditPaise: amount,
            note: "Future transport installments cancelled on discontinuation",
          },
        ],
        { session },
      );
    }
    return amount;
  });

  await audit(req, "student_transport_discontinued", "FeeProStudentTransport", active._id, active.endReason);
  return { cancelledPaise, transport: active };
}

export async function getStudentTransport(req, studentId) {
  const schoolId = schoolIdFromReq(req);
  const id = objectId(studentId, "studentId");
  const rows = await FeeProStudentTransport.find({ schoolId, studentId: id })
    .sort({ effectiveFrom: -1 })
    .lean();
  return {
    active: rows.find((row) => row.status === "active") || null,
    history: rows,
  };
}

export async function listTransportAssignments(req, query = {}) {
  const schoolId = schoolIdFromReq(req);
  const filter = { schoolId };
  if (query.academicYear) filter.academicYear = String(query.academicYear);
  if (query.status) filter.status = query.status;
  if (query.studentId) filter.studentId = objectId(query.studentId, "studentId");
  return FeeProStudentTransport.find(filter)
    .sort({ createdAt: -1 })
    .limit(200)
    .lean();
}
