import { ACADEMIC_SESSION } from "./financeConstants";

// Mirrors the reference installment-payment dropdown in the same order.
export const REF_PAYMENT_MODES = [
  "Cash",
  "Cheque",
  "Bank Process",
  "Demand Draft",
  "Paytm",
  "Neft",
  "Online",
  "Other",
  "Card Swap",
  "SBI",
  "HDFC",
  "UPI",
  "Employee Ward",
  "RTGS",
  "Visa Card",
];

export const REF_STRUCTURE_TYPES = ["Day Scholar", "Boarding"];

export const REF_INSTALLMENT_TYPES = ["Installment", "ExtraCharge"];

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

function isoDate(year, month, day) {
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.toISOString().slice(0, 10);
}

function lastDay(year, month) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function buildReferenceInstallments(session = ACADEMIC_SESSION) {
  const startYear = Number(String(session).slice(0, 4)) || 2026;
  const rows = [
    {
      id: "ref-inst-admission",
      number: 1,
      title: `${MONTH_NAMES[3]} Fee`,
      startDate: isoDate(startYear, 4, 1),
      endDate: isoDate(startYear, 4, 30),
      lastPaymentDate: isoDate(startYear, 4, 30),
      description: "Admission installment",
      isAdmissionInstallment: true,
    },
  ];
  for (let month = 4; month <= 12; month += 1) {
    rows.push({
      id: `ref-inst-${month - 3}`,
      number: month - 2,
      title: `${MONTH_NAMES[month - 1]} Fee`,
      startDate: isoDate(startYear, month, 1),
      endDate: isoDate(startYear, month, lastDay(startYear, month)),
      lastPaymentDate: isoDate(startYear, month, lastDay(startYear, month)),
      description: "",
      isAdmissionInstallment: false,
    });
  }
  for (let month = 1; month <= 3; month += 1) {
    rows.push({
      id: `ref-inst-next-${month}`,
      number: rows.length + 1,
      title: `${MONTH_NAMES[month - 1]} Fee`,
      startDate: isoDate(startYear + 1, month, 1),
      endDate: isoDate(startYear + 1, month, lastDay(startYear + 1, month)),
      lastPaymentDate: isoDate(
        startYear + 1,
        month,
        lastDay(startYear + 1, month),
      ),
      description: "",
      isAdmissionInstallment: false,
    });
  }
  rows.push({
    id: "ref-inst-previous-due",
    number: rows.length + 1,
    title: "Previous Due",
    startDate: isoDate(startYear, 4, 1),
    endDate: isoDate(startYear, 4, 30),
    lastPaymentDate: isoDate(startYear, 4, 30),
    description: "Carry-forward dues",
    isAdmissionInstallment: false,
  });
  return rows;
}

export const REF_INSTALLMENTS_SEED = buildReferenceInstallments();

export const REF_FEE_CATEGORIES_SEED = [
  {
    id: "ref-cat-hostel",
    title: "Hostel Fee",
    isDefault: false,
    collectionType: "Recurring",
    isRefundable: false,
  },
  {
    id: "ref-cat-transport",
    title: "Transport Fee",
    isDefault: false,
    collectionType: "Recurring",
    isRefundable: false,
  },
];

export const REF_FEE_TYPE_GROUPS_SEED = [];

export const REF_FEE_TYPES_SEED = [
  {
    id: "ref-type-transport",
    title: "Transport",
    type: "Installment",
    category: "Transport Fee",
    group: "",
    displayName: "Transport",
    amount: 0,
    isFeeRefundable: false,
    isOneTimeDeposit: false,
    description: "System generated",
    isSpecialType: false,
  },
  {
    id: "ref-type-registration",
    title: "Registration Fee",
    type: "Installment",
    category: "",
    group: "",
    displayName: "Registration Fee",
    amount: 0,
    isFeeRefundable: false,
    isOneTimeDeposit: false,
    description: "System generated",
    isSpecialType: false,
  },
  {
    id: "ref-type-late",
    title: "Late Fee",
    type: "ExtraCharge",
    category: "",
    group: "",
    displayName: "Late Fee",
    amount: 0,
    isFeeRefundable: false,
    isOneTimeDeposit: false,
    description: "System generated",
    isSpecialType: false,
  },
  {
    id: "ref-type-wallet",
    title: "Wallet Amount",
    type: "ExtraCharge",
    category: "",
    group: "",
    displayName: "Wallet Amount",
    amount: 0,
    isFeeRefundable: false,
    isOneTimeDeposit: false,
    description: "System generated",
    isSpecialType: false,
  },
  {
    id: "ref-type-application",
    title: "Application Fee",
    type: "Installment",
    category: "",
    group: "",
    displayName: "Application Fee",
    amount: 0,
    isFeeRefundable: false,
    isOneTimeDeposit: false,
    description: "",
    isSpecialType: false,
  },
  {
    id: "ref-type-education",
    title: "Education Fee",
    type: "Installment",
    category: "",
    group: "",
    displayName: "Education Fee",
    amount: 0,
    isFeeRefundable: false,
    isOneTimeDeposit: false,
    description: "",
    isSpecialType: false,
  },
  {
    id: "ref-type-hostel",
    title: "Hostel Fee",
    type: "Installment",
    category: "Hostel Fee",
    group: "",
    displayName: "Hostel Fee",
    amount: 0,
    isFeeRefundable: false,
    isOneTimeDeposit: false,
    description: "",
    isSpecialType: false,
  },
  {
    id: "ref-type-other",
    title: "Other Fee",
    type: "ExtraCharge",
    category: "",
    group: "",
    displayName: "Other Fee",
    amount: 0,
    isFeeRefundable: false,
    isOneTimeDeposit: false,
    description: "",
    isSpecialType: false,
  },
  {
    id: "ref-type-previous",
    title: "Previous Due",
    type: "Installment",
    category: "",
    group: "",
    displayName: "Previous Due",
    amount: 0,
    isFeeRefundable: false,
    isOneTimeDeposit: false,
    description: "",
    isSpecialType: false,
  },
];

export const REF_FEE_GROUPS_SEED = [
  {
    id: "ref-group-6-8-dayscholar",
    title: "6-8 DayScholar",
    description: "Classes 6th to 8th · Day Scholar",
    classes: "6th,7th,8th",
    structureType: "Day Scholar",
  },
  {
    id: "ref-group-9-12-dayscholar",
    title: "9-12 Dayscholar",
    description: "Classes 9th to 12th · Day Scholar",
    classes: "9th,10th,11th,12th",
    structureType: "Day Scholar",
  },
  {
    id: "ref-group-6-8-boarding",
    title: "6-8 Boarding",
    description: "Classes 6th to 8th · Boarding",
    classes: "6th,7th,8th",
    structureType: "Boarding",
  },
  {
    id: "ref-group-9-12-boarding",
    title: "9-12 Boarding",
    description: "Classes 9th to 12th · Boarding",
    classes: "9th,10th,11th,12th",
    structureType: "Boarding",
  },
];

export const REF_FEE_STRUCTURE_SEED = [
  {
    id: "ref-structure-6-8",
    groupId: "ref-group-6-8-dayscholar",
    title: "6-8 DayScholar",
    rows: [
      { installmentId: "ref-inst-2", feeTypeId: "ref-type-education", amount: 2500 },
      { installmentId: "ref-inst-2", feeTypeId: "ref-type-transport", amount: 1000 },
    ],
  },
  {
    id: "ref-structure-9-12",
    groupId: "ref-group-9-12-dayscholar",
    title: "9-12 Dayscholar",
    rows: [
      { installmentId: "ref-inst-2", feeTypeId: "ref-type-education", amount: 3500 },
      { installmentId: "ref-inst-2", feeTypeId: "ref-type-transport", amount: 1125 },
    ],
  },
];

export const REF_CONCESSION_CATEGORIES = [
  "Sibling Concession",
  "Merit Scholarship",
  "EWS / RTE",
  "Staff Ward",
  "Sanskrit Vidwan",
  "Other",
];

export const REF_REFUND_TYPES = [
  "Excess Fee Refund",
  "TC Settlement",
  "Caution Deposit",
  "Transport Cancellation",
];

export const REF_REFUND_STATUSES = [
  "Refund pending",
  "Partially Refunded",
  "Refunded",
];

export const REF_CHEQUE_STATUSES = ["Pending", "Cleared", "Bounced"];

export const REF_FEE_SETTINGS_SEED = [
  {
    id: "ref-fee-settings",
    structureTemplate: false,
    hostelAvailable: true,
    disallowEwsStudent: false,
    onlinePaymentByVoucherOrInstallment: false,
    showFeeCertificate: true,
    previousSessionOnlinePayment: false,
    feeFromAdmissionDate: false,
    receiptSize: "Small",
    receiptCopy: "Single",
    showCurrentDue: true,
    demandBillPages: "2 in 1 page",
    autoSelectInstallment: true,
    sequentialInstallment: true,
    restrictInstallmentSelection: false,
    feeReceiptInstruction: "",
    feeNumberSessionWise: true,
    voucherSeed: false,
    registrationSeed: false,
    refundSeed: false,
    transportVoucherSeed: false,
    hostelVoucherSeed: false,
    integratedWithAccounts: false,
  },
];

export const REF_FEE_GROUPS_CONFIG = [
  {
    key: "mis",
    label: "Fee MIS",
    screens: [{ key: "feemis", label: "Overview" }],
  },
  {
    key: "masters",
    label: "Fee Masters",
    screens: [
      { key: "installments", label: "Installments" },
      { key: "feecategory", label: "Fee Category" },
      { key: "feetypegroup", label: "Fee Type Group" },
      { key: "feetype", label: "Fee Type" },
      { key: "specialfeetype", label: "Special Fee Type" },
      { key: "assignspecialtype", label: "Assign Special Fee Type" },
      { key: "removespecialtype", label: "Remove Special Fee Type" },
      { key: "feebank", label: "Manage Bank Account" },
      { key: "feegroup", label: "Create Class Fee Structure" },
      { key: "feestructure", label: "Update Student Fee Structure" },
      { key: "createstructure", label: "Assign Fee Group To Students" },
      { key: "transferdue", label: "Transfer Fee Due" },
      { key: "settings", label: "Fee Setting" },
    ],
  },
  {
    key: "cheque",
    label: "Cheque",
    screens: [
      { key: "managecheques", label: "Manage Cheques" },
      { key: "pdc", label: "Fee PDC" },
      { key: "feeallpdc", label: "Fee All PDC" },
      { key: "bouncedreport", label: "Bounced Cheque Report" },
      { key: "chequereport", label: "Cheque Date Report" },
      { key: "clearancereport", label: "Cheque Clearance Report" },
    ],
  },
  {
    key: "reports",
    label: "Fee Reports",
    screens: [{ key: "reports", label: "Fee Reports Hub" }],
  },
  {
    key: "payment",
    label: "Fee Payment",
    screens: [{ key: "installmentpayment", label: "Fee Payment" }],
  },
  {
    key: "concession",
    label: "Concession",
    screens: [
      { key: "discount", label: "Concession Template" },
      { key: "studentdiscount", label: "Set Student Concession" },
      { key: "bulkdiscount", label: "Set Bulk Concession" },
      { key: "discountfeereport", label: "Student Availing Concessions" },
      { key: "concessionfeereport", label: "Paid Concession Report" },
      { key: "concessionavailfeereport", label: "Expected Concession Report" },
    ],
  },
  {
    key: "refund",
    label: "Refund",
    screens: [
      { key: "requestedtc", label: "Refund/TC Requests" },
      { key: "refundfee", label: "Refund Fee" },
      { key: "refundablefeereport", label: "Refundable Fees Refund Report" },
      {
        key: "refundablefeedepositreport",
        label: "Refundable Fees Deposit Report",
      },
      { key: "refundreport", label: "Refund Report" },
      { key: "refundcancelreport", label: "Refund Cancel Report" },
      { key: "adjustfee", label: "Adjust Fee" },
      { key: "adjsutfeereport", label: "Adjust Fee Report" },
      { key: "feenullify", label: "Nullify Fee" },
      { key: "feenullifyreport", label: "Nullify Fee Report" },
    ],
  },
  {
    key: "voucher",
    label: "Voucher",
    screens: [
      { key: "generatevoucher", label: "Create Voucher" },
      { key: "voucherlist", label: "Voucher List" },
      { key: "transportvoucher", label: "Transport Voucher" },
    ],
  },
  {
    key: "bulk",
    label: "Bulk Fee Payment",
    screens: [{ key: "bulkfeepayment", label: "Bulk Fee Payment" }],
  },
];

export const REF_REPORTS = [
  { key: "dailycollection", label: "Daily Collection Report", group: "Collection" },
  {
    key: "dailycollectionfeewise",
    label: "HeadWise Daily Collection",
    group: "Collection",
  },
  {
    key: "dailycollectioninstallmentWise",
    label: "Installment Wise Daily Collection",
    group: "Collection",
  },
  { key: "datewisefeereport", label: "HeadWise Daily Summary", group: "Collection" },
  {
    key: "yearlypaidfee",
    label: "Yearly HeadWise Paid Summary",
    group: "Collection",
  },
  {
    key: "classwisecollectionsummary",
    label: "Date Wise Class / Installment Summary",
    group: "Collection",
  },
  { key: "paidreport", label: "Complete Paid Report", group: "Collection" },
  {
    key: "onlinefeetransaction",
    label: "Online Fee Transaction",
    group: "Collection",
  },
  { key: "yearlyduesfee", label: "Yearly HeadWise Dues Summary", group: "Dues" },
  { key: "dues", label: "Outstanding Due Summary", group: "Dues" },
  {
    key: "classwisedues",
    label: "Class Wise Outstanding Due Summary",
    group: "Dues",
  },
  { key: "duebankReport", label: "Complete Outstanding Dues", group: "Dues" },
  {
    key: "consolidated",
    label: "Consolidated Dues Report",
    group: "Dues",
  },
  { key: "FollowUp", label: "Fee Student Follow Up", group: "Dues" },
  { key: "studentpayments", label: "Student Payments", group: "Student" },
  { key: "hostel", label: "Student Hostel Report", group: "Student" },
  {
    key: "studentheadwisefee",
    label: "Student Head Wise Fee Report",
    group: "Student",
  },
  { key: "groupwisereport", label: "Group Wise Student", group: "Student" },
  {
    key: "feetypeandinstallmentwise",
    label: "Student Fee Type Wise Paid Report",
    group: "Student",
  },
  {
    key: "studentwisefeedetails",
    label: "Student Wise Fee Details",
    group: "Student",
  },
  { key: "studentledger", label: "Student Ledger Report", group: "Student" },
  { key: "agreement", label: "Fee Agreement", group: "Student" },
  { key: "studentwallet", label: "Student Wallet Report", group: "Student" },
  { key: "completewallet", label: "Complete Wallet Report", group: "Student" },
  {
    key: "classwisecollection",
    label: "Class / Installment Wise Summary",
    group: "General",
  },
  { key: "cancelfeereport", label: "Fee Cancellation Report", group: "General" },
  { key: "summaryreport", label: "Summary Report", group: "General" },
  { key: "onlinefeereport", label: "Daily Online Fee Payment", group: "General" },
  {
    key: "specialfeereport",
    label: "Special Fee Type Report",
    group: "General",
  },
  { key: "guardianwisedue", label: "Guardian Wise Due Report", group: "General" },
  {
    key: "miscellaneousFeeReport",
    label: "Miscellaneous Fee Report",
    group: "General",
  },
];
