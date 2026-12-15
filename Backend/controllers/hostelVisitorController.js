import Hostel from "../models/hostel.js";
import HostelResident from "../models/hostelResident.js";
import HostelVisitor from "../models/hostelVisitor.js";
import Student from "../models/student.js";
import { uploadToCloudinary } from "../utils/uploadToCloudinary.js";
import { createNotificationHelper } from "./notificationController.js";

const getSchoolId = (req) => req.user?.school_id;

const resolveActor = (user = {}) => ({
  userId: user._id || user.id || user.staff_id || user.teacher_id || null,
  name: user.name || user.username || user.email || "Staff",
  role: user.role || "",
});

const populateVisitor = (query) =>
  query
    .populate("hostelId", "name code type wardenName wardenPhone")
    .populate({
      path: "residentId",
      select: "bedNumber status roomId hostelId studentId",
      populate: [
        {
          path: "studentId",
          select: "firstName lastName studentId",
        },
        { path: "roomId", select: "roomNumber floor" },
      ],
    })
    .populate("studentId", "firstName lastName studentId");


const normPhone = (p) => String(p || "").replace(/\D/g, "");
const normName = (n) =>
  String(n || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");

/** Match visitor against student's registered father/mother/guardian */
const matchRegisteredGuardian = (student, visitorName, phone) => {
  if (!student) return { matched: false, relation: "" };
  const contacts = [
    { role: "Father", name: student.fatherName, phone: student.fatherMobile },
    { role: "Mother", name: student.motherName, phone: student.motherMobile },
    {
      role: "Guardian",
      name: student.guardianName,
      phone: student.guardianMobile,
    },
  ];
  const vp = normPhone(phone);
  const vn = normName(visitorName);
  for (const c of contacts) {
    const cn = normName(c.name);
    const cp = normPhone(c.phone);
    if (!cn && !cp) continue;
    const phoneMatch =
      cp &&
      vp &&
      (cp === vp ||
        cp.slice(-10) === vp.slice(-10) ||
        vp.endsWith(cp.slice(-10)) ||
        cp.endsWith(vp.slice(-10)));
    const nameMatch =
      cn && vn && (cn === vn || cn.includes(vn) || vn.includes(cn));
    if (phoneMatch || nameMatch) {
      return { matched: true, relation: c.role };
    }
  }
  return { matched: false, relation: "" };
};

const uploadVisitorPhoto = async (req) => {
  const file = req.file || req.files?.photo?.[0] || null;
  if (!file) return null;
  const uploaded = await uploadToCloudinary(file, "hostel/visitors");
  return {
    url: uploaded.url,
    public_id: uploaded.public_id,
    type: uploaded.type || file.mimetype,
  };
};

/* ---------------- LIST ---------------- */
export const getVisitors = async (req, res, next) => {
  try {
    const schoolId = getSchoolId(req);
    if (!schoolId) {
      return res.status(403).json({
        success: false,
        message: "School not identified.",
      });
    }

    const { search, status, hostelId } = req.query;
    const filter = { schoolId };

    if (status && status !== "all") filter.status = status;

    if (hostelId) filter.hostelId = hostelId;

    let visitors = await populateVisitor(
      HostelVisitor.find(filter).sort({ createdAt: -1 }),
    ).lean();

    if (search?.trim()) {
      const q = search.trim().toLowerCase();
      visitors = visitors.filter((v) => {
        const student = v.studentId || v.residentId?.studentId || null;
        const studentName = `${student?.firstName || ""} ${student?.lastName || ""}`
          .trim()
          .toLowerCase();
        return (
          v.visitorName?.toLowerCase().includes(q) ||
          v.phone?.toLowerCase().includes(q) ||
          v.whomVisiting?.toLowerCase().includes(q) ||
          v.purpose?.toLowerCase().includes(q) ||
          v.idProofNumber?.toLowerCase().includes(q) ||
          v.hostelId?.name?.toLowerCase().includes(q) ||
          studentName.includes(q) ||
          student?.studentId?.toLowerCase().includes(q)
        );
      });
    }

    return res.json({ success: true, data: visitors });
  } catch (error) {
    next(error);
  }
};

/* ---------------- CREATE (parent request — no photo, no hostel module) ---------------- */
export const createParentVisitorRequest = async (req, res, next) => {
  try {
    const schoolId = getSchoolId(req);
    if (!schoolId) {
      return res.status(403).json({
        success: false,
        message: "School not identified.",
      });
    }

    const isParent =
      req.user?.role === "student_admin" &&
      (req.user?.loginAs === "parent" || !req.user?.loginAs);
    if (!isParent) {
      return res.status(403).json({
        success: false,
        message: "Only parents can submit hostel visit requests.",
      });
    }

    const studentId = req.user?.student_id;
    if (!studentId) {
      return res.status(400).json({
        success: false,
        message: "Student not linked to this account.",
      });
    }

    const { visitorName, phone, purpose, visitDate } = req.body;

    if (!String(visitorName || "").trim()) {
      return res.status(400).json({
        success: false,
        message: "Visitor name is required.",
      });
    }

    const resident = await HostelResident.findOne({
      schoolId,
      studentId,
      status: "Active",
    }).populate("studentId", "firstName lastName studentId");

    if (!resident) {
      return res.status(400).json({
        success: false,
        message: "Your child is not an active hostel resident.",
      });
    }

    const resolvedWhom = resident.studentId
      ? `${resident.studentId.firstName || ""} ${resident.studentId.lastName || ""}`.trim()
      : "";

    const submittedBy = resolveActor(req.user);
    const notes = visitDate ? `Requested visit date: ${visitDate}` : "";

    const visitor = await HostelVisitor.create({
      schoolId,
      hostelId: resident.hostelId,
      visitorName: String(visitorName).trim(),
      phone: String(phone || "").trim(),
      purpose: String(purpose || "").trim(),
      whomVisiting: resolvedWhom,
      visitorRelation: "Parent",
      isRegisteredContact: true,
      matchedRelation: "Parent",
      residentId: resident._id,
      studentId,
      photo: { url: "", public_id: "", type: "" },
      status: "Pending",
      checkInAt: null,
      submittedBy,
      notes,
    });

    try {
      await createNotificationHelper({
        title: "Parent hostel visit request",
        message: `${visitor.visitorName} requested a visit for ${resolvedWhom || "a hostel resident"}.`,
        notificationType: "general",
        schoolId,
        createdBy: submittedBy.userId,
        targets: [
          { type: "role", roles: ["school_admin"] },
          { type: "role", roles: ["staff_admin"] },
        ],
      });
    } catch (notifyErr) {
      console.error("Parent visitor notify failed:", notifyErr.message);
    }

    const data = await populateVisitor(HostelVisitor.findById(visitor._id)).lean();

    return res.status(201).json({
      success: true,
      message: "Visit request submitted for warden approval.",
      data,
    });
  } catch (error) {
    next(error);
  }
};

/* ---------------- CREATE (guard submits for approval) ---------------- */
export const createVisitor = async (req, res, next) => {
  try {
    const schoolId = getSchoolId(req);
    if (!schoolId) {
      return res.status(403).json({
        success: false,
        message: "School not identified.",
      });
    }

    const {
      hostelId,
      visitorName,
      phone,
      idProofType,
      idProofNumber,
      purpose,
      whomVisiting,
      residentId,
      notes,
      visitorRelation: relationRaw,
    } = req.body;

    const normalizedPhone = String(phone || "").trim();
    const normalizedIdProofNumber = String(idProofNumber || "").trim();
    const normalizedIdProofType = String(idProofType || "").trim() || "Other";

    if (!hostelId) {
      return res.status(400).json({
        success: false,
        message: "Hostel is required.",
      });
    }
    if (!String(visitorName || "").trim()) {
      return res.status(400).json({
        success: false,
        message: "Visitor name is required.",
      });
    }
    if (!/^\d{10}$/.test(normalizedPhone)) {
      return res.status(400).json({
        success: false,
        message: "A valid 10-digit mobile number is required.",
      });
    }
    if (!normalizedIdProofNumber) {
      return res.status(400).json({
        success: false,
        message: "ID proof number is required.",
      });
    }

    const photo = await uploadVisitorPhoto(req);
    if (!photo?.url) {
      return res.status(400).json({
        success: false,
        message: "Live visitor photo is required.",
      });
    }

    const hostel = await Hostel.findOne({ _id: hostelId, schoolId });
    if (!hostel) {
      return res.status(404).json({
        success: false,
        message: "Hostel not found.",
      });
    }

    let studentId = null;
    let resolvedWhom = String(whomVisiting || "").trim();
    let studentDoc = null;

    if (residentId) {
      const resident = await HostelResident.findOne({
        _id: residentId,
        schoolId,
        status: "Active",
      }).populate(
        "studentId",
        "firstName lastName studentId fatherName fatherMobile motherName motherMobile guardianName guardianMobile",
      );

      if (!resident) {
        return res.status(404).json({
          success: false,
          message: "Active resident not found.",
        });
      }
      if (String(resident.hostelId) !== String(hostelId)) {
        return res.status(400).json({
          success: false,
          message: "Selected resident does not belong to this hostel.",
        });
      }
      studentId = resident.studentId?._id || resident.studentId;
      studentDoc = resident.studentId || null;
      if (!resolvedWhom && resident.studentId) {
        resolvedWhom =
          `${resident.studentId.firstName || ""} ${resident.studentId.lastName || ""}`.trim();
      }
    }

    if (!studentDoc && studentId) {
      studentDoc = await Student.findById(studentId)
        .select(
          "firstName lastName studentId fatherName fatherMobile motherName motherMobile guardianName guardianMobile",
        )
        .lean();
    }

    const declaredRelation =
      String(relationRaw || "").toLowerCase() === "parent"
        ? "Parent"
        : "Other";

    const match = matchRegisteredGuardian(studentDoc, visitorName, normalizedPhone);

    const isParentVisit = declaredRelation === "Parent" || match.matched === true;

    // Resident is mandatory for all gate entries (verification + audit context).
    if (!studentId) {
      return res.status(400).json({
        success: false,
        message:
          "Select the resident/student being visited. This is required for both parent and new visitor entries.",
      });
    }

    const status = isParentVisit ? "Pending" : "PendingParentAuth";
    const submittedBy = resolveActor(req.user);

    const visitor = await HostelVisitor.create({
      schoolId,
      hostelId,
      visitorName: String(visitorName).trim(),
      phone: normalizedPhone,
      idProofType: normalizedIdProofType,
      idProofNumber: normalizedIdProofNumber,
      purpose: String(purpose || "").trim(),
      whomVisiting: resolvedWhom,
      visitorRelation: isParentVisit ? "Parent" : "Other",
      isRegisteredContact: !!match.matched,
      matchedRelation: match.relation || (isParentVisit ? "Parent" : ""),
      residentId: residentId || null,
      studentId,
      photo,
      status,
      checkInAt: null,
      submittedBy,
      notes: String(notes || "").trim(),
    });

    try {
      if (status === "PendingParentAuth" && studentId) {
        await createNotificationHelper({
          title: "Authorize hostel visitor",
          message: `${visitor.visitorName} wants to visit your child at ${hostel.name}. Please authorize or reject this visitor.`,
          notificationType: "general",
          schoolId,
          createdBy: submittedBy.userId,
          targets: [{ type: "student", studentId }],
        });
      } else {
        await createNotificationHelper({
          title: "Hostel visitor approval needed",
          message: `${visitor.visitorName} (parent/guardian) is waiting at the gate for ${hostel.name}. Review and approve or reject entry.`,
          notificationType: "general",
          schoolId,
          createdBy: submittedBy.userId,
          targets: [
            { type: "role", roles: ["school_admin"] },
            { type: "role", roles: ["staff_admin"] },
          ],
        });
      }
    } catch (notifyErr) {
      console.error("Visitor approval notify failed:", notifyErr.message);
    }

    const data = await populateVisitor(HostelVisitor.findById(visitor._id)).lean();

    return res.status(201).json({
      success: true,
      message:
        status === "PendingParentAuth"
          ? "Visitor request sent to parent for authorization."
          : "Visitor request submitted for warden approval.",
      data,
    });
  } catch (error) {
    next(error);
  }
};

/* ---------------- APPROVE (warden — grants entry) ---------------- */
export const approveVisitor = async (req, res, next) => {
  try {
    const schoolId = getSchoolId(req);
    const { id } = req.params;

    const visitor = await HostelVisitor.findOne({ _id: id, schoolId });
    if (!visitor) {
      return res.status(404).json({
        success: false,
        message: "Visitor record not found.",
      });
    }
    if (visitor.status === "PendingParentAuth") {
      return res.status(400).json({
        success: false,
        message:
          "This visitor is waiting for parent authorization. Warden can approve only after the parent authorizes.",
      });
    }
    if (visitor.status !== "Pending") {
      return res.status(400).json({
        success: false,
        message: "Only pending visitor requests can be approved.",
      });
    }

    const reviewer = resolveActor(req.user);
    visitor.status = "CheckedIn";
    visitor.checkInAt = new Date();
    visitor.reviewedBy = reviewer;
    visitor.reviewedAt = new Date();
    visitor.approvedByName = reviewer.name;
    visitor.rejectionReason = "";
    await visitor.save();

    const data = await populateVisitor(HostelVisitor.findById(visitor._id)).lean();

    return res.json({
      success: true,
      message: "Visitor approved. Entry granted.",
      data,
    });
  } catch (error) {
    next(error);
  }
};

/* ---------------- REJECT ---------------- */
export const rejectVisitor = async (req, res, next) => {
  try {
    const schoolId = getSchoolId(req);
    const { id } = req.params;
    const reason = String(req.body?.reason || req.body?.rejectionReason || "").trim();

    if (!reason) {
      return res.status(400).json({
        success: false,
        message: "Please provide a reason for rejection.",
      });
    }

    const visitor = await HostelVisitor.findOne({ _id: id, schoolId });
    if (!visitor) {
      return res.status(404).json({
        success: false,
        message: "Visitor record not found.",
      });
    }
    if (!["Pending", "PendingParentAuth"].includes(visitor.status)) {
      return res.status(400).json({
        success: false,
        message: "Only pending visitor requests can be rejected.",
      });
    }

    const reviewer = resolveActor(req.user);
    visitor.status = "Rejected";
    visitor.reviewedBy = reviewer;
    visitor.reviewedAt = new Date();
    visitor.rejectionReason = reason;
    visitor.rejectedByRole = "warden";
    visitor.approvedByName = "";
    await visitor.save();

    const data = await populateVisitor(HostelVisitor.findById(visitor._id)).lean();

    return res.json({
      success: true,
      message: "Visitor request rejected.",
      data,
    });
  } catch (error) {
    next(error);
  }
};

/* ---------------- UPDATE (pending / checked-in only) ---------------- */
export const updateVisitor = async (req, res, next) => {
  try {
    const schoolId = getSchoolId(req);
    const { id } = req.params;

    const visitor = await HostelVisitor.findOne({ _id: id, schoolId });
    if (!visitor) {
      return res.status(404).json({
        success: false,
        message: "Visitor record not found.",
      });
    }

    if (["CheckedOut", "Rejected"].includes(visitor.status)) {
      return res.status(400).json({
        success: false,
        message: "Cannot edit a checked-out or rejected visitor.",
      });
    }

    const fields = [
      "visitorName",
      "phone",
      "idProofType",
      "idProofNumber",
      "purpose",
      "whomVisiting",
      "notes",
    ];
    for (const key of fields) {
      if (req.body[key] !== undefined) {
        visitor[key] =
          typeof req.body[key] === "string"
            ? req.body[key].trim()
            : req.body[key];
      }
    }

    if (req.body.hostelId) {
      const hostel = await Hostel.findOne({
        _id: req.body.hostelId,
        schoolId,
      });
      if (!hostel) {
        return res.status(404).json({
          success: false,
          message: "Hostel not found.",
        });
      }
      visitor.hostelId = req.body.hostelId;
    }

    if (req.body.residentId !== undefined) {
      if (!req.body.residentId) {
        visitor.residentId = null;
        visitor.studentId = null;
      } else {
        const resident = await HostelResident.findOne({
          _id: req.body.residentId,
          schoolId,
          status: "Active",
        }).populate("studentId", "firstName lastName");
        if (!resident) {
          return res.status(404).json({
            success: false,
            message: "Active resident not found.",
          });
        }
        if (String(resident.hostelId) !== String(visitor.hostelId)) {
          return res.status(400).json({
            success: false,
            message: "Selected resident does not belong to this hostel.",
          });
        }
        visitor.residentId = resident._id;
        visitor.studentId = resident.studentId?._id || resident.studentId;
        if (!visitor.whomVisiting && resident.studentId) {
          visitor.whomVisiting =
            `${resident.studentId.firstName || ""} ${resident.studentId.lastName || ""}`.trim();
        }
      }
    }

    const photo = await uploadVisitorPhoto(req);
    if (photo?.url) visitor.photo = photo;

    await visitor.save();
    const data = await populateVisitor(HostelVisitor.findById(visitor._id)).lean();

    return res.json({
      success: true,
      message: "Visitor updated successfully.",
      data,
    });
  } catch (error) {
    next(error);
  }
};

/* ---------------- CHECK-OUT ---------------- */
export const checkoutVisitor = async (req, res, next) => {
  try {
    const schoolId = getSchoolId(req);
    const { id } = req.params;

    const visitor = await HostelVisitor.findOne({ _id: id, schoolId });
    if (!visitor) {
      return res.status(404).json({
        success: false,
        message: "Visitor record not found.",
      });
    }
    if (visitor.status !== "CheckedIn") {
      return res.status(400).json({
        success: false,
        message: "Only checked-in visitors can be checked out.",
      });
    }

    visitor.status = "CheckedOut";
    visitor.checkOutAt = new Date();
    await visitor.save();

    const data = await populateVisitor(HostelVisitor.findById(visitor._id)).lean();

    return res.json({
      success: true,
      message: "Visitor checked out successfully.",
      data,
    });
  } catch (error) {
    next(error);
  }
};

/* ---------------- DELETE (disabled: visitor logs are immutable) ---------------- */
export const deleteVisitor = async (req, res) => {
  return res.status(403).json({
    success: false,
    message:
      "Visitor logs are immutable and cannot be deleted. Use checkout/rejection records for audit history.",
  });
};


/* ---------------- PARENT: list pending authorizations ---------------- */
export const getParentPendingVisitorAuth = async (req, res, next) => {
  try {
    const schoolId = getSchoolId(req);
    const studentId = req.user?.student_id;
    const isParent =
      req.user?.role === "student_admin" &&
      (req.user?.loginAs === "parent" || !req.user?.loginAs);

    if (!isParent) {
      return res.status(403).json({
        success: false,
        message: "Only parents can view visitor authorizations.",
      });
    }
    if (!schoolId || !studentId) {
      return res.status(400).json({
        success: false,
        message: "Student not linked to this account.",
      });
    }

    const visitors = await populateVisitor(
      HostelVisitor.find({
        schoolId,
        studentId,
        status: "PendingParentAuth",
      }).sort({ createdAt: -1 }),
    ).lean();

    return res.json({ success: true, data: visitors });
  } catch (error) {
    next(error);
  }
};

/* ---------------- PARENT: authorize → send to warden ---------------- */
export const parentAuthorizeVisitor = async (req, res, next) => {
  try {
    const schoolId = getSchoolId(req);
    const studentId = req.user?.student_id;
    const { id } = req.params;
    const isParent =
      req.user?.role === "student_admin" &&
      (req.user?.loginAs === "parent" || !req.user?.loginAs);

    if (!isParent) {
      return res.status(403).json({
        success: false,
        message: "Only parents can authorize visitors.",
      });
    }

    const visitor = await HostelVisitor.findOne({
      _id: id,
      schoolId,
      studentId,
      status: "PendingParentAuth",
    });
    if (!visitor) {
      return res.status(404).json({
        success: false,
        message: "Pending visitor authorization not found.",
      });
    }

    const actor = resolveActor(req.user);
    visitor.status = "Pending";
    visitor.parentAuthBy = actor;
    visitor.parentAuthAt = new Date();
    visitor.parentAuthNote = String(req.body?.note || "").trim();
    await visitor.save();

    try {
      const hostel = await Hostel.findById(visitor.hostelId).select("name");
      await createNotificationHelper({
        title: "Parent authorized hostel visitor",
        message: `${visitor.visitorName} was authorized by parent for ${hostel?.name || "hostel"}. Awaiting warden approval.`,
        notificationType: "general",
        schoolId,
        createdBy: actor.userId,
        targets: [
          { type: "role", roles: ["school_admin"] },
          { type: "role", roles: ["staff_admin"] },
        ],
      });
    } catch (notifyErr) {
      console.error("Parent authorize notify failed:", notifyErr.message);
    }

    const data = await populateVisitor(HostelVisitor.findById(visitor._id)).lean();
    return res.json({
      success: true,
      message: "Visitor authorized. Sent to warden for approval.",
      data,
    });
  } catch (error) {
    next(error);
  }
};

/* ---------------- PARENT: reject → straight reject ---------------- */
export const parentRejectVisitor = async (req, res, next) => {
  try {
    const schoolId = getSchoolId(req);
    const studentId = req.user?.student_id;
    const { id } = req.params;
    const reason = String(
      req.body?.reason || req.body?.rejectionReason || "Parent did not authorize",
    ).trim();
    const isParent =
      req.user?.role === "student_admin" &&
      (req.user?.loginAs === "parent" || !req.user?.loginAs);

    if (!isParent) {
      return res.status(403).json({
        success: false,
        message: "Only parents can reject visitor authorization.",
      });
    }

    const visitor = await HostelVisitor.findOne({
      _id: id,
      schoolId,
      studentId,
      status: "PendingParentAuth",
    });
    if (!visitor) {
      return res.status(404).json({
        success: false,
        message: "Pending visitor authorization not found.",
      });
    }

    const actor = resolveActor(req.user);
    visitor.status = "Rejected";
    visitor.parentAuthBy = actor;
    visitor.parentAuthAt = new Date();
    visitor.reviewedBy = actor;
    visitor.reviewedAt = new Date();
    visitor.rejectionReason = reason;
    visitor.rejectedByRole = "parent";
    visitor.approvedByName = "";
    await visitor.save();

    const data = await populateVisitor(HostelVisitor.findById(visitor._id)).lean();
    return res.json({
      success: true,
      message: "Visitor authorization rejected.",
      data,
    });
  } catch (error) {
    next(error);
  }
};
