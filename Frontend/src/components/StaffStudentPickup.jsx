import { useEffect, useState } from "react";
import axios from "axios";
import { toast } from "react-toastify";
import {
  FaBan,
  FaCalendarAlt,
  FaCheckCircle,
  FaIdCard,
  FaInfoCircle,
  FaPhone,
  FaPlus,
  FaSearch,
  FaShieldAlt,
  FaTimes,
  FaUser,
  FaUserCheck,
} from "react-icons/fa";

const API = import.meta.env.VITE_API_URL;

const STATUS_META = {
  request_created: { label: "Request Created", tone: "yellow" },
  otp_generated: { label: "OTP Generated", tone: "yellow" },
  verified_entry_authorized: { label: "Entry Authorised", tone: "blue" },
  awaiting_teacher_handover: { label: "Awaiting Teacher Handover", tone: "blue" },
  handover_confirmed: { label: "Handover Confirmed", tone: "blue" },
  released_by_security: { label: "Released by Security", tone: "green" },
  completed_exit_confirmed: { label: "Exit Confirmed", tone: "green" },
  cancelled: { label: "Cancelled", tone: "gray" },
  expired: { label: "Expired", tone: "gray" },
  authentication_failed: { label: "Authentication Failed", tone: "red" },
  mismatch_reported: { label: "Pickup Mismatch", tone: "red" },
};

const toneClass = (tone) =>
  ({
    yellow: "bg-yellow-100 text-yellow-700 border-yellow-200",
    blue: "bg-blue-100 text-blue-700 border-blue-200",
    green: "bg-green-100 text-green-700 border-green-200",
    red: "bg-red-100 text-red-600 border-red-200",
    gray: "bg-gray-100 text-gray-600 border-gray-200",
  }[tone] || "bg-gray-100 text-gray-600 border-gray-200");

const formatDateTime = (value) =>
  value ? new Date(value).toLocaleString() : "—";

const StaffStudentPickup = () => {
  const [tab, setTab] = useState("queue");
  const [queue, setQueue] = useState([]);
  const [access, setAccess] = useState({
    canOperateGate: false,
    canManageContacts: false,
  });
  const [loading, setLoading] = useState(true);
  const [denied, setDenied] = useState("");
  const [search, setSearch] = useState("");
  const [otpValues, setOtpValues] = useState({});
  const [idValues, setIdValues] = useState({});
  const [busyId, setBusyId] = useState(null);
  const [mismatchId, setMismatchId] = useState(null);

  const [students, setStudents] = useState([]);
  const [contacts, setContacts] = useState([]);
  const [contactStudentId, setContactStudentId] = useState("");
  const [showContactForm, setShowContactForm] = useState(false);
  const [contactForm, setContactForm] = useState({
    studentId: "",
    slot: "Guardian1",
    name: "",
    relation: "Guardian",
    mobile: "",
    approvalStatus: "Approved",
    activeFlag: true,
    photo: null,
  });

  const fetchQueue = async () => {
    try {
      setLoading(true);
      const res = await axios.get(`${API}/student-pickup/security/queue`, {
        withCredentials: true,
      });
      setQueue(res.data?.data || []);
      setAccess({
        canOperateGate: Boolean(res.data?.canOperateGate),
        canManageContacts: Boolean(res.data?.canManageContacts),
      });
      setDenied("");
    } catch (err) {
      if (err.response?.status === 403) {
        setDenied(
          err.response?.data?.message ||
            "You are not authorised to view the pickup queue"
        );
      } else {
        toast.error(err.response?.data?.message || "Failed to load pickup queue");
      }
      setQueue([]);
    } finally {
      setLoading(false);
    }
  };

  const fetchContacts = async () => {
    try {
      const params = contactStudentId ? { studentId: contactStudentId } : {};
      const [studentRes, contactRes] = await Promise.all([
        axios.get(`${API}/student-pickup/admin/students`, {
          withCredentials: true,
        }),
        axios.get(`${API}/student-pickup/admin/contacts`, {
          params,
          withCredentials: true,
        }),
      ]);
      setStudents(studentRes.data?.data || []);
      setContacts(contactRes.data?.data || []);
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to load pickup contacts");
    }
  };

  useEffect(() => {
    fetchQueue();
  }, []);

  useEffect(() => {
    if (tab === "contacts" && access.canManageContacts) fetchContacts();
  }, [tab, contactStudentId, access.canManageContacts]);

  const filteredQueue = queue.filter((item) => {
    if (!search.trim()) return true;
    const query = search.toLowerCase();
    return [
      item.studentId?.firstName,
      item.studentId?.lastName,
      item.studentId?.studentId,
      item.pickupPerson?.name,
      item.pickupPerson?.mobile,
    ]
      .join(" ")
      .toLowerCase()
      .includes(query);
  });

  const runAction = async (id, endpoint, payload = {}, successMessage) => {
    try {
      setBusyId(id);
      const res = await axios.post(
        `${API}/student-pickup/${id}/${endpoint}`,
        payload,
        { withCredentials: true }
      );
      toast.success(successMessage || res.data?.message);
      await fetchQueue();
      return res.data;
    } catch (err) {
      toast.error(err.response?.data?.message || "Action failed");
      return null;
    } finally {
      setBusyId(null);
    }
  };

  const verifyOtp = (item) =>
    runAction(
      item._id,
      "verify-otp",
      {
        otp: otpValues[item._id] || "",
        idNumber: idValues[item._id] || "",
      },
      "OTP verified. Entry authorised."
    );

  const openContactForm = () => {
    setContactForm({
      studentId: contactStudentId || students[0]?._id || "",
      slot: "Guardian1",
      name: "",
      relation: "Guardian",
      mobile: "",
      approvalStatus: "Approved",
      activeFlag: true,
      photo: null,
    });
    setShowContactForm(true);
  };

  const saveContact = async () => {
    const { studentId, slot, name, relation, mobile, approvalStatus, activeFlag, photo } =
      contactForm;
    if (!studentId || !name.trim() || !relation.trim() || !mobile.trim()) {
      return toast.error("Student, name, relationship and mobile are required");
    }
    try {
      setBusyId("contact-form");
      const fd = new FormData();
      fd.append("studentId", studentId);
      fd.append("slot", slot);
      fd.append("name", name);
      fd.append("relation", relation);
      fd.append("mobile", mobile);
      fd.append("approvalStatus", approvalStatus);
      fd.append("activeFlag", activeFlag ? "true" : "false");
      if (photo) fd.append("photo", photo);

      await axios.post(`${API}/student-pickup/admin/contacts`, fd, {
        headers: { "Content-Type": "multipart/form-data" },
        withCredentials: true,
      });
      toast.success("Pickup contact saved");
      setShowContactForm(false);
      await fetchContacts();
    } catch (err) {
      toast.error(err.response?.data?.message || "Could not save pickup contact");
    } finally {
      setBusyId(null);
    }
  };

  const toggleContact = async (contact) => {
    try {
      setBusyId(contact._id);
      await axios.patch(
        `${API}/student-pickup/admin/contacts/${contact._id}`,
        {
          studentId: contact.studentId?._id || contact.studentId,
          slot: contact.slot,
          name: contact.name,
          relation: contact.relation,
          mobile: contact.mobile,
          approvalStatus:
            contact.approvalStatus === "Approved" ? "Disabled" : "Approved",
          activeFlag: contact.approvalStatus === "Approved" ? false : true,
        },
        { withCredentials: true }
      );
      toast.success("Pickup contact updated");
      await fetchContacts();
    } catch (err) {
      toast.error(err.response?.data?.message || "Could not update contact");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* HEADER + TABS */}
      <div>
        <div className="flex items-center gap-2">
          <FaShieldAlt className="text-[rgb(var(--primary))]" size={18} />
          <h2 className="text-xl font-bold text-[rgb(var(--text))]">
            Student Pickup &amp; Handover
          </h2>
        </div>
        <p className="text-xs text-[rgb(var(--text-muted))] mt-1">
          Separate sub-workflow under Gate Pass — security verifies OTP and
          records the final exit.
        </p>
      </div>

      <div className="flex gap-2 flex-wrap">
        {[
          { id: "queue", label: "Security Queue", icon: <FaShieldAlt size={11} /> },
          ...(access.canManageContacts
            ? [{ id: "contacts", label: "Approved Contacts", icon: <FaUserCheck size={11} /> }]
            : []),
        ].map((item) => (
          <button
            key={item.id}
            onClick={() => setTab(item.id)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg
              text-xs font-semibold transition
              ${
                tab === item.id
                  ? "bg-[rgb(var(--primary))] text-white"
                  : "bg-[rgb(var(--bg))] text-[rgb(var(--text-muted))] border border-[rgb(var(--border))]"
              }`}
          >
            {item.icon} {item.label}
          </button>
        ))}
      </div>

      {denied ? (
        <div className="bg-[rgb(var(--surface))] border border-[rgb(var(--border))]
          rounded-2xl p-10 text-center">
          <FaInfoCircle size={28}
            className="mx-auto mb-3 text-[rgb(var(--text-muted))]" />
          <p className="text-sm font-semibold text-[rgb(var(--text))]">{denied}</p>
          <p className="text-xs text-[rgb(var(--text-muted))] mt-1">
            Assign a Security Guard, Reception or School Admin role to use this
            workflow.
          </p>
        </div>
      ) : tab === "queue" ? (
        <>
          {/* SEARCH */}
          <div className="bg-[rgb(var(--surface))] border border-[rgb(var(--border))]
            rounded-xl p-3 flex items-center gap-2">
            <FaSearch className="text-[rgb(var(--text-muted))]" size={12} />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search student, pickup person or mobile…"
              className="flex-1 bg-transparent text-sm outline-none
                text-[rgb(var(--text))] placeholder:text-[rgb(var(--text-muted))]"
            />
          </div>

          {loading ? (
            <p className="text-center py-10 text-sm text-[rgb(var(--text-muted))]">
              Loading pickup queue…
            </p>
          ) : filteredQueue.length === 0 ? (
            <div className="text-center py-12 bg-[rgb(var(--surface))]
              border border-[rgb(var(--border))] rounded-2xl">
              <FaShieldAlt size={28}
                className="mx-auto mb-3 text-[rgb(var(--text-muted))]" />
              <p className="text-sm text-[rgb(var(--text-muted))]">
                No pickup requests found.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredQueue.map((item) => {
                const meta = STATUS_META[item.status] || STATUS_META.request_created;
                const isVerified =
                  item.status === "awaiting_teacher_handover" ||
                  item.status === "handover_confirmed" ||
                  item.status === "completed_exit_confirmed";
                const isActive = ![
                  "cancelled",
                  "expired",
                  "completed_exit_confirmed",
                  "authentication_failed",
                  "mismatch_reported",
                ].includes(item.status);
                return (
                  <div key={item._id}
                    className="bg-[rgb(var(--surface))] border border-[rgb(var(--border))]
                      rounded-2xl p-4 space-y-4">
                    {/* top */}
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0">
                        <div className="w-12 h-12 rounded-xl overflow-hidden
                          border border-[rgb(var(--border))] bg-[rgb(var(--bg))]
                          flex items-center justify-center shrink-0">
                          {item.studentId?.documents?.studentPhoto?.url ? (
                            <img src={item.studentId.documents.studentPhoto.url}
                              alt="student" className="w-full h-full object-cover" />
                          ) : (
                            <FaUser className="text-[rgb(var(--text-muted))]" size={20} />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-sm font-bold text-[rgb(var(--text))]">
                              {item.studentId?.firstName} {item.studentId?.lastName}
                            </p>
                            <span className={`px-2 py-0.5 rounded-full text-[10px]
                              font-semibold border ${toneClass(meta.tone)}`}>
                              {meta.label}
                            </span>
                            <span className="text-[10px] text-[rgb(var(--text-muted))]">
                              #{String(item._id).slice(-6).toUpperCase()}
                            </span>
                          </div>
                          <p className="text-xs text-[rgb(var(--text-muted))]">
                            {item.studentId?.classId?.name || "—"}{" "}
                            {item.studentId?.sectionId?.name || ""}
                            {item.studentId?.studentId
                              ? ` · ${item.studentId.studentId}`
                              : ""}
                          </p>
                        </div>
                      </div>
                      <p className="text-[11px] text-[rgb(var(--text-muted))]">
                        {formatDateTime(item.createdAt)}
                      </p>
                    </div>

                    {/* pickup person */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3
                      p-3 rounded-xl bg-[rgba(var(--primary),0.05)]
                      border border-[rgb(var(--border))]">
                      <QueueRow icon={<FaUser />} label="Pickup person"
                        value={`${item.pickupPerson?.name} (${item.pickupPerson?.relation})`} />
                      <QueueRow icon={<FaPhone />} label="Registered mobile"
                        value={item.pickupPerson?.mobile} />
                      <QueueRow icon={<FaIdCard />} label="Pickup type"
                        value={item.selectedContactType} />
                    </div>

                    {item.status === "request_created" && isActive && (
                      <div className="pt-3 border-t border-[rgb(var(--border))] flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs text-[rgb(var(--text-muted))]">
                          Parent submitted this request. Approve to generate the OTP.
                        </p>
                        <button
                          onClick={() =>
                            runAction(
                              item._id,
                              "approve",
                              {},
                              "Pickup approved. OTP generated."
                            )
                          }
                          disabled={busyId === item._id}
                          className="px-4 py-2 bg-[rgb(var(--primary))]
                            text-white rounded-lg text-xs font-semibold
                            hover:opacity-90 disabled:opacity-40"
                        >
                          Approve &amp; Generate OTP
                        </button>
                      </div>
                    )}

                    {item.pickupPerson?.photo?.url && (
                      <img src={item.pickupPerson.photo.url}
                        alt="pickup person"
                        className="h-28 rounded-xl object-cover border border-[rgb(var(--border))]" />
                    )}

                    {item.blockReason && (
                      <p className="text-xs text-red-600 bg-red-50
                        border border-red-100 rounded-lg px-3 py-2">
                        {item.blockReason}
                      </p>
                    )}

                    {/* security controls */}
                    {access.canOperateGate && isActive && (
                      <div className="pt-3 border-t border-[rgb(var(--border))]
                        flex flex-wrap items-end gap-3">
                        {!isVerified ? (
                          <>
                            <div className="flex-1 min-w-[180px]">
                              <label className="text-xs font-semibold
                                text-[rgb(var(--text-muted))] mb-1 block">
                                Enter 4-digit OTP from pickup person
                              </label>
                              <input
                                value={otpValues[item._id] || ""}
                                onChange={(e) =>
                                  setOtpValues((prev) => ({
                                    ...prev,
                                    [item._id]: e.target.value
                                      .replace(/\D/g, "")
                                      .slice(0, 4),
                                  }))
                                }
                                inputMode="numeric"
                                placeholder="0000"
                                className="w-full tracking-[0.35em] text-center
                                  text-lg font-bold px-3 py-2 rounded-lg
                                  border border-[rgb(var(--border))]
                                  bg-[rgb(var(--bg))] text-[rgb(var(--text))]
                                  outline-none focus:ring-2
                                  focus:ring-[rgb(var(--primary))]"
                              />
                            </div>
                            <div className="flex-1 min-w-[180px]">
                              <label className="text-xs font-semibold
                                text-[rgb(var(--text-muted))] mb-1 block">
                                Pickup person Government ID number
                              </label>
                              <input
                                value={idValues[item._id] || ""}
                                onChange={(e) =>
                                  setIdValues((prev) => ({
                                    ...prev,
                                    [item._id]: e.target.value.toUpperCase(),
                                  }))
                                }
                                placeholder="Aadhaar / PAN / DL / Voter ID"
                                className="w-full px-3 py-2 rounded-lg
                                  border border-[rgb(var(--border))]
                                  bg-[rgb(var(--bg))] text-[rgb(var(--text))]
                                  outline-none focus:ring-2
                                  focus:ring-[rgb(var(--primary))]"
                              />
                            </div>
                          </>
                        ) : (
                          <div className="flex-1 flex items-center gap-2
                            text-xs font-semibold text-green-600">
                            <FaCheckCircle size={14} />
                            {item.status === "handover_confirmed"
                              ? "Teacher handover confirmed — exit pending"
                              : "OTP verified — teacher handover pending"}
                          </div>
                        )}

                        <div className="flex flex-wrap gap-2">
                          {!isVerified && (
                            <button
                              onClick={() => verifyOtp(item)}
                              disabled={busyId === item._id ||
                                (otpValues[item._id] || "").length !== 4 ||
                                !(idValues[item._id] || "").trim()}
                              className="px-4 py-2 bg-[rgb(var(--primary))]
                                text-white rounded-lg text-xs font-semibold
                                hover:opacity-90 disabled:opacity-40"
                            >
                              Verify &amp; Allow Entry
                            </button>
                          )}
                          {isVerified && item.status === "awaiting_teacher_handover" && (
                            <button
                              onClick={() =>
                                runAction(
                                  item._id,
                                  "teacher-handover",
                                  {},
                                  "Teacher handover confirmed."
                                )
                              }
                              disabled={busyId === item._id}
                              className="px-4 py-2 bg-[rgb(var(--primary))]
                                text-white rounded-lg text-xs font-semibold
                                hover:opacity-90 disabled:opacity-40"
                            >
                              Confirm Teacher Handover
                            </button>
                          )}
                          {isVerified && item.status === "handover_confirmed" && (
                            <button
                              onClick={() =>
                                runAction(
                                  item._id,
                                  "release",
                                  {},
                                  "Exit confirmed. Pickup completed."
                                )
                              }
                              disabled={busyId === item._id}
                              className="px-4 py-2 bg-green-500 text-white
                                rounded-lg text-xs font-semibold
                                hover:opacity-90 disabled:opacity-40"
                            >
                              Confirm Exit
                            </button>
                          )}
                          <button
                            onClick={() => setMismatchId(item._id)}
                            disabled={busyId === item._id}
                            className="px-4 py-2 bg-red-50 text-red-500
                              rounded-lg text-xs font-semibold
                              hover:opacity-80 disabled:opacity-40"
                          >
                            Person Mismatch
                          </button>
                        </div>
                      </div>
                    )}

                    {item.otpAttempts > 0 && (
                      <p className="text-[11px] text-red-500">
                        Failed OTP attempts: {item.otpAttempts}/3
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </>
      ) : (
        /* CONTACTS */
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <select
              value={contactStudentId}
              onChange={(e) => setContactStudentId(e.target.value)}
              className="flex-1 min-w-[200px] px-3 py-2 rounded-lg
                border border-[rgb(var(--border))] bg-[rgb(var(--bg))]
                text-sm text-[rgb(var(--text))] outline-none"
            >
              <option value="">All students</option>
              {students.map((student) => (
                <option key={student._id} value={student._id}>
                  {student.firstName} {student.lastName} · {student.studentId || "—"}
                </option>
              ))}
            </select>
            <button
              onClick={openContactForm}
              className="flex items-center gap-1.5 px-4 py-2
                bg-[rgb(var(--primary))] text-white rounded-lg
                text-xs font-semibold hover:opacity-90"
            >
              <FaPlus size={11} /> Add Contact
            </button>
          </div>

          {contacts.length === 0 ? (
            <div className="text-center py-10 bg-[rgb(var(--surface))]
              border border-[rgb(var(--border))] rounded-2xl">
              <FaUserCheck size={28}
                className="mx-auto mb-3 text-[rgb(var(--text-muted))]" />
              <p className="text-sm text-[rgb(var(--text-muted))]">
                No saved pickup contacts. Father and mother come from the student profile.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {contacts.map((contact) => (
                <div key={contact._id}
                  className="flex flex-wrap items-center gap-3
                    bg-[rgb(var(--surface))] border border-[rgb(var(--border))]
                    rounded-xl p-3">
                  <div className="w-10 h-10 rounded-lg overflow-hidden
                    border border-[rgb(var(--border))] bg-[rgb(var(--bg))]
                    flex items-center justify-center shrink-0">
                    {contact.photo?.url ? (
                      <img src={contact.photo.url} alt={contact.name}
                        className="w-full h-full object-cover" />
                    ) : (
                      <FaUser size={16} className="text-[rgb(var(--text-muted))]" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-[rgb(var(--text))]">
                      {contact.name} · {contact.relation}
                    </p>
                    <p className="text-[11px] text-[rgb(var(--text-muted))]">
                      {contact.studentId?.firstName} {contact.studentId?.lastName} ·{" "}
                      {contact.mobile} · {contact.slot}
                    </p>
                  </div>
                  <span className={`px-2 py-0.5 rounded-full text-[10px]
                    font-semibold border ${toneClass(
                      contact.approvalStatus === "Approved" ? "green" : "gray"
                    )}`}>
                    {contact.approvalStatus}
                  </span>
                  <button onClick={() => toggleContact(contact)}
                    disabled={busyId === contact._id}
                    className="px-3 py-1.5 rounded-lg border
                      border-[rgb(var(--border))] text-[11px] font-semibold
                      hover:bg-[rgba(var(--primary),0.06)] disabled:opacity-40">
                    {contact.approvalStatus === "Approved"
                      ? "Disable"
                      : "Approve"}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* MISMATCH MODAL */}
      {mismatchId && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center
          z-[75] p-4">
          <div className="bg-[rgb(var(--surface))] text-[rgb(var(--text))]
            rounded-2xl shadow-2xl w-full max-w-sm p-6">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-base font-semibold">Report pickup mismatch</h3>
              <button onClick={() => setMismatchId(null)}
                className="text-[rgb(var(--text-muted))] hover:text-red-400">
                <FaTimes size={16} />
              </button>
            </div>
            <p className="text-xs text-[rgb(var(--text-muted))] mb-4">
              The person at the gate does not match the approved pickup contact.
              Entry and release will be blocked and the parent will be alerted.
            </p>
            <button
              onClick={async () => {
                const result = await runAction(
                  mismatchId,
                  "mismatch",
                  {},
                  "Mismatch recorded. Parent alerted."
                );
                if (result) setMismatchId(null);
              }}
              disabled={busyId === mismatchId}
              className="w-full px-4 py-2 bg-red-500 text-white rounded-lg
                text-sm font-semibold disabled:opacity-40"
            >
              Confirm mismatch &amp; block pickup
            </button>
          </div>
        </div>
      )}

      {/* CONTACT FORM */}
      {showContactForm && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center
          z-[75] p-4 overflow-y-auto">
          <div className="bg-[rgb(var(--surface))] text-[rgb(var(--text))]
            rounded-2xl shadow-2xl w-full max-w-md max-h-[94vh] overflow-y-auto">
            <div className="flex items-center justify-between px-6 py-4
              border-b border-[rgb(var(--border))]">
              <h3 className="text-base font-semibold">Add pickup contact</h3>
              <button onClick={() => setShowContactForm(false)}
                className="text-[rgb(var(--text-muted))] hover:text-red-400">
                <FaTimes size={16} />
              </button>
            </div>
            <div className="px-6 py-5 space-y-3">
              <Field label="Student">
                <select
                  value={contactForm.studentId}
                  onChange={(e) =>
                    setContactForm((prev) => ({
                      ...prev,
                      studentId: e.target.value,
                    }))
                  }
                  className="w-full px-3 py-2 rounded-lg border
                    border-[rgb(var(--border))] bg-[rgb(var(--bg))]
                    text-sm outline-none"
                >
                  {students.map((student) => (
                    <option key={student._id} value={student._id}>
                      {student.firstName} {student.lastName} · {student.studentId}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Slot">
                <select
                  value={contactForm.slot}
                  onChange={(e) =>
                    setContactForm((prev) => ({
                      ...prev,
                      slot: e.target.value,
                      relation:
                        e.target.value === "Father" || e.target.value === "Mother"
                          ? e.target.value
                          : "Guardian",
                    }))
                  }
                  className="w-full px-3 py-2 rounded-lg border
                    border-[rgb(var(--border))] bg-[rgb(var(--bg))]
                    text-sm outline-none"
                >
                  <option value="Father">Father</option>
                  <option value="Mother">Mother</option>
                  <option value="Guardian1">Guardian 1</option>
                  <option value="Guardian2">Guardian 2</option>
                </select>
              </Field>
              <Field label="Name">
                <input value={contactForm.name}
                  onChange={(e) =>
                    setContactForm((prev) => ({ ...prev, name: e.target.value }))
                  }
                  className="w-full px-3 py-2 rounded-lg border
                    border-[rgb(var(--border))] bg-[rgb(var(--bg))]
                    text-sm outline-none" />
              </Field>
              <Field label="Relationship">
                <input value={contactForm.relation}
                  onChange={(e) =>
                    setContactForm((prev) => ({
                      ...prev,
                      relation: e.target.value,
                    }))
                  }
                  className="w-full px-3 py-2 rounded-lg border
                    border-[rgb(var(--border))] bg-[rgb(var(--bg))]
                    text-sm outline-none" />
              </Field>
              <Field label="Registered mobile">
                <input value={contactForm.mobile}
                  onChange={(e) =>
                    setContactForm((prev) => ({
                      ...prev,
                      mobile: e.target.value,
                    }))
                  }
                  inputMode="tel"
                  className="w-full px-3 py-2 rounded-lg border
                    border-[rgb(var(--border))] bg-[rgb(var(--bg))]
                    text-sm outline-none" />
              </Field>
              <Field label="Photo (optional)">
                <input type="file" accept="image/*"
                  onChange={(e) =>
                    setContactForm((prev) => ({
                      ...prev,
                      photo: e.target.files?.[0] || null,
                    }))
                  }
                  className="text-xs" />
              </Field>
            </div>
            <div className="flex justify-end gap-3 px-6 py-4
              border-t border-[rgb(var(--border))]">
              <button onClick={() => setShowContactForm(false)}
                className="px-4 py-2 rounded-lg border
                  border-[rgb(var(--border))] text-sm">
                Cancel
              </button>
              <button onClick={saveContact} disabled={busyId === "contact-form"}
                className="px-4 py-2 bg-[rgb(var(--primary))] text-white
                  rounded-lg text-sm font-semibold disabled:opacity-40">
                Save contact
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const QueueRow = ({ icon, label, value }) => (
  <div className="flex items-start gap-2 min-w-0">
    <span className="text-[rgb(var(--primary))] mt-0.5 shrink-0">{icon}</span>
    <div className="min-w-0">
      <p className="text-[10px] uppercase tracking-wide
        text-[rgb(var(--text-muted))]">
        {label}
      </p>
      <p className="text-xs font-semibold break-all">{value || "—"}</p>
    </div>
  </div>
);

const Field = ({ label, children }) => (
  <div>
    <label className="text-xs font-semibold text-[rgb(var(--text-muted))]
      mb-1 block">
      {label}
    </label>
    {children}
  </div>
);

export default StaffStudentPickup;
