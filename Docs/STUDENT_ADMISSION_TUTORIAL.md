# Student Directory & Complete Admission Tutorial

**Eduaitor school workspace**

This tutorial covers the current **Student Directory**, **Add Student**, **Preview & Final Admit**, and **Fee Management (New)** flow. Schools can rename, hide, reorder, or add fields in **Admission Form Builder**, so your installed school may show fewer or more fields.

---

## 1. Before you start

### Required access

- Use a `school_admin`, `staff_admin`, or teacher/role account granted **students** and **admission** permissions. Directory filtering does not bypass backend school and submodule checks.
- You need permission to read classes/sections and transport routes.
- To use **Fee Management (New)**, the role also needs `fee-new` / **Fee Management** access.

### Prepare school setup

1. Select the correct **Academic Session** (usually `YYYY-YY`, e.g. `2026-27`).
2. Create the **Class** and, if used, **Section**, **Stream**, and optional subjects.
3. Verify class/section capacity.
4. Create transport routes in **Transport** before selecting **Transport Bus Route**.
5. Mark hostel residency separately in the hostel module after admission if your school tracks hostel blocks/rooms. Admission marks the student as **Hosteller**; it does not allocate a hostel room.
6. Configure fees before admission if you want **Step 07. Fee Breakdown** to show real totals:
   - **Fee Management (New) → Configuration → Fee Heads**
   - **Fee Management (New) → Configuration → Fee Structure**
   - **Publish** a class or student-group structure.
   - In **Student Groups**, leave `autoAssign` and `autoApplyFeeMapping` enabled if you want automatic group + dues creation.
   - For transport/hostel lines, ensure the student has the matching service enrollment. The admission form’s transport selection creates one automatically; hostel enrollments can also be managed on the **Fee Management (New)** fee desk.
   - If no published structure matches the class/student group and session, **Step 07** can show `0`. Assign a structure later in **Fee Management (New)**.

### Registration / lead shortcut

If the student was registered or is coming from a lead, open that record and choose **Admit** / **Admitted** where offered. Existing data is transferred into the admission form; still verify every field. An already-admitted registration cannot be admitted again. A failed entrance-exam check, if enabled, must be resolved first.

---

## 2. Student Directory before admission

**Path:** `/school/students` or **School → Students**.

### What is shown

- Active / inactive, new / promoted, confirmation, class/section, transport, hostel, fee-due, attendance, stream, category, and custom-field data.
- **Active** students are shown by default; inactive students can be opened with **Inactive** or **All**.
- Academic-session filtering follows the selected session; untagged/legacy records may remain visible for compatibility.
- **Open** opens the student drawer / **StudentView**.
- **Edit** reopens the admission form.
- **Activate / Deactivate** changes status without deleting.
- **Notes**, promotion, progression, documents, certificates, and exports are separate directory actions.

### Search and filters

Use **Search** for admission number, student ID, name, roll/SR number, Aadhaar, father, mother, guardian, or mobile. Combine it with:

- Status: **Active / Inactive / All**
- Admission: **Confirmed / Not Confirmed / All**
- Class and Section
- Gender
- Caste category
- Fee batch: **New / Promoted (Old)**
- Facility: **Boarding / Transport**
- **Fee due**
- Sorting on supported fields
- Clear individual filters or **Clear All Filters**

There is also a separate quick-search box. Search is escaped and case-insensitive; it does not treat user input as a regular expression.

---

## 3. Complete admission walkthrough

**Path:** `/school/student-manage` or **Students → Add Student**.

### Before the numbered steps

- Set **Confirmation Status**:
  - **Non-Confirmed** — do not require every normal field; use only for an incomplete admission. Format checks still run when data is present.
  - **Confirmed** — apply required fields and validation.
- **Admission Number** is read-only/system-generated on create (e.g. `STU0001`). Do not supply your own.
- **Parent/Student** portal credentials and admission source (lead/registration) are separate from academic data.

---

### Step 01. Student Identity

Required for **Confirmed** admission:

- **First Name**
- **Last Name**
- **Date of Birth**
- **Gender** (`Male`, `Female`, `Other`)

Optional unless shown/required by your school:

- **Admission Date**
- **Religion**
- **Caste Category** (`General`, `OBC`, `SC`, `ST`, `EWS`)
- **Student Aadhaar Number** — exactly 12 digits if entered
- **NIC Number**
- **SR No.**
- **PEN Number**
- **APAAR ID**

**Non-Confirmed** permits incomplete identity, but invalid Aadhaar/date/format values are still rejected.

---

### Step 02. Parent & Contact Details

Required for **Confirmed** admission:

- **Father Full Name**
- **Father Mobile** — 10 digits

Optional unless configured:

- **Father Email**
- **Mother Full Name**
- **Mother Mobile** — 10 digits if entered
- **Mother Email**
- **Local Guardian Name**
- **Local Guardian Relation**
- **Local Guardian / Alternate Mobile** — 10 digits if entered
- **Local Guardian Email**

Supplying a guardian name should be followed by guardian relationship details where required by your school. Invalid email/phone formats are rejected even on **Non-Confirmed** admissions.

---

### Step 03. Residential Address

Optional unless your school makes fields required:

- **Address Line**
- **City / Town / Tehsil**
- **State**
- **District**
- **PIN Code** — exactly 6 digits if entered

---

### Step 04. Class Placement, Hostel & Transport Assignment

- **Admitting Class** — required for **Confirmed** admission.
- **Allocated Section** — optional; choosing another class clears an incompatible section.
- **Academic Stream** — where applicable.
- **Student Residence Mode**:
  - **Day Scholar**
  - **Hosteller**
  - Legacy **Day Boarder** values can exist in stored data; hosteller + day-boarding + transport combinations must not conflict.
- **Transport Bus Route** — optional. Select a route only for non-hostellers. Hostellers have transport disabled and no transport fee.
- **Roll Number** and **Relative / Sibling** where enabled.
- Custom admission fields configured by your school.

#### What saving this step does automatically

On **Confirmed** admission, class/section capacity is checked. On save, Eduaitor can:

- Assign the correct student group by class + session + residence + transport.
- Create/repair transport and hostel service enrollment for fee calculations.
- Apply the published Fee Management (New) structure for that student group, then class, then eligible fee group.
- Generate dues when `autoAssign` / `autoApplyFeeMapping` is enabled.
- Preserve manually created enrollments and previously posted/paid dues; do not use admission to overwrite an existing paid result.

---

### Step 05. Previous School Details

Optional unless configured:

- **Previous School Name**
- **Previous School UDISE Code** — 11 digits if entered
- **Transfer Certificate No.**
- **School Leaving Date**
- **Previous School Class**
- **Last Result**
- **Previous School Address**

---

### Step 06. Original Student Documents

Upload **PDF / JPG / JPEG / PNG / WEBP**, maximum **2 MB per file**. Documents are optional in the default form; individual schools can require them.

Available slots include:

- **Student Passport Photo**
- **Transfer Certificate**
- **Student Aadhaar Card**
- **Character Certificate**
- **Last Qualifying Marksheet**
- Father/mother photo
- Birth certificate
- Father/mother Aadhaar

Additional custom document slots can be added. Existing documents can be replaced; preview a newly selected file before saving. A failed upload does not automatically discard already uploaded documents.

---

### Step 07. Fee Breakdown

This is a **read-only reference**, not a place to invent a fee structure.

- Confirm class, session, **Fee Batch**, residence, and transport route.
- Review fee heads, annual total, optional fees, discounts, and final total where shown.
- **Publish** a matching Fee Management (New) structure first if totals are `0`.
- A transport head is included only when transport is actually selected; a hostel head requires hostel service; optional heads require selection.
- Choose **Fee Batch New / Old** if your school distinguishes them.
- Confirm bus fee type / quarter only where shown. **Confirmed** admission may require a transport route and quarter.
- Fee totals are not freely editable. Apply discounts/concessions in Fee Management (New), not by editing `totalFee` / `finalFee`.

If totals are `0`, see **Troubleshooting** below.

---

### Step 08. Medical Condition / History

Optional:

- **Medical Condition / Health History**, including allergies or other relevant information.

Do not leave clinically important information until after admission if it affects school safety.

---

### Step 09. Parent & Student Portal Credentials

- **Parent Username** — defaults from available contact/admission data if supported; can be edited before first setup.
- **Parent Initial Password**
- **Student Username**
- **Student Initial Password**

**Confirmed** admission requires valid portal details. Use a temporary password, communicate it securely, and require first-login change. Do not reuse school-admin passwords. These are credentials, not academic fields.

---

### Step 10. Notes / Remarks

Optional:

- **Admission Notes / Office Remarks**
- scholarship reference
- hostel allotment note
- document reminder
- fee follow-up

Do not store payment secrets, Aadhaar scans beyond intended document fields, or unrelated sensitive data in notes.

---

### Preview & Final Admit

Review **Student**, **Parent**, **Address**, **Academic interest**, **Fee structure**, **Medical**, and **Notes**. Go back to correct anything. Then click **Final Admit** / **Save**.

- A **Non-Confirmed** admission can be completed later.
- **Confirmed** admission enforces required fields.
- After save, the student appears in **Student Directory**.
- Check **StudentView**, assigned class/section, group/fee status, documents, and parent/student credentials.
- A background fee/group automation failure does not necessarily prevent the student profile itself from being saved; inspect fee status and reconcile later.

---

## 4. After admission

### Verify Student Directory

1. Search for the new **Admission Number / Student ID**.
2. Confirm **Active** and **Confirmed / Non-Confirmed**.
3. Confirm class, section, stream, and academic session.
4. Confirm residence, transport route, and hostel allocation.
5. Confirm documents and fee status.

### Verify Fee Management (New)

1. Open **Student Groups**; verify assigned group and preference values.
2. Open **Student Fees**; verify structure and **approved** assignment.
3. Verify dues are generated; paid/posted dues are not overwritten.
4. Resolve **Unassigned / Needs review / Error / Not started** before collecting fees.
5. Use **Student Groups → Reconcile** or the proper revision workflow; do not create duplicate assignments manually.

### Complete portal setup

- Verify parent and student login.
- Confirm required first-login password change.
- Confirm family linkage and child visibility.
- Tell the family which portal to use and what contact email/mobile to keep updated.

---

## 5. Editing an existing student

1. **Students → Student → Edit**.
2. Change only required fields; re-check fee-relevant class, session, residence, and transport changes.
3. Keep **Admission Number** unchanged.
4. Re-verify class capacity, optional subjects, section, stream, and hostel/transport service.
5. Save and inspect the new fee structure / dues.
6. Use **Student Groups** or a fee revision for correction rather than overwriting paid/posted dues.

---

## 6. Bulk admission alternative

**Students → Bulk Upload** is for already-approved data, not a replacement for checking the form.

1. Download the current template.
2. Validate required **First Name / Last Name / class**, class and section names, contacts, dates, and IDs.
3. Do not invent duplicate Admission Numbers; leave generated fields blank.
4. Match **Student Residence Mode**, transport route, fee batch, and session exactly.
5. Upload and inspect per-row errors; correct and re-import only failed rows.
6. Reconcile student groups and dues afterward.

Single-student admission is preferable for new staff while validating school-specific rules.

---

## 7. Troubleshooting

| Symptom | Check |
|---|---|
| **Step 07 is `0`** | No matching **Published** Fee Management (New) structure; wrong class/group/session; no service enrollment; no eligible lines; totals are actually zero. |
| **Transport fee missing** | Non-hosteller; select a real route; correct route/fee line; active transport enrollment; no hidden optional flag. |
| **Hostel fee missing** | Correct hostel service enrollment; separate hostel-room allocation does not replace fee enrollment. |
| **No route in dropdown** | Create/activate transport route; route and student are in same school; transport disabled for hosteller. |
| **Class/section rejected** | Class belongs to school/session; section belongs to class; capacity; stream/optional-subject mismatch. |
| **Confirmed cannot proceed** | Required identity/parent/class/credential fields; invalid 10/11/12-digit field; email/phone; bus quarter. |
| **Duplicate admission** | Search first; registration already admitted; existing class+subject duplicate; do not create a second student. |
| **Document failed** | PDF/JPG/JPEG/PNG/WEBP; ≤2 MB; retry; then inspect document list. |
| **No record in Student Directory** | Search admission number; active/session; school; use **Non-Confirmed** or complete **Confirmed** fields; then retry. |
| **Filters show no records** | Clear all filters; check session, active/inactive, class, section, facility, admission, fee, and search; reset page. |
| **Fee/group not updated** | `autoAssign` / `autoApplyFeeMapping`; published structure; group matching; inspect fee error; reconcile. |

---

## 8. Test results for Student Directory

A temporary in-memory MongoDB test exercised `getStudents` against three created records (`QA-DAY`, `QA-TRANS`, `QA-INACTIVE`) in one school/session/class/section. No real school data was changed.

| Test | Result |
|---|---|
| Default / **Active** returns active only | Pass — 2 active; inactive excluded |
| **Inactive** returns inactive only | Pass — 1 inactive; active excluded |
| **All** status does not force active-only | Pass — no `isActive` restriction |
| Name search | Pass — `Transport` returned 1 correct student |
| Class filter | Pass — both active students in class returned |
| **Facility=Transport** | Pass — only `QA-TRANS` returned; `QA-DAY` excluded |
| Transport route populated | Pass |
| Pagination shape returned | Pass |
| `node --check studentController.js` | Pass |
| `node --check studentBulkController.js` | Pass |
| `npm run verify:student-groups` | Pass — all student-group automation checks |
| `npm run build` | Pass |
| Browser check | Reached login; **no authenticated private-screen test because no login credentials were provided** |

**Existing lint findings, not newly introduced admission changes:** `npx eslint src/pages/Students.jsx src/pages/StudentManagement.jsx` currently reports unused handlers, hook-dependency warnings, one `setState`-in-effect issue, and a missing `drawerStudent.classId` dependency. `Students.jsx` also has a `drawerStudent?.classId` hook warning. A production build still passes.

---

## 9. Suggested process modifications

### Recommended before scaling

1. **Split admission completeness from identity.** Keep **Non-Confirmed** admissions possible, but show clearly which records need review; do not label an incomplete student fully admitted.
2. **Make fee setup a hard precondition for Confirmed admission when fees are mandatory.** Keep a **Reconcile after publish** workflow; show `0` as **No published matching structure**, not silently as `₹0`.
3. **Keep Fee Management (New) as the source of truth.** Do not enter fee amounts in admission; remove legacy `totalFee` / `finalFee` collection from new workflows and keep them read-only compatibility fields.
4. **Make fee/group automation visible.** After saving, show `group`, `assignment`, `dues`, `needs_review`, or `error`, with a retry/reconcile button.
5. **Separate residence from service enrollment.** `Hosteller` and `Day Scholar + transport` are not enough; link hostel room and transport route explicitly and preserve manually created enrollments.
6. **Add a real admission review permission.** Distinguish `admissions.create`, `admissions.edit`, `admissions.confirm`, `fees.assign`, `documents.upload`, `portal.credentials`. Non-confirmed staff should not issue portal credentials or assign fees.
7. **Add safe bulk admission review.** Save imported rows first, show validation and duplicate candidates, then require explicit **Review → Confirm all** before publishing dues.
8. **Add guided fee correction.** Never edit paid/posted dues; require a revision, concession, discount, or refund workflow.
9. **Add admission audit trail.** Record who created/edited/confirmed, source registration/lead, class/session change, fee reconciliation, document upload, and credential reset.
10. **Add a no-login smoke-test profile for QA.** Use a disposable school/session/student, not production records, to test directory, admission, fee, and portal flows.

### Code-level findings from testing

- `facility=Transport` uses `{ transport: { $ne: null } }`. Current created records have `transport: null`, but **legacy rows with a missing `transport` field should be checked**; a stricter explicit `transport` ObjectId condition is safer.
- `applyKpiFilter`, `activeBadges`, and some clear-filter handlers can leave `page` unchanged; tests should verify page reset to 1 after every filter change.
- `Students.jsx` has a `drawerStudent.classId` hook-dependency inconsistency.
- `StudentManagement.jsx` has unused `addExtraDocument`, `updateExtraDocument`, `removeExtraDocument`, hook-dependency warnings, and a `setState`-in-effect issue.
- Full lint scans generated `hosting-upload` / Android assets in this repo and can exhaust Node heap; lint source-only paths in CI.
- Browser testing still needs a disposable school account; no credentials were available in this session.

### Current behavior to preserve

- Admission number generated server-side; duplicate/race handling on create.
- `Non-Confirmed` admission support.
- School-specific Admission Form Builder deltas.
- Class/section capacity and stream validation.
- Transport disabled for hostellers.
- Automatic student group + Fee Management (New) assignment.
- Published structures only.
- Paid/posted dues never silently overwritten.
- Manual service enrollments preserved.
- Parent and student portal credential setup.
