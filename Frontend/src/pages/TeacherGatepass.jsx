import { useEffect, useState } from "react";
import axios from "axios";
import { useAuth } from "../context/AuthContext";
import { toast } from "react-toastify";
import PassBarcode from "../components/PassBarcode";
import StaffStudentPickup from "../components/StaffStudentPickup";
import {
  FaSearch, FaFilter, FaTimes, FaEye,
  FaCheckCircle, FaTimesCircle, FaClock,
  FaBan, FaArrowLeft, FaUser, FaPhone,
  FaInfoCircle, FaCalendarAlt, FaChalkboardTeacher,
  FaIdCard, FaBarcode, FaShieldAlt,
} from "react-icons/fa";

const API = import.meta.env.VITE_API_URL;

/* ── STATUS CONFIG ───────────────────────────────── */
const STATUS = {
  pending:   { label: "Pending",   color: "bg-yellow-100 text-yellow-600", icon: <FaClock size={11}/>       },
  approved:  { label: "Approved",  color: "bg-green-100 text-green-600",   icon: <FaCheckCircle size={11}/> },
  rejected:  { label: "Rejected",  color: "bg-red-100 text-red-500",       icon: <FaTimesCircle size={11}/> },
  cancelled: { label: "Cancelled", color: "bg-gray-100 text-gray-500",     icon: <FaBan size={11}/>         },
};

const GOVT_ID_LABELS = {
  Aadhaar: "Aadhaar",
  PAN: "PAN card",
  DL: "Driving license",
  VoterID: "Voter ID",
};

const govtIdLabel = (type) => GOVT_ID_LABELS[type] || type || "—";

const WorkflowTabs = ({ active, onChange }) => (
  <div className="flex gap-2 flex-wrap mb-5">
    {[
      { id: "requests", label: "Gate Pass Requests", icon: <FaBarcode size={11} /> },
      { id: "pickup", label: "Student Pickup", icon: <FaShieldAlt size={11} /> },
    ].map((tab) => (
      <button
        key={tab.id}
        onClick={() => onChange(tab.id)}
        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg
          text-xs font-semibold transition
          ${active === tab.id
            ? "bg-[rgb(var(--primary))] text-white"
            : "bg-[rgb(var(--bg))] text-[rgb(var(--text-muted))] border border-[rgb(var(--border))] hover:border-[rgb(var(--border-strong))]"
          }`}
      >
        {tab.icon} {tab.label}
      </button>
    ))}
  </div>
);

/* ══════════════════════════════════════════════════
   MAIN COMPONENT
══════════════════════════════════════════════════ */
const TeacherGatepass = () => {
  const { user } = useAuth();
  const isMobile = window.innerWidth <= 768;

  /* ── STATE ──────────────────────────────────────── */
  const [activeTab, setActiveTab]           = useState(() =>
    new URLSearchParams(window.location.search).get("tab") === "pickup"
      ? "pickup"
      : "requests"
  );
  const [gatepasses, setGatepasses]         = useState([]);
  const [loading, setLoading]               = useState(true);
  const [notClassTeacher, setNotClassTeacher] = useState(false);

  // filters
  const [search, setSearch]                 = useState("");
  const [filterStatus, setFilterStatus]     = useState("all");
  const [filterDate, setFilterDate]         = useState("");

  // view + action
  const [showView, setShowView]             = useState(false);
  const [viewItem, setViewItem]             = useState(null);
  const [showAction, setShowAction]         = useState(false);
  const [actionItem, setActionItem]         = useState(null);
  const [actionType, setActionType]         = useState(""); // "approved" | "rejected"
  const [actionNote, setActionNote]         = useState("");
  const [actioning, setActioning]           = useState(false);

  // gate verification (post-approval): code + government ID + OTP
  const [verifyCode, setVerifyCode]         = useState("");
  const [verifyIdNumber, setVerifyIdNumber] = useState("");
  const [verifyOtp, setVerifyOtp]           = useState("");
  const [verifying, setVerifying]           = useState(false);
  const [verifyError, setVerifyError]       = useState("");

  /* ── FETCH ──────────────────────────────────────── */
  const fetchGatepasses = async () => {
    try {
      setLoading(true);
      const params = {};
      if (filterStatus !== "all") params.status = filterStatus;
      if (filterDate)             params.date   = filterDate;
      if (search.trim())          params.search = search;

      const res = await axios.get(`${API}/gatepass/manage`, {
        params,
        withCredentials: true,
      });

      // backend returns notClassTeacher flag
      if (res.data.notClassTeacher) {
        setNotClassTeacher(true);
        setGatepasses([]);
      } else {
        setNotClassTeacher(false);
        setGatepasses(res.data.data);
      }
    } catch {
      toast.error("Failed to load gate passes");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchGatepasses();
  }, [filterStatus, filterDate]);

  // search with small debounce
  useEffect(() => {
    const t = setTimeout(() => fetchGatepasses(), 400);
    return () => clearTimeout(t);
  }, [search]);

  /* ── OPEN ACTION MODAL ──────────────────────────── */
  const openAction = (item, type) => {
    setActionItem(item);
    setActionType(type);
    setActionNote("");
    setVerifyCode(item?.passCode || "");
    setVerifyIdNumber("");
    setVerifyOtp("");
    setVerifyError("");
    setShowAction(true);
  };

  /* ── VERIFY AT GATE (code + govt ID + OTP) ──────── */
  const verifyPassCode = async (expectedId = null) => {
    const code = String(verifyCode || "").trim();
    const idProofNumber = String(verifyIdNumber || "").trim();
    const otp = String(verifyOtp || "").trim();
    if (!code) {
      setVerifyError("Scan the barcode or enter the pickup code");
      toast.error("Scan the barcode or enter the pickup code");
      return null;
    }
    if (!idProofNumber) {
      setVerifyError("Enter the government ID number from the request");
      toast.error("Enter the government ID number");
      return null;
    }
    if (!/^\d{4}$/.test(otp)) {
      setVerifyError("Enter the 4-digit OTP shared by parent");
      toast.error("Enter the 4-digit OTP");
      return null;
    }

    try {
      setVerifying(true);
      setVerifyError("");

      const res = await axios.post(
        `${API}/gatepass/verify`,
        { code, idProofNumber, otp },
        { withCredentials: true }
      );

      const pass = res.data?.data;
      if (!pass?._id) {
        throw new Error("Could not read the verification result");
      }

      if (expectedId && String(pass._id) !== String(expectedId)) {
        const message = "This code belongs to a different gate pass";
        setVerifyError(message);
        toast.error(message);
        return null;
      }

      setActionItem((prev) =>
        prev && prev._id === pass._id ? { ...prev, ...pass } : prev
      );
      setGatepasses((prev) =>
        prev.map((g) => (g._id === pass._id ? { ...g, ...pass } : g))
      );
      setViewItem((prev) =>
        prev && prev._id === pass._id ? { ...prev, ...pass } : prev
      );

      toast.success(res.data?.message || "Verified successfully");
      return pass;
    } catch (err) {
      const message =
        err.response?.data?.message ||
        err.message ||
        "Could not verify the gate pass";
      setVerifyError(message);
      toast.error(message);
      return null;
    } finally {
      setVerifying(false);
    }
  };

  /* ── SCANNER / TOP VERIFY (opens action modal context) ─ */
  const handleVerifyFromScanner = async (e) => {
    e?.preventDefault?.();
    // Top form is only a convenience to prefill code; full verification requires ID+OTP
    // so we ask user to open the request and verify there.
    const code = String(verifyCode || "").trim();
    if (!code) return toast.error("Scan the barcode or enter the pickup code");
    const match = gatepasses.find((g) => String(g.passCode || "").toUpperCase() === code.toUpperCase());
    if (match) {
      openAction(match, "approved");
      setVerifyCode(match.passCode || code);
      toast.info("Enter government ID number and OTP to confirm gate verification.");
    } else {
      toast.info("Code entered. Find the matching request below and verify with ID number + OTP.");
    }
  };

  /* ── SUBMIT ACTION ──────────────────────────────── */
  const handleAction = async () => {
    if (actionType === "rejected" && !actionNote.trim()) {
      return toast.error("Please provide a reason for rejection");
    }

    try {
      setActioning(true);
      const res = await axios.patch(
        `${API}/gatepass/${actionItem._id}/action`,
        { action: actionType, note: actionNote },
        { withCredentials: true }
      );

      const updated = res.data?.data;
      toast.success(
        res.data?.message ||
          `Gate pass ${actionType === "approved" ? "approved" : "rejected"} successfully`
      );
      setShowAction(false);
      setActionItem(null);
      setActionNote("");
      setVerifyCode("");
      setVerifyIdNumber("");
      setVerifyOtp("");
      setVerifyError("");

      // update local state immediately
      setGatepasses((prev) =>
        prev.map((g) =>
          g._id === actionItem._id
            ? {
                ...g,
                ...(updated || {}),
                status: actionType,
                actionByName: updated?.actionByName || user.name,
                actionByRole: updated?.actionByRole || user.role,
                actionNote: actionNote || null,
                actionAt: updated?.actionAt || new Date().toISOString(),
              }
            : g
        )
      );

      // also update view item if open
      if (showView && viewItem?._id === actionItem._id) {
        setViewItem((prev) => ({
          ...prev,
          ...(updated || {}),
          status: actionType,
          actionByName: updated?.actionByName || user.name,
          actionNote: actionNote || null,
          actionAt: updated?.actionAt || new Date().toISOString(),
        }));
      }
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to update");
    } finally {
      setActioning(false);
    }
  };

  /* ── STATUS BADGE ───────────────────────────────── */
  const StatusBadge = ({ status }) => {
    const s = STATUS[status] || STATUS.pending;
    return (
      <span className={`flex items-center gap-1 px-2.5 py-1
        rounded-full text-xs font-medium ${s.color}`}>
        {s.icon} {s.label}
      </span>
    );
  };

  /* ══════════════════════════════════════════════════
     RENDER
  ══════════════════════════════════════════════════ */
  if (activeTab === "pickup") {
    return (
      <div className="p-4 md:p-6 min-h-screen bg-[rgb(var(--bg))]">
        {isMobile && (
          <button
            onClick={() => window.history.back()}
            className="flex items-center gap-2 px-3 py-1.5 rounded-xl mb-4
              bg-[rgb(var(--surface))] border border-[rgb(var(--border))]
              text-sm font-bold text-[rgb(var(--text))]"
          >
            <FaArrowLeft size={13} /> Back
          </button>
        )}
        <WorkflowTabs active={activeTab} onChange={setActiveTab} />
        <StaffStudentPickup />
      </div>
    );
  }

  return (
    <div className="p-4 md:p-6 min-h-screen bg-[rgb(var(--bg))]">

      {/* BACK — mobile */}
      {isMobile && (
        <button
          onClick={() => window.history.back()}
          className="flex items-center gap-2 px-3 py-1.5 rounded-xl mb-4
            bg-[rgb(var(--surface))] border border-[rgb(var(--border))]
            text-sm font-bold text-[rgb(var(--text))]
            active:scale-95 transition-transform"
        >
          <FaArrowLeft size={13}/> Back
        </button>
      )}

      {/* ── HEADER ────────────────────────────────── */}
      <div className="mb-6">
        <h1 className="text-2xl md:text-3xl font-bold
          text-[rgb(var(--text))]">
          Gate Pass Requests
        </h1>
        <p className="text-sm text-[rgb(var(--text-muted))] mt-0.5">
          Manage gate pass requests from your class students
        </p>
      </div>

      <WorkflowTabs active={activeTab} onChange={setActiveTab} />

      {/* ── GATE VERIFICATION (APPROVED PASSES) ─── */}
      {!notClassTeacher && (
        <form
          onSubmit={handleVerifyFromScanner}
          className="bg-[rgb(var(--surface))] border border-[rgb(var(--border))]
            rounded-2xl p-4 mb-5"
        >
          <div className="flex flex-col sm:flex-row sm:items-end gap-3">
            <div className="flex-1">
              <label className="text-xs font-semibold
                text-[rgb(var(--text-muted))] mb-1.5 block">
                Find Pass by Barcode / Code (for gate verification)
              </label>
              <div className="relative">
                <FaBarcode className="absolute left-3 top-1/2
                  -translate-y-1/2 text-[rgb(var(--text-muted))]" size={13}/>
                <input
                  value={verifyCode}
                  onChange={(e) => setVerifyCode(e.target.value)}
                  placeholder="Scan barcode or enter GP-YYYYMMDD-XXXXXXXX"
                  className="w-full pl-9 pr-3 py-2 text-sm rounded-lg
                    border border-[rgb(var(--border))] font-mono
                    bg-[rgb(var(--bg))] text-[rgb(var(--text))]
                    focus:outline-none focus:ring-2
                    focus:ring-[rgb(var(--primary))] transition"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={verifying}
              className="px-4 py-2 rounded-lg bg-[rgb(var(--primary))]
                text-white text-sm font-medium hover:opacity-90
                transition disabled:opacity-50 whitespace-nowrap"
            >
              Open for Verification
            </button>
          </div>
          {verifyError && !showAction && (
            <p className="mt-2 text-xs text-red-500">{verifyError}</p>
          )}
          <p className="mt-2 text-[11px] text-[rgb(var(--text-muted))]">
            Scan/enter code to locate the approved request, then confirm entry/exit by verifying
            government ID number + OTP shared by parent.
          </p>
        </form>
      )}

      {/* ── NOT CLASS TEACHER MESSAGE ─────────────── */}
      {notClassTeacher ? (
        <div className="flex flex-col items-center justify-center
          py-20 text-center">
          <div className="w-16 h-16 rounded-2xl
            bg-[rgba(var(--primary),0.1)]
            flex items-center justify-center mb-4">
            <FaChalkboardTeacher size={28}
              className="text-[rgb(var(--primary))]"/>
          </div>
          <h2 className="text-lg font-semibold
            text-[rgb(var(--text))] mb-2">
            Not Assigned as Class Teacher
          </h2>
          <p className="text-sm text-[rgb(var(--text-muted))]
            max-w-sm">
            You are not assigned as class teacher of any class.
            Please contact your school administrator.
          </p>
        </div>
      ) : (
        <>
          {/* ── FILTERS ─────────────────────────────── */}
          <div className="bg-[rgb(var(--surface))]
            border border-[rgb(var(--border))]
            rounded-2xl p-4 mb-5
            flex flex-col sm:flex-row gap-3">

            {/* search */}
            <div className="relative flex-1">
              <FaSearch className="absolute left-3 top-1/2
                -translate-y-1/2 text-[rgb(var(--text-muted))]"
                size={13}/>
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search student, code, pickup or ID..."
                className="w-full pl-9 pr-3 py-2 text-sm rounded-lg
                  border border-[rgb(var(--border))]
                  bg-[rgb(var(--bg))] text-[rgb(var(--text))]
                  focus:outline-none focus:ring-2
                  focus:ring-[rgb(var(--primary))] transition"
              />
            </div>

            {/* status filter */}
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="text-sm px-3 py-2 rounded-lg
                border border-[rgb(var(--border))]
                bg-[rgb(var(--bg))] text-[rgb(var(--text))]
                focus:outline-none focus:ring-2
                focus:ring-[rgb(var(--primary))] transition"
            >
              <option value="all">All Status</option>
              <option value="pending">Pending</option>
              <option value="approved">Approved</option>
              <option value="rejected">Rejected</option>
              <option value="cancelled">Cancelled</option>
            </select>

            {/* date filter */}
            <div className="flex items-center gap-2">
              <input
                type="date"
                value={filterDate}
                onChange={(e) => setFilterDate(e.target.value)}
                className="text-sm px-3 py-2 rounded-lg
                  border border-[rgb(var(--border))]
                  bg-[rgb(var(--bg))] text-[rgb(var(--text))]
                  focus:outline-none focus:ring-2
                  focus:ring-[rgb(var(--primary))] transition"
              />
              {filterDate && (
                <button
                  onClick={() => setFilterDate("")}
                  className="text-xs text-red-400
                    hover:text-red-600 shrink-0">
                  Clear
                </button>
              )}
            </div>
          </div>

          {/* ── LIST ──────────────────────────────────── */}
          {loading ? (
            <p className="text-center py-12
              text-[rgb(var(--text-muted))]">
              Loading gate passes...
            </p>
          ) : gatepasses.length === 0 ? (
            <div className="text-center py-16">
              <FaInfoCircle size={32}
                className="text-[rgb(var(--text-muted))]
                  mx-auto mb-3"/>
              <p className="text-sm text-[rgb(var(--text-muted))]">
                No gate pass requests found.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {gatepasses.map((g) => (
                <div key={g._id}
                  className="bg-[rgb(var(--surface))]
                    border border-[rgb(var(--border))]
                    rounded-2xl p-4 hover:shadow-sm transition">

                  {/* top row */}
                  <div className="flex items-start
                    justify-between gap-3">
                    <div className="flex-1 min-w-0">

                      {/* student name + status */}
                      <div className="flex items-center
                        gap-2 flex-wrap mb-1">
                        <StatusBadge status={g.status}/>
                        <span className="text-xs
                          text-[rgb(var(--text-muted))]">
                          #{g._id.slice(-6).toUpperCase()}
                        </span>
                        {g.verified && (
                          <span className="px-2 py-0.5 rounded-full
                            bg-green-50 text-green-600 text-[10px]
                            font-semibold">
                            Verified
                          </span>
                        )}
                        {g.passCode && (
                          <span className="px-2 py-0.5 rounded-full
                            bg-[rgba(var(--primary),0.1)] text-[10px]
                            font-mono font-semibold
                            text-[rgb(var(--primary))]">
                            {g.passCode}
                          </span>
                        )}
                      </div>

                      {/* student info */}
                      <p className="text-sm font-semibold
                        text-[rgb(var(--text))]">
                        {g.studentId?.firstName} {g.studentId?.lastName}
                      </p>
                      <p className="text-xs
                        text-[rgb(var(--text-muted))]">
                        {g.studentId?.studentId}
                      </p>

                      {/* pickup + date */}
                      <div className="flex flex-wrap gap-3 mt-2
                        text-xs text-[rgb(var(--text-muted))]">
                        <span className="flex items-center gap-1">
                          <FaUser size={10}/>
                          {g.pickupPerson.name}
                          {" "}({g.pickupPerson.relation === "Other"
                            ? g.pickupPerson.customRelation
                            : g.pickupPerson.relation})
                        </span>
                        <span className="flex items-center gap-1">
                          <FaCalendarAlt size={10}/>
                          {new Date(g.exitDate)
                            .toLocaleDateString()} at {g.exitTime}
                        </span>
                      </div>
                    </div>

                    {/* action buttons */}
                    <div className="flex items-center
                      gap-2 shrink-0">
                      <button
                        onClick={() => {
                          setViewItem(g);
                          setShowView(true);
                        }}
                        className="p-1.5 rounded-lg
                          bg-[rgba(var(--primary),0.1)]
                          text-[rgb(var(--primary))]
                          hover:opacity-80 transition"
                        title="View">
                        <FaEye size={13}/>
                      </button>

                      {g.status === "pending" && (
                        <>
                          <button
                            onClick={() =>
                              openAction(g, "approved")}
                            className="p-1.5 rounded-lg
                              bg-green-50 text-green-600
                              hover:opacity-80 transition"
                            title="Approve">
                            <FaCheckCircle size={13}/>
                          </button>
                          <button
                            onClick={() =>
                              openAction(g, "rejected")}
                            className="p-1.5 rounded-lg
                              bg-red-50 text-red-500
                              hover:opacity-80 transition"
                            title="Reject">
                            <FaTimesCircle size={13}/>
                          </button>
                        </>
                      )}
                      {g.status === "approved" && !g.exitConfirmedAt && (
                        <button
                          onClick={() => openAction(g, "approved")}
                          className="px-2.5 py-1.5 rounded-lg
                            bg-[rgba(var(--primary),0.1)]
                            text-[rgb(var(--primary))] text-xs font-medium
                            hover:opacity-80 transition"
                          title="Verify at gate">
                          {g.entryConfirmedAt ? "Confirm Exit" : "Verify at Gate"}
                        </button>
                      )}
                    </div>
                  </div>

                  {/* reason */}
                  <div className="mt-3 pt-3
                    border-t border-[rgb(var(--border))]">
                    <p className="text-xs
                      text-[rgb(var(--text-muted))]">
                      <span className="font-medium">Reason:</span>
                      {" "}{g.reason}
                    </p>
                  </div>

                  {/* action note */}
                  {g.status === "rejected" && g.actionNote && (
                    <div className="mt-2 px-3 py-2 rounded-lg
                      bg-red-50 border border-red-100">
                      <p className="text-xs text-red-600">
                        <span className="font-medium">
                          Rejected:
                        </span> {g.actionNote}
                      </p>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {/* ══════════════════════════════════════════════
          VIEW MODAL
      ══════════════════════════════════════════════ */}
      {showView && viewItem && (
        <div className="fixed inset-0 bg-black/50
          flex items-center justify-center z-50 p-4 overflow-y-auto">
          <div className="bg-[rgb(var(--surface))]
            text-[rgb(var(--text))] rounded-2xl shadow-2xl
            w-full max-w-md max-h-[92vh] flex flex-col">

            {/* header */}
            <div className="flex items-center justify-between
              px-6 py-4 border-b border-[rgb(var(--border))]
              shrink-0">
              <h2 className="text-lg font-semibold">
                Gate Pass Details
              </h2>
              <button onClick={() => setShowView(false)}
                className="text-[rgb(var(--text-muted))]
                  hover:text-red-400 transition">
                <FaTimes size={18}/>
              </button>
            </div>

            {/* body */}
            <div className="overflow-y-auto flex-1
              px-6 py-5 space-y-4">

              {/* status + id */}
              <div className="flex items-center justify-between">
                <StatusBadge status={viewItem.status}/>
                <span className="text-xs
                  text-[rgb(var(--text-muted))]">
                  #{viewItem._id.slice(-6).toUpperCase()}
                </span>
              </div>

              {/* student */}
              <ViewSection title="Student">
                <ViewRow icon={<FaUser/>} label="Name"
                  value={`${viewItem.studentId?.firstName} ${viewItem.studentId?.lastName}`}/>
                <ViewRow icon={<FaInfoCircle/>} label="Student ID"
                  value={viewItem.studentId?.studentId}/>
              </ViewSection>

              {/* pickup */}
              <ViewSection title="Pickup Person">
                <ViewRow icon={<FaUser/>} label="Name"
                  value={viewItem.pickupPerson.name}/>
                <ViewRow icon={<FaInfoCircle/>} label="Relation"
                  value={viewItem.pickupPerson.relation === "Other"
                    ? viewItem.pickupPerson.customRelation
                    : viewItem.pickupPerson.relation}/>
                <ViewRow icon={<FaPhone/>} label="Mobile"
                  value={viewItem.pickupPerson.mobile}/>
                <ViewRow icon={<FaIdCard/>} label="Govt ID"
                  value={`${govtIdLabel(viewItem.pickupPerson.idProofType)} — ${viewItem.pickupPerson.idProofNumber || "—"}`}/>
              </ViewSection>

              {/* barcode / code */}
              {viewItem.passCode && (
                <ViewSection title="Pickup Barcode & Code" color="green">
                  <PassBarcode
                    code={viewItem.passCode}
                    studentName={`${viewItem.studentId?.firstName || ""} ${viewItem.studentId?.lastName || ""}`.trim()}
                    pickupName={viewItem.pickupPerson.name}
                    compact
                    showActions={false}
                  />
                  <p className="mt-2 text-[11px] text-green-700">
                    {viewItem.exitConfirmedAt
                      ? `Exit confirmed by ${viewItem.verifiedByName || "school"} on ${new Date(viewItem.exitConfirmedAt).toLocaleString()}`
                      : viewItem.entryConfirmedAt
                        ? `Entry confirmed by ${viewItem.verifiedByName || "school"} on ${new Date(viewItem.entryConfirmedAt).toLocaleString()}. Exit pending.`
                        : viewItem.status === "approved"
                          ? "Approved. Verify government ID + OTP at gate to confirm entry/exit."
                          : "Pending approval."}
                  </p>
                </ViewSection>
              )}

              {/* exit details */}
              <ViewSection title="Exit Details">
                <ViewRow icon={<FaCalendarAlt/>} label="Date"
                  value={new Date(viewItem.exitDate)
                    .toLocaleDateString()}/>
                <ViewRow icon={<FaClock/>} label="Time"
                  value={viewItem.exitTime}/>
                {viewItem.expectedReturn && (
                  <ViewRow icon={<FaClock/>}
                    label="Expected Return"
                    value={viewItem.expectedReturn}/>
                )}
              </ViewSection>

              {/* reason */}
              <ViewSection title="Reason">
                <p className="text-sm text-[rgb(var(--text))]">
                  {viewItem.reason}
                </p>
              </ViewSection>

              {/* photo */}
              {viewItem.photo?.url && (
                <ViewSection title="Photo">
                  <img src={viewItem.photo.url}
                    alt="gatepass"
                    className="w-full rounded-xl
                      object-cover max-h-48"/>
                </ViewSection>
              )}

              {/* action info */}
              {(viewItem.status === "approved" ||
                viewItem.status === "rejected") && (
                <ViewSection
                  title={viewItem.status === "approved"
                    ? "Approval Info" : "Rejection Info"}
                  color={viewItem.status === "approved"
                    ? "green" : "red"}
                >
                  <ViewRow icon={<FaUser/>} label="By"
                    value={viewItem.actionByName}/>
                  {viewItem.actionAt && (
                    <ViewRow icon={<FaCalendarAlt/>}
                      label="On"
                      value={new Date(viewItem.actionAt)
                        .toLocaleDateString()}/>
                  )}
                  {viewItem.actionNote && (
                    <ViewRow icon={<FaInfoCircle/>}
                      label="Note"
                      value={viewItem.actionNote}/>
                  )}
                </ViewSection>
              )}
            </div>

            {/* footer */}
            <div className="flex justify-between items-center
              px-6 py-4 border-t border-[rgb(var(--border))]
              shrink-0">
              {viewItem.status === "pending" && (
                <div className="flex gap-2">
                  <button
                    onClick={() => {
                      setShowView(false);
                      openAction(viewItem, "approved");
                    }}
                    className="flex items-center gap-1.5
                      px-3 py-2 bg-green-50 text-green-600
                      rounded-lg text-sm font-medium
                      hover:opacity-80 transition">
                    <FaCheckCircle size={12}/> Approve
                  </button>
                  <button
                    onClick={() => {
                      setShowView(false);
                      openAction(viewItem, "rejected");
                    }}
                    className="flex items-center gap-1.5
                      px-3 py-2 bg-red-50 text-red-500
                      rounded-lg text-sm font-medium
                      hover:opacity-80 transition">
                    <FaTimesCircle size={12}/> Reject
                  </button>
                </div>
              )}
              {viewItem.status === "approved" && !viewItem.exitConfirmedAt && (
                <button
                  onClick={() => { setShowView(false); openAction(viewItem, "approved"); }}
                  className="flex items-center gap-1.5 px-3 py-2
                    bg-[rgba(var(--primary),0.1)] text-[rgb(var(--primary))]
                    rounded-lg text-sm font-medium hover:opacity-80 transition">
                  <FaShieldAlt size={12}/> {viewItem.entryConfirmedAt ? "Confirm Exit" : "Verify at Gate"}
                </button>
              )}
              <button
                onClick={() => setShowView(false)}
                className="ml-auto px-4 py-2
                  border border-[rgb(var(--border))]
                  rounded-lg text-sm
                  hover:bg-[rgba(var(--primary),0.06)]
                  transition">
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════
          ACTION MODAL — approve / reject
      ══════════════════════════════════════════════ */}
      {showAction && actionItem && (
        <div className="fixed inset-0 bg-black/50
          flex items-center justify-center z-[60] p-4 overflow-y-auto">
          <div className="bg-[rgb(var(--surface))]
            text-[rgb(var(--text))] rounded-2xl
            shadow-2xl w-full max-w-sm max-h-[94vh] overflow-y-auto">

            {/* header */}
            <div className="flex items-center justify-between
              px-6 py-4 border-b border-[rgb(var(--border))]">
              <h2 className="text-base font-semibold">
                {actionType === "rejected"
                  ? "Reject Gate Pass"
                  : actionItem.status === "approved"
                    ? "Gate Verification (Entry / Exit)"
                    : "Approve Gate Pass"}
              </h2>
              <button
                onClick={() => setShowAction(false)}
                className="text-[rgb(var(--text-muted))]
                  hover:text-red-400 transition">
                <FaTimes size={16}/>
              </button>
            </div>

            {/* body */}
            <div className="px-6 py-5">

              {/* student info */}
              <div className="p-3 rounded-xl mb-4
                bg-[rgba(var(--primary),0.06)]
                border border-[rgb(var(--border))]">
                <p className="text-xs text-[rgb(var(--text-muted))]
                  mb-0.5">Student</p>
                <p className="text-sm font-semibold
                  text-[rgb(var(--text))]">
                  {actionItem.studentId?.firstName}{" "}
                  {actionItem.studentId?.lastName}
                </p>
                <p className="text-xs text-[rgb(var(--text-muted))]">
                  Exit: {new Date(actionItem.exitDate)
                    .toLocaleDateString()} at {actionItem.exitTime}
                </p>
                <p className="text-xs text-[rgb(var(--text-muted))] mt-1">
                  Pickup: {actionItem.pickupPerson?.name} · {" "}
                  {govtIdLabel(actionItem.pickupPerson?.idProofType)} {" "}
                  {actionItem.pickupPerson?.idProofNumber}
                </p>
              </div>

              {/* gate verification — approved passes (ID + OTP) */}
              {actionType === "approved" && actionItem.status === "approved" && actionItem.passCode && (
                <div className="mb-4">
                  <div className={`p-3 rounded-xl border ${actionItem.exitConfirmedAt ? "border-green-200 bg-green-50" : actionItem.entryConfirmedAt ? "border-blue-200 bg-blue-50" : "border-yellow-200 bg-yellow-50"}`}>
                    <p className={`text-xs font-semibold mb-2 flex items-center gap-1.5 ${actionItem.exitConfirmedAt ? "text-green-700" : actionItem.entryConfirmedAt ? "text-blue-700" : "text-yellow-700"}`}>
                      <FaShieldAlt size={12}/>
                      {actionItem.exitConfirmedAt
                        ? "Exit already confirmed"
                        : actionItem.entryConfirmedAt
                          ? "Entry confirmed — verify again to confirm exit"
                          : "Confirm entry: verify code + government ID + OTP"}
                    </p>
                    <PassBarcode
                      code={actionItem.passCode}
                      studentName={`${actionItem.studentId?.firstName || ""} ${actionItem.studentId?.lastName || ""}`.trim()}
                      pickupName={actionItem.pickupPerson?.name}
                      compact
                      showActions={false}
                    />
                    {!actionItem.exitConfirmedAt && (
                      <div className="mt-3 space-y-2">
                        <div>
                          <label className="text-[11px] font-medium text-[rgb(var(--text-muted))] block mb-1">
                            Pickup code
                          </label>
                          <input
                            value={verifyCode}
                            onChange={(e) => setVerifyCode(e.target.value)}
                            placeholder={actionItem.passCode}
                            className="w-full px-3 py-2 rounded-lg border border-[rgb(var(--border))] bg-white text-sm font-mono focus:outline-none focus:ring-2 focus:ring-[rgb(var(--primary))]"
                          />
                        </div>
                        <div>
                          <label className="text-[11px] font-medium text-[rgb(var(--text-muted))] block mb-1">
                            Government ID number (from pickup person) <span className="text-red-500">*</span>
                          </label>
                          <input
                            value={verifyIdNumber}
                            onChange={(e) => setVerifyIdNumber(e.target.value)}
                            placeholder={`Enter ${govtIdLabel(actionItem.pickupPerson?.idProofType)} number`}
                            className="w-full px-3 py-2 rounded-lg border border-[rgb(var(--border))] bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[rgb(var(--primary))]"
                          />
                        </div>
                        <div>
                          <label className="text-[11px] font-medium text-[rgb(var(--text-muted))] block mb-1">
                            OTP (shared by parent) <span className="text-red-500">*</span>
                          </label>
                          <input
                            value={verifyOtp}
                            onChange={(e) => setVerifyOtp(e.target.value.replace(/\D/g, "").slice(0, 4))}
                            placeholder="4-digit OTP"
                            inputMode="numeric"
                            className="w-full px-3 py-2 rounded-lg border border-[rgb(var(--border))] bg-white text-sm font-mono tracking-widest focus:outline-none focus:ring-2 focus:ring-[rgb(var(--primary))]"
                          />
                        </div>
                        {verifyError && (
                          <p className="text-xs text-red-500">{verifyError}</p>
                        )}
                        <button
                          type="button"
                          onClick={() => verifyPassCode(actionItem._id)}
                          disabled={verifying}
                          className="w-full px-3 py-2 rounded-lg bg-[rgb(var(--primary))] text-white text-xs font-semibold hover:opacity-90 disabled:opacity-50"
                        >
                          {verifying ? "Verifying…" : actionItem.entryConfirmedAt ? "Confirm Exit" : "Confirm Entry"}
                        </button>
                      </div>
                    )}
                    {actionItem.exitConfirmedAt && (
                      <p className="mt-2 text-[11px] text-green-700">
                        Exit confirmed at {new Date(actionItem.exitConfirmedAt).toLocaleString()}.
                      </p>
                    )}
                  </div>
                </div>
              )}

              {/* For pending passes: show info that approval generates OTP (no pre-verify) */}
              {actionType === "approved" && actionItem.status === "pending" && (
                <div className="mb-4 p-3 rounded-xl border border-blue-200 bg-blue-50">
                  <p className="text-xs text-blue-700">
                    Approving will generate an OTP in the parent app. Security will verify the pickup code, government ID number, and OTP at the gate before entry/exit.
                  </p>
                </div>
              )}

              {/* note (only for pending approve/reject) */}
              {!(actionType === "approved" && actionItem.status === "approved") && (
              <div>
                <label className="text-xs font-medium
                  text-[rgb(var(--text-muted))] mb-1 block">
                  {actionType === "rejected"
                    ? <>Reason for Rejection <span className="text-red-500">*</span></>
                    : "Note (optional)"}
                </label>
                <textarea
                  value={actionNote}
                  onChange={(e) => setActionNote(e.target.value)}
                  rows={3}
                  placeholder={
                    actionType === "rejected"
                      ? "Explain why this request is rejected..."
                      : "Any note for the parent... (optional)"
                  }
                  className="w-full border border-[rgb(var(--border))]
                    rounded-lg px-3 py-2 text-sm
                    bg-[rgb(var(--bg))] text-[rgb(var(--text))]
                    focus:outline-none focus:ring-2
                    focus:ring-[rgb(var(--primary))]
                    transition resize-none"
                />
              </div>
              )}
            </div>

            {/* footer */}
            <div className="flex justify-end gap-3
              px-6 py-4 border-t border-[rgb(var(--border))]">
              <button
                onClick={() => setShowAction(false)}
                className="px-4 py-2
                  border border-[rgb(var(--border))]
                  rounded-lg text-sm
                  hover:bg-[rgba(var(--primary),0.06)]
                  transition">
                Close
              </button>
              {!(actionType === "approved" && actionItem.status === "approved") && (
              <button
                onClick={handleAction}
                disabled={actioning}
                className={`px-5 py-2 text-white rounded-lg
                  text-sm font-medium shadow-sm
                  hover:opacity-90 transition
                  disabled:opacity-50
                  ${actionType === "approved"
                    ? "bg-green-500"
                    : "bg-red-500"}`}>
                {actioning
                  ? "Processing..."
                  : actionType === "approved"
                    ? "Confirm Approve"
                    : "Confirm Reject"}
              </button>
              )}
            </div>
          </div>
        </div>
      )}

    </div>
  );
};

/* ── REUSABLE MINI COMPONENTS ───────────────────── */
const ViewSection = ({ title, children, color }) => (
  <div className={`p-3 rounded-xl border
    ${color === "green"
      ? "bg-green-50 border-green-100"
      : color === "red"
        ? "bg-red-50 border-red-100"
        : "bg-[rgba(var(--primary),0.04)] border-[rgb(var(--border))]"
    }`}>
    <p className={`text-xs font-semibold mb-2
      ${color === "green"
        ? "text-green-600"
        : color === "red"
          ? "text-red-500"
          : "text-[rgb(var(--text-muted))]"
      }`}>
      {title}
    </p>
    {children}
  </div>
);

const ViewRow = ({ icon, label, value }) => (
  <div className="flex items-start gap-2 mb-1.5 last:mb-0">
    <span className="text-[rgb(var(--primary))]
      mt-0.5 shrink-0 text-xs">
      {icon}
    </span>
    <div className="flex gap-1 text-xs">
      <span className="text-[rgb(var(--text-muted))] shrink-0">
        {label}:
      </span>
      <span className="text-[rgb(var(--text))] font-medium">
        {value || "—"}
      </span>
    </div>
  </div>
);

export default TeacherGatepass;