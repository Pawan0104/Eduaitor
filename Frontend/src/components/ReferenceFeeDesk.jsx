import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { toast } from "react-toastify";
import {
  ArrowLeft,
  Banknote,
  BarChart3,
  Download,
  FileText,
  List,
  RefreshCw,
  Receipt,
  Search,
  ShieldCheck,
  Users,
} from "lucide-react";
import FinanceOfficeShell, {
  FinanceButton,
  FinanceField,
  FinanceModal,
  FinanceStatCard,
  FinanceTable,
  financeFieldClass,
} from "./FinanceOfficeShell";
import {
  ReferenceCollectionManager,
  ReferenceConfirmModal,
  ReferencePanel,
  ReferenceStudentPicker,
  dateValue,
  numeric,
  safeRequest,
  textValue,
} from "./financeReferenceUi";
import { asArray, financeHttp, financeResponseData, money } from "../lib/financeApi";
import { ACADEMIC_SESSION } from "../lib/financeConstants";
import {
  REF_CHEQUE_STATUSES,
  REF_CONCESSION_CATEGORIES,
  REF_FEE_CATEGORIES_SEED,
  REF_FEE_GROUPS_CONFIG,
  REF_FEE_GROUPS_SEED,
  REF_FEE_SETTINGS_SEED,
  REF_FEE_STRUCTURE_SEED,
  REF_FEE_TYPES_SEED,
  REF_FEE_TYPE_GROUPS_SEED,
  REF_INSTALLMENTS_SEED,
  REF_INSTALLMENT_TYPES,
  REF_PAYMENT_MODES,
  REF_REFUND_STATUSES,
  REF_REFUND_TYPES,
  REF_REPORTS,
  REF_STRUCTURE_TYPES,
  buildReferenceInstallments,
} from "../lib/financeReferenceData";
import { nextFinanceId, useFinanceCollection } from "../lib/financeStore";
import {
  backendPaymentMode,
  classLabel,
  classSection,
  downloadCsv,
  studentAdmission,
  studentMobile,
  studentName,
  todayISO,
} from "../lib/financeHelpers";

const DEFAULT_SCREEN = {
  mis: "feemis",
  masters: "installments",
  cheque: "managecheques",
  reports: "reports",
  payment: "installmentpayment",
  concession: "discount",
  refund: "requestedtc",
  voucher: "generatevoucher",
  bulk: "bulkfeepayment",
};

const optionalLabel = (value, fallback = "—") => textValue(value, fallback);

export default function ReferenceFeeDesk({
  embedded = false,
  group: groupProp,
  screen: screenProp,
  onNavigate,
  onExit,
} = {}) {
  const [searchParams, setSearchParams] = useSearchParams();
  const group = embedded
    ? groupProp || "masters"
    : searchParams.get("group") ||
      (searchParams.get("screen") ? "masters" : "masters");
  const screen = embedded
    ? screenProp || DEFAULT_SCREEN[group] || "installments"
    : searchParams.get("screen") || DEFAULT_SCREEN[group] || "installments";

  const [students, setStudents] = useState([]);
  const [classes, setClasses] = useState([]);
  const [receipts, setReceipts] = useState([]);
  const [defaulters, setDefaulters] = useState([]);
  const [loading, setLoading] = useState(true);

  const [installments, setInstallments] = useFinanceCollection(
    "ref-installments",
    REF_INSTALLMENTS_SEED,
  );
  const [categories] = useFinanceCollection(
    "ref-fee-categories",
    REF_FEE_CATEGORIES_SEED,
  );
  const [typeGroups] = useFinanceCollection(
    "ref-fee-type-groups",
    REF_FEE_TYPE_GROUPS_SEED,
  );
  const [feeTypes] = useFinanceCollection("ref-fee-types", REF_FEE_TYPES_SEED);
  const [specialTypes] = useFinanceCollection("ref-special-fee-types", []);
  const [specialAssignments, setSpecialAssignments] = useFinanceCollection(
    "ref-special-assignments",
    [],
  );
  const [bankAccounts] = useFinanceCollection("ref-fee-banks", []);
  const [feeGroups] = useFinanceCollection("ref-fee-groups", REF_FEE_GROUPS_SEED);
  const [structures] = useFinanceCollection(
    "ref-fee-structures",
    REF_FEE_STRUCTURE_SEED,
  );
  const [studentStructures, setStudentStructures] = useFinanceCollection(
    "ref-student-structures",
    [],
  );
  const [cheques] = useFinanceCollection("ref-cheques", []);
  const [concessions] = useFinanceCollection("ref-concessions", []);
  const [studentConcessions, setStudentConcessions] = useFinanceCollection(
    "ref-student-concessions",
    [],
  );
  const [refundRequests, setRefundRequests] = useFinanceCollection(
    "ref-refund-requests",
    [],
  );
  const [adjustments] = useFinanceCollection("ref-fee-adjustments", []);
  const [nullifyAudit, setNullifyAudit] = useFinanceCollection(
    "ref-fee-nullify-audit",
    [],
  );
  const [transportVouchers] = useFinanceCollection(
    "ref-transport-vouchers",
    [],
  );
  const [bulkLogs] = useFinanceCollection("ref-bulk-payment-logs", []);
  const [settingsRows, setSettingsRows] = useFinanceCollection(
    "ref-fee-settings",
    REF_FEE_SETTINGS_SEED,
  );
  const [receiptAudits, setReceiptAudits] = useFinanceCollection(
    "receipt-audits",
    [],
  );

  const feeSettings = settingsRows[0] || REF_FEE_SETTINGS_SEED[0];

  const loadAll = useCallback(async () => {
    setLoading(true);
    const [studentsRes, classesRes, receiptsRes, defaultersRes] =
      await Promise.allSettled([
        financeHttp.get("/students"),
        financeHttp.get("/classes/all"),
        financeHttp.get("/fee-history", { params: { limit: 500 } }),
        financeHttp.get("/fees/defaulters", { params: { limit: 500 } }),
      ]);
    if (studentsRes.status === "fulfilled") {
      setStudents(
        asArray(financeResponseData(studentsRes.value, [])).sort((a, b) => {
          const left = classLabel(a);
          const right = classLabel(b);
          return String(left).localeCompare(String(right), undefined, {
            numeric: true,
          });
        }),
      );
    }
    if (classesRes.status === "fulfilled") {
      setClasses(asArray(financeResponseData(classesRes.value, [])));
    }
    if (receiptsRes.status === "fulfilled") {
      setReceipts(asArray(financeResponseData(receiptsRes.value, [])));
    }
    if (defaultersRes.status === "fulfilled") {
      const data = defaultersRes.value?.data;
      setDefaulters(
        asArray(data?.defaulters ?? data?.data ?? data?.students ?? data),
      );
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const updateSettings = (patch) => {
    setSettingsRows((current) => [
      {
        ...(current[0] || REF_FEE_SETTINGS_SEED[0]),
        ...patch,
        id: current[0]?.id || "ref-fee-settings",
      },
      ...current.slice(1),
    ]);
  };

  const goToScreen = (nextGroup, nextScreen) => {
    if (embedded) {
      onNavigate?.(nextGroup, nextScreen);
      return;
    }
    setSearchParams({
      view: "reference",
      group: nextGroup,
      screen: nextScreen,
    });
  };

  const goToClassic = () => {
    if (embedded) {
      onExit?.();
      return;
    }
    setSearchParams({});
  };

  const groupConfig =
    REF_FEE_GROUPS_CONFIG.find((item) => item.key === group) ||
    REF_FEE_GROUPS_CONFIG[0];
  const screenConfig =
    groupConfig.screens.find((item) => item.key === screen) ||
    groupConfig.screens[0];
  const isFeeMisOverview = group === "mis" && screen === "feemis";

  const cancelledReceiptNos = useMemo(
    () => new Set(receiptAudits.map((row) => String(row.receiptNo))),
    [receiptAudits],
  );
  const activeReceipts = useMemo(
    () => receipts.filter((row) => !cancelledReceiptNos.has(String(row.receiptNo))),
    [receipts, cancelledReceiptNos],
  );

  const exportReport = (filename, headers, rows) => {
    downloadCsv(filename, headers, rows);
    toast.success("Report exported.");
  };

  function InstallmentsScreen() {
    const [confirmRebuild, setConfirmRebuild] = useState(false);
    const fields = [
      { key: "number", label: "Installment No", type: "number", min: 1 },
      { key: "title", label: "Title", required: true, placeholder: "eg: JAN-2026" },
      { key: "startDate", label: "Start Date", type: "date", required: true },
      { key: "endDate", label: "End Date", type: "date", required: true },
      { key: "lastPaymentDate", label: "Last Payment Date", type: "date", required: true },
      { key: "isAdmissionInstallment", label: "Admission Installment", type: "checkbox" },
      { key: "description", label: "Description", type: "textarea" },
    ];
    return (
      <>
        <ReferenceCollectionManager
          title="Fee Installments"
          description="Reference-style monthly installment register with admission installment flag."
          storageKey="ref-installments"
          seed={REF_INSTALLMENTS_SEED}
          idPrefix="ref-inst"
          fields={fields}
          columns={[
            { key: "number", label: "No" },
            { key: "title", label: "Title" },
            { key: "startDate", label: "Start", render: (row) => dateValue(row.startDate) },
            { key: "endDate", label: "End", render: (row) => dateValue(row.endDate) },
            {
              key: "lastPaymentDate",
              label: "Last Date",
              render: (row) => dateValue(row.lastPaymentDate),
            },
            {
              key: "isAdmissionInstallment",
              label: "Admission",
              render: (row) => (row.isAdmissionInstallment ? "Yes" : "No"),
            },
          ]}
          toolbar={[
            <FinanceButton
              key="rebuild"
              variant="secondary"
              onClick={() => setConfirmRebuild(true)}
            >
              Rebuild {ACADEMIC_SESSION}
            </FinanceButton>,
          ]}
        />
        <ReferenceConfirmModal
          open={confirmRebuild}
          title="Rebuild installment register"
          description="The local installment register will be replaced with the standard April–March sequence."
          confirmLabel="Rebuild register"
          onClose={() => setConfirmRebuild(false)}
          onConfirm={() => {
            setInstallments(buildReferenceInstallments(ACADEMIC_SESSION));
            setConfirmRebuild(false);
            toast.success("Installment register rebuilt.");
          }}
        />
      </>
    );
  }

  function FeeCategoryScreen() {
    return (
      <ReferenceCollectionManager
        title="Fee Category"
        description="Categories used by fee types and the class fee structure builder."
        storageKey="ref-fee-categories"
        seed={REF_FEE_CATEGORIES_SEED}
        idPrefix="ref-cat"
        fields={[
          { key: "title", label: "Category", required: true },
          {
            key: "collectionType",
            label: "Collection Type",
            type: "select",
            options: ["One Time", "Recurring"],
            default: "One Time",
            required: true,
          },
          { key: "isDefault", label: "Default Category", type: "checkbox" },
          { key: "isRefundable", label: "Refundable", type: "checkbox" },
        ]}
        columns={[
          { key: "title", label: "Category" },
          {
            key: "collectionType",
            label: "Collection Type",
            render: (row) => row.collectionType || "One Time",
          },
          { key: "isDefault", label: "Default", render: (row) => (row.isDefault ? "Yes" : "No") },
          {
            key: "isRefundable",
            label: "Refundable",
            render: (row) => (row.isRefundable ? "Yes" : "No"),
          },
        ]}
      />
    );
  }

  function FeeTypeGroupScreen() {
    return (
      <ReferenceCollectionManager
        title="Fee Type Group"
        description="Group related fee types for reporting and special type assignment."
        storageKey="ref-fee-type-groups"
        seed={REF_FEE_TYPE_GROUPS_SEED}
        idPrefix="ref-typegroup"
        fields={[
          { key: "title", label: "Group Name", required: true },
          { key: "description", label: "Description", type: "textarea" },
          { key: "status", label: "Status", type: "select", options: ["Active", "Paused"], default: "Active" },
        ]}
        columns={[
          { key: "title", label: "Group" },
          { key: "description", label: "Description" },
          { key: "status", label: "Status" },
        ]}
      />
    );
  }

  function FeeTypeScreen() {
    const fields = [
      { key: "title", label: "Fee Type", required: true },
      {
        key: "type",
        label: "Type",
        type: "select",
        options: REF_INSTALLMENT_TYPES,
        default: "Installment",
        required: true,
      },
      {
        key: "category",
        label: "Category",
        type: "select",
        options: categories.map((row) => row.title),
      },
      { key: "group", label: "Type Group", type: "select", options: typeGroups.map((row) => row.title) },
      { key: "displayName", label: "Display Name" },
      { key: "amount", label: "Default Amount", type: "number", min: 0 },
      { key: "isFeeRefundable", label: "Refundable", type: "checkbox" },
      { key: "isOneTimeDeposit", label: "One-time Deposit", type: "checkbox" },
      { key: "description", label: "Description", type: "textarea" },
    ];
    return (
      <ReferenceCollectionManager
        title="Fee Type"
        description="Installment and extra-charge heads used in the fee structure."
        storageKey="ref-fee-types"
        seed={REF_FEE_TYPES_SEED}
        idPrefix="ref-type"
        fields={fields}
        columns={[
          { key: "title", label: "Fee Type" },
          { key: "type", label: "Type" },
          { key: "category", label: "Category" },
          { key: "amount", label: "Amount", render: (row) => money(row.amount) },
          {
            key: "isFeeRefundable",
            label: "Refundable",
            render: (row) => (row.isFeeRefundable ? "Yes" : "No"),
          },
        ]}
      />
    );
  }

  function SpecialFeeTypeScreen() {
    const fields = [
      { key: "title", label: "Special Fee Type", required: true },
      { key: "displayName", label: "Display Name", required: true },
      { key: "amount", label: "Amount", type: "number", min: 0 },
      { key: "category", label: "Category", type: "select", options: categories.map((row) => row.title) },
      { key: "status", label: "Status", type: "select", options: ["Active", "Paused"], default: "Active" },
      { key: "description", label: "Description", type: "textarea" },
    ];
    return (
      <ReferenceCollectionManager
        title="Special Fee Type"
        description="Create fee heads that can be assigned only to selected students."
        storageKey="ref-special-fee-types"
        idPrefix="ref-special"
        fields={fields}
        columns={[
          { key: "title", label: "Special Type" },
          { key: "amount", label: "Amount", render: (row) => money(row.amount) },
          { key: "status", label: "Status" },
          { key: "description", label: "Description" },
        ]}
        emptyMessage="No special fee types yet. Add one to assign it to students."
      />
    );
  }

  function FeeBankScreen() {
    return (
      <ReferenceCollectionManager
        title="Manage Bank Account"
        description="Bank accounts available for cheque, NEFT and RTGS receipts."
        storageKey="ref-fee-banks"
        idPrefix="ref-bank"
        fields={[
          { key: "bankName", label: "Bank Name", required: true },
          { key: "accountName", label: "Account Name", required: true },
          { key: "accountNumber", label: "Account Number", required: true },
          { key: "ifsc", label: "IFSC" },
          { key: "branch", label: "Branch" },
          { key: "accountType", label: "Account Type", type: "select", options: ["Savings", "Current", "Other"], default: "Savings" },
          { key: "isDefault", label: "Default Account", type: "checkbox" },
        ]}
        columns={[
          { key: "bankName", label: "Bank" },
          { key: "accountName", label: "Account Name" },
          { key: "accountNumber", label: "Account No" },
          { key: "ifsc", label: "IFSC" },
          { key: "branch", label: "Branch" },
        ]}
        emptyMessage="No bank accounts added yet."
      />
    );
  }

  function FeeGroupScreen() {
    return (
      <div className="space-y-4">
        <ReferenceCollectionManager
          title="Create Class Fee Structure"
          description="Fee groups map classes and student type to an installment-wise fee structure."
          storageKey="ref-fee-groups"
          seed={REF_FEE_GROUPS_SEED}
          idPrefix="ref-group"
          fields={[
            { key: "title", label: "Fee Group", required: true },
            { key: "classes", label: "Classes", required: true, placeholder: "6th,7th,8th" },
            { key: "structureType", label: "Structure Type", type: "select", options: REF_STRUCTURE_TYPES, default: "Day Scholar" },
            { key: "description", label: "Description", type: "textarea" },
          ]}
          columns={[
            { key: "title", label: "Fee Group" },
            { key: "classes", label: "Classes" },
            { key: "structureType", label: "Type" },
            { key: "description", label: "Description" },
          ]}
        />
        <ReferenceCollectionManager
          title="Installment-wise Structure Rows"
          description="Attach fee types and amounts to each installment of a fee group."
          storageKey="ref-fee-structures"
          seed={REF_FEE_STRUCTURE_SEED}
          idPrefix="ref-structure"
          fields={[
            {
              key: "groupId",
              label: "Fee Group",
              type: "select",
              required: true,
              options: feeGroups.map((row) => ({ value: row.id, label: row.title })),
            },
            {
              key: "installmentId",
              label: "Installment",
              type: "select",
              required: true,
              options: installments.map((row) => ({ value: row.id, label: row.title })),
            },
            {
              key: "feeTypeId",
              label: "Fee Type",
              type: "select",
              required: true,
              options: feeTypes.map((row) => ({ value: row.id, label: row.title })),
            },
            { key: "amount", label: "Amount", type: "number", min: 0, required: true },
          ]}
          columns={[
            {
              key: "groupId",
              label: "Fee Group",
              render: (row) => feeGroups.find((item) => String(item.id) === String(row.groupId))?.title || "—",
            },
            {
              key: "installmentId",
              label: "Installment",
              render: (row) => installments.find((item) => String(item.id) === String(row.installmentId))?.title || "—",
            },
            {
              key: "feeTypeId",
              label: "Fee Type",
              render: (row) => feeTypes.find((item) => String(item.id) === String(row.feeTypeId))?.title || "—",
            },
            { key: "amount", label: "Amount", render: (row) => money(row.amount) },
          ]}
        />
      </div>
    );
  }

  function AssignSpecialTypeScreen() {
    const [studentId, setStudentId] = useState("");
    const [typeId, setTypeId] = useState("");
    const [pendingRemove, setPendingRemove] = useState(null);

    const assign = () => {
      if (!studentId || !typeId) {
        toast.warning("Select a student and a special fee type.");
        return;
      }
      const student = students.find((row) => String(row._id) === String(studentId));
      const type = specialTypes.find((row) => String(row.id) === String(typeId));
      setSpecialAssignments((current) => [
        {
          id: nextFinanceId("ref-special-assign"),
          studentId,
          studentName: studentName(student),
          admNo: studentAdmission(student),
          className: classSection(student),
          feeTypeId: typeId,
          feeType: type?.title || type?.displayName || "Special Fee",
          amount: numeric(type?.amount),
          status: "Active",
          assignedAt: todayISO(),
        },
        ...current,
      ]);
      setStudentId("");
      setTypeId("");
      toast.success("Special fee type assigned.");
    };

    return (
      <ReferencePanel
        title="Assign Special Fee Type"
        description="Attach a special fee head to an individual student."
      >
        <div className="grid md:grid-cols-3 gap-3 mb-4">
          <ReferenceStudentPicker students={students} value={studentId} onChange={setStudentId} />
          <FinanceField label="Special Fee Type" required>
            <select
              value={typeId}
              onChange={(event) => setTypeId(event.target.value)}
              className={financeFieldClass}
            >
              <option value="">Select special type</option>
              {specialTypes.map((type) => (
                <option key={type.id} value={type.id}>
                  {type.title} · {money(type.amount)}
                </option>
              ))}
            </select>
          </FinanceField>
          <div className="flex items-end">
            <FinanceButton onClick={assign}>Assign Fee Type</FinanceButton>
          </div>
        </div>
        <FinanceTable headers={["Student", "Adm No", "Class", "Special Type", "Amount", "Status", "Action"]}>
          {specialAssignments.length ? (
            specialAssignments.map((row) => (
              <tr key={row.id}>
                <td className="px-3 py-2.5">{row.studentName}</td>
                <td className="px-3 py-2.5">{row.admNo || "—"}</td>
                <td className="px-3 py-2.5">{row.className || "—"}</td>
                <td className="px-3 py-2.5">{row.feeType}</td>
                <td className="px-3 py-2.5">{money(row.amount)}</td>
                <td className="px-3 py-2.5">{row.status}</td>
                <td className="px-3 py-2.5">
                  <FinanceButton variant="danger" onClick={() => setPendingRemove(row)}>
                    Remove
                  </FinanceButton>
                </td>
              </tr>
            ))
          ) : (
            <tr>
              <td colSpan={7} className="px-3 py-8 text-center text-slate-400">
                No special fee types assigned.
              </td>
            </tr>
          )}
        </FinanceTable>
        <ReferenceConfirmModal
          open={Boolean(pendingRemove)}
          title="Confirm removal"
          description={`Remove ${pendingRemove?.feeType || "this fee type"} from ${pendingRemove?.studentName || "the student"}?`}
          confirmLabel="Remove assignment"
          requireReason
          reasonLabel="Removal reason"
          onClose={() => setPendingRemove(null)}
          onConfirm={() => {
            setSpecialAssignments((current) =>
              current.filter((row) => String(row.id) !== String(pendingRemove?.id)),
            );
            setPendingRemove(null);
            toast.success("Special fee type removed.");
          }}
        />
      </ReferencePanel>
    );
  }

  function RemoveSpecialTypeScreen() {
    const [pendingRemove, setPendingRemove] = useState(null);
    const activeRows = specialAssignments.filter(
      (row) => String(row.status || "Active").toLowerCase() !== "removed",
    );

    return (
      <ReferencePanel
        title="Remove Special Fee Type"
        description="Review assigned special heads and remove them with an audit reason."
      >
        <FinanceTable headers={["Student", "Adm No", "Special Type", "Amount", "Assigned", "Action"]}>
          {activeRows.length ? (
            activeRows.map((row) => (
              <tr key={row.id}>
                <td className="px-3 py-2.5">{row.studentName}</td>
                <td className="px-3 py-2.5">{row.admNo || "—"}</td>
                <td className="px-3 py-2.5">{row.feeType}</td>
                <td className="px-3 py-2.5">{money(row.amount)}</td>
                <td className="px-3 py-2.5">{dateValue(row.assignedAt)}</td>
                <td className="px-3 py-2.5">
                  <FinanceButton variant="danger" onClick={() => setPendingRemove(row)}>
                    Remove
                  </FinanceButton>
                </td>
              </tr>
            ))
          ) : (
            <tr>
              <td colSpan={6} className="px-3 py-8 text-center text-slate-400">
                No active special fee type assignments.
              </td>
            </tr>
          )}
        </FinanceTable>
        <ReferenceConfirmModal
          open={Boolean(pendingRemove)}
          title="Confirm special type removal"
          description="The assignment will be removed from the local register."
          confirmLabel="Remove"
          requireReason
          reasonLabel="Removal reason"
          onClose={() => setPendingRemove(null)}
          onConfirm={() => {
            setSpecialAssignments((current) =>
              current.filter((row) => String(row.id) !== String(pendingRemove?.id)),
            );
            setPendingRemove(null);
            toast.success("Assignment removed with reason.");
          }}
        />
      </ReferencePanel>
    );
  }

  function UpdateStudentStructureScreen() {
    const [studentId, setStudentId] = useState("");
    const [groupId, setGroupId] = useState("");
    const [installmentId, setInstallmentId] = useState("");
    const [amount, setAmount] = useState(0);
    const [pendingRemove, setPendingRemove] = useState(null);

    const saveOverride = () => {
      if (!studentId || !groupId || !installmentId) {
        toast.warning("Select student, fee group and installment.");
        return;
      }
      const student = students.find((row) => String(row._id) === String(studentId));
      const group = feeGroups.find((row) => String(row.id) === String(groupId));
      const installment = installments.find(
        (row) => String(row.id) === String(installmentId),
      );
      setStudentStructures((current) => [
        {
          id: nextFinanceId("ref-student-structure"),
          studentId,
          studentName: studentName(student),
          admNo: studentAdmission(student),
          className: classSection(student),
          groupId,
          groupName: group?.title || "Fee Group",
          installmentId,
          installment: installment?.title || "Installment",
          amount: numeric(amount),
          updatedAt: todayISO(),
        },
        ...current,
      ]);
      toast.success("Student fee structure updated.");
    };

    return (
      <ReferencePanel
        title="Update Student Fee Structure"
        description="Apply an installment amount override for an individual student."
      >
        <div className="grid md:grid-cols-5 gap-3 mb-4">
          <div className="md:col-span-2">
            <ReferenceStudentPicker students={students} value={studentId} onChange={setStudentId} />
          </div>
          <FinanceField label="Fee Group" required>
            <select value={groupId} onChange={(event) => setGroupId(event.target.value)} className={financeFieldClass}>
              <option value="">Select group</option>
              {feeGroups.map((row) => (
                <option key={row.id} value={row.id}>{row.title}</option>
              ))}
            </select>
          </FinanceField>
          <FinanceField label="Installment" required>
            <select value={installmentId} onChange={(event) => setInstallmentId(event.target.value)} className={financeFieldClass}>
              <option value="">Select installment</option>
              {installments.map((row) => (
                <option key={row.id} value={row.id}>{row.title}</option>
              ))}
            </select>
          </FinanceField>
          <FinanceField label="Amount" required>
            <input type="number" min="0" value={amount} onChange={(event) => setAmount(event.target.value)} className={financeFieldClass} />
          </FinanceField>
          <div className="md:col-span-5">
            <FinanceButton onClick={saveOverride}>Save Structure Override</FinanceButton>
          </div>
        </div>
        <FinanceTable headers={["Student", "Class", "Fee Group", "Installment", "Amount", "Updated", "Action"]}>
          {studentStructures.length ? (
            studentStructures.map((row) => (
              <tr key={row.id}>
                <td className="px-3 py-2.5">{row.studentName}</td>
                <td className="px-3 py-2.5">{row.className || "—"}</td>
                <td className="px-3 py-2.5">{row.groupName}</td>
                <td className="px-3 py-2.5">{row.installment}</td>
                <td className="px-3 py-2.5">{money(row.amount)}</td>
                <td className="px-3 py-2.5">{dateValue(row.updatedAt)}</td>
                <td className="px-3 py-2.5">
                  <FinanceButton variant="danger" onClick={() => setPendingRemove(row)}>Remove</FinanceButton>
                </td>
              </tr>
            ))
          ) : (
            <tr>
              <td colSpan={7} className="px-3 py-8 text-center text-slate-400">No student overrides recorded.</td>
            </tr>
          )}
        </FinanceTable>
        <ReferenceConfirmModal
          open={Boolean(pendingRemove)}
          title="Confirm structure override removal"
          description="The student-level override will be removed from this register."
          confirmLabel="Remove override"
          requireReason
          onClose={() => setPendingRemove(null)}
          onConfirm={() => {
            setStudentStructures((current) =>
              current.filter((row) => String(row.id) !== String(pendingRemove?.id)),
            );
            setPendingRemove(null);
            toast.success("Override removed.");
          }}
        />
      </ReferencePanel>
    );
  }

  function AssignFeeGroupScreen() {
    const [groupId, setGroupId] = useState("");
    const [classFilter, setClassFilter] = useState("");
    const [selected, setSelected] = useState([]);
    const classOptions = useMemo(() => {
      const values = [
        ...new Set([
          ...students.map((student) => classLabel(student)),
          ...classes.map((item) => classLabel(item)),
        ]),
      ];
      return values.filter(Boolean).sort((a, b) => String(a).localeCompare(String(b), undefined, { numeric: true }));
    }, [students, classes]);
    const filteredStudents = classFilter
      ? students.filter((student) => classLabel(student) === classFilter)
      : students;

    const toggle = (studentId) =>
      setSelected((current) =>
        current.includes(studentId)
          ? current.filter((id) => id !== studentId)
          : [...current, studentId],
      );

    const assign = () => {
      if (!groupId || !selected.length) {
        toast.warning("Select a fee group and at least one student.");
        return;
      }
      const group = feeGroups.find((row) => String(row.id) === String(groupId));
      const stamp = todayISO();
      setStudentStructures((current) => [
        ...selected.map((studentId) => {
          const student = students.find((row) => String(row._id) === String(studentId));
          return {
            id: nextFinanceId("ref-group-assign"),
            studentId,
            studentName: studentName(student),
            admNo: studentAdmission(student),
            className: classSection(student),
            groupId,
            groupName: group?.title || "Fee Group",
            installmentId: "group-assignment",
            installment: "Group Assignment",
            amount: 0,
            updatedAt: stamp,
          };
        }),
        ...current,
      ]);
      setSelected([]);
      toast.success(`Fee group assigned to ${selected.length} student(s).`);
    };

    return (
      <ReferencePanel
        title="Assign Fee Group To Students"
        description="Bulk map students to a fee group by class selection."
      >
        <div className="grid md:grid-cols-3 gap-3 mb-4">
          <FinanceField label="Fee Group" required>
            <select value={groupId} onChange={(event) => setGroupId(event.target.value)} className={financeFieldClass}>
              <option value="">Select fee group</option>
              {feeGroups.map((row) => (
                <option key={row.id} value={row.id}>{row.title}</option>
              ))}
            </select>
          </FinanceField>
          <FinanceField label="Class Filter">
            <select value={classFilter} onChange={(event) => setClassFilter(event.target.value)} className={financeFieldClass}>
              <option value="">All classes</option>
              {classOptions.map((item) => (
                <option key={item} value={item}>{item}</option>
              ))}
            </select>
          </FinanceField>
          <div className="flex items-end">
            <FinanceButton onClick={assign}>Assign Selected ({selected.length})</FinanceButton>
          </div>
        </div>
        <div className="max-h-[520px] overflow-auto border border-slate-200 rounded-lg">
          <FinanceTable headers={["Select", "Student", "Adm No", "Class", "Mobile", "Assigned Group"]}>
            {filteredStudents.map((student) => {
              const assignment = studentStructures.find(
                (row) => String(row.studentId) === String(student._id) && row.installmentId === "group-assignment",
              );
              return (
                <tr key={student._id}>
                  <td className="px-3 py-2.5">
                    <input
                      type="checkbox"
                      checked={selected.includes(String(student._id))}
                      onChange={() => toggle(String(student._id))}
                      className="h-4 w-4 accent-[#4834b8]"
                    />
                  </td>
                  <td className="px-3 py-2.5">{studentName(student)}</td>
                  <td className="px-3 py-2.5">{studentAdmission(student) || "—"}</td>
                  <td className="px-3 py-2.5">{classSection(student) || "—"}</td>
                  <td className="px-3 py-2.5">{studentMobile(student) || "—"}</td>
                  <td className="px-3 py-2.5">{assignment?.groupName || "—"}</td>
                </tr>
              );
            })}
          </FinanceTable>
        </div>
      </ReferencePanel>
    );
  }

  function TransferDueScreen() {
    const [transfers, setTransfers] = useFinanceCollection("ref-fee-transfers", []);
    const [studentId, setStudentId] = useState("");
    const [toClass, setToClass] = useState("");
    const [amount, setAmount] = useState(0);
    const [reason, setReason] = useState("");
    const [pendingRemove, setPendingRemove] = useState(null);

    const transfer = () => {
      if (!studentId || !toClass || !(numeric(amount) > 0)) {
        toast.warning("Student, destination class and a positive amount are required.");
        return;
      }
      const student = students.find((row) => String(row._id) === String(studentId));
      setTransfers((current) => [
        {
          id: nextFinanceId("ref-transfer"),
          studentId,
          studentName: studentName(student),
          fromClass: classSection(student),
          toClass,
          amount: numeric(amount),
          reason: reason.trim(),
          transferredAt: todayISO(),
        },
        ...current,
      ]);
      setAmount(0);
      setReason("");
      toast.success("Fee due transfer recorded as an audit entry.");
    };

    return (
      <ReferencePanel
        title="Transfer Fee Due"
        description="Record a due transfer between classes. This workspace entry stays audit-only until a dedicated ledger API is available."
      >
        <div className="grid md:grid-cols-5 gap-3 mb-4">
          <div className="md:col-span-2">
            <ReferenceStudentPicker students={students} value={studentId} onChange={setStudentId} />
          </div>
          <FinanceField label="Transfer To Class" required>
            <select value={toClass} onChange={(event) => setToClass(event.target.value)} className={financeFieldClass}>
              <option value="">Select class</option>
              {classes.map((item) => (
                <option key={item._id || classLabel(item)} value={classLabel(item)}>
                  {classLabel(item)}
                </option>
              ))}
            </select>
          </FinanceField>
          <FinanceField label="Amount" required>
            <input type="number" min="0" value={amount} onChange={(event) => setAmount(event.target.value)} className={financeFieldClass} />
          </FinanceField>
          <FinanceField label="Reason">
            <input value={reason} onChange={(event) => setReason(event.target.value)} className={financeFieldClass} />
          </FinanceField>
          <div className="md:col-span-5">
            <FinanceButton onClick={transfer}>Record Transfer</FinanceButton>
          </div>
        </div>
        <FinanceTable headers={["Student", "From", "To", "Amount", "Reason", "Date", "Action"]}>
          {transfers.length ? (
            transfers.map((row) => (
              <tr key={row.id}>
                <td className="px-3 py-2.5">{row.studentName}</td>
                <td className="px-3 py-2.5">{row.fromClass || "—"}</td>
                <td className="px-3 py-2.5">{row.toClass}</td>
                <td className="px-3 py-2.5">{money(row.amount)}</td>
                <td className="px-3 py-2.5">{row.reason || "—"}</td>
                <td className="px-3 py-2.5">{dateValue(row.transferredAt)}</td>
                <td className="px-3 py-2.5">
                  <FinanceButton variant="danger" onClick={() => setPendingRemove(row)}>Remove</FinanceButton>
                </td>
              </tr>
            ))
          ) : (
            <tr>
              <td colSpan={7} className="px-3 py-8 text-center text-slate-400">No transfers recorded.</td>
            </tr>
          )}
        </FinanceTable>
        <ReferenceConfirmModal
          open={Boolean(pendingRemove)}
          title="Confirm transfer removal"
          description="The transfer audit entry will be removed."
          confirmLabel="Remove entry"
          requireReason
          onClose={() => setPendingRemove(null)}
          onConfirm={() => {
            setTransfers((current) =>
              current.filter((row) => String(row.id) !== String(pendingRemove?.id)),
            );
            setPendingRemove(null);
            toast.success("Transfer entry removed.");
          }}
        />
      </ReferencePanel>
    );
  }

  function FeeSettingsScreen() {
    const toggles = [
      ["structureTemplate", "Use fee structure template"],
      ["hostelAvailable", "Hostel fee available"],
      ["disallowEwsStudent", "Disallow EWS student"],
      ["onlinePaymentByVoucherOrInstallment", "Online payment by voucher or installment"],
      ["showFeeCertificate", "Show fee certificate"],
      ["previousSessionOnlinePayment", "Allow previous session online payment"],
      ["feeFromAdmissionDate", "Calculate fee from admission date"],
      ["showCurrentDue", "Show current due"],
      ["autoSelectInstallment", "Auto-select installments"],
      ["sequentialInstallment", "Sequential installment selection"],
      ["restrictInstallmentSelection", "Restrict installment selection"],
      ["feeNumberSessionWise", "Session-wise receipt numbering"],
      ["voucherSeed", "Enable voucher seed"],
      ["registrationSeed", "Enable registration seed"],
      ["refundSeed", "Enable refund seed"],
      ["transportVoucherSeed", "Enable transport voucher seed"],
      ["hostelVoucherSeed", "Enable hostel voucher seed"],
      ["integratedWithAccounts", "Integrated with accounts"],
    ];

    return (
      <ReferencePanel
        title="Fee Setting"
        description="Reference fee configuration persisted locally for this browser."
      >
        <div className="grid md:grid-cols-2 gap-2.5">
          {toggles.map(([key, label]) => (
            <label
              key={key}
              className="flex items-center justify-between gap-3 border border-slate-200 rounded-lg px-3 py-2 cursor-pointer"
            >
              <span className="text-xs text-slate-700">{label}</span>
              <input
                type="checkbox"
                checked={Boolean(feeSettings[key])}
                onChange={(event) => updateSettings({ [key]: event.target.checked })}
                className="h-4 w-4 accent-[#4834b8]"
              />
            </label>
          ))}
        </div>
        <div className="grid md:grid-cols-3 gap-3 mt-4">
          <FinanceField label="Receipt Size">
            <select
              value={feeSettings.receiptSize || "Small"}
              onChange={(event) => updateSettings({ receiptSize: event.target.value })}
              className={financeFieldClass}
            >
              <option>Small</option>
              <option>Large</option>
            </select>
          </FinanceField>
          <FinanceField label="Receipt Copy">
            <select
              value={feeSettings.receiptCopy || "Single"}
              onChange={(event) => updateSettings({ receiptCopy: event.target.value })}
              className={financeFieldClass}
            >
              <option>Single</option>
              <option>Double</option>
            </select>
          </FinanceField>
          <FinanceField label="Demand Bill Pages">
            <select
              value={feeSettings.demandBillPages || "2 in 1 page"}
              onChange={(event) => updateSettings({ demandBillPages: event.target.value })}
              className={financeFieldClass}
            >
              <option>2 in 1 page</option>
              <option>1 in 1 page</option>
            </select>
          </FinanceField>
          <div className="md:col-span-3">
            <FinanceField label="Fee Receipt Instruction">
              <textarea
                rows={3}
                value={feeSettings.feeReceiptInstruction || ""}
                onChange={(event) => updateSettings({ feeReceiptInstruction: event.target.value })}
                className={financeFieldClass}
              />
            </FinanceField>
          </div>
        </div>
        <div className="mt-4">
          <FinanceButton onClick={() => toast.success("Fee settings saved.")}>
            Save Settings
          </FinanceButton>
        </div>
      </ReferencePanel>
    );
  }

  function ChequeRegisterScreen() {
    const fields = [
      {
        key: "studentId",
        label: "Student",
        type: "select",
        required: true,
        options: students.map((student) => ({
          value: student._id,
          label: `${studentName(student)} · ${studentAdmission(student) || "—"}`,
        })),
      },
      { key: "chequeNo", label: "Cheque No", required: true },
      {
        key: "bankName",
        label: "Bank",
        type: "select",
        options: [
          ...bankAccounts.map((row) => row.bankName),
          ...new Set(cheques.map((row) => row.bankName).filter(Boolean)),
        ],
      },
      { key: "chequeDate", label: "Cheque Date", type: "date", required: true },
      { key: "amount", label: "Amount", type: "number", min: 0, required: true },
      { key: "installmentLabel", label: "Installment" },
      { key: "status", label: "Status", type: "select", options: REF_CHEQUE_STATUSES, default: "Pending" },
      { key: "remarks", label: "Remarks", type: "textarea" },
    ];

    return (
      <ReferenceCollectionManager
        title="Manage Cheques / Fee PDC"
        description="Post-dated cheque register with pending, cleared and bounced statuses."
        storageKey="ref-cheques"
        idPrefix="ref-cheque"
        fields={fields}
        columns={[
          {
            key: "studentId",
            label: "Student",
            render: (row) => studentName(students.find((s) => String(s._id) === String(row.studentId))) || row.studentName || "—",
          },
          { key: "chequeNo", label: "Cheque No" },
          { key: "bankName", label: "Bank" },
          { key: "chequeDate", label: "Date", render: (row) => dateValue(row.chequeDate) },
          { key: "amount", label: "Amount", render: (row) => money(row.amount) },
          { key: "status", label: "Status" },
        ]}
      />
    );
  }

  function ChequeListScreen({ title, statuses }) {
    const rows = cheques.filter((row) => statuses.includes(row.status));
    return (
      <ReferencePanel
        title={title}
        description="Filtered view of the local cheque register."
        actions={[
          <FinanceButton
            key="export"
            variant="secondary"
            onClick={() =>
              exportReport(
                `${title.toLowerCase().replace(/\s+/g, "-")}.csv`,
                ["Student", "Cheque No", "Bank", "Date", "Amount", "Status"],
                rows.map((row) => [
                  studentName(students.find((s) => String(s._id) === String(row.studentId))) || row.studentName || "—",
                  row.chequeNo,
                  row.bankName || "—",
                  dateValue(row.chequeDate),
                  numeric(row.amount),
                  row.status,
                ]),
              )
            }
          >
            <Download size={13} /> Export
          </FinanceButton>,
        ]}
      >
        <FinanceTable headers={["Student", "Cheque No", "Bank", "Cheque Date", "Amount", "Status", "Remarks"]}>
          {rows.length ? (
            rows.map((row) => (
              <tr key={row.id}>
                <td className="px-3 py-2.5">
                  {studentName(students.find((s) => String(s._id) === String(row.studentId))) || row.studentName || "—"}
                </td>
                <td className="px-3 py-2.5">{row.chequeNo}</td>
                <td className="px-3 py-2.5">{row.bankName || "—"}</td>
                <td className="px-3 py-2.5">{dateValue(row.chequeDate)}</td>
                <td className="px-3 py-2.5">{money(row.amount)}</td>
                <td className="px-3 py-2.5">{row.status}</td>
                <td className="px-3 py-2.5">{row.remarks || "—"}</td>
              </tr>
            ))
          ) : (
            <tr>
              <td colSpan={7} className="px-3 py-8 text-center text-slate-400">
                No cheque records in this view.
              </td>
            </tr>
          )}
        </FinanceTable>
      </ReferencePanel>
    );
  }

  function InstallmentPaymentScreen() {
    const rememberKey = "ref-fee-payment-details";
    const [classFilter, setClassFilter] = useState("");
    const [studentId, setStudentId] = useState("");
    const [feeDetails, setFeeDetails] = useState(null);
    const [selectedPeriods, setSelectedPeriods] = useState([]);
    const [chargeAmount, setChargeAmount] = useState(0);
    const [paidAmount, setPaidAmount] = useState(0);
    const [paymentMode, setPaymentMode] = useState("Cash");
    const [paidDate, setPaidDate] = useState(todayISO());
    const [remarks, setRemarks] = useState("");
    const [schoolReceiptNo, setSchoolReceiptNo] = useState("");
    const [concessionId, setConcessionId] = useState("");
    const [keepDetails, setKeepDetails] = useState(false);
    const [collecting, setCollecting] = useState(false);

    useEffect(() => {
      try {
        const saved = JSON.parse(localStorage.getItem(rememberKey) || "null");
        if (saved?.paymentMode) setPaymentMode(saved.paymentMode);
        if (saved?.paidDate) setPaidDate(saved.paidDate);
        if (typeof saved?.remarks === "string") setRemarks(saved.remarks);
        if (saved) setKeepDetails(true);
      } catch {
        // Ignore malformed local payment preferences.
      }
    }, []);

    useEffect(() => {
      try {
        if (keepDetails) {
          localStorage.setItem(
            rememberKey,
            JSON.stringify({ paymentMode, paidDate, remarks }),
          );
        } else {
          localStorage.removeItem(rememberKey);
        }
      } catch {
        // Local storage is optional.
      }
    }, [keepDetails, paymentMode, paidDate, remarks]);

    const classOptions = useMemo(
      () =>
        [...new Set(students.map((student) => classLabel(student)).filter(Boolean))].sort(
          (a, b) => a.localeCompare(b, undefined, { numeric: true }),
        ),
      [students],
    );
    const filteredStudents = useMemo(
      () =>
        classFilter
          ? students.filter((student) => classLabel(student) === classFilter)
          : students,
      [classFilter, students],
    );

    useEffect(() => {
      if (
        studentId &&
        !filteredStudents.some((student) => String(student._id) === String(studentId))
      ) {
        setStudentId("");
      }
    }, [filteredStudents, studentId]);

    const loadDetails = useCallback(async (id) => {
      if (!id) {
        setFeeDetails(null);
        setSelectedPeriods([]);
        setConcessionId("");
        setChargeAmount(0);
        setPaidAmount(0);
        return;
      }
      const res = await financeHttp
        .get(`/fees/student/${id}/heads`)
        .catch(() => null);
      const data = res?.data;
      setFeeDetails(data?.success ? data : null);
      setConcessionId("");
      const openInstallments = asArray(data?.installments).filter(
        (row) => String(row.status).toLowerCase() !== "paid" && numeric(row.dueAmount) > 0,
      );
      setSelectedPeriods(openInstallments.map((row) => row.key));
      const total = openInstallments.reduce(
        (sum, row) => sum + numeric(row.dueAmount),
        0,
      );
      setChargeAmount(total);
      setPaidAmount(total);
    }, []);

    useEffect(() => {
      loadDetails(studentId);
    }, [studentId, loadDetails]);

    const installmentsList = asArray(feeDetails?.installments);
    const headRows = asArray(feeDetails?.heads);
    const concessionRows = studentConcessions.filter(
      (row) =>
        String(row.studentId) === String(studentId) &&
        String(row.status).toLowerCase() !== "paused",
    );
    const selectedConcession = concessionRows.find(
      (row) => String(row.id) === String(concessionId),
    );
    const studentBalance = numeric(
      feeDetails?.balanceDue ?? feeDetails?.totalDue ?? feeDetails?.finalFee,
    );
    const concessionValueFor = (row) => {
      if (!row) return 0;
      const value = numeric(row.value);
      if (String(row.discountType).toLowerCase().includes("percent")) {
        return Math.round((studentBalance * value) / 100);
      }
      return Math.min(value, studentBalance);
    };
    const concessionAmount = concessionValueFor(selectedConcession);
    const selectedDue = installmentsList.length
      ? installmentsList
          .filter((row) => selectedPeriods.includes(row.key))
          .reduce((sum, row) => sum + numeric(row.dueAmount), 0)
      : studentBalance;
    const payable = Math.max(0, numeric(chargeAmount) - concessionAmount);
    const dueAfterPayment = Math.max(0, payable - numeric(paidAmount));

    const applySelectedAmount = (
      keys = selectedPeriods,
      discount = concessionAmount,
    ) => {
      const total = installmentsList.length
        ? installmentsList
            .filter((row) => keys.includes(row.key))
            .reduce((sum, row) => sum + numeric(row.dueAmount), 0)
        : studentBalance;
      setChargeAmount(total);
      setPaidAmount(Math.max(0, total - discount));
    };

    const togglePeriod = (key) => {
      const next = selectedPeriods.includes(key)
        ? selectedPeriods.filter((item) => item !== key)
        : [...selectedPeriods, key];
      setSelectedPeriods(next);
      applySelectedAmount(next);
    };

    const selectAllPeriods = () => {
      const next = installmentsList.map((row) => row.key);
      setSelectedPeriods(next);
      applySelectedAmount(next);
    };

    const collect = async () => {
      if (!studentId) {
        toast.warning("Select a student.");
        return;
      }
      if (installmentsList.length && !selectedPeriods.length) {
        toast.warning("Select at least one unpaid installment.");
        return;
      }
      if (!(numeric(paidAmount) > 0)) {
        toast.warning("Enter a valid paid amount.");
        return;
      }
      const mode = backendPaymentMode(paymentMode);
      const noteParts = [
        schoolReceiptNo.trim() ? `School Receipt ${schoolReceiptNo.trim()}` : "",
        selectedConcession ? `Concession ${selectedConcession.title}` : "",
        remarks.trim(),
        `Counter collection · ${paymentMode}`,
      ].filter(Boolean);
      const reference = noteParts.join(" · ");
      setCollecting(true);
      const result = await safeRequest(async () =>
        financeHttp.post("/fee-collect", {
          studentId,
          amountPaid: numeric(paidAmount),
          paymentMode: mode,
          paidDate,
          remarks: reference,
          periodKeys: selectedPeriods,
          ...(mode === "UPI" ? { utr: reference } : {}),
          ...(mode === "Online" ? { transactionId: reference } : {}),
        }),
      );
      setCollecting(false);
      if (result) {
        toast.success(
          `Receipt ${result?.data?.data?.receipt?.receiptNo || "generated"} created.`,
        );
        setRemarks("");
        setSchoolReceiptNo("");
        await Promise.allSettled([loadAll(), loadDetails(studentId)]);
      }
    };

    const reset = () => {
      setStudentId("");
      setFeeDetails(null);
      setSelectedPeriods([]);
      setChargeAmount(0);
      setPaidAmount(0);
      setConcessionId("");
      setSchoolReceiptNo("");
      if (!keepDetails) {
        setPaymentMode("Cash");
        setPaidDate(todayISO());
        setRemarks("");
      }
    };

    return (
      <ReferencePanel
        title="Fee Payment"
        description="Select a student, review the fee structure and post the payment with the same modes used in the reference fee portal."
      >
        <div className="grid lg:grid-cols-[minmax(0,1fr)_320px] gap-4">
          <div className="space-y-4 min-w-0">
            <div className="grid md:grid-cols-2 gap-3">
              <FinanceField label="Class">
                <select
                  value={classFilter}
                  onChange={(event) => setClassFilter(event.target.value)}
                  className={financeFieldClass}
                >
                  <option value="">Class</option>
                  {classOptions.map((item) => (
                    <option key={item} value={item}>{item}</option>
                  ))}
                </select>
              </FinanceField>
              <ReferenceStudentPicker
                students={filteredStudents}
                value={studentId}
                onChange={setStudentId}
                label="Student"
              />
            </div>

            {feeDetails && (
              <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                <div className="border border-slate-200 rounded-lg p-2.5">
                  <div className="text-[10px] text-slate-500">Final Fee</div>
                  <div className="text-xs font-bold text-slate-800">{money(feeDetails.finalFee)}</div>
                </div>
                <div className="border border-slate-200 rounded-lg p-2.5">
                  <div className="text-[10px] text-slate-500">Total Paid</div>
                  <div className="text-xs font-bold text-slate-800">{money(feeDetails.totalPaid)}</div>
                </div>
                <div className="border border-slate-200 rounded-lg p-2.5">
                  <div className="text-[10px] text-slate-500">Discount</div>
                  <div className="text-xs font-bold text-rose-600">{money(feeDetails.discountAmount ?? 0)}</div>
                </div>
                <div className="border border-slate-200 rounded-lg p-2.5">
                  <div className="text-[10px] text-slate-500">Balance</div>
                  <div className="text-xs font-bold text-indigo-600">{money(studentBalance)}</div>
                </div>
              </div>
            )}

            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-3 py-2 border-b border-slate-200">
                <h3 className="text-xs font-bold text-slate-800">Fee Structure</h3>
              </div>
              <FinanceTable headers={["Title", "Payable", "Paid", "Due"]}>
                {headRows.length ? (
                  headRows.map((row) => (
                    <tr key={row._id || row.name}>
                      <td className="px-3 py-2.5">{row.name}</td>
                      <td className="px-3 py-2.5">{money(row.amount)}</td>
                      <td className="px-3 py-2.5">{money(row.paid)}</td>
                      <td className="px-3 py-2.5">{money(row.due)}</td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={4} className="px-3 py-8 text-center text-slate-400">
                      {studentId ? "No fee head data returned for this student." : "Select a student to load the fee structure."}
                    </td>
                  </tr>
                )}
              </FinanceTable>
            </div>

            <div>
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-xs font-bold text-slate-800">Installments</h3>
                <FinanceButton variant="secondary" onClick={selectAllPeriods}>
                  Select All
                </FinanceButton>
              </div>
              <FinanceTable headers={["Select", "Installment", "Due Date", "Due", "Status"]}>
                {installmentsList.length ? (
                  installmentsList.map((row) => (
                    <tr key={row.key || row.id}>
                      <td className="px-3 py-2.5">
                        <input
                          type="checkbox"
                          checked={selectedPeriods.includes(row.key)}
                          onChange={() => togglePeriod(row.key)}
                          className="h-4 w-4 accent-[#4834b8]"
                        />
                      </td>
                      <td className="px-3 py-2.5">{row.label || row.title || row.key}</td>
                      <td className="px-3 py-2.5">{dateValue(row.dueDate)}</td>
                      <td className="px-3 py-2.5">{money(row.dueAmount)}</td>
                      <td className="px-3 py-2.5">{row.status}</td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={5} className="px-3 py-8 text-center text-slate-400">
                      {studentId ? "No installment data returned for this student." : "Select a student to load installments."}
                    </td>
                  </tr>
                )}
              </FinanceTable>
            </div>
          </div>

          <div className="space-y-3 border border-slate-200 rounded-xl p-3">
            <div className="grid grid-cols-3 gap-2">
              <FinanceField label="Amount">
                <input type="number" min="0" value={chargeAmount} onChange={(event) => setChargeAmount(event.target.value)} className={financeFieldClass} />
              </FinanceField>
              <FinanceField label="Concession">
                <select
                  value={concessionId}
                  onChange={(event) => {
                    const nextId = event.target.value;
                    const nextRow = concessionRows.find(
                      (row) => String(row.id) === String(nextId),
                    );
                    setConcessionId(nextId);
                    applySelectedAmount(selectedPeriods, concessionValueFor(nextRow));
                  }}
                  className={financeFieldClass}
                >
                  <option value="">Select Concession</option>
                  {concessionRows.map((row) => (
                    <option key={row.id} value={row.id}>
                      {row.title} · {row.discountType} {row.value}
                    </option>
                  ))}
                </select>
              </FinanceField>
              <FinanceField label="Payable(Amount - Concession)">
                <input readOnly value={payable} className={`${financeFieldClass} bg-slate-50`} />
              </FinanceField>
            </div>

            <div className="flex items-end gap-2">
              <div className="flex-1">
                <FinanceField label="Paid">
                  <input type="number" min="0" value={paidAmount} onChange={(event) => setPaidAmount(event.target.value)} className={financeFieldClass} />
                </FinanceField>
              </div>
              <FinanceButton variant="secondary" onClick={() => applySelectedAmount()} title="Calculate payable amount">
                =
              </FinanceButton>
            </div>
            <div className="text-[11px] text-slate-600">
              Due (Payable - Paid): <span className="font-bold text-rose-600">{money(dueAfterPayment)}</span>
            </div>

            <div className="border-t border-slate-200 pt-3 space-y-3">
              <FinanceField label="School Receipt No">
                <input
                  value={schoolReceiptNo}
                  onChange={(event) => setSchoolReceiptNo(event.target.value)}
                  className={financeFieldClass}
                  placeholder="School Receipt No"
                />
              </FinanceField>
              <FinanceField label="Payment Mode" required>
                <select value={paymentMode} onChange={(event) => setPaymentMode(event.target.value)} className={financeFieldClass}>
                  <option value="">Select Payment Mode</option>
                  {REF_PAYMENT_MODES.map((mode) => (
                    <option key={mode} value={mode}>{mode}</option>
                  ))}
                </select>
              </FinanceField>
              <FinanceField label="Payment Date" required>
                <input type="date" value={paidDate} onChange={(event) => setPaidDate(event.target.value)} className={financeFieldClass} />
              </FinanceField>
              <FinanceField label="Payment Note">
                <textarea rows={3} value={remarks} onChange={(event) => setRemarks(event.target.value)} className={financeFieldClass} placeholder="UTR, cheque no or narration" />
              </FinanceField>
              <label className="flex items-start gap-2 text-[11px] text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={keepDetails}
                  onChange={(event) => setKeepDetails(event.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-[#4834b8]"
                />
                Keep same payment detail for the next fee payment
              </label>
              <div className="flex gap-2">
                <FinanceButton className="flex-1" disabled={collecting} onClick={collect}>
                  <Receipt size={13} /> {collecting ? "Taking Fee…" : "Take Fee"}
                </FinanceButton>
                <FinanceButton variant="secondary" onClick={reset}>
                  Reset
                </FinanceButton>
              </div>
            </div>
          </div>
        </div>
      </ReferencePanel>
    );
  }

  function BulkPaymentScreen() {
    const [classFilter, setClassFilter] = useState("");
    const [selected, setSelected] = useState([]);
    const [amounts, setAmounts] = useState({});
    const [paymentMode, setPaymentMode] = useState("Cash");
    const [paidDate, setPaidDate] = useState(todayISO());
    const [processing, setProcessing] = useState(false);

    const classOptions = useMemo(
      () =>
        [...new Set(students.map((student) => classLabel(student)))].filter(Boolean).sort(),
      [students],
    );
    const filteredStudents = classFilter
      ? students.filter((student) => classLabel(student) === classFilter)
      : students;

    const toggle = (studentId) =>
      setSelected((current) =>
        current.includes(studentId)
          ? current.filter((id) => id !== studentId)
          : [...current, studentId],
      );

    const process = async () => {
      if (!selected.length) {
        toast.warning("Select at least one student.");
        return;
      }
      const invalid = selected.find((id) => !(numeric(amounts[id]) > 0));
      if (invalid) {
        toast.warning("Enter an amount for every selected student.");
        return;
      }
      const toastId = toast.loading(`Posting ${selected.length} payment(s)…`);
      setProcessing(true);
      const mode = backendPaymentMode(paymentMode);
      const results = [];
      for (const studentId of selected) {
        try {
          const detailRes = await financeHttp
            .get(`/fees/student/${studentId}/heads`)
            .catch(() => null);
          const periodKeys = asArray(detailRes?.data?.installments)
            .filter((row) => row.status !== "Paid" && numeric(row.dueAmount) > 0)
            .map((row) => row.key);
          const res = await financeHttp.post("/fee-collect", {
            studentId,
            amountPaid: numeric(amounts[studentId]),
            paymentMode: mode,
            paidDate,
            remarks: `Bulk fee payment · ${paymentMode}`,
            periodKeys,
          });
          results.push({
            studentId,
            status: "Success",
            receiptNo: res?.data?.data?.receipt?.receiptNo || "—",
          });
        } catch (error) {
          results.push({
            studentId,
            status: "Failed",
            receiptNo: error?.response?.data?.message || "—",
          });
        }
      }
      setProcessing(false);
      toast.dismiss(toastId);
      setBulkLogs((current) => [
        {
          id: nextFinanceId("ref-bulk-log"),
          date: todayISO(),
          mode: paymentMode,
          results,
        },
        ...current,
      ]);
      const successCount = results.filter((row) => row.status === "Success").length;
      toast.success(`${successCount} of ${results.length} payment(s) posted.`);
      setSelected([]);
      setAmounts({});
      await loadAll();
    };

    return (
      <ReferencePanel
        title="Bulk Fee Payment"
        description="Post multiple student payments with one payment mode and date."
      >
        <div className="grid md:grid-cols-4 gap-3 mb-4">
          <FinanceField label="Class Filter">
            <select value={classFilter} onChange={(event) => setClassFilter(event.target.value)} className={financeFieldClass}>
              <option value="">All classes</option>
              {classOptions.map((item) => (
                <option key={item} value={item}>{item}</option>
              ))}
            </select>
          </FinanceField>
          <FinanceField label="Payment Mode">
            <select value={paymentMode} onChange={(event) => setPaymentMode(event.target.value)} className={financeFieldClass}>
              {REF_PAYMENT_MODES.map((mode) => (
                <option key={mode} value={mode}>{mode}</option>
              ))}
            </select>
          </FinanceField>
          <FinanceField label="Payment Date">
            <input type="date" value={paidDate} onChange={(event) => setPaidDate(event.target.value)} className={financeFieldClass} />
          </FinanceField>
          <div className="flex items-end">
            <FinanceButton disabled={processing} onClick={process}>
              <Banknote size={13} /> {processing ? "Processing…" : `Pay Selected (${selected.length})`}
            </FinanceButton>
          </div>
        </div>
        <div className="max-h-[460px] overflow-auto border border-slate-200 rounded-lg">
          <FinanceTable headers={["Select", "Student", "Adm No", "Class", "Mobile", "Amount"]}>
            {filteredStudents.map((student) => (
              <tr key={student._id}>
                <td className="px-3 py-2.5">
                  <input
                    type="checkbox"
                    checked={selected.includes(String(student._id))}
                    onChange={() => toggle(String(student._id))}
                    className="h-4 w-4 accent-[#4834b8]"
                  />
                </td>
                <td className="px-3 py-2.5">{studentName(student)}</td>
                <td className="px-3 py-2.5">{studentAdmission(student) || "—"}</td>
                <td className="px-3 py-2.5">{classSection(student) || "—"}</td>
                <td className="px-3 py-2.5">{studentMobile(student) || "—"}</td>
                <td className="px-3 py-2.5">
                  <input
                    type="number"
                    min="0"
                    value={amounts[student._id] ?? ""}
                    onChange={(event) =>
                      setAmounts((current) => ({ ...current, [student._id]: event.target.value }))
                    }
                    className={`${financeFieldClass} w-28`}
                  />
                </td>
              </tr>
            ))}
          </FinanceTable>
        </div>
        {bulkLogs.length > 0 && (
          <div className="mt-4">
            <h3 className="text-xs font-bold text-slate-800 mb-2">Recent Bulk Runs</h3>
            <FinanceTable headers={["Date", "Mode", "Successful", "Failed"]}>
              {bulkLogs.slice(0, 10).map((row) => (
                <tr key={row.id}>
                  <td className="px-3 py-2.5">{dateValue(row.date)}</td>
                  <td className="px-3 py-2.5">{row.mode}</td>
                  <td className="px-3 py-2.5 text-emerald-600">
                    {row.results.filter((item) => item.status === "Success").length}
                  </td>
                  <td className="px-3 py-2.5 text-rose-600">
                    {row.results.filter((item) => item.status === "Failed").length}
                  </td>
                </tr>
              ))}
            </FinanceTable>
          </div>
        )}
      </ReferencePanel>
    );
  }

  function ConcessionTemplateScreen() {
    return (
      <ReferenceCollectionManager
        title="Concession Template"
        description="Create reusable concession rules with percentage or fixed-value discounts."
        storageKey="ref-concessions"
        idPrefix="ref-concession"
        fields={[
          { key: "title", label: "Title", required: true },
          { key: "category", label: "Category", type: "select", options: REF_CONCESSION_CATEGORIES, required: true },
          { key: "discountType", label: "Discount Type", type: "select", options: ["Percentage", "Fixed"], default: "Percentage" },
          { key: "value", label: "Value", type: "number", min: 1, required: true },
          {
            key: "applicableClass",
            label: "Applicable Class",
            type: "select",
            options: [
              "All",
              ...new Set([
                ...students.map((student) => classLabel(student)),
                ...classes.map((item) => classLabel(item)),
              ]),
            ],
            default: "All",
          },
          { key: "status", label: "Status", type: "select", options: ["Active", "Paused"], default: "Active" },
          { key: "description", label: "Description", type: "textarea" },
        ]}
        columns={[
          { key: "title", label: "Title" },
          { key: "category", label: "Category" },
          { key: "discountType", label: "Type" },
          { key: "value", label: "Value" },
          { key: "applicableClass", label: "Class" },
          { key: "status", label: "Status" },
        ]}
      />
    );
  }

  function StudentConcessionScreen() {
    const [studentId, setStudentId] = useState("");
    const [templateId, setTemplateId] = useState("");
    const [pendingRemove, setPendingRemove] = useState(null);

    const apply = () => {
      if (!studentId || !templateId) {
        toast.warning("Select a student and a concession template.");
        return;
      }
      const student = students.find((row) => String(row._id) === String(studentId));
      const template = concessions.find((row) => String(row.id) === String(templateId));
      setStudentConcessions((current) => [
        {
          id: nextFinanceId("ref-student-concession"),
          studentId,
          studentName: studentName(student),
          admNo: studentAdmission(student),
          className: classSection(student),
          templateId,
          title: template?.title || "Concession",
          discountType: template?.discountType || "Fixed",
          value: numeric(template?.value),
          status: "Active",
          appliedAt: todayISO(),
        },
        ...current,
      ]);
      setStudentId("");
      setTemplateId("");
      toast.success("Concession applied to student.");
    };

    return (
      <ReferencePanel
        title="Set Student Concession"
        description="Apply an active concession template to an individual student."
      >
        <div className="grid md:grid-cols-3 gap-3 mb-4">
          <ReferenceStudentPicker students={students} value={studentId} onChange={setStudentId} />
          <FinanceField label="Concession Template" required>
            <select value={templateId} onChange={(event) => setTemplateId(event.target.value)} className={financeFieldClass}>
              <option value="">Select template</option>
              {concessions.filter((row) => row.status !== "Paused").map((row) => (
                <option key={row.id} value={row.id}>
                  {row.title} · {row.discountType} {row.value}
                </option>
              ))}
            </select>
          </FinanceField>
          <div className="flex items-end">
            <FinanceButton onClick={apply}>Apply Concession</FinanceButton>
          </div>
        </div>
        <FinanceTable headers={["Student", "Adm No", "Class", "Concession", "Type", "Value", "Status", "Action"]}>
          {studentConcessions.length ? (
            studentConcessions.map((row) => (
              <tr key={row.id}>
                <td className="px-3 py-2.5">{row.studentName}</td>
                <td className="px-3 py-2.5">{row.admNo || "—"}</td>
                <td className="px-3 py-2.5">{row.className || "—"}</td>
                <td className="px-3 py-2.5">{row.title}</td>
                <td className="px-3 py-2.5">{row.discountType}</td>
                <td className="px-3 py-2.5">{row.value}</td>
                <td className="px-3 py-2.5">{row.status}</td>
                <td className="px-3 py-2.5">
                  <FinanceButton variant="danger" onClick={() => setPendingRemove(row)}>Remove</FinanceButton>
                </td>
              </tr>
            ))
          ) : (
            <tr>
              <td colSpan={8} className="px-3 py-8 text-center text-slate-400">No student concessions applied.</td>
            </tr>
          )}
        </FinanceTable>
        <ReferenceConfirmModal
          open={Boolean(pendingRemove)}
          title="Confirm concession removal"
          description="The concession will be removed from the student register."
          confirmLabel="Remove concession"
          requireReason
          reasonLabel="Removal reason"
          onClose={() => setPendingRemove(null)}
          onConfirm={() => {
            setStudentConcessions((current) =>
              current.filter((row) => String(row.id) !== String(pendingRemove?.id)),
            );
            setPendingRemove(null);
            toast.success("Concession removed.");
          }}
        />
      </ReferencePanel>
    );
  }

  function BulkConcessionScreen() {
    const [templateId, setTemplateId] = useState("");
    const [classFilter, setClassFilter] = useState("");
    const [selected, setSelected] = useState([]);
    const classOptions = useMemo(
      () => [...new Set(students.map((student) => classLabel(student)))].filter(Boolean).sort(),
      [students],
    );
    const filtered = classFilter
      ? students.filter((student) => classLabel(student) === classFilter)
      : students;

    const toggle = (studentId) =>
      setSelected((current) =>
        current.includes(studentId)
          ? current.filter((id) => id !== studentId)
          : [...current, studentId],
      );

    const apply = () => {
      const template = concessions.find((row) => String(row.id) === String(templateId));
      if (!template || !selected.length) {
        toast.warning("Select a template and at least one student.");
        return;
      }
      const stamp = todayISO();
      setStudentConcessions((current) => [
        ...selected.map((studentId) => {
          const student = students.find((row) => String(row._id) === String(studentId));
          return {
            id: nextFinanceId("ref-bulk-concession"),
            studentId,
            studentName: studentName(student),
            admNo: studentAdmission(student),
            className: classSection(student),
            templateId,
            title: template.title,
            discountType: template.discountType,
            value: numeric(template.value),
            status: "Active",
            appliedAt: stamp,
          };
        }),
        ...current,
      ]);
      setSelected([]);
      toast.success(`Concession applied to ${selected.length} student(s).`);
    };

    return (
      <ReferencePanel
        title="Set Bulk Concession"
        description="Apply one concession template to all selected students."
      >
        <div className="grid md:grid-cols-3 gap-3 mb-4">
          <FinanceField label="Concession Template" required>
            <select value={templateId} onChange={(event) => setTemplateId(event.target.value)} className={financeFieldClass}>
              <option value="">Select template</option>
              {concessions.map((row) => (
                <option key={row.id} value={row.id}>{row.title}</option>
              ))}
            </select>
          </FinanceField>
          <FinanceField label="Class Filter">
            <select value={classFilter} onChange={(event) => setClassFilter(event.target.value)} className={financeFieldClass}>
              <option value="">All classes</option>
              {classOptions.map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
          </FinanceField>
          <div className="flex items-end">
            <FinanceButton onClick={apply}>Apply to {selected.length} Student(s)</FinanceButton>
          </div>
        </div>
        <div className="max-h-[480px] overflow-auto border border-slate-200 rounded-lg">
          <FinanceTable headers={["Select", "Student", "Adm No", "Class", "Concession"]}>
            {filtered.map((student) => (
              <tr key={student._id}>
                <td className="px-3 py-2.5">
                  <input
                    type="checkbox"
                    checked={selected.includes(String(student._id))}
                    onChange={() => toggle(String(student._id))}
                    className="h-4 w-4 accent-[#4834b8]"
                  />
                </td>
                <td className="px-3 py-2.5">{studentName(student)}</td>
                <td className="px-3 py-2.5">{studentAdmission(student) || "—"}</td>
                <td className="px-3 py-2.5">{classSection(student) || "—"}</td>
                <td className="px-3 py-2.5">
                  {textValue(
                    studentConcessions.find(
                      (row) => String(row.studentId) === String(student._id) && row.status === "Active",
                    )?.title,
                    "—",
                  )}
                </td>
              </tr>
            ))}
          </FinanceTable>
        </div>
      </ReferencePanel>
    );
  }

  function ConcessionReportScreen() {
    const title =
      screen === "concessionfeereport"
        ? "Paid Concession Report"
        : screen === "concessionavailfeereport"
          ? "Expected Concession Report"
          : "Student Availing Concessions";
    const rows = studentConcessions.filter((row) =>
      screen === "concessionfeereport"
        ? String(row.status).toLowerCase() === "applied"
        : true,
    );
    return (
      <ReferencePanel
        title={title}
        description="Concession register derived from the local student concession assignments."
        actions={[
          <FinanceButton
            key="export"
            variant="secondary"
            onClick={() =>
              exportReport(
                `${screen}.csv`,
                ["Student", "Adm No", "Class", "Concession", "Type", "Value", "Status", "Applied"],
                rows.map((row) => [
                  row.studentName,
                  row.admNo,
                  row.className,
                  row.title,
                  row.discountType,
                  row.value,
                  row.status,
                  dateValue(row.appliedAt),
                ]),
              )
            }
          >
            <Download size={13} /> Export
          </FinanceButton>,
        ]}
      >
        <FinanceTable headers={["Student", "Adm No", "Class", "Concession", "Type", "Value", "Status", "Applied"]}>
          {rows.length ? (
            rows.map((row) => (
              <tr key={row.id}>
                <td className="px-3 py-2.5">{row.studentName}</td>
                <td className="px-3 py-2.5">{row.admNo || "—"}</td>
                <td className="px-3 py-2.5">{row.className || "—"}</td>
                <td className="px-3 py-2.5">{row.title}</td>
                <td className="px-3 py-2.5">{row.discountType}</td>
                <td className="px-3 py-2.5">{row.value}</td>
                <td className="px-3 py-2.5">{row.status}</td>
                <td className="px-3 py-2.5">{dateValue(row.appliedAt)}</td>
              </tr>
            ))
          ) : (
            <tr>
              <td colSpan={8} className="px-3 py-8 text-center text-slate-400">No concessions in this view.</td>
            </tr>
          )}
        </FinanceTable>
      </ReferencePanel>
    );
  }

  function RefundRequestScreen() {
    return (
      <ReferenceCollectionManager
        title="Refund / TC Requests"
        description="Track refund and TC settlement requests before processing."
        storageKey="ref-refund-requests"
        idPrefix="ref-refund-request"
        fields={[
          {
            key: "studentId",
            label: "Student",
            type: "select",
            required: true,
            options: students.map((student) => ({
              value: student._id,
              label: `${studentName(student)} · ${studentAdmission(student) || "—"}`,
            })),
          },
          { key: "refundType", label: "Request Type", type: "select", options: [...REF_REFUND_TYPES, "TC Request"], required: true },
          { key: "amount", label: "Amount", type: "number", min: 0 },
          { key: "requestDate", label: "Request Date", type: "date", required: true },
          { key: "reason", label: "Reason", type: "textarea", required: true },
          { key: "status", label: "Status", type: "select", options: REF_REFUND_STATUSES, default: "Refund pending" },
        ]}
        columns={[
          {
            key: "studentId",
            label: "Student",
            render: (row) => studentName(students.find((s) => String(s._id) === String(row.studentId))) || row.studentName || "—",
          },
          { key: "refundType", label: "Type" },
          { key: "amount", label: "Amount", render: (row) => money(row.amount) },
          { key: "requestDate", label: "Requested", render: (row) => dateValue(row.requestDate) },
          { key: "status", label: "Status" },
        ]}
      />
    );
  }

  function RefundFeeScreen() {
    const [studentId, setStudentId] = useState("");
    const [paymentId, setPaymentId] = useState("");
    const [amount, setAmount] = useState(0);
    const [refundType, setRefundType] = useState("Excess Fee Refund");
    const [refundMode, setRefundMode] = useState("Cash");
    const [reason, setReason] = useState("");
    const [refundDate, setRefundDate] = useState(todayISO());
    const [processing, setProcessing] = useState(false);

    const studentPayments = receipts.filter((row) => {
      const id = row.studentId?._id || row.studentId;
      return String(id) === String(studentId) && String(row.entryType || "payment") !== "voucher";
    });

    const submit = async () => {
      if (!studentId || !(numeric(amount) > 0) || !reason.trim()) {
        toast.warning("Student, amount and refund reason are required.");
        return;
      }
      setProcessing(true);
      const result = await safeRequest(async () =>
        financeHttp.post("/fees/refund", {
          studentId,
          paymentId: paymentId || undefined,
          amount: numeric(amount),
          reason: reason.trim(),
          remarks: `${refundType} · ${refundMode} · refund dated ${refundDate}`,
        }),
      );
      setProcessing(false);
      if (result) {
        setRefundRequests((current) => [
          {
            id: nextFinanceId("ref-refund-processed"),
            studentId,
            studentName: studentName(students.find((s) => String(s._id) === String(studentId))),
            refundType,
            amount: numeric(amount),
            requestDate: refundDate,
            reason: reason.trim(),
            status: "Refunded",
          },
          ...current,
        ]);
        setReason("");
        setAmount(0);
        toast.success(
          `Refund ${result?.data?.data?.refund?.receiptNo || "processed"} completed.`,
        );
        await loadAll();
      }
    };

    return (
      <ReferencePanel
        title="Refund Fee"
        description="Process a refund against the live fee ledger. The reason is written to the receipt remarks."
      >
        <div className="grid md:grid-cols-3 gap-3">
          <div className="md:col-span-2">
            <ReferenceStudentPicker students={students} value={studentId} onChange={setStudentId} />
          </div>
          <FinanceField label="Original Receipt">
            <select value={paymentId} onChange={(event) => setPaymentId(event.target.value)} className={financeFieldClass}>
              <option value="">Against overall balance</option>
              {studentPayments.map((row) => (
                <option key={row._id} value={row._id}>
                  {row.receiptNo} · {money(row.amountPaid ?? row.amount)}
                </option>
              ))}
            </select>
          </FinanceField>
          <FinanceField label="Refund Type" required>
            <select value={refundType} onChange={(event) => setRefundType(event.target.value)} className={financeFieldClass}>
              {REF_REFUND_TYPES.map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
          </FinanceField>
          <FinanceField label="Refund Mode">
            <select value={refundMode} onChange={(event) => setRefundMode(event.target.value)} className={financeFieldClass}>
              {["Cash", "Cheque", "NEFT", "RTGS", "Bank Transfer"].map((item) => (
                <option key={item} value={item}>{item}</option>
              ))}
            </select>
          </FinanceField>
          <FinanceField label="Amount" required>
            <input type="number" min="0" value={amount} onChange={(event) => setAmount(event.target.value)} className={financeFieldClass} />
          </FinanceField>
          <FinanceField label="Refund Date">
            <input type="date" value={refundDate} onChange={(event) => setRefundDate(event.target.value)} className={financeFieldClass} />
          </FinanceField>
          <div className="md:col-span-3">
            <FinanceField label="Reason" required>
              <textarea rows={3} value={reason} onChange={(event) => setReason(event.target.value)} className={financeFieldClass} placeholder="Reason for refund..." />
            </FinanceField>
          </div>
          <div className="md:col-span-3">
            <FinanceButton disabled={processing} onClick={submit}>
              <Banknote size={13} /> {processing ? "Processing…" : "Process Refund"}
            </FinanceButton>
          </div>
        </div>
      </ReferencePanel>
    );
  }

  function AdjustFeeScreen() {
    return (
      <ReferenceCollectionManager
        title="Adjust Fee"
        description="Record fee adjustments as audit entries with a mandatory reason."
        storageKey="ref-fee-adjustments"
        idPrefix="ref-adjust"
        fields={[
          {
            key: "studentId",
            label: "Student",
            type: "select",
            required: true,
            options: students.map((student) => ({
              value: student._id,
              label: `${studentName(student)} · ${studentAdmission(student) || "—"}`,
            })),
          },
          { key: "adjustmentType", label: "Adjustment Type", type: "select", options: ["Increase", "Decrease", "Waive"], required: true },
          { key: "amount", label: "Amount", type: "number", min: 0, required: true },
          { key: "adjustedAt", label: "Date", type: "date", required: true },
          { key: "reason", label: "Reason", type: "textarea", required: true },
        ]}
        columns={[
          {
            key: "studentId",
            label: "Student",
            render: (row) => studentName(students.find((s) => String(s._id) === String(row.studentId))) || row.studentName || "—",
          },
          { key: "adjustmentType", label: "Type" },
          { key: "amount", label: "Amount", render: (row) => money(row.amount) },
          { key: "adjustedAt", label: "Date", render: (row) => dateValue(row.adjustedAt) },
          { key: "reason", label: "Reason" },
        ]}
      />
    );
  }

  function NullifyFeeScreen() {
    const [studentId, setStudentId] = useState("");
    const [amount, setAmount] = useState(0);
    const [pendingNullify, setPendingNullify] = useState(false);

    const confirmNullify = (reason) => {
      if (!studentId || !(numeric(amount) > 0)) {
        toast.warning("Select a student and enter a valid amount.");
        return;
      }
      const student = students.find((row) => String(row._id) === String(studentId));
      setNullifyAudit((current) => [
        {
          id: nextFinanceId("ref-nullify"),
          studentId,
          studentName: studentName(student),
          admNo: studentAdmission(student),
          amount: numeric(amount),
          reason,
          nullifiedAt: new Date().toISOString(),
        },
        ...current,
      ]);
      setPendingNullify(false);
      setAmount(0);
      toast.success("Fee nullification recorded in the audit register.");
    };

    return (
      <ReferencePanel
        title="Nullify Fee"
        description="Audit-only fee nullification. The ledger is not mutated by this workspace."
      >
        <div className="grid md:grid-cols-3 gap-3 mb-4">
          <ReferenceStudentPicker students={students} value={studentId} onChange={setStudentId} />
          <FinanceField label="Amount" required>
            <input type="number" min="0" value={amount} onChange={(event) => setAmount(event.target.value)} className={financeFieldClass} />
          </FinanceField>
          <div className="flex items-end">
            <FinanceButton variant="danger" onClick={() => setPendingNullify(true)}>Nullify Fee</FinanceButton>
          </div>
        </div>
        <FinanceTable headers={["Student", "Adm No", "Amount", "Reason", "Recorded At"]}>
          {nullifyAudit.length ? (
            nullifyAudit.map((row) => (
              <tr key={row.id}>
                <td className="px-3 py-2.5">{row.studentName}</td>
                <td className="px-3 py-2.5">{row.admNo || "—"}</td>
                <td className="px-3 py-2.5">{money(row.amount)}</td>
                <td className="px-3 py-2.5">{row.reason}</td>
                <td className="px-3 py-2.5">{dateValue(row.nullifiedAt)}</td>
              </tr>
            ))
          ) : (
            <tr>
              <td colSpan={5} className="px-3 py-8 text-center text-slate-400">No nullification audit entries.</td>
            </tr>
          )}
        </FinanceTable>
        <ReferenceConfirmModal
          open={pendingNullify}
          title="Confirm fee nullification"
          description="This creates an audit-only nullification record. A reason is mandatory."
          confirmLabel="Nullify with reason"
          requireReason
          reasonLabel="Nullification reason"
          onClose={() => setPendingNullify(false)}
          onConfirm={confirmNullify}
        />
      </ReferencePanel>
    );
  }

  function GenerateVoucherScreen() {
    const [studentId, setStudentId] = useState("");
    const [heads, setHeads] = useState([]);
    const [selectedHeads, setSelectedHeads] = useState({});
    const [remarks, setRemarks] = useState("");
    const [processing, setProcessing] = useState(false);

    useEffect(() => {
      let cancelled = false;
      const load = async () => {
        if (!studentId) {
          setHeads([]);
          setSelectedHeads({});
          return;
        }
        const res = await financeHttp
          .get(`/fees/student/${studentId}/heads`)
          .catch(() => null);
        const rows = asArray(res?.data?.heads).filter((row) => numeric(row.due) > 0);
        if (!cancelled) {
          setHeads(rows);
          const initial = {};
          rows.forEach((row) => {
            initial[String(row._id || row.feeId || row.name)] = numeric(row.due);
          });
          setSelectedHeads(initial);
        }
      };
      load();
      return () => {
        cancelled = true;
      };
    }, [studentId]);

    const toggleHead = (key) => {
      setSelectedHeads((current) => {
        const next = { ...current };
        if (next[key] !== undefined) delete next[key];
        else {
          const row = heads.find(
            (item) => String(item._id || item.feeId || item.name) === String(key),
          );
          next[key] = numeric(row?.due);
        }
        return next;
      });
    };

    const generate = async () => {
      const feeHeads = heads
        .filter((row) => {
          const key = String(row._id || row.feeId || row.name);
          return selectedHeads[key] !== undefined && numeric(selectedHeads[key]) > 0;
        })
        .map((row) => {
          const key = String(row._id || row.feeId || row.name);
          return {
            feeId: row._id || row.feeId,
            name: row.name,
            amount: numeric(selectedHeads[key]),
          };
        });
      if (!studentId || !feeHeads.length) {
        toast.warning("Select a student and at least one due fee head.");
        return;
      }
      setProcessing(true);
      const result = await safeRequest(async () =>
        financeHttp.post("/fees/voucher", {
          studentId,
          feeHeads,
          remarks: remarks.trim() || `Fee voucher · ${feeHeads.map((h) => h.name).join(", ")}`,
        }),
      );
      setProcessing(false);
      if (result) {
        toast.success(`Voucher ${result?.data?.data?.receiptNo || "created"}.`);
        setRemarks("");
        await loadAll();
      }
    };

    return (
      <ReferencePanel
        title="Create Voucher"
        description="Generate an open fee voucher against selected due heads. Vouchers do not change balances until collected."
      >
        <div className="grid lg:grid-cols-[320px_minmax(0,1fr)_280px] gap-4">
          <ReferenceStudentPicker students={students} value={studentId} onChange={setStudentId} />
          <FinanceTable headers={["Select", "Fee Head", "Due", "Voucher Amount"]}>
            {heads.length ? (
              heads.map((row) => {
                const key = String(row._id || row.feeId || row.name);
                return (
                  <tr key={key}>
                    <td className="px-3 py-2.5">
                      <input
                        type="checkbox"
                        checked={selectedHeads[key] !== undefined}
                        onChange={() => toggleHead(key)}
                        className="h-4 w-4 accent-[#4834b8]"
                      />
                    </td>
                    <td className="px-3 py-2.5">{row.name}</td>
                    <td className="px-3 py-2.5">{money(row.due)}</td>
                    <td className="px-3 py-2.5">
                      <input
                        type="number"
                        min="0"
                        value={selectedHeads[key] ?? ""}
                        onChange={(event) =>
                          setSelectedHeads((current) => ({
                            ...current,
                            [key]: event.target.value,
                          }))
                        }
                        className={`${financeFieldClass} w-28`}
                      />
                    </td>
                  </tr>
                );
              })
            ) : (
              <tr>
                <td colSpan={4} className="px-3 py-8 text-center text-slate-400">
                  {studentId ? "No due fee heads for this student." : "Select a student to load fee heads."}
                </td>
              </tr>
            )}
          </FinanceTable>
          <div className="space-y-3 border border-slate-200 rounded-lg p-3">
            <FinanceField label="Remarks">
              <textarea rows={4} value={remarks} onChange={(event) => setRemarks(event.target.value)} className={financeFieldClass} />
            </FinanceField>
            <FinanceButton className="w-full" disabled={processing} onClick={generate}>
              <FileText size={13} /> {processing ? "Creating…" : "Generate Voucher"}
            </FinanceButton>
          </div>
        </div>
      </ReferencePanel>
    );
  }

  function VoucherListScreen() {
    const rows = receipts.filter(
      (row) =>
        row.entryType === "voucher" ||
        String(row.paymentMode || "").toLowerCase() === "voucher" ||
        String(row.receiptNo || "").startsWith("VCH-"),
    );
    return (
      <ReferencePanel
        title="Voucher List"
        description="Open and collected fee vouchers from the live ledger."
        actions={[
          <FinanceButton
            key="export"
            variant="secondary"
            onClick={() =>
              exportReport(
                "voucher-list.csv",
                ["Voucher No", "Student", "Adm No", "Class", "Amount", "Date", "Status"],
                rows.map((row) => {
                  const student = row.studentId || row;
                  return [
                    row.receiptNo,
                    studentName(student),
                    studentAdmission(student),
                    classSection(student),
                    numeric(row.amountPaid ?? row.amount),
                    dateValue(row.paidDate || row.createdAt),
                    row.status || "open",
                  ];
                }),
              )
            }
          >
            <Download size={13} /> Export
          </FinanceButton>,
        ]}
      >
        <FinanceTable headers={["Voucher No", "Student", "Adm No", "Class", "Amount", "Date", "Status"]}>
          {rows.length ? (
            rows.map((row) => {
              const student = row.studentId || row;
              return (
                <tr key={row._id || row.receiptNo}>
                  <td className="px-3 py-2.5">{row.receiptNo}</td>
                  <td className="px-3 py-2.5">{studentName(student)}</td>
                  <td className="px-3 py-2.5">{studentAdmission(student) || "—"}</td>
                  <td className="px-3 py-2.5">{classSection(student) || "—"}</td>
                  <td className="px-3 py-2.5">{money(row.amountPaid ?? row.amount)}</td>
                  <td className="px-3 py-2.5">{dateValue(row.paidDate || row.createdAt)}</td>
                  <td className="px-3 py-2.5">{row.status || "open"}</td>
                </tr>
              );
            })
          ) : (
            <tr>
              <td colSpan={7} className="px-3 py-8 text-center text-slate-400">No vouchers found.</td>
            </tr>
          )}
        </FinanceTable>
      </ReferencePanel>
    );
  }

  function TransportVoucherScreen() {
    return (
      <ReferenceCollectionManager
        title="Transport Voucher"
        description="Reference-style transport voucher register."
        storageKey="ref-transport-vouchers"
        idPrefix="ref-transport-voucher"
        fields={[
          {
            key: "studentId",
            label: "Student",
            type: "select",
            required: true,
            options: students.map((student) => ({
              value: student._id,
              label: `${studentName(student)} · ${studentAdmission(student) || "—"}`,
            })),
          },
          { key: "route", label: "Route", required: true },
          { key: "amount", label: "Amount", type: "number", min: 0, required: true },
          { key: "fromDate", label: "From Date", type: "date", required: true },
          { key: "toDate", label: "To Date", type: "date", required: true },
          { key: "status", label: "Status", type: "select", options: ["Active", "Suspended"], default: "Active" },
          { key: "remarks", label: "Remarks", type: "textarea" },
        ]}
        columns={[
          {
            key: "studentId",
            label: "Student",
            render: (row) => studentName(students.find((s) => String(s._id) === String(row.studentId))) || row.studentName || "—",
          },
          { key: "route", label: "Route" },
          { key: "amount", label: "Amount", render: (row) => money(row.amount) },
          { key: "fromDate", label: "From", render: (row) => dateValue(row.fromDate) },
          { key: "toDate", label: "To", render: (row) => dateValue(row.toDate) },
          { key: "status", label: "Status" },
        ]}
      />
    );
  }

  function RefundReportScreen() {
    const rows = [
      ...refundRequests.map((row) => ({
        id: row.id,
        type: row.refundType || "Refund Request",
        student: row.studentName || studentName(students.find((s) => String(s._id) === String(row.studentId))),
        amount: numeric(row.amount),
        date: row.requestDate,
        status: row.status,
        reason: row.reason,
      })),
      ...adjustments.map((row) => ({
        id: row.id,
        type: `Adjustment · ${row.adjustmentType}`,
        student: studentName(students.find((s) => String(s._id) === String(row.studentId))),
        amount: numeric(row.amount),
        date: row.adjustedAt,
        status: "Adjusted",
        reason: row.reason,
      })),
      ...nullifyAudit.map((row) => ({
        id: row.id,
        type: "Fee Nullified",
        student: row.studentName,
        amount: numeric(row.amount),
        date: row.nullifiedAt,
        status: "Nullified",
        reason: row.reason,
      })),
      ...receipts
        .filter((row) => row.entryType === "refund" || String(row.receiptNo || "").startsWith("REF-"))
        .map((row) => {
          const student = row.studentId || row;
          return {
            id: row._id || row.receiptNo,
            type: "Ledger Refund",
            student: studentName(student),
            amount: numeric(row.amountPaid ?? row.amount),
            date: row.paidDate,
            status: "Refunded",
            reason: row.remarks || "—",
          };
        }),
    ];

    return (
      <ReferencePanel
        title={screenConfig.label}
        description="Combined refund, adjustment and nullification audit view."
        actions={[
          <FinanceButton
            key="export"
            variant="secondary"
            onClick={() =>
              exportReport(
                `${screenConfig.key}.csv`,
                ["Type", "Student", "Amount", "Date", "Status", "Reason"],
                rows.map((row) => [row.type, row.student, row.amount, dateValue(row.date), row.status, row.reason]),
              )
            }
          >
            <Download size={13} /> Export
          </FinanceButton>,
        ]}
      >
        <FinanceTable headers={["Type", "Student", "Amount", "Date", "Status", "Reason"]}>
          {rows.length ? (
            rows.map((row) => (
              <tr key={row.id}>
                <td className="px-3 py-2.5">{row.type}</td>
                <td className="px-3 py-2.5">{row.student}</td>
                <td className="px-3 py-2.5">{money(row.amount)}</td>
                <td className="px-3 py-2.5">{dateValue(row.date)}</td>
                <td className="px-3 py-2.5">{row.status}</td>
                <td className="px-3 py-2.5">{row.reason || "—"}</td>
              </tr>
            ))
          ) : (
            <tr>
              <td colSpan={6} className="px-3 py-8 text-center text-slate-400">No records in this report.</td>
            </tr>
          )}
        </FinanceTable>
      </ReferencePanel>
    );
  }

  function FeeMisScreen() {
    const [viewMode, setViewMode] = useState("chart");
    const today = useMemo(() => todayISO(), []);
    const sessionYear =
      Number(String(ACADEMIC_SESSION).slice(0, 4)) || new Date().getFullYear();
    const sessionStart = `${sessionYear}-04-01`;
    const sessionEnd = `${sessionYear + 1}-03-31`;
    const currentMonth = today.slice(0, 7);
    const currentMonthLabel = new Date(`${currentMonth}-01T00:00:00`).toLocaleString(
      "en",
      { month: "long" },
    );

    const receiptDateKey = (value) => {
      const raw = String(value || "");
      if (/^\d{4}-\d{2}-\d{2}/.test(raw)) return raw.slice(0, 10);
      const parsed = new Date(value);
      if (Number.isNaN(parsed.getTime())) return "";
      return new Date(parsed.getTime() - parsed.getTimezoneOffset() * 60000)
        .toISOString()
        .slice(0, 10);
    };
    const receiptAmount = (row) =>
      numeric(row.amountPaid ?? row.amount ?? row.total ?? 0);
    const receiptKey = (row) =>
      receiptDateKey(row.paidDate || row.createdAt || row.date || row.paymentDate);

    const summary = useMemo(() => {
      let todayCollection = 0;
      let monthCollection = 0;
      let sessionCollection = 0;
      activeReceipts.forEach((row) => {
        const dateKey = receiptKey(row);
        if (!dateKey) return;
        const amount = receiptAmount(row);
        if (dateKey === today) todayCollection += amount;
        if (dateKey.startsWith(currentMonth)) monthCollection += amount;
        if (dateKey >= sessionStart && dateKey <= sessionEnd) {
          sessionCollection += amount;
        }
      });
      const receiptDiscount = activeReceipts.reduce(
        (sum, row) =>
          sum + numeric(row.discountAmount ?? row.discount ?? row.concessionAmount),
        0,
      );
      const activeConcessions = studentConcessions.filter(
        (row) => String(row.status || "Active").toLowerCase() !== "removed",
      );
      const concessionDiscount = activeConcessions.reduce(
        (sum, row) => sum + numeric(row.discountAmount ?? row.amount ?? row.value),
        0,
      );
      return {
        todayCollection,
        monthCollection,
        sessionCollection,
        totalDiscount: receiptDiscount || concessionDiscount,
        discountHint: receiptDiscount ? "From receipt ledger" : "Active concessions",
      };
    }, [activeReceipts, studentConcessions, today, currentMonth, sessionStart, sessionEnd]);

    const monthRows = useMemo(() => {
      const keys = [];
      for (let month = 4; month <= 12; month += 1) {
        keys.push(`${sessionYear}-${String(month).padStart(2, "0")}`);
      }
      for (let month = 1; month <= 3; month += 1) {
        keys.push(`${sessionYear + 1}-${String(month).padStart(2, "0")}`);
      }
      return keys.map((key) => ({
        key,
        label: new Date(`${key}-01T00:00:00`).toLocaleString("en", {
          month: "short",
        }),
        amount: activeReceipts.reduce(
          (sum, row) => (receiptKey(row).startsWith(key) ? sum + receiptAmount(row) : sum),
          0,
        ),
      }));
    }, [activeReceipts, sessionYear]);

    const lastTenDays = useMemo(() => {
      const end = new Date(`${today}T00:00:00Z`);
      return Array.from({ length: 10 }, (_, index) => {
        const day = new Date(end);
        day.setUTCDate(day.getUTCDate() - (9 - index));
        const key = day.toISOString().slice(0, 10);
        return {
          key,
          label: key.slice(5),
          amount: activeReceipts.reduce(
            (sum, row) => (receiptKey(row) === key ? sum + receiptAmount(row) : sum),
            0,
          ),
        };
      });
    }, [activeReceipts, today]);

    const CollectionChart = ({ rows, title }) => {
      const max = Math.max(...rows.map((row) => row.amount), 1);
      return (
        <div className="border border-slate-200 rounded-lg p-3">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h3 className="text-xs font-bold text-slate-800">{title}</h3>
            <span className="text-[10px] text-slate-500">
              Total {money(rows.reduce((sum, row) => sum + row.amount, 0))}
            </span>
          </div>
          {viewMode === "list" ? (
            <FinanceTable headers={["Period", "Collection"]}>
              {rows.map((row) => (
                <tr key={row.key}>
                  <td className="px-3 py-2.5">{row.key}</td>
                  <td className="px-3 py-2.5 font-semibold">{money(row.amount)}</td>
                </tr>
              ))}
            </FinanceTable>
          ) : (
            <div className="overflow-x-auto">
              <div className="min-w-[420px]">
                <div className="h-32 flex items-end gap-1.5">
                  {rows.map((row) => (
                    <div
                      key={row.key}
                      className="flex-1 h-full flex flex-col justify-end"
                      title={`${row.key}: ${money(row.amount)}`}
                    >
                      <div
                        className="mx-auto w-full max-w-[28px] rounded-t bg-[#4834b8] hover:bg-[#5b46d6]"
                        style={{
                          height: `${Math.max(row.amount ? 4 : 2, (row.amount / max) * 100)}%`,
                        }}
                      />
                    </div>
                  ))}
                </div>
                <div className="flex gap-1.5 mt-1.5 border-t border-slate-100 pt-1.5">
                  {rows.map((row) => (
                    <div
                      key={row.key}
                      className="flex-1 min-w-0 text-center text-[9px] text-slate-500 truncate"
                      title={row.key}
                    >
                      {row.label}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      );
    };

    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <FinanceStatCard
            label="Today collection"
            value={money(summary.todayCollection)}
            hint={today}
            tone="green"
          />
          <FinanceStatCard
            label={`${currentMonthLabel} collection`}
            value={money(summary.monthCollection)}
            hint={currentMonth}
            tone="indigo"
          />
          <FinanceStatCard
            label={`${sessionYear}-${sessionYear + 1} collection`}
            value={money(summary.sessionCollection)}
            hint={`${sessionStart} to ${sessionEnd}`}
            tone="green"
          />
          <FinanceStatCard
            label="Total Discount"
            value={money(summary.totalDiscount)}
            hint={summary.discountHint}
            tone="red"
          />
        </div>

        <ReferencePanel
          title="Fee MIS Overview"
          description="Reference-style collection dashboard derived from the live fee ledger and local concession register."
          actions={[
            <FinanceButton
              key="take-fee"
              onClick={() => goToScreen("payment", "installmentpayment")}
            >
              <Receipt size={13} /> Take Fee
            </FinanceButton>,
            <FinanceButton
              key="reports"
              variant="secondary"
              onClick={() => goToScreen("reports", "reports")}
            >
              <FileText size={13} /> Reports
            </FinanceButton>,
          ]}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div className="text-[11px] text-slate-500">
              Showing {activeReceipts.length} active receipt(s) and{" "}
              {studentConcessions.length} concession assignment(s).
            </div>
            <div className="inline-flex rounded-lg border border-slate-200 overflow-hidden">
              <button
                type="button"
                onClick={() => setViewMode("list")}
                className={`px-2.5 py-1.5 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer ${
                  viewMode === "list"
                    ? "bg-[#4834b8] text-white"
                    : "text-slate-600 hover:bg-slate-50"
                }`}
              >
                <List size={12} /> Display in list
              </button>
              <button
                type="button"
                onClick={() => setViewMode("chart")}
                className={`px-2.5 py-1.5 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer ${
                  viewMode === "chart"
                    ? "bg-[#4834b8] text-white"
                    : "text-slate-600 hover:bg-slate-50"
                }`}
              >
                <BarChart3 size={12} /> Display in chart
              </button>
            </div>
          </div>
          <div className="grid xl:grid-cols-2 gap-4">
            <CollectionChart rows={monthRows} title="Month wise fees collection" />
            <CollectionChart rows={lastTenDays} title="Last 10 days Fees collection" />
          </div>
        </ReferencePanel>
      </div>
    );
  }

  function ReportsScreen() {
    const [selectedReportKey, setSelectedReportKey] = useState("dailycollection");
    const [fromDate, setFromDate] = useState("");
    const [toDate, setToDate] = useState("");
    const [classFilter, setClassFilter] = useState("");
    const selectedReport = REF_REPORTS.find((row) => row.key === selectedReportKey) || REF_REPORTS[0];

    const groupedReports = useMemo(() => {
      return REF_REPORTS.reduce((acc, report) => {
        acc[report.group] = [...(acc[report.group] || []), report];
        return acc;
      }, {});
    }, []);

    const rows = useMemo(() => {
      let source = [];
      if (selectedReport.key === "cancelfeereport") {
        source = receiptAudits.map((row) => ({
          id: row.id,
          student: row.receiptNo,
          admNo: "—",
          className: "—",
          amount: 0,
          date: row.cancelledAt,
          mode: "Audit",
          status: "Cancelled",
          reason: row.reason,
        }));
      } else if (selectedReport.group === "Dues") {
        source = defaulters.map((row, index) => {
          const student = row.studentId || row;
          return {
            id: row._id || index,
            student: studentName(student),
            admNo: studentAdmission(student),
            className: classSection(student) || classLabel(row),
            amount: numeric(row.dueAmount ?? row.totalDue ?? row.pendingDue),
            date: "",
            mode: "Due",
            status: row.status || "Pending",
            reason: "",
          };
        });
      } else if (selectedReport.group === "Collection" || selectedReport.group === "General") {
        source = activeReceipts.map((row) => {
          const student = row.studentId || row;
          return {
            id: row._id || row.receiptNo,
            student: studentName(student),
            admNo: studentAdmission(student),
            className: classSection(student),
            amount: numeric(row.amountPaid ?? row.amount),
            date: row.paidDate || row.createdAt,
            mode: row.paymentMode || "Cash",
            status: row.status || "Active",
            reason: row.remarks || "",
          };
        });
      } else {
        source = studentConcessions.map((row) => ({
          id: row.id,
          student: row.studentName,
          admNo: row.admNo,
          className: row.className,
          amount: numeric(row.value),
          date: row.appliedAt,
          mode: row.discountType,
          status: row.status,
          reason: row.title,
        }));
      }
      return source.filter((row) => {
        if (fromDate && row.date && dateValue(row.date) < fromDate) return false;
        if (toDate && row.date && dateValue(row.date) > toDate) return false;
        if (classFilter && String(row.className) !== classFilter) return false;
        return true;
      });
    }, [
      selectedReport,
      receiptAudits,
      defaulters,
      activeReceipts,
      studentConcessions,
      fromDate,
      toDate,
      classFilter,
    ]);

    const classOptions = useMemo(() => {
      const raw = [
        ...new Set([
          ...defaulters.map((row) => classSection(row.studentId || row) || classLabel(row)),
          ...activeReceipts.map((row) => classSection(row.studentId || row)),
        ]),
      ];
      return raw.filter(Boolean).sort();
    }, [defaulters, activeReceipts]);

    return (
      <div className="space-y-4">
        <ReferencePanel
          title="Fee Reports Hub"
          description="Reference report catalogue backed by the live fee history, defaulters and local audit registers."
        >
          <div className="space-y-4">
            {Object.entries(groupedReports).map(([groupName, reports]) => (
              <div key={groupName}>
                <h3 className="text-xs font-bold text-slate-800 mb-2">{groupName}</h3>
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2">
                  {reports.map((report) => (
                    <button
                      key={report.key}
                      type="button"
                      onClick={() => setSelectedReportKey(report.key)}
                      className={`text-left px-3 py-2 rounded-lg border cursor-pointer text-xs font-semibold ${
                        report.key === selectedReportKey
                          ? "border-[#4834b8] bg-indigo-50 text-[#4834b8]"
                          : "border-slate-200 text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      {report.label}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </ReferencePanel>

        <ReferencePanel
          title={selectedReport.label}
          description={`${groupConfig.label} · ${rows.length} row(s)`}
          actions={[
            <FinanceButton
              key="export"
              variant="secondary"
              onClick={() =>
                exportReport(
                  `${selectedReport.key}.csv`,
                  ["Student", "Adm No", "Class", "Amount", "Date", "Mode", "Status", "Remarks"],
                  rows.map((row) => [
                    row.student,
                    row.admNo,
                    row.className,
                    row.amount,
                    dateValue(row.date),
                    row.mode,
                    row.status,
                    row.reason,
                  ]),
                )
              }
            >
              <Download size={13} /> Export
            </FinanceButton>,
          ]}
        >
          <div className="grid md:grid-cols-4 gap-3 mb-4">
            <FinanceField label="From Date">
              <input type="date" value={fromDate} onChange={(event) => setFromDate(event.target.value)} className={financeFieldClass} />
            </FinanceField>
            <FinanceField label="To Date">
              <input type="date" value={toDate} onChange={(event) => setToDate(event.target.value)} className={financeFieldClass} />
            </FinanceField>
            <FinanceField label="Class">
              <select value={classFilter} onChange={(event) => setClassFilter(event.target.value)} className={financeFieldClass}>
                <option value="">All classes</option>
                {classOptions.map((item) => <option key={item} value={item}>{item}</option>)}
              </select>
            </FinanceField>
            <div className="flex items-end">
              <FinanceButton
                variant="secondary"
                onClick={() => {
                  setFromDate("");
                  setToDate("");
                  setClassFilter("");
                }}
              >
                Clear Filters
              </FinanceButton>
            </div>
          </div>
          <FinanceTable headers={["Student", "Adm No", "Class", "Amount / Value", "Date", "Mode", "Status", "Remarks"]}>
            {rows.length ? (
              rows.map((row, index) => (
                <tr key={row.id || index}>
                  <td className="px-3 py-2.5">{row.student}</td>
                  <td className="px-3 py-2.5">{row.admNo || "—"}</td>
                  <td className="px-3 py-2.5">{row.className || "—"}</td>
                  <td className="px-3 py-2.5">{money(row.amount)}</td>
                  <td className="px-3 py-2.5">{dateValue(row.date)}</td>
                  <td className="px-3 py-2.5">{row.mode}</td>
                  <td className="px-3 py-2.5">{row.status}</td>
                  <td className="px-3 py-2.5">{row.reason || "—"}</td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan={8} className="px-3 py-8 text-center text-slate-400">No rows matched the selected filters.</td>
              </tr>
            )}
          </FinanceTable>
        </ReferencePanel>
      </div>
    );
  }

  const renderScreen = () => {
    switch (screen) {
      case "feemis":
        return <FeeMisScreen />;
      case "installments":
        return <InstallmentsScreen />;
      case "feecategory":
        return <FeeCategoryScreen />;
      case "feetypegroup":
        return <FeeTypeGroupScreen />;
      case "feetype":
        return <FeeTypeScreen />;
      case "specialfeetype":
        return <SpecialFeeTypeScreen />;
      case "assignspecialtype":
        return <AssignSpecialTypeScreen />;
      case "removespecialtype":
        return <RemoveSpecialTypeScreen />;
      case "feebank":
        return <FeeBankScreen />;
      case "feegroup":
        return <FeeGroupScreen />;
      case "feestructure":
        return <UpdateStudentStructureScreen />;
      case "createstructure":
        return <AssignFeeGroupScreen />;
      case "transferdue":
        return <TransferDueScreen />;
      case "settings":
        return <FeeSettingsScreen />;
      case "managecheques":
      case "pdc":
        return <ChequeRegisterScreen />;
      case "feeallpdc":
      case "chequereport":
        return <ChequeListScreen title="All PDC / Cheque Report" statuses={REF_CHEQUE_STATUSES} />;
      case "bouncedreport":
        return <ChequeListScreen title="Bounced Cheque Report" statuses={["Bounced"]} />;
      case "clearancereport":
        return <ChequeListScreen title="Cheque Clearance Report" statuses={["Cleared"]} />;
      case "reports":
        return <ReportsScreen />;
      case "installmentpayment":
        return <InstallmentPaymentScreen />;
      case "discount":
        return <ConcessionTemplateScreen />;
      case "studentdiscount":
        return <StudentConcessionScreen />;
      case "bulkdiscount":
        return <BulkConcessionScreen />;
      case "discountfeereport":
      case "concessionfeereport":
      case "concessionavailfeereport":
        return <ConcessionReportScreen />;
      case "requestedtc":
        return <RefundRequestScreen />;
      case "refundfee":
        return <RefundFeeScreen />;
      case "adjustfee":
        return <AdjustFeeScreen />;
      case "feenullify":
        return <NullifyFeeScreen />;
      case "refundreport":
      case "refundcancelreport":
      case "refundablefeereport":
      case "refundablefeedepositreport":
      case "adjsutfeereport":
      case "feenullifyreport":
        return <RefundReportScreen />;
      case "generatevoucher":
        return <GenerateVoucherScreen />;
      case "voucherlist":
        return <VoucherListScreen />;
      case "transportvoucher":
        return <TransportVoucherScreen />;
      case "bulkfeepayment":
        return <BulkPaymentScreen />;
      default:
        return (
          <ReferencePanel title={screenConfig.label}>
            <p className="text-xs text-slate-500">This screen is available from the reference workspace menu.</p>
          </ReferencePanel>
        );
    }
  };

  return (
    <FinanceOfficeShell
      active="fee_management"
      breadcrumbTitle="Fee Management"
      eyebrow={`Session ${ACADEMIC_SESSION} · ${
        isFeeMisOverview ? "Fee MIS" : "Reference-style Fee Workspace"
      }`}
      title={isFeeMisOverview ? "Fee MIS Overview" : "Fee Management Workspace"}
      description={
        isFeeMisOverview
          ? "Collection summary and monthly trends derived from the live fee ledger and local concession register."
          : "Fee masters, payments, cheques, concessions, refunds, vouchers and reports inside the existing Finance & Office area."
      }
      headerActions={
        <>
          <FinanceButton variant="secondary" onClick={goToClassic}>
            <ArrowLeft size={13} /> {embedded ? "Back to merged overview" : "Classic Desk"}
          </FinanceButton>
          <FinanceButton variant="secondary" onClick={loadAll}>
            <RefreshCw size={13} /> Refresh Data
          </FinanceButton>
        </>
      }
    >
      {!isFeeMisOverview && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <FinanceStatCard
              label="Active Receipts"
              value={activeReceipts.length}
              tone="green"
            />
            <FinanceStatCard
              label="Collected"
              value={money(
                activeReceipts.reduce(
                  (sum, row) => sum + numeric(row.amountPaid ?? row.amount),
                  0,
                ),
              )}
              tone="indigo"
            />
            <FinanceStatCard label="Defaulters" value={defaulters.length} tone="red" />
            <FinanceStatCard
              label="Local Registers"
              value={
                installments.length +
                feeTypes.length +
                cheques.length +
                concessions.length
              }
              hint="Persisted in this browser"
            />
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="flex flex-wrap items-center gap-1 p-2 border-b border-slate-200">
              {REF_FEE_GROUPS_CONFIG.map((item) => {
                const Icon =
                  item.key === "mis"
                    ? BarChart3
                    : item.key === "payment" || item.key === "bulk"
                      ? Banknote
                      : item.key === "reports"
                        ? FileText
                        : item.key === "cheque"
                          ? Receipt
                          : item.key === "concession" || item.key === "refund"
                            ? ShieldCheck
                            : item.key === "voucher"
                              ? Banknote
                              : Users;
                const active = item.key === group;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => goToScreen(item.key, DEFAULT_SCREEN[item.key])}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                      active
                        ? "bg-[#4834b8] text-white"
                        : "text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    <Icon size={13} />
                    {item.label}
                  </button>
                );
              })}
            </div>
            <div className="flex flex-wrap items-center gap-1 px-2 py-2 bg-slate-50">
              {groupConfig.screens.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => goToScreen(groupConfig.key, item.key)}
                  className={`px-2.5 py-1.5 rounded-md text-[11px] font-semibold cursor-pointer ${
                    item.key === screenConfig.key
                      ? "bg-white text-[#4834b8] border border-indigo-200 shadow-sm"
                      : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2 text-[11px] text-slate-500">
            <span className="font-bold text-slate-700">{groupConfig.label}</span>
            <span>/</span>
            <span>{screenConfig.label}</span>
          </div>
        </>
      )}

      {renderScreen()}
    </FinanceOfficeShell>
  );
}
