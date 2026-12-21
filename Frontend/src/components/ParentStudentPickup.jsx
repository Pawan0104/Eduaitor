import { useEffect, useMemo, useState } from "react";
import axios from "axios";
import { toast } from "react-toastify";
import { useAuth } from "../context/AuthContext";
import {
  FaArrowLeft,
  FaBan,
  FaCalendarAlt,
  FaCheckCircle,
  FaClock,
  FaIdCard,
  FaInfoCircle,
  FaPhone,
  FaPlus,
  FaRedo,
  FaShieldAlt,
  FaTimes,
  FaUser,
} from "react-icons/fa";

const API = import.meta.env.VITE_API_URL;

const FLOW_STEPS = [
  "Request Created",
  "OTP Generated",
  "Entry Authorised",
  "Teacher Handover",
  "Released by Security",
  "Exit Confirmed",
];

const STATUS_META = {
  request_created: { label: "Request Created", step: 1, tone: "yellow" },
  otp_generated: { label: "OTP Generated", step: 2, tone: "yellow" },
  verified_entry_authorized: {
    label: "Verified – Entry Authorised",
    step: 3,
    tone: "green",
  },
  awaiting_teacher_handover: {
    label: "Awaiting Teacher Handover",
    step: 4,
    tone: "blue",
  },
  handover_confirmed: {
    label: "Handover Confirmed",
    step: 4,
    tone: "blue",
  },
  released_by_security: { label: "Released by Security", step: 5, tone: "green" },
  completed_exit_confirmed: {
    label: "Completed / Exit Confirmed",
    step: 6,
    tone: "green",
  },
  cancelled: { label: "Cancelled", step: 0, tone: "gray" },
  expired: { label: "Expired", step: 0, tone: "gray" },
  authentication_failed: { label: "Authentication Failed", step: 0, tone: "red" },
  mismatch_reported: { label: "Pickup Mismatch", step: 0, tone: "red" },
};

const toneClass = (tone) =>
  ({
    yellow: "bg-yellow-100 text-yellow-700 border-yellow-200",
    green: "bg-green-100 text-green-700 border-green-200",
    blue: "bg-blue-100 text-blue-700 border-blue-200",
    red: "bg-red-100 text-red-600 border-red-200",
    gray: "bg-gray-100 text-gray-600 border-gray-200",
  }[tone] || "bg-gray-100 text-gray-600 border-gray-200");

const formatDateTime = (value) =>
  value ? new Date(value).toLocaleString() : "—";

const maskMobile = (value) => {
  const mobile = String(value || "").replace(/\D/g, "");
  if (mobile.length < 6) return mobile || "—";
  return `${mobile.slice(0, 2)}****${mobile.slice(-2)}`;
};

const ParentStudentPickup = () => {
  const { user } = useAuth();
  const [student, setStudent] = useState(null);
  const [contacts, setContacts] = useState([]);
  const [active, setActive] = useState(null);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showStart, setShowStart] = useState(false);
  const [selectedContact, setSelectedContact] = useState(null);
  const [idProofType, setIdProofType] = useState("Aadhaar");
  const [idProofNumber, setIdProofNumber] = useState("");
  const [starting, setStarting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const fetchAll = async () => {
    try {
      setLoading(true);
      const [studentRes, contactRes, pickupRes] = await Promise.all([
        axios.get(`${API}/students/${user.student_id}`, { withCredentials: true }),
        axios.get(`${API}/student-pickup/contacts`, { withCredentials: true }),
        axios.get(`${API}/student-pickup/my`, { withCredentials: true }),
      ]);
      setStudent(studentRes.data?.data || null);
      setContacts(contactRes.data?.data || []);
      setActive((pickupRes.data?.data || [])[0] || null);
      setHistory(pickupRes.data?.history || []);
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to load pickup details");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (user?.student_id) fetchAll();
  }, [user?.student_id]);

  const remainingSeconds = useMemo(() => {
    if (!active?.otpVisibleUntil) return 0;
    return Math.max(
      0,
      Math.ceil((new Date(active.otpVisibleUntil).getTime() - now) / 1000)
    );
  }, [active?.otpVisibleUntil, now]);

  const resendSeconds = useMemo(() => {
    if (!active?.lastOtpSentAt) return 0;
    const retryAt = new Date(active.lastOtpSentAt).getTime() + 30 * 1000;
    return Math.max(0, Math.ceil((retryAt - now) / 1000));
  }, [active?.lastOtpSentAt, now]);

  const startPickup = async () => {
    if (!selectedContact) {
      return toast.error("Select the person who has arrived at school");
    }
    if (!idProofNumber.trim()) {
      return toast.error("Enter the pickup person's Government ID number");
    }
    try {
      setStarting(true);
      const res = await axios.post(
        `${API}/student-pickup`,
        {
          contactId: selectedContact.contactId,
          contactType: selectedContact.contactType,
          slot: selectedContact.slot,
          idType: idProofType,
          idNumber: idProofNumber.trim(),
        },
        { withCredentials: true }
      );
      toast.success("Pickup request submitted. Awaiting school approval.");
      setShowStart(false);
      setSelectedContact(null);
      setIdProofNumber("");
      setActive(res.data?.data || null);
      setHistory((prev) => [res.data?.data, ...prev].filter(Boolean));
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to start pickup");
      if (err.response?.data?.data) setActive(err.response.data.data);
    } finally {
      setStarting(false);
    }
  };

  const resendOtp = async () => {
    if (!active?._id || resendSeconds > 0) return;
    try {
      setBusy(true);
      const res = await axios.post(
        `${API}/student-pickup/${active._id}/resend-otp`,
        {},
        { withCredentials: true }
      );
      setActive(res.data?.data || active);
      toast.success("A fresh OTP is ready in your app");
    } catch (err) {
      toast.error(err.response?.data?.message || "Could not resend OTP");
    } finally {
      setBusy(false);
    }
  };

  const cancelRequest = async () => {
    if (!active?._id) return;
    try {
      setBusy(true);
      const res = await axios.patch(
        `${API}/student-pickup/${active._id}/cancel`,
        {},
        { withCredentials: true }
      );
      setHistory((prev) => [res.data?.data || active, ...prev]);
      setActive(null);
      setConfirmCancel(false);
      toast.success("Pickup cancelled. OTP is no longer valid.");
    } catch (err) {
      toast.error(err.response?.data?.message || "Could not cancel pickup");
    } finally {
      setBusy(false);
    }
  };

  const currentMeta = STATUS_META[active?.status] || STATUS_META.request_created;

  return (
    <div className="space-y-5">
      {/* HEADER */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <FaShieldAlt className="text-[rgb(var(--primary))]" size={18} />
            <h2 className="text-xl font-bold text-[rgb(var(--text))]">
              Student Pickup &amp; Handover
            </h2>
          </div>
          <p className="text-xs text-[rgb(var(--text-muted))] mt-1">
            A secure sub-workflow of Gate Pass — parent OTP, security
            verification and confirmed exit.
          </p>
        </div>
        {!active && contacts.length > 0 && (
          <button
            onClick={() => {
              setSelectedContact(null);
              setShowStart(true);
            }}
            className="flex items-center gap-2 bg-[rgb(var(--primary))]
              text-white px-4 py-2.5 rounded-xl text-sm font-semibold
              shadow hover:opacity-90 transition self-start"
          >
            <FaPlus size={12} /> Start Pickup
          </button>
        )}
      </div>

      {/* STUDENT SUMMARY */}
      {student && (
        <div className="bg-[rgba(var(--primary),0.06)] border border-[rgb(var(--border))]
          rounded-2xl p-4 flex items-center gap-3">
          <div className="w-12 h-12 rounded-xl overflow-hidden bg-[rgb(var(--surface))]
            border border-[rgb(var(--border))] flex items-center justify-center shrink-0">
            {student.documents?.studentPhoto?.url ? (
              <img
                src={student.documents.studentPhoto.url}
                alt="student"
                className="w-full h-full object-cover"
              />
            ) : (
              <FaUser className="text-[rgb(var(--text-muted))]" size={20} />
            )}
          </div>
          <div className="min-w-0">
            <p className="text-sm font-bold text-[rgb(var(--text))]">
              {student.firstName} {student.lastName}
            </p>
            <p className="text-xs text-[rgb(var(--text-muted))]">
              {student.classId?.name || "—"} {student.sectionId?.name || ""}
              {student.studentId ? ` · ${student.studentId}` : ""}
            </p>
          </div>
        </div>
      )}

      {loading ? (
        <p className="text-center py-10 text-sm text-[rgb(var(--text-muted))]">
          Loading pickup workflow…
        </p>
      ) : (
        <>
          {/* ACTIVE REQUEST */}
          {active ? (
            <div className="bg-[rgb(var(--surface))] border border-[rgb(var(--border))]
              rounded-2xl p-4 md:p-5 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 flex-wrap">
                  <span
                    className={`px-3 py-1 rounded-full text-xs font-semibold border ${toneClass(currentMeta.tone)}`}
                  >
                    {currentMeta.label}
                  </span>
                  <span className="text-xs text-[rgb(var(--text-muted))]">
                    #{String(active._id).slice(-6).toUpperCase()}
                  </span>
                </div>
                <button
                  onClick={() => setConfirmCancel(true)}
                  disabled={busy || active.status === "completed_exit_confirmed"}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg
                    bg-red-50 text-red-500 text-xs font-semibold
                    hover:opacity-80 disabled:opacity-40"
                >
                  <FaBan size={11} /> Cancel Pickup
                </button>
              </div>

              {/* OTP PANEL */}
              {active.otpVisible ? (
                <div className="rounded-2xl border border-green-200 bg-green-50 p-5 text-center">
                  <p className="text-xs font-semibold text-green-700 uppercase tracking-wide">
                    Share this OTP with the person at the gate
                  </p>
                  <p className="text-4xl font-black tracking-[0.35em] text-green-700 mt-3">
                    {active.otp}
                  </p>
                  <p className="text-xs text-green-700 mt-2 flex items-center
                    justify-center gap-1.5">
                    <FaClock size={11} /> Valid for {Math.floor(remainingSeconds / 60)}:
                    {String(remainingSeconds % 60).padStart(2, "0")}
                  </p>
                </div>
              ) : (
                <div className="rounded-2xl border border-[rgb(var(--border))]
                  bg-[rgb(var(--bg))] p-4 flex items-start gap-2">
                  <FaInfoCircle className="text-[rgb(var(--text-muted))] mt-0.5" size={14} />
                  <p className="text-xs text-[rgb(var(--text-muted))]">
                    {active.status === "request_created"
                      ? "Awaiting school approval. OTP will appear here after the school approves this pickup."
                      : active.status === "awaiting_teacher_handover"
                        ? "Entry is authorised. The teacher will hand your ward to the selected pickup person; security will confirm the exit."
                        : active.status === "handover_confirmed"
                          ? "Teacher handover confirmed. Security will confirm the exit."
                          : active.status === "completed_exit_confirmed"
                            ? "Pickup completed. Exit was confirmed by school security."
                            : "OTP is no longer active for this request."}
                  </p>
                </div>
              )}

              {/* SMS + RESEND */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-[rgb(var(--text-muted))]">
                  {active.selectedContactType === "Guardian"
                    ? active.otpDeliveryStatus === "sent"
                      ? "OTP SMS sent to the approved guardian."
                      : `OTP SMS ${active.otpDeliveryStatus}${
                          active.otpDeliveryFailureReason
                            ? ` — ${active.otpDeliveryFailureReason}`
                            : ""
                        }. Share the app OTP with the guardian.`
                    : "No SMS is sent for Father/Mother pickup. The OTP stays in your app."}
                </p>
                {active.otpVisible && (
                  <button
                    onClick={resendOtp}
                    disabled={busy || resendSeconds > 0}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg
                      border border-[rgb(var(--border))] text-xs font-semibold
                      text-[rgb(var(--primary))] hover:bg-[rgba(var(--primary),0.06)]
                      disabled:opacity-40"
                  >
                    <FaRedo size={11} />
                    {resendSeconds > 0 ? `Resend in ${resendSeconds}s` : "Resend OTP"}
                  </button>
                )}
              </div>

              {/* PROGRESS */}
              <div>
                <p className="text-xs font-semibold text-[rgb(var(--text-muted))] mb-3">
                  Pickup progress
                </p>
                <div className="flex flex-wrap gap-2">
                  {FLOW_STEPS.map((label, index) => {
                    const reached = currentMeta.step >= index + 1;
                    return (
                      <div
                        key={label}
                        className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full
                          text-[10px] font-semibold border
                          ${
                            reached
                              ? "bg-[rgba(var(--primary),0.1)] border-[rgba(var(--primary),0.3)] text-[rgb(var(--primary))]"
                              : "border-[rgb(var(--border))] text-[rgb(var(--text-muted))]"
                          }`}
                      >
                        <FaCheckCircle size={10} /> {index + 1}. {label}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* PICKUP PERSON */}
              <div className="pt-4 border-t border-[rgb(var(--border))] grid grid-cols-1 sm:grid-cols-2 gap-3">
                <PickupRow icon={<FaUser />} label="Pickup person"
                  value={`${active.pickupPerson?.name || "—"} (${active.pickupPerson?.relation || "—"})`} />
                <PickupRow icon={<FaPhone />} label="Mobile"
                  value={maskMobile(active.pickupPerson?.mobile)} />
                <PickupRow icon={<FaCalendarAlt />} label="Requested"
                  value={formatDateTime(active.createdAt)} />
                <PickupRow icon={<FaIdCard />} label="OTP status"
                  value={active.otpVerifiedAt ? "Verified" : active.otpUsed ? "Closed" : "Pending"} />
              </div>

              {active.blockReason && (
                <p className="text-xs text-red-600 bg-red-50 border border-red-100
                  rounded-lg px-3 py-2">
                  {active.blockReason}
                </p>
              )}
            </div>
          ) : (
            <div className="bg-[rgb(var(--surface))] border border-[rgb(var(--border))]
              rounded-2xl p-10 text-center">
              <FaShieldAlt
                className="text-[rgb(var(--primary))] mx-auto mb-3"
                size={30}
              />
              <p className="text-sm font-semibold text-[rgb(var(--text))]">
                No active pickup request
              </p>
              <p className="text-xs text-[rgb(var(--text-muted))] mt-1">
                Select the person who has arrived at school and start a secure pickup.
              </p>
              {contacts.length === 0 && (
                <p className="text-xs text-red-500 mt-3">
                  No approved pickup contacts are available. Contact the school office.
                </p>
              )}
            </div>
          )}

          {/* HISTORY */}
          {history.length > 0 && (
            <div>
              <p className="text-sm font-bold text-[rgb(var(--text))] mb-3">
                Recent pickups
              </p>
              <div className="space-y-2">
                {history.slice(0, 8).map((item) => {
                  const meta = STATUS_META[item.status] || currentMeta;
                  return (
                    <div key={item._id}
                      className="flex items-center justify-between gap-3
                        bg-[rgb(var(--surface))] border border-[rgb(var(--border))]
                        rounded-xl px-4 py-3">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[rgb(var(--text))] truncate">
                          {item.pickupPerson?.name} · {item.pickupPerson?.relation}
                        </p>
                        <p className="text-[11px] text-[rgb(var(--text-muted))]">
                          {formatDateTime(item.createdAt)}
                        </p>
                      </div>
                      <span className={`px-2 py-0.5 rounded-full text-[10px]
                        font-semibold border shrink-0 ${toneClass(meta.tone)}`}>
                        {meta.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </>
      )}

      {/* START PICKUP MODAL */}
      {showStart && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center
          z-[70] p-4 overflow-y-auto">
          <div className="bg-[rgb(var(--surface))] text-[rgb(var(--text))]
            rounded-2xl shadow-2xl w-full max-w-lg max-h-[94vh] flex flex-col">
            <div className="flex items-center justify-between px-6 py-4
              border-b border-[rgb(var(--border))] shrink-0">
              <div>
                <h3 className="text-lg font-semibold">Who has arrived?</h3>
                <p className="text-xs text-[rgb(var(--text-muted))] mt-0.5">
                  Select exactly one approved pickup person.
                </p>
              </div>
              <button onClick={() => setShowStart(false)}
                className="text-[rgb(var(--text-muted))] hover:text-red-400">
                <FaTimes size={18} />
              </button>
            </div>

            <div className="overflow-y-auto flex-1 px-6 py-5 space-y-3">
              {contacts.map((contact) => {
                const selected =
                  selectedContact?.contactId === contact.contactId;
                return (
                  <button
                    key={`${contact.slot}-${contact.contactId}`}
                    onClick={() => setSelectedContact(contact)}
                    className={`w-full flex items-center gap-3 p-3 rounded-xl
                      border text-left transition
                      ${
                        selected
                          ? "border-[rgb(var(--primary))] bg-[rgba(var(--primary),0.08)]"
                          : "border-[rgb(var(--border))] hover:border-[rgb(var(--border-strong))]"
                      }`}
                  >
                    <div className="w-11 h-11 rounded-lg overflow-hidden
                      border border-[rgb(var(--border))] bg-[rgb(var(--bg))]
                      flex items-center justify-center shrink-0">
                      {contact.photo?.url ? (
                        <img src={contact.photo.url} alt={contact.name}
                          className="w-full h-full object-cover" />
                      ) : (
                        <FaUser className="text-[rgb(var(--text-muted))]" size={18} />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold">{contact.name}</p>
                      <p className="text-xs text-[rgb(var(--text-muted))]">
                        {contact.relation} · {maskMobile(contact.mobile)}
                      </p>
                    </div>
                    {selected && (
                      <FaCheckCircle className="text-[rgb(var(--primary))]" size={18} />
                    )}
                  </button>
                );
              })}
            </div>

            <div className="px-6 pb-4 space-y-2 shrink-0">
              <p className="text-xs font-semibold text-[rgb(var(--text))]">
                Pickup person Government ID *
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <select
                  value={idProofType}
                  onChange={(e) => setIdProofType(e.target.value)}
                  className="px-3 py-2 rounded-lg border border-[rgb(var(--border))]
                    bg-[rgb(var(--surface))] text-sm"
                >
                  {["Aadhaar", "PAN", "Driving License", "Voter ID"].map((type) => (
                    <option key={type} value={type}>
                      {type}
                    </option>
                  ))}
                </select>
                <input
                  value={idProofNumber}
                  onChange={(e) => setIdProofNumber(e.target.value.toUpperCase())}
                  placeholder="ID number"
                  className="px-3 py-2 rounded-lg border border-[rgb(var(--border))]
                    bg-[rgb(var(--surface))] text-sm"
                />
              </div>
              <p className="text-[11px] text-[rgb(var(--text-muted))]">
                The security guard will match this ID number with the person at the gate.
              </p>
            </div>

            <div className="flex items-center justify-between px-6 py-4
              border-t border-[rgb(var(--border))] shrink-0">
              <button onClick={() => setShowStart(false)}
                className="px-4 py-2 border border-[rgb(var(--border))]
                  rounded-lg text-sm hover:bg-[rgba(var(--primary),0.06)]">
                Cancel
              </button>
              <button onClick={startPickup}
                disabled={starting || !selectedContact}
                className="px-5 py-2 bg-[rgb(var(--primary))] text-white
                  rounded-lg text-sm font-semibold hover:opacity-90
                  disabled:opacity-40">
                {starting ? "Starting…" : "Initiate Pickup"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CANCEL CONFIRMATION */}
      {confirmCancel && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center
          z-[75] p-4">
          <div className="bg-[rgb(var(--surface))] text-[rgb(var(--text))]
            rounded-2xl shadow-2xl w-full max-w-sm p-6">
            <h3 className="text-base font-semibold mb-2">Cancel this pickup?</h3>
            <p className="text-xs text-[rgb(var(--text-muted))] mb-6">
              The OTP will be invalidated immediately. Create a new request if
              the pickup is still needed.
            </p>
            <div className="flex justify-end gap-3">
              <button onClick={() => setConfirmCancel(false)}
                className="px-4 py-2 border border-[rgb(var(--border))]
                  rounded-lg text-sm">
                Keep pickup
              </button>
              <button onClick={cancelRequest} disabled={busy}
                className="px-4 py-2 bg-red-500 text-white rounded-lg
                  text-sm font-semibold disabled:opacity-40">
                Cancel pickup
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const PickupRow = ({ icon, label, value }) => (
  <div className="flex items-start gap-2">
    <span className="text-[rgb(var(--primary))] mt-0.5 shrink-0">{icon}</span>
    <div className="min-w-0">
      <p className="text-[10px] uppercase tracking-wide
        text-[rgb(var(--text-muted))]">
        {label}
      </p>
      <p className="text-xs font-semibold truncate">{value || "—"}</p>
    </div>
  </div>
);

export default ParentStudentPickup;
