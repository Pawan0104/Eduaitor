import { useEffect, useMemo, useState } from "react";
import axios from "axios";
import { toast } from "react-toastify";
import { useNavigate } from "react-router-dom";
import { BusFront, ClipboardList, FileBarChart, Lock, Plus, Sunrise, Sunset, X } from "lucide-react";
import {
  ATTENDANCE_TODAY,
  AttendanceCard,
  AttendanceEmpty,
  AttendancePageHeader,
  AttendanceStat,
  AttendanceTabs,
  FilterDate,
  FilterSelect,
  StatusButtons,
  formatDateLabel,
} from "../components/AttendanceShared";

const API = import.meta.env.VITE_API_URL;

const routeName = (route) => route?.name || route?.routeName || "Unnamed route";
const busName = (bus) => bus?.busId || bus?.busNumber || bus?.registrationNumber || "Unassigned bus";

/** Server trip -> the shape this screen renders. */
const mapTrip = (trip) => ({
  ...trip,
  id: String(trip?._id || trip?.id || ""),
  riders: (trip?.riders || []).map((rider) => ({
    id: String(rider.studentId),
    name: rider.name,
    className: rider.className,
    admissionNumber: rider.admissionNumber,
  })),
  statuses: Object.fromEntries(
    (trip?.riders || []).map((rider) => [
      String(rider.studentId),
      rider.status || "Pending",
    ]),
  ),
});

export default function TransportAttendance() {
  const navigate = useNavigate();
  const [tab, setTab] = useState("morning_pickup");
  const [date, setDate] = useState(ATTENDANCE_TODAY);
  const [routes, setRoutes] = useState([]);
  const [buses, setBuses] = useState([]);
  const [trips, setTrips] = useState([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    type: "Morning Pickup",
    routeId: "",
    busId: "",
  });

  useEffect(() => {
    let active = true;
    const load = async () => {
      const [routeRes, busRes] = await Promise.allSettled([
        axios.get(`${API}/transport/routes`, { withCredentials: true }),
        axios.get(`${API}/transport/buses`, { withCredentials: true }),
      ]);
      if (!active) return;
      const routeList = routeRes.value?.data?.data || [];
      setRoutes(routeList);
      setBuses(busRes.value?.data?.data || []);
      setForm((current) => ({
        ...current,
        routeId: current.routeId || routeList[0]?._id || "",
        busId: current.busId || busRes.value?.data?.data?.[0]?._id || "",
      }));
    };
    load();
    return () => {
      active = false;
    };
  }, []);

  const loadTrips = async () => {
    try {
      const res = await axios.get(`${API}/transport/trips`, {
        params: { date },
        withCredentials: true,
      });
      setTrips((res.data?.data || []).map(mapTrip));
    } catch {
      setTrips([]);
    }
  };

  useEffect(() => {
    loadTrips();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date]);

  const dayTrips = useMemo(
    () => trips.filter((trip) => trip?.date === date),
    [trips, date],
  );

  const morningTrips = dayTrips.filter((trip) => trip.type === "Morning Pickup");
  const eveningTrips = dayTrips.filter((trip) => trip.type === "Evening Drop");
  const activeTrips = tab === "evening_drop" ? eveningTrips : morningTrips;

  const stats = useMemo(() => {
    const statuses = dayTrips.flatMap((trip) => Object.values(trip.statuses || {}));
    return {
      trips: dayTrips.length,
      morning: morningTrips.length,
      evening: eveningTrips.length,
      present: statuses.filter((status) => status === "Present").length,
      absent: statuses.filter((status) => status === "Absent").length,
      pending: statuses.filter((status) => status === "Pending" || !status).length,
    };
  }, [dayTrips, morningTrips.length, eveningTrips.length]);

  const openModal = (type = "Morning Pickup") => {
    setForm({ type, routeId: routes[0]?._id || "", busId: buses[0]?._id || "" });
    setModalOpen(true);
  };

  const createTrip = async () => {
    if (!form.routeId) {
      toast.error("Select a route before starting the trip");
      return;
    }
    try {
      const res = await axios.post(
        `${API}/transport/trips`,
        {
          date,
          type: form.type,
          routeId: form.routeId,
          busId: form.busId || undefined,
        },
        { withCredentials: true },
      );
      const trip = mapTrip(res.data?.data);
      setTrips((prev) => [trip, ...prev]);
      fireTripEvent(
        form.busId,
        form.type === "Morning Pickup" ? "pickup" : "depart_school",
      );
      setModalOpen(false);
      setTab(form.type === "Morning Pickup" ? "morning_pickup" : "evening_drop");
      toast.success(`${form.type} trip started`);
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to start trip");
    }
  };

  /** Mirror start/end into the server-side Bus trip events (parent alerts). */
  const fireTripEvent = (busId, event) => {
    if (!busId) return;
    axios
      .post(
        `${API}/transport/buses/${busId}/trip-event`,
        { event },
        { withCredentials: true },
      )
      .catch(() => {
        // Attendance still saves locally if the bus event fails.
      });
  };

  const setRiderStatus = async (trip, riderId, status) => {
    if (trip.locked) return;
    setTrips((prev) =>
      prev.map((t) =>
        t.id === trip.id
          ? { ...t, statuses: { ...t.statuses, [riderId]: status } }
          : t,
      ),
    );
    try {
      const res = await axios.patch(
        `${API}/transport/trips/${trip.id}/riders/${riderId}`,
        { status },
        { withCredentials: true },
      );
      setTrips((prev) =>
        prev.map((t) => (t.id === trip.id ? mapTrip(res.data?.data) : t)),
      );
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to save attendance");
      loadTrips();
    }
  };

  const tabs = [
    { id: "morning_pickup", label: "Morning Pickup Attendance", icon: Sunrise },
    { id: "evening_drop", label: "Evening Drop Attendance", icon: Sunset },
    { id: "register", label: "Transport Register", icon: ClipboardList },
    { id: "reports", label: "Transport Reports", icon: FileBarChart },
  ];

  const renderTrips = (tripsToRender, emptyType) => {
    if (!tripsToRender.length) {
      return (
        <AttendanceEmpty
          title={`No ${emptyType} trips started yet for ${date}.`}
          description="Start a trip to mark rider attendance. Morning pickup and evening drop are kept separate."
          action={
            <button
              type="button"
              onClick={() => openModal(emptyType)}
              className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-bold text-[#4834b8] hover:bg-indigo-100"
            >
              Start Now
            </button>
          }
        />
      );
    }

    return (
      <div className="space-y-4">
        {tripsToRender.map((trip) => {
          const present = Object.values(trip.statuses || {}).filter((s) => s === "Present").length;
          const absent = Object.values(trip.statuses || {}).filter((s) => s === "Absent").length;
          return (
            <div key={trip.id} className="overflow-hidden rounded-lg border border-slate-200">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50 px-3 py-2">
                <div>
                  <p className="text-sm font-bold text-slate-900">
                    {trip.routeName} · {trip.busName}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {formatDateLabel(trip.date)} · {trip.riders?.length || 0} rider(s) · P {present} / A {absent}
                    {trip.startedAt
                      ? ` · Started ${new Date(trip.startedAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}`
                      : ""}
                    {trip.endedAt
                      ? ` · Ended ${new Date(trip.endedAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}`
                      : ""}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={trip.locked}
                    onClick={() => {
                      toast.success("Transport attendance saved");
                    }}
                    className="rounded-lg bg-[#4834b8] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#3c2a9e] disabled:opacity-50"
                  >
                    Save Attendance
                  </button>
                  <button
                    type="button"
                    disabled={trip.locked}
                    onClick={async () => {
                      fireTripEvent(
                        trip.busId,
                        trip.type === "Morning Pickup"
                          ? "arrive_school"
                          : "arrive_home",
                      );
                      try {
                        const res = await axios.post(
                          `${API}/transport/trips/${trip.id}/end`,
                          {},
                          { withCredentials: true },
                        );
                        setTrips((prev) =>
                          prev.map((t) =>
                            t.id === trip.id ? mapTrip(res.data?.data) : t,
                          ),
                        );
                        toast.success("Trip ended");
                      } catch (err) {
                        toast.error(
                          err.response?.data?.message || "Failed to end trip",
                        );
                      }
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                  >
                    <Lock size={12} /> {trip.locked ? "Trip Ended" : "End Trip"}
                  </button>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[620px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-[10px] uppercase tracking-wide text-slate-500">
                      <th className="px-3 py-2 font-bold">Rider</th>
                      <th className="px-3 py-2 font-bold">Class</th>
                      <th className="px-3 py-2 font-bold">Admission</th>
                      <th className="px-3 py-2 font-bold">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(trip.riders || []).map((rider) => (
                      <tr key={rider.id} className="border-b border-slate-100 last:border-0">
                        <td className="px-3 py-2 font-semibold text-slate-900">{rider.name}</td>
                        <td className="px-3 py-2 text-slate-600">{rider.className}</td>
                        <td className="px-3 py-2 text-slate-500">{rider.admissionNumber}</td>
                        <td className="px-3 py-2">
                          <StatusButtons
                            value={trip.statuses?.[rider.id]}
                            options={["Present", "Absent"]}
                            disabled={trip.locked}
                            onChange={(status) => setRiderStatus(trip, rider.id, status)}
                          />
                        </td>
                      </tr>
                    ))}
                    {!trip.riders?.length && (
                      <tr>
                        <td colSpan={4} className="px-3 py-4 text-center text-xs text-slate-500">
                          No students are assigned to this route yet.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8">
      <AttendancePageHeader
        eyebrow="Dedicated Transport Attendance Module"
        title="Transport Attendance"
        description="Strictly separated Morning Pickup Attendance, Evening Drop Attendance, Transport Register, and isolated Transport Reports."
      >
        <FilterDate value={date} onChange={setDate} />
        <button
          type="button"
          onClick={() => openModal("Morning Pickup")}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#4834b8] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#3a289c]"
        >
          <Plus size={14} /> Start Morning Pickup Trip
        </button>
        <button
          type="button"
          onClick={() => navigate("/school/attendance/dashboard")}
          className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
        >
          Combined Dashboard
        </button>
      </AttendancePageHeader>

      <AttendanceTabs tabs={tabs} value={tab} onChange={setTab} />

      {(tab === "morning_pickup" || tab === "evening_drop") && (
        <AttendanceCard
          title={tab === "morning_pickup" ? "Morning Pickup Attendance" : "Evening Drop Attendance"}
          subtitle={
            tab === "morning_pickup"
              ? "Mark pickup boarding for the selected date."
              : "Mark drop completion and pending drops for the selected date."
          }
          actions={
            <button
              type="button"
              onClick={() => openModal(tab === "morning_pickup" ? "Morning Pickup" : "Evening Drop")}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#4834b8] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#3a289c]"
            >
              <BusFront size={13} /> Start {tab === "morning_pickup" ? "Morning Pickup" : "Evening Drop"} Trip
            </button>
          }
        >
          {renderTrips(activeTrips, tab === "morning_pickup" ? "Morning Pickup" : "Evening Drop")}
        </AttendanceCard>
      )}

      {tab === "register" && (
        <AttendanceCard title="Transport Register" subtitle="All saved trips, grouped by date and trip type.">
          {trips.length === 0 ? (
            <AttendanceEmpty title="No transport trips recorded" description="Start a pickup or drop trip to build the register." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-[10px] uppercase tracking-wide text-slate-500">
                    <th className="px-3 py-2 font-bold">Date</th>
                    <th className="px-3 py-2 font-bold">Trip</th>
                    <th className="px-3 py-2 font-bold">Route / Bus</th>
                    <th className="px-3 py-2 font-bold">Present</th>
                    <th className="px-3 py-2 font-bold">Absent</th>
                    <th className="px-3 py-2 font-bold">Pending</th>
                  </tr>
                </thead>
                <tbody>
                  {[...trips].reverse().map((trip) => {
                    const values = Object.values(trip.statuses || {});
                    return (
                      <tr key={trip.id} className="border-b border-slate-100 last:border-0">
                        <td className="px-3 py-2 text-slate-600">{formatDateLabel(trip.date)}</td>
                        <td className="px-3 py-2 font-semibold text-slate-900">{trip.type}</td>
                        <td className="px-3 py-2 text-slate-600">{trip.routeName} · {trip.busName}</td>
                        <td className="px-3 py-2 text-emerald-700">{values.filter((s) => s === "Present").length}</td>
                        <td className="px-3 py-2 text-red-700">{values.filter((s) => s === "Absent").length}</td>
                        <td className="px-3 py-2 text-amber-700">{values.filter((s) => !s || s === "Pending").length}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </AttendanceCard>
      )}

      {tab === "reports" && (
        <AttendanceCard title="Transport Reports" subtitle={`Snapshot for ${date}`}>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            <AttendanceStat label="Trips" value={stats.trips} tone="indigo" />
            <AttendanceStat label="Morning" value={stats.morning} tone="emerald" />
            <AttendanceStat label="Evening" value={stats.evening} tone="amber" />
            <AttendanceStat label="Present" value={stats.present} tone="emerald" />
            <AttendanceStat label="Pending Drop" value={stats.pending} tone="amber" />
          </div>
        </AttendanceCard>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl">
            <div className="mb-4 flex items-start justify-between">
              <div>
                <h2 className="text-base font-bold text-slate-900">Start Transport Trip</h2>
                <p className="mt-1 text-xs text-slate-500">Choose the route and bus for this trip.</p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X size={16} />
              </button>
            </div>
            <div className="space-y-3">
              <FilterSelect
                label="Trip Type"
                value={form.type}
                onChange={(value) => setForm({ ...form, type: value })}
                className="justify-between"
              >
                <option>Morning Pickup</option>
                <option>Evening Drop</option>
              </FilterSelect>
              <FilterSelect
                label="Route"
                value={form.routeId}
                onChange={(value) => setForm({ ...form, routeId: value })}
                className="justify-between"
              >
                <option value="">Select route</option>
                {routes.map((route) => (
                  <option key={route._id} value={route._id}>
                    {routeName(route)}
                  </option>
                ))}
              </FilterSelect>
              <FilterSelect
                label="Bus"
                value={form.busId}
                onChange={(value) => setForm({ ...form, busId: value })}
                className="justify-between"
              >
                <option value="">Select bus</option>
                {buses.map((bus) => (
                  <option key={bus._id} value={bus._id}>
                    {busName(bus)}
                  </option>
                ))}
              </FilterSelect>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={createTrip}
                className="rounded-lg bg-[#4834b8] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#3a289c]"
              >
                Start Trip
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
