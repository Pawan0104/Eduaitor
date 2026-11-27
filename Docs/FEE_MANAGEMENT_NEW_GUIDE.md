# Fee Management (New) — Step-by-Step Guide

This guide explains the **new, isolated** Fee Management module added to EduAitor.

- **Frontend route:** `/school/fee-management-new`
- **Backend base API:** `/api/fee-new`
- **Sidebar:** Finance & Office → **Fee Management (New)**
- **Legacy module:** Existing Fee Management remains unchanged. This new module uses its own models, APIs, counter, receipts, allocations, and audit log.

> **Important:** This module is authoritative only for data created inside Fee Management (New). Do not assume old fee records are automatically migrated.

---

## 1. Module Structure

The workspace is organized into tabs:


| Tab               | Purpose                                                                                                        |
| ----------------- | -------------------------------------------------------------------------------------------------------------- |
| **Overview**      | Summary cards, quick links, current academic session                                                           |
| **Configuration** | Categories, Heads, Structures, Installment Plans, Discount Rules, Transport/Hostel Enrollments                 |
| **Student Fees**  | Student Assignment, Approval, Due Generation, Dues, Student Ledger                                             |
| **Collection**    | Collect Fee, Payment History, Receipts, Refunds/Reversals                                                      |
| **Reports**       | Daily, Class-wise, Head-wise, Outstanding, Defaulters, Discount, Payment Mode, Refund/Reversal, Student Ledger |
| **Audit Trail**   | Server-persisted audit records for financial/config actions                                                    |


---



## 2. Core Concepts


| Concept                    | Meaning                                                                                                                        |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| **Fee Category**           | Grouping master, e.g. Academic, Transport, Hostel, Activities.                                                                 |
| **Fee Head**               | Actual charge item, e.g. Tuition Fee, Transport Fee, Hostel Fee.                                                               |
| **Fee Structure Version**  | Class/section/year fee template. Created as Draft, then Published. Published versions are immutable.                           |
| **Installment Plan**       | Due schedule. Supports `overall` and `head-wise` modes.                                                                        |
| **Discount Rule**          | Percentage or flat discount rule; can require approval.                                                                        |
| **Service Enrollment**     | Dated Transport/Hostel enrollment. Service heads are charged only when an active enrollment overlaps the relevant dates.       |
| **Student Fee Assignment** | Snapshot of structure + plan + optional heads + discounts + adjustments for a student. Must be approved before due generation. |
| **Fee Due**                | Persisted due record with original, discount, net, due date, paid, outstanding, status.                                        |
| **Collection**             | Payment against one or more dues, with allocation rows. Uses idempotency key.                                                  |
| **Refund/Reversal**        | Server-recorded financial reversal/refund against allocations, with reason and audit.                                          |
| **Audit Log**              | Immutable action record: who did what, when, and on which entity.                                                              |


---



## 3. Example Setup Used in This Guide



## Academic year

`2026-27`

## Two students


| Student          | Type        | Class   | Section | Profile                                   |
| ---------------- | ----------- | ------- | ------- | ----------------------------------------- |
| **Aarav Sharma** | Day Scholar | Class 5 | A       | Uses school transport, no hostel          |
| **Mira Patel**   | Hosteler    | Class 6 | A       | Uses hostel and mess, no school transport |




## Example masters



### Categories


| Category   | Code       | Active |
| ---------- | ---------- | ------ |
| Academic   | ACADEMIC   | Yes    |
| Transport  | TRANSPORT  | Yes    |
| Hostel     | HOSTEL     | Yes    |
| Activities | ACTIVITIES | Yes    |




### Heads


| Head          | Category   | Service Type | Optional | Applies To | Default |
| ------------- | ---------- | ------------ | -------- | ---------- | ------- |
| Tuition Fee   | Academic   | None         | No       | All        | ₹40,000 |
| Admission Fee | Academic   | None         | No       | New        | ₹5,000  |
| Exam Fee      | Academic   | None         | No       | All        | ₹4,000  |
| Sports Fee    | Activities | None         | Yes      | All        | ₹2,000  |
| Transport Fee | Transport  | `transport`  | No*      | All        | ₹12,000 |
| Hostel Fee    | Hostel     | `hostel`     | No*      | All        | ₹30,000 |
| Mess Fee      | Hostel     | `hostel`     | No*      | All        | ₹18,000 |


For service heads, configure the head as applicable in structure, but actual charging happens only when the student has an active matching service enrollment overlapping the due/service period.

---



## 4. Step-by-Step Workflow



## Step 1 — Configure Fee Categories

Go to **Configuration → Fee Categories**.

Create categories first because heads belong to categories.

**Example:**

1. Add `Academic` / `ACADEMIC`
2. Add `Transport` / `TRANSPORT`
3. Add `Hostel` / `HOSTEL`
4. Add `Activities` / `ACTIVITIES`

**Why:** Reports and fee organization become clearer; categories and heads are not mixed.

---



## Step 2 — Configure Fee Heads

Go to **Configuration → Fee Heads**.

For each head, set:

- Name, code
- Category
- Default amount (rupees in UI; stored as paise in backend)
- Optional/non-optional
- Applies To: `All`, `New`, or `Old`
- Service Type: `None`, `transport`, or `hostel`
- Active

**Day Scholar relevant heads:** Tuition, Admission, Exam, Sports (optional), Transport.  
**Hosteler relevant heads:** Tuition, Admission, Exam, Sports (optional), Hostel, Mess.

**Best practice:** Do not use “bus/hostel” name heuristics as business logic. Use `serviceType`.

---



## Step 3 — Create Fee Structures (Draft)

Go to **Configuration → Fee Structure**.

Create a structure per class/section/academic year.

### Structure A — Class 5, 2026-27


| Head          | Amount  | Optional | Service Type |
| ------------- | ------- | -------- | ------------ |
| Tuition Fee   | ₹40,000 | No       | None         |
| Admission Fee | ₹5,000  | No       | None         |
| Exam Fee      | ₹4,000  | No       | None         |
| Sports Fee    | ₹2,000  | Yes      | None         |
| Transport Fee | ₹12,000 | No       | transport    |




### Structure B — Class 6, 2026-27


| Head          | Amount  | Optional | Service Type |
| ------------- | ------- | -------- | ------------ |
| Tuition Fee   | ₹44,000 | No       | None         |
| Admission Fee | ₹5,000  | No       | None         |
| Exam Fee      | ₹4,000  | No       | None         |
| Sports Fee    | ₹2,000  | Yes      | None         |
| Hostel Fee    | ₹30,000 | No       | hostel       |
| Mess Fee      | ₹18,000 | No       | hostel       |


Save as **Draft**.

---



## Step 4 — Publish Fee Structure

From the structure screen, click **Publish**.

Publishing:

- validates lines (valid active heads, positive amounts, duplicate head handling)
- assigns a version number
- makes the version immutable

**Rule:** If you need a change after publish, create a new draft/version. Do not edit a published structure in place.

---



## Step 5 — Create Installment Plans

Go to **Configuration → Installment Plans**.

The module supports both:

- **Overall plan:** amounts split across all applicable heads.
- **Head-wise plan:** each line targets a specific head.



### Plan 1 — Class 5 Overall Quarterly (Day Scholar)

Mode: `overall`


| Installment | Due Date   | Amount  | Prorate |
| ----------- | ---------- | ------- | ------- |
| April       | 2026-04-10 | ₹15,250 | No      |
| July        | 2026-07-10 | ₹15,250 | No      |
| October     | 2026-10-10 | ₹15,250 | No      |
| January     | 2027-01-10 | ₹15,250 | No      |


Total = ₹61,000 (Tuition 40,000 + Admission 5,000 + Exam 4,000 + Sports 0/optional not selected + Transport 12,000)

> Actual total depends on selected optional heads and approved adjustments. The plan must match the assignment net total unless an approved custom adjustment makes it valid.



### Plan 2 — Class 6 Head-wise (Hosteler)

Mode: `head-wise`


| Head          | Label       | Due Date   | Amount  | Prorate |
| ------------- | ----------- | ---------- | ------- | ------- |
| Tuition Fee   | Term 1      | 2026-04-10 | ₹22,000 | No      |
| Tuition Fee   | Term 2      | 2026-09-10 | ₹22,000 | No      |
| Admission Fee | One-time    | 2026-04-10 | ₹5,000  | No      |
| Exam Fee      | Half-yearly | 2026-08-10 | ₹2,000  | No      |
| Exam Fee      | Annual      | 2027-01-10 | ₹2,000  | No      |
| Hostel Fee    | Term 1      | 2026-04-10 | ₹15,000 | No      |
| Hostel Fee    | Term 2      | 2026-09-10 | ₹15,000 | No      |
| Mess Fee      | Term 1      | 2026-04-10 | ₹9,000  | No      |
| Mess Fee      | Term 2      | 2026-09-10 | ₹9,000  | No      |


Total = ₹1,01,000 (if Sports not selected)

---



## Step 6 — Create Discount Rules (Optional)

Go to **Configuration → Discount Rules**.

Examples:


| Rule                  | Type       | Value  | Scope                  | Requires Approval |
| --------------------- | ---------- | ------ | ---------------------- | ----------------- |
| Sibling Discount      | Percentage | 10%    | Tuition Fee / Academic | Yes               |
| Staff Ward Concession | Flat       | ₹2,000 | All                    | Yes               |


Use approval for financial exceptions.

---



## Step 7 — Add Transport/Hostel Enrollment

Go to **Configuration → Transport/Hostel Enrollment**.

### Day Scholar — Aarav Sharma (Transport)


| Field        | Value                 |
| ------------ | --------------------- |
| Student      | Aarav Sharma          |
| Type         | Transport             |
| Route        | Route 3 - City Center |
| Pickup Point | Green Park Gate       |
| Start Date   | 2026-04-01            |
| End Date     | 2027-03-31            |
| Active       | Yes                   |




### Hosteler — Mira Patel (Hostel)


| Field      | Value                 |
| ---------- | --------------------- |
| Student    | Mira Patel            |
| Type       | Hostel                |
| Room Type  | Girls Dorm A / Double |
| Mess Plan  | Veg Standard          |
| Start Date | 2026-04-01            |
| End Date   | 2027-03-31            |
| Active     | Yes                   |


**Rule:** Transport/Hostel fee heads are applied only when a matching active enrollment overlaps the due/service period.

---



## Step 8 — Create Student Fee Assignment

Go to **Student Fees → Assignments**.

### Assignment A — Aarav (Day Scholar, New admission)


| Field              | Value                     |
| ------------------ | ------------------------- |
| Student            | Aarav Sharma              |
| Academic Year      | 2026-27                   |
| Structure Version  | Class 5 / v1 (Published)  |
| Installment Plan   | Class 5 Overall Quarterly |
| Start Date         | 2026-04-01                |
| Optional Heads     | None selected             |
| Discount Rules     | None                      |
| Custom Adjustments | None                      |


**Snapshot result:**

- Tuition Fee = ₹40,000
- Admission Fee = ₹5,000 (applies to New)
- Exam Fee = ₹4,000
- Transport Fee = ₹12,000 (enrollment active)
- **Net Total = ₹61,000**



### Assignment B — Mira (Hosteler, New admission)


| Field             | Value                                                   |
| ----------------- | ------------------------------------------------------- |
| Student           | Mira Patel                                              |
| Academic Year     | 2026-27                                                 |
| Structure Version | Class 6 / v1 (Published)                                |
| Installment Plan  | Class 6 Head-wise                                       |
| Start Date        | 2026-04-01                                              |
| Optional Heads    | Sports Fee selected                                     |
| Discount Rules    | Sibling Discount 10% on Tuition (if approved/applied)   |
| Custom Adjustment | -₹1,000 on Admission Fee, reason: “Management approval” |


**Snapshot example:**

- Tuition Fee = ₹44,000 − ₹4,400 discount = ₹39,600
- Admission Fee = ₹5,000 − ₹1,000 adjustment = ₹4,000
- Exam Fee = ₹4,000
- Sports Fee = ₹2,000
- Hostel Fee = ₹30,000
- Mess Fee = ₹18,000
- **Net Total = ₹97,600**

> Exact discount/adjustment calculation depends on the selected rule and approved adjustment. All adjustments should carry a reason.

---



## Step 9 — Approve Assignment

In Assignments, use **Approve**.

**Rule:** Only approved assignments can generate dues.

Approval records:

- approver/actor
- timestamp/status
- audit log entry

If an approved assignment needs change, create a new draft revision (do not silently mutate old approved financial history).

---



## Step 10 — Generate Dues

Go to **Student Fees → Due Generation & Dues**.

You can generate by:

- `assignmentId`, or
- `classId + academicYear`



### Aarav (Overall plan) — generated dues


| Due | Head/Label          | Due Date   | Original | Discount | Net     | Status |
| --- | ------------------- | ---------- | -------- | -------- | ------- | ------ |
| D1  | April Installment   | 2026-04-10 | ₹15,250  | ₹0       | ₹15,250 | Unpaid |
| D2  | July Installment    | 2026-07-10 | ₹15,250  | ₹0       | ₹15,250 | Unpaid |
| D3  | October Installment | 2026-10-10 | ₹15,250  | ₹0       | ₹15,250 | Unpaid |
| D4  | January Installment | 2027-01-10 | ₹15,250  | ₹0       | ₹15,250 | Unpaid |




### Mira (Head-wise plan) — generated dues


| Due | Head                 | Due Date   | Net      | Status |
| --- | -------------------- | ---------- | -------- | ------ |
| D1  | Tuition Fee Term 1   | 2026-04-10 | ₹19,800* | Unpaid |
| D2  | Admission Fee        | 2026-04-10 | ₹4,000   | Unpaid |
| D3  | Exam Fee Half-yearly | 2026-08-10 | ₹2,000   | Unpaid |
| D4  | Tuition Fee Term 2   | 2026-09-10 | ₹19,800* | Unpaid |
| D5  | Hostel Fee Term 1    | 2026-04-10 | ₹15,000  | Unpaid |
| D6  | Mess Fee Term 1      | 2026-04-10 | ₹9,000   | Unpaid |
| D7  | Hostel Fee Term 2    | 2026-09-10 | ₹15,000  | Unpaid |
| D8  | Mess Fee Term 2      | 2026-09-10 | ₹9,000   | Unpaid |
| D9  | Exam Fee Annual      | 2027-01-10 | ₹2,000   | Unpaid |
| D10 | Sports Fee           | 2026-04-10 | ₹2,000   | Unpaid |


Illustrative after tuition discount split across tuition lines.

**Idempotency:** Running due generation again does not create duplicates. Existing paid/outstanding values are not overwritten by rerun.

---



## Step 11 — Collect Fees

Go to **Collection → Collect Fee**.

The collection screen shows selected student dues. You can:

- select one or multiple dues
- enter per-due allocation (head-wise/partial)
- or allocate a combined amount across selected dues
- choose mode: Cash, UPI, Cheque, Bank Transfer, Online
- add reference/UTR/remarks
- submit with an auto idempotency key



### Example A — Aarav pays April installment by UPI


| Field           | Value                |
| --------------- | -------------------- |
| Student         | Aarav Sharma         |
| Selected Due    | D1 April Installment |
| Amount          | ₹15,250              |
| Mode            | UPI                  |
| UTR             | UTR123456789         |
| Idempotency Key | auto UUID            |


**Result:**

- Receipt created: `FNRCP-...`
- D1 becomes `Paid`
- Allocation row created for D1
- Student ledger updated
- Audit log entry created



### Example B — Mira pays combined April dues by Bank Transfer

Selected dues:

- Tuition Term 1 = ₹19,800
- Admission Fee = ₹4,000
- Hostel Term 1 = ₹15,000
- Mess Term 1 = ₹9,000


| Field        | Value         |
| ------------ | ------------- |
| Total        | ₹47,800       |
| Mode         | Bank Transfer |
| Reference No | BNK-77881     |
| Payment Date | 2026-04-08    |


**Result:**

- One receipt, multiple allocation rows.
- Selected dues become Paid/Partially Paid based on allocation.
- One collection action is auditable end-to-end.



### Example C — Partial payment

Mira pays only ₹10,000 against Hostel Term 1 (₹15,000).


| Due           | Net     | Paid now | Outstanding | Status  |
| ------------- | ------- | -------- | ----------- | ------- |
| Hostel Term 1 | ₹15,000 | ₹10,000  | ₹5,000      | Partial |


---



## Step 12 — Receipts, History, and Cancellation

Go to **Collection → Receipts / Payment History**.

Each receipt should show:

- receipt number
- student
- date
- payment mode
- amount
- allocation details
- status



### Cancellation

Use **Cancel Receipt** only with a mandatory reason.

Cancellation:

- is server-persisted
- records actor and timestamp
- writes audit log
- does not silently erase history

> Cancellation/refund behavior should follow your approved financial policy. Use Audit Trail and Reports to review impact.

---



## Step 13 — Refunds / Reversals

Go to **Collection → Refunds & Reversals**.

Use when a collected amount must be returned or reversed.

Input:

- payment/receipt reference
- allocation(s)
- amount (partial/full as allowed)
- type: refund or reversal
- reason
- idempotency key

**Example:** Aarav’s Sports Fee was charged by mistake and later collected.

- Refund amount: ₹2,000
- Reason: “Optional sports fee removed by approved adjustment”
- Result: refund record created, allocation/due outstanding updated, audit logged.

**Controls:**

- cannot refund more than allocation paid minus already refunded
- duplicate idempotency prevented
- reversal constraints enforced by backend rules

---



## Step 14 — Student Ledger

Go to **Student Fees → Student Ledger** or **Reports → Student Ledger**.

Ledger should show, per student:

- assignment snapshot
- due rows
- discounts/adjustments
- collections/allocations
- refunds/reversals
- outstanding and overdue



### Aarav ledger snapshot (after April payment)


| Item         | Amount                           |
| ------------ | -------------------------------- |
| Net Assigned | ₹61,000                          |
| Paid         | ₹15,250                          |
| Outstanding  | ₹45,750                          |
| Overdue      | ₹0 (before next due date passes) |




### Mira ledger snapshot (after combined + partial)


| Item         | Amount                      |
| ------------ | --------------------------- |
| Net Assigned | ₹97,600                     |
| Paid         | ₹57,800                     |
| Outstanding  | ₹39,800                     |
| Overdue      | depends on due dates/status |


---



## Step 15 — Reports

Go to **Reports**.

Available report types:

- Daily Collection
- Class-wise Collection
- Head-wise Collection
- Outstanding Dues
- Defaulters
- Discount/Concession
- Payment Mode
- Refund/Reversal
- Student Ledger

**Important report rules:**

- Collection reports exclude refunds/reversals/cancellations and count settled payments only.
- Outstanding/defaulters are based on due outstanding and due date, not only “no payment this month”.
- Head-wise comes from allocation records.
- Discount report comes from assignment snapshot/discount application data.

---



## Step 16 — Audit Trail

Go to **Audit Trail**.

Use it to review:

- structure publish
- assignment create/approve/update
- due generation
- collections
- receipt cancellation
- refunds/reversals

Every financial action should have actor, action, entity, timestamp, and relevant details.

---



## 5. Day Scholar vs Hosteler — Quick Comparison


| Area                | Aarav (Day Scholar)            | Mira (Hosteler)                             |
| ------------------- | ------------------------------ | ------------------------------------------- |
| Service enrollment  | Transport enrollment           | Hostel enrollment                           |
| Service heads       | Transport Fee                  | Hostel Fee + Mess Fee                       |
| Optional head       | Sports not selected            | Sports selected                             |
| Plan type           | Overall quarterly              | Head-wise                                   |
| Discount/adjustment | None                           | Tuition discount + admission adjustment     |
| Due generation      | 4 overall installment dues     | Multiple head-wise dues                     |
| Collection          | Single UPI installment payment | Combined payment + partial payment examples |
| Ledger complexity   | Simple                         | More detailed due/allocation lines          |


---



## 6. Recommended Operating Checklist

1. Create categories and heads.
2. Create and publish structure versions.
3. Create installment plans.
4. Add discount rules if needed.
5. Add transport/hostel enrollments with dates.
6. Create student assignment and review snapshot.
7. Approve assignment.
8. Generate dues.
9. Collect payments against dues.
10. Use refund/reversal only with reason and approval.
11. Review ledger, reports, and audit trail.

---



## 7. Known Notes / Verification Before Production

- Test on a transaction-capable MongoDB (replica set/Atlas) for full transaction behavior.
- Smoke-test end-to-end with real school data in a staging environment.
- Confirm discount approval policy, refund approval policy, and defaulter definition.
- Confirm Razorpay production configuration if online payments will be enabled for this new module.
- Legacy Fee Management and Fee Management (New) are separate; no automatic migration is performed by this implementation.

