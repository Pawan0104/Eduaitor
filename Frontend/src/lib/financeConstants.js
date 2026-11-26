export const ACADEMIC_SESSION = "2026-27";

export const PAYMENT_MODES = [
  "Cash",
  "UPI / QR",
  "Bank NEFT",
  "Cheque",
  "Razorpay Online",
];

export const FEE_SLABS_SEED = [
  {
    id: "slab-6-8",
    className: "Class 6th to 8th (Praveshika Prep)",
    stream: "Common",
    tuition: 10000,
    examLab: 2500,
    annualTotal: 18000,
    lateFinePerDay: 10,
    transport: 4000,
    hostel: 12000,
  },
  {
    id: "slab-9-10",
    className: "Class 9th & 10th (Praveshika)",
    stream: "Common",
    tuition: 14000,
    examLab: 3500,
    annualTotal: 24000,
    lateFinePerDay: 15,
    transport: 4500,
    hostel: 13000,
  },
  {
    id: "slab-11-12",
    className: "Class 11th & 12th (Varishth Upadhyay)",
    stream: "Science / Commerce / Arts",
    tuition: 16500,
    examLab: 4500,
    annualTotal: 28000,
    lateFinePerDay: 20,
    transport: 5000,
    hostel: 15000,
  },
];

export const STORE_CATEGORIES = [
  "Uniforms",
  "Books",
  "Stationery",
  "Accessories",
];

export const STORE_SKUS_SEED = [
  {
    id: "sku-uni-tv-01",
    sku: "UNI-TV-01",
    name: "Complete School Uniform Set (Shirt, Trouser/Salwar, Belt & Tie)",
    category: "Uniforms",
    applicableClass: "All Classes (6th to 12th)",
    spec: "Sizes 28 to 42",
    price: 1150,
    stock: 84,
    reorderLevel: 15,
  },
  {
    id: "sku-bk-skt-10",
    sku: "BK-SKT-10",
    name: "RBSE Praveshika Sanskrit & NCERT Textbook Bundle",
    category: "Books",
    applicableClass: "Class 10th",
    spec: "2026-27 Edition",
    price: 890,
    stock: 42,
    reorderLevel: 10,
  },
  {
    id: "sku-stn-reg-06",
    sku: "STN-REG-06",
    name: "Taparia Vidhyalay Printed A4 Register Pack (Set of 8)",
    category: "Stationery",
    applicableClass: "All Classes",
    spec: "240 Pages Ruled",
    price: 420,
    stock: 115,
    reorderLevel: 20,
  },
  {
    id: "sku-acc-id-02",
    sku: "ACC-ID-02",
    name: "Embroidered School Blazer Crest, House Badge & Lanyard",
    category: "Accessories",
    applicableClass: "All Classes",
    spec: "Standard",
    price: 180,
    stock: 14,
    reorderLevel: 10,
  },
];

export const CERTIFICATE_TYPES = [
  "Transfer Certificate",
  "Character Certificate",
  "Bonafide Certificate",
  "Fee Structure Certificate",
];

/**
 * The reference desk ships with a 57-row issued-certificate register. These
 * records keep the same certificate numbers, students and dates so the finance
 * workspace opens with the familiar audit trail before any local issuance.
 */
export const ISSUED_CERTIFICATES_SEED = [
  ["52", "RUDRA SHARMA", "2", "RAJESH KUMAR SHARMA", "Class 6th-A", "2024-07-29"],
  ["1", "KAVYA SHARMA", "26", "MAHENDRA", "Class 7th-A", "2025-09-10"],
  ["26", "BAL KRISHAN SWAMI", "70", "NEMICHAND SWAMI", "Class 9th-A", "2023-05-19"],
  ["7", "RATAN LAL SHARMA", "72", "MADAN LAL SHARMA", "Class 9th-A", "2023-06-06"],
  ["24", "PALAK SHARMA", "81", "PRAHLAD SHARMA", "Class 9th-A", "2023-08-11"],
  ["28", "NANCY SHARMA", "82", "OMPRALASH KACHHWAL", "Class 9th-A", "2023-12-08"],
  ["29", "NAVEEN RAO", "83", "ASHOK KUMAR", "Class 9th-A", "2024-07-02"],
  ["4", "DIVANSU", "86", "LAKHAPATI", "Class 9th-A", "2024-07-15"],
  ["3", "DEVANSHU", "87", "KANHAIYA LAL", "Class 9th-A", "2024-07-15"],
  ["27", "HARSHITA PRAJAPAT", "89", "GOVIND KUMAR", "Class 9th-A", "2024-07-30"],
  ["5", "HEMENDAR SHONAK", "95", "SOURABH SHARMA", "Class 9th-A", "2025-07-01"],
  ["8", "VARUN JANGID", "97", "CHANDRASHEKHAR", "Class 9th-A", "2025-07-16"],
  ["6", "PARVEEN BHATI", "98", "DHARMA RAM", "Class 9th-A", "2025-07-16"],
  ["30", "SADAM KHAN", "99", "MUSTAK KHAN", "Class 9th-A", "2025-07-22"],
  ["2", "ASHOK", "106", "JIWAN DAN", "Class 9th-A", "2025-08-28"],
  ["9", "HIMANSHU MALI", "119", "DEVKISHAN MALI", "Class 10th-A", "2022-07-23"],
  ["11", "PAWAN SHARMA", "130", "KANHAIYA LAL SHARMA", "Class 10th-A", "2023-06-06"],
  ["12", "YUVRAJ JOSHI", "139", "KHETA RAM JOSHI", "Class 10th-A", "2024-06-20"],
  ["10", "KARTIK SHARMA", "141", "NARESH KUMAR SHARMA", "Class 10th-A", "2024-07-06"],
  ["57", "SUNIL SHARMA", "158", "GORDHAN SHARMA", "Class 11th-A", "2019-07-18"],
  ["53", "ARMAN KURESHI", "165", "BILAL KURESHI", "Class 11th-A", "2021-09-02"],
  ["54", "KARTIK SWAMI", "166", "HARI PRASAD", "Class 11th-A", "2021-09-11"],
  ["58", "TANMAY SHARMA", "167", "SASHIKANT", "Class 11th-A", "2021-09-13"],
  ["25", "MINAKSHI SAIN", "168", "MANOJ KUMAR SAIN", "Class 11th-A", "2021-09-13"],
  ["20", "ANANT DADHICH", "174", "AMIT KUMAR DADHICH", "Class 11th-A", "2022-05-24"],
  ["21", "YUVRAJ BHARGAWA", "176", "BHAGIRATH RAM BHARGAWA", "Class 11th-A", "2022-06-13"],
  ["55", "LALIT KUMAR MALI", "177", "DEVKISHAN MALI", "Class 11th-A", "2022-06-16"],
  ["56", "RAMESH SWAMI", "178", "BANWARI LAL SWAMI", "Class 11th-A", "2022-07-20"],
  ["13", "BALKISHAN GURJAR", "215", "SATYANARAYAN", "Class 11th-A", "2025-07-08"],
  ["32", "NIKESH KUMAR", "216", "MUKESH BAJIGAR", "Class 11th-A", "2025-07-14"],
  ["14", "BRIJMOHAN", "241", "SURENDRA DHOLI", "Class 12th-A", "2023-05-24"],
  ["16", "MANISH SHARMA", "243", "SHARWAN KUMAR SHARMA", "Class 11th-A", "2023-06-15"],
  ["15", "DHEERAJ PURI GOSWAMI", "266", "DURGESH PURI", "Class 12th-A", "2025-07-21"],
  ["17", "SAURABH SHARMA", "272", "OM PRAKASH SHARMA", "Class 12th-A", "2025-07-29"],
  ["18", "SIYA KANWAR", "277", "JIVAN DAN", "Class 12th-A", "2025-08-28"],
  ["23", "SUBHASH NATH", "279", "JAGDISH NATH", "Class 12th-A", "2025-09-15"],
  ["19", "KAMAL SHARMA", "NC346", "JAI PRAKASH SHARMA", "Class 10th-A", "2026-05-06"],
  ["38", "MANVI TANWAR", "NC354", "Mr. DINESH KUMAR TANWAR", "Class 9th-A", "2026-05-08"],
  ["44", "MAMTA", "NC355", "Mr. SURESH KUMAR", "Class 8th-A", "2026-05-08"],
  ["49", "KUNJ SHARMA", "NC358", "Mr. RAKESH KUMAR", "Class 6th-A", "2026-05-08"],
  ["40", "BABLU", "NC367", "Mr. RAJU RAM", "Class 9th-A", "2026-05-09"],
  ["39", "KRISH", "NC371", "Mr. VASHUDEV", "Class 9th-A", "2026-05-09"],
  ["37", "PUKHRAJ", "NC373", "Mr. REKHA RAM", "Class 9th-A", "2026-05-09"],
  ["22", "VINOD NATH SAPERA", "380", "Mr. SURAM NATH SAPERA", "Class 12th-A", "2026-04-10"],
  ["36", "NITESH", "NC382", "Mr. GHANSHYAM", "Class 9th-A", "2026-05-12"],
  ["42", "KOMAL", "NC383", "Mr. MUNNI LAL", "Class 8th-A", "2026-05-12"],
  ["51", "SANJU", "NC384", "Mr. MUNNI LAL", "Class 6th-A", "2026-05-12"],
  ["50", "PARIKA", "NC385", "Mr. BHAGARAM", "Class 6th-A", "2026-05-12"],
  ["41", "GANESH", "NC386", "Mr. BHAGWATI PRASAD SAHARMA", "Class 8th-A", "2026-05-12"],
  ["33", "PREMA RAM", "NC392", "Mr. MULA RAM", "Class 10th-A", "2026-05-12"],
  ["35", "TAMANNA", "NC404", "JAVED KURESHI", "Class 12th-A", "2026-05-12"],
  ["34", "HIMANSHU", "NC419", "Mr. JAY BHAGAWAN", "Class 10th-A", "2026-06-27"],
  ["62", "MANISHA CHINDALIYA", "NC422", "Mr. SHUBHKARAN CHINDALIYA", "Class 11th-A", "2026-06-30"],
  ["48", "AKASHAT BHABAR", "NC425", "Mr. MUKESH SHARMA", "Class 6th-A", "2026-07-03"],
  ["47", "MOHIT SHARMA", "454", "Mr. OMPRAKESH", "Class 11th-A", "2026-07-18"],
  ["45", "LAKSHAY", "NC463", "Mr. RAM AVTAR", "Class 10th-A", "2026-07-29"],
  ["46", "HIMANSHU", "NC464", "Mr. SATYAVIR", "Class 10th-A", "2026-07-29"],
].map(([certificateNo, studentName, admNo, parentName, classSec, issueDate]) => ({
  id: `issued-${certificateNo}`,
  certificateNo,
  type: "Transfer Certificate",
  studentName,
  admNo,
  parentName,
  classSec,
  issueDate,
  conduct: "Good",
  remarks: "TC Generated",
}));

export const DOCUMENT_CATEGORIES = [
  "Student Passport Photo",
  "Transfer Certificate (TC)",
  "Student Aadhaar Card",
  "Character Certificate",
  "Last Qualifying Marksheet",
];

export const VOUCHER_TYPES = ["Expense", "Income"];
export const VOUCHER_MODES = ["Bank Transfer", "UPI", "Cash", "Cheque"];

export const SALARY_CONDUCT_OPTIONS = [
  "Excellent",
  "Very Good",
  "Good",
  "Satisfactory",
];
