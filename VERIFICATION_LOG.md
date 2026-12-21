# Eduaitor Verification Log

Source document: `allUpdates.docx`
Method: running app (`localhost:5174`) + code/automated checks
Last updated: 21 Dec 2026

---

## Point 1 — Gate Pass request form: “Who is picking up?” = Other

**Status: PASS (verified in the running app)**

- Other select karne par relation field, pickup person name/mobile, Government ID section aata hai.
- ID Type dropdown: Aadhaar, PAN card, Driving license, Voter ID.
- ID number field mandatory.
- Saare fields fill karne ke baad bhi photo ke bina **Submit Request disabled** raha.
- Photo upload karne ke baad **Submit Request enabled** ho gaya.
- Backend validation: `gatepassController.js:255`; guard ID match: `gatepassController.js:648-649`.

---

## Point 2 — Request → Admin/Reception approval → OTP → Guard verification

**Status: PASS (app for approval/OTP; guard matching code-verified)**

- Parent ne gate pass submit kiya → school admin ke **Gate Pass Desk** queue mein request aayi.
- School Admin ne **Approve** → confirmation panel → **Confirm Approve**.
- Message: “Gate pass approved. OTP is ready in the parent app.”
- Parent app mein request **Approved** dikhi aur detail panel mein **“Gate OTP (share with pickup person)”** + **Resend OTP** aaya.
- OTP conversation/log mein print nahi kiya gaya.
- Guard side code evidence: Govt ID match `gatepassController.js:648-649`, OTP verify `:656-696`, entry `:706-711`, exit `:712-716`.

---

## Point 3 — Student Pickup & Handover

**Status: PASS (core flow)**

Verified in the running app:
- Parent → Gate Pass → Student Pickup → approved pickup contact select kiya.
- Government ID type (Aadhaar) + ID number enter kiya.
- Request create hone par status **Request Created** aur message:
  “Awaiting school approval. OTP will appear here after the school approves this pickup.”
- Approval se pehle koi OTP generate/display nahi hua.

Verified by automated database test:
- School approval ke baad OTP generate hota hai.
- Guard galat Government ID number enter kare to reject hota hai.
- Sahi Government ID (spaces ignored) + OTP → `awaiting_teacher_handover`.
- Assigned teacher handover confirm karta hai → `handover_confirmed`.
- Security exit confirm karta hai → `completed_exit_confirmed`.

Note: test child ke paas live QA school mein class/section assign nahi hai, isliye teacher-handover step automated test se verify hua, live UI se nahi.

---

## Point 4 — Home Dashboard: “Student And Direct Admission”

**Status: PASS (verified in the running app)**

- School Admin home menu par **“Student And Direct Admission”** naam ka koi tile/text nahi mila.
- Ab alag modules dikhte hain: **Students Directory** (students) aur admissions apne alag module se.
- Combined tile hata diya gaya hai, isliye us number par click karne par galti se **ALL STUDENTS** redirect hone wala behaviour bhi nahi raha.

---

## Point 5 — Home Dashboard: Science Labs / Research Projects / SI Reagents / Calibration QC

**Status: PASS (verified in the running app)**

- School Admin menu par **Science Labs**, **Research Projects**, **Reagents / SI Stock**, **Calibration / Quality Control** mein se kuch bhi nahi dikhta.
- Dead `inventory_assets` module aur sidebar link hata diye gaye hain.
- Replacement module aapke decision ke baad add hoga.

---

## Point 6 — Home Dashboard: Hostel and GPS Fleet shown together

**Status: PASS (verified in the running app)**

- Combined **“Hostel & GPS Fleet”** item nahi milta.
- Ab alag-alag modules hain: **Hostel Management** aur **Transport & GPS Fleet**.

---

## Point 7 — Transport/Hostel Enrollment Fee Management in Configuration

**Status: PASS (fixed during verification)**

- Pehle ye Fee Management ka alag top-level tab tha.
- Ab **Configuration → Transport / Hostel Enrollment** sub-tab mein hai.
- Running app (`?tab=configuration&screen=enrollments`) par enrollment screen aur **New Enrollment** button dikhte hain.
- Enrollment create / edit / delete / Active-Inactive support hai.

---

## Point 8 — Fee Collection: student search bar

**Status: PASS (verified in the running app)**

- Collection Register mein **“Search students by name, mobile number or class”** search box hai.
- Student picker mein **Adm No.**, **Class** dropdown, aur **Student** search + **Show students** hai.
- QA school par fees module enable karke “QA Unified Student” search kiya → matching student option (`QA Unified Student Login · 9000004242 · QA-UL-STU-USER`) aa gaya.

---

## Point 9 — Late fee on overdue dues

**Status: PASS (automated test + running app)**

- Late fee structure line se aata hai (`lateFee.enabled`, `amountPaise`, `frequency`). ₹100/day hardcoded nahi hai — structure mein configure karna hota hai.
- Automated test: ₹100/day, 11 din overdue → ₹1,100 assessed; outstanding includes it; paid late fee not charged twice.
- Running app: overdue `Demo Lab Fee` row par base ₹100 ke saath **Late ₹10.00** aur Outstanding **₹110.00** dikha, status `late`.

---

## Point 10 — Discount approval / verification

**Status: PASS (verified in the running app)**

- Custom discount par approval required hota hai (`FeeNewCollection.jsx:762-768`).
- App flow test: QA student ke dues par custom discount → Approver aur Verifier dropdowns populate hue → **Request approval** → status **Pending Approval** → **Approve** → **Pending Verification** → **Verify** → **Verified**.
- Panel/receipt mein dikhte hain: APPROVED BY, VERIFIED BY, reason, APPROVED AT, VERIFIED AT, APPROVAL ID.
- Bug fix: `normaliseMeta` `employees` ko drop kar raha tha, isliye approver/verifier dropdown khaali the. Ab `employees` pass-through hai (`FeeManagementNew.jsx`).
- Backend approvals: `feeNewService.js:2678-2795`, model `feeNewDiscountApproval.js`.

---

## Point 11 — Due date format + Total Amount column

**Status: PASS (verified in the running app)**

- Collection register header order: `Due Date → Total Amount → Outstanding → Late Fee → ...`
- Due dates readable format mein hain (`04/01/2027`, `21 Dec 2026`); koi raw ISO `YYYY-MM-DD` date nahi mili.

---

## Point 12 — Fee Heads “Applies to”

**Status: PASS (fixed and verified in the running app)**

- Pehle UI mein invalid group values the jo backend reject karta tha; ab sirf **All / New / Old** hain.
- App test: “QA Applies To Test” head banaya with **Applies to = New** → list row mein `New` persist hua.
- Test head delete kar diya.

---

## Point 13 — Student Groups creation + auto assignment

**Status: PASS (verified in the running app)**

- Student Groups screen par **Generate groups** option hai.
- Paanch standard groups banti hain: **Day Scholar, Day Scholar with Transport, Residential, Day Boarding, Day Boarding with Transport**.
- Test: Generate groups chalane par Grade 2 ke liye **5 Groups** ban gayi (`Grade 2 – Day Boarding (2026-27)`, etc.).
- Page par assignment automation bhi hai: preferences save karne par group re-evaluate, best published fee mapping apply aur dues generate hote hain.

---

## Point 14 — Fully paid row: selection checkbox disappears

**Status: PASS (verified in the running app)**

- Overdue due select karke **Take Fee** kiya → API `201`, message **“Fee collected”**, receipt `FNRCP-000004`, amount ₹500.
- Student dobara kholne par paid row: `Demo Tuition Fee · Due 01/12/2026 · Out ₹0.00 · paid`
- Us paid row ke liye **koi checkbox nahi** mila.
- Side observation: payment ke baad success card turant page reset hone se dikhai nahi diya (alag item ke roop mein track karna hai).

---

## Point 15 — Payment success screen with Print / Save

**Status: PASS (fixed during verification, app-verified)**

- Pehle payment ke baad `onCollected` parent meta reload karta tha, jisse collection component unmount ho jaata tha aur success receipt turant gayab ho jaati thi.
- Ab payment ke baad sirf dues/history reload hoti hai; success screen mounted rehti hai.
- App test: **Take Fee** → “Payment successful”, “Print” aur “Save receipt” buttons, “Collected successfully”, NET COLLECTED dikha.

---

## Point 16 — Collection status: paid / upcoming / due / late

**Status: PASS (fixed and verified in the running app)**

- Rule: upcoming before the due month, due from the 1st of the due month through the last date, late after that, paid once settled.
- Register ka `deriveFeeStatus` pehle due date se “due” karta tha; ab due month ke 1st se karta hai (doc rule ke mutabik).
- App observations:
  - `04/01/2027` → **upcoming**
  - `25/12/2026` → **due**
  - `01/12/2026` overdue row → **late** (payment se pehle)
  - paid row → **paid**

---

## Point 17 — Payment Date + Receipt Date columns

**Status: PASS (verified in the running app)**

- Collection register header: `... Approval → Payment Date → Receipt Date → Status`
- Dono columns present hain (payment date pehle se tha, receipt date bhi add hai).

---

## Point 18 — Fee collection screen redesign (“scientific study” view)

**Status: PARTIAL (needs a concrete design reference)**

- Current screen already reference-style analytical layout hai: left two-panel fee desk (student picker, dues, collection) + right dense collection register with 12 columns.
- Codebase mein literally “scientific study view” naam ka koi component nahi hai, isliye exact match verify nahi kar sakta.
- Agar koi mockup/reference screenshot hai to share karein, main us hisaab se redesign kar dunga.

---

## Point 19 — Reports: transport route-wise / bus-wise + hostel-wise

**Status: PASS (verified in the running app)**

- Reports page par tabs: **Transport · Route-wise**, **Transport · Bus-wise**, **Hostel-wise**.
- Route-wise table live data dikha raha hai (`Demo Route`, student count, due count, billed/collected/outstanding).

---

## Point 20 — “Gate Pass system is not working properly”

**Status: PARTIAL (no specific failure reproduced)**

- Request form, admin approval, OTP in parent app: PASS (Points 1–2, verified in the app).
- Guard verification (Govt ID + OTP + entry/exit): code verified (`gatepassController.js:648-716`), guard-side UI not exercised live.
- Route-level role checks added for manage / action / verify.
- Agar koi specific action fail ho raha hai (e.g. guard verification, barcode scan, exit), uska exact screen/step bata dein to reproduce karke fix karunga.

---

## Point 21 — Hostel Residence Assign Student

**Status: PASS**

- Student dropdown strictly residence-opted students ka (`hostelOpted` / `studentType`), poori list (`limit=all`).
- “Allotment Date” label use hota hai.
- Resident actions: Edit + Remove Student; koi Delete option nahi.

---

## Point 22 — Visitor Entry Request

**Status: PASS (minor UI note)**

- Form school admin UI se hidden; admin ko details/approvals dikhte hain.
- Registered parent/guardian ke naam, mobile aur photo ab resident API se aate hain aur verification box mein dikhte hain.
- 10-digit phone, ID proof aur visiting resident backend par mandatory.
- Duplicate “Whom visiting” row hata di gayi.
- Default filter All, isliye submit ke baad naya “awaiting parent authorization” entry aur count turant dikhta hai.
- Check-in aur check-out times alag dikhte hain; visitor log delete nahi ho sakta.
- Minor: phone input par UI-level 10-digit maxLength pending.

---

## Point 23 — Hostel Records → Reports

**Status: PASS**

- Card “Reports” ke naam se hai aur `/hostel-attendance?tab=reports` par le jaata hai.
- HostelAttendance ab `?tab=reports` read karta hai.
- Staff ke liye hostel attendance/outing routes add kiye.

---

## Point 24 — Transport live tracking + driver/attendant trip

**Status: PASS (attendant existing staff login se)**

- School admin dashboard par live tracking available hai.
- Transport attendance trips ab server-side persist hoti hain: trip start/end, riders, Present/Absent statuses.
- Start/End par Bus trip events bhi fire hote hain (parent alerts).
- Alag attendant credentials nahi banaye: `Attendant` model mein login fields nahi hain, isliye attendant Staff/Teacher login (transport access) se kaam karta hai.

---

## Point 25 — Staff directory export (PDF + Excel)

**Status: PASS**

- Staff panel mein **Export Excel** aur **Export PDF** buttons.
- Excel mein poori directory; PDF landscape A4 key columns ke saath.

---

## Point 26 — Non-teaching staff Full-Time error

**Status: PASS**

- Model aur controller dono `"Full Time"` ko `"Full-Time"` normalize karte hain; `Visiting` bhi supported.
- In-memory test verified.

---

## Point 27 — Teacher subject linking

**Status: PASS (correction ke saath)**

- Teacher form mein subjects ke checkbox picker.
- Correction ke mutabik is form se **sirf subject** link hota hai, class nahi; class/section linkage Classes & Subjects page par hai.
- `syncTeacherToClasses` test verified: selected subjects class section details mein link hote hain, remove karne par row hatti hai.

---

## Point 28 — Assign Optional Subject to Students

**Status: PASS**

- Optional Group card par button; class ke wo students list hote hain jinka optional subject blank hai.
- Assign ke baad student list se hat jaata hai.

---

## Point 29 — Teacher diary: only assigned sections

**Status: PASS**

- `/classes/teacher/my-classes` ab sirf wahi sections return karta hai jahan teacher class teacher ya subject teacher hai.
- In-memory test verified.

---

## Point 30 — Diary attachment

**Status: PASS (upload path external service)**

- Teacher diary form mein attachment input (max 3 files, image/PDF).
- Files Cloudinary par upload hoke entry ke saath save hoti hain aur diary list mein link dikhte hain.

---

## Point 31 — Parent diary icon

**Status: PASS**

- `/parent/diary` route, Parent menu aur sidebar entry, notification deep-link add kiya.
- Parent dashboard ka existing diary link ab valid route par jaata hai.

---

## Point 32 — Parent New Blog: Categories

**Status: PASS**

- Parent/student blog form se Category field hide hai aur payload mein bhi nahi jaati.

---

## Point 33 — Blog review / approve

**Status: PASS**

- Admin/teacher ke paas Pending tab hai with approve/reject actions.

---

## Point 34 — Blog writing for teacher and admin

**Status: PARTIAL**

- School admin: available.
- Teacher: `blogs` module teacher preset mein add kiya, lekin option tabhi dikhta hai jab school ne blogs module subscribe kiya ho aur teacher ko permission mile.

---

## Point 35 — Science Labs replacement

**Status: PENDING**

- Purane dead links remove kar diye. Replacement module ka decision aapka hai; decide hone par add kar dunga.

---

## Notes

- Live cPanel site tabhi ye changes dikhayegi jab `eduaitorcpanel` repo ka latest `admin/` folder server par pull/upload hoga.
- Backend changes ke liye backend ka latest deploy zaroori hai.
