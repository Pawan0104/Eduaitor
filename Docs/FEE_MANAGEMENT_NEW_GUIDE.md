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
| **Student Fees**  | Student Assignment, Approval, Due Generation, Dues, Student Concession, Student Ledger                         |
| **Collection**    | Collect Fee, Payment History, Receipts, Refunds/Reversals                                                      |
| **Reports**       | Daily, Class-wise, Head-wise, Outstanding, Defaulters, Discount, Payment Mode, Refund/Reversal, Student Ledger |
| **Audit Trail**   | Server-persisted audit records for financial/config actions                                                    |


---



## 2. Core Concepts


| Concept                    | Meaning                                                                                                                        |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| **Fee Category**           | Grouping master, e.g. Academic, Transport, Hostel, Activities.                                                                 |
| **Fee Head**               | Actual charge item, e.g. Tuition Fee, Transport Fee, Hostel Fee.                                                               |
| **Fee Group**              | School-wide fee grouping (name + classes), created inline from the Fee Structure screen. Not a messaging group.                |
| **Fee Structure Version**  | Class/group/year fee template with head totals, frequency, due dates and late fees. Created as Draft, then Published. Published versions are immutable. |
| **Installment Plan**       | Due schedule. Supports `overall` and `head-wise` modes.                                                                        |
| **Discount Rule**          | Percentage or flat discount rule; can require approval.                                                                        |
| **Service Enrollment**     | Dated Transport/Hostel enrollment. Service heads are charged only when an active enrollment overlaps the relevant dates.       |
| **Student Fee Assignment** | Snapshot of structure + plan + optional heads + discounts + adjustments for a student. Must be approved before due generation. |
| **Fee Due**                | Persisted due record with original, discount, net, concession, due date, paid, outstanding, status.                            |
| **Student Concession**     | One-off discount for one student, applied oldest-due-first; can be edited or cancelled with a reason.                          |
| **Collection**             | Payment against one or more dues, with allocation rows. Uses idempotency key.                                                  |
| **Refund/Reversal**        | Financial reversal/refund sent for employee approval; allocation/due balances change only after approval, with reason and audit. |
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

Create categories first because heads belong to categories. Every school starts with `Tution`, `Transport` and `Hostel`. The **Fee Category** dropdown also has a final **+ Add new category** option; type a name there and it is created for the whole school.

**Example of an added category:**

1. `Activities`
2. `Sports`
3. `Exam`

**Why:** Reports and fee organization become clearer; categories and heads are not mixed.

---



## Step 2 — Configure Fee Heads

Go to **Configuration → Fee Heads**.

For each head, set:

- Name
- Fee Category
- Applies To: `All`, `New`, or `Old`
- Collection Type: `Recurring` or `One Time`
- Is Refundable
- Active

**Day Scholar relevant heads:** Tuition, Admission, Exam, Sports (optional), Transport.  
**Hosteler relevant heads:** Tuition, Admission, Exam, Sports (optional), Hostel, Mess.

Set **Collection Type** to `One Time` for heads such as a registration fee. That head is collected in the first installment only and is excluded from later dues; it is not prorated. Leave it `Recurring` for normal heads such as tuition.

**Service linkage:** Select the `Transport` or `Hostel` fee category to make a head service-linked. The backend derives the internal service type from that category; no separate Service Type field is shown. Do not rely on head-name heuristics.

---



## Step 3 — Create Fee Structures (Draft)

Go to **Configuration → Fee Structure**.

The form keeps only these fields:

- **Fee Structure Name**
- **Academic Year** (from the active school session)
- **Class / Group** — choose one of:
  - **Select classes** — tick one or more classes. One class targets that class directly; multiple classes create a backend Fee Group for those classes when the structure is saved. An optional group-name field appears when more than one class is selected.
  - **Existing group** — pick a school-wide Fee Group created earlier.
  - **Create new group** — type a name and tick the classes it covers; the group is created in the backend and selected immediately without resetting the form.

Each line keeps only:

- **Fee Head** (dropdown)
- **Total Amount**
- **Frequency** (only for Recurring heads: annually, half-yearly, quarterly or monthly)
- **Installment Amount** (auto-calculated from Total Amount ÷ frequency count)
- **Due Day of Month** (`1–31`) — the date used to build all installment due dates.
- **Late Fee** (Yes/No); when Yes, also **Late Fee Amount** and **Late Fee Frequency** (`daily`, `weekly`, `monthly`)

The academic session starts in **April**. For an entered due day `D`:

| Frequency | Due dates in 2026-27 when `D = 10` |
| --------- | ----------------------------------- |
| Monthly | 2026-04-10, 2026-05-10, … , 2027-03-10 |
| Quarterly | 2026-04-10, 2026-07-10, 2026-10-10, 2027-01-10 |
| Half-yearly | 2026-04-10, 2026-10-10 |
| Annually / One Time | 2026-04-10 |

If the entered day does not exist in a month (for example, 31 in June), the due date is clamped to the last day of that month. Legacy structures that still store a full `dueDate` keep working unchanged.

One Time heads do not show a frequency; the full amount is collected once in installment 1. When recurring heads are present, the One Time charge follows the earliest recurring due date; otherwise its April due date is used.

### Structure A — Class 5, 2026-27

| Fee Head | Total Amount | Frequency | Installment Amount | Due Day | First Due | Late Fee |
| -------- | ------------ | --------- | ------------------ | ------- | --------- | -------- |
| Registration Fee | ₹1,000 | One Time | ₹1,000 | 10 | 2026-04-10 | No |
| Tuition Fee | ₹40,000 | Quarterly | ₹10,000 | 10 | 2026-04-10 | Yes · ₹100 / daily |
| Transport Fee | ₹12,000 | Quarterly | ₹3,000 | 10 | 2026-04-10 | No |

### Structure B — Group "9-12 Boarding", 2026-27

| Fee Head | Total Amount | Frequency | Installment Amount | Due Day | First Due | Late Fee |
| -------- | ------------ | --------- | ------------------ | ------- | --------- | -------- |
| Tuition Fee | ₹44,000 | Half-yearly | ₹22,000 | 10 | 2026-04-10 | No |
| Hostel Fee | ₹30,000 | Half-yearly | ₹15,000 | 10 | 2026-04-10 | No |
| Mess Fee | ₹18,000 | Monthly | ₹1,500 | 10 | 2026-04-10 | Yes · ₹50 / monthly |

Save as **Draft**. Fee structure names must be unique within the school (case-insensitive); the form and API both reject duplicates. Draft rows have an **Edit** action that reopens the same form with all saved lines and target settings.

---



## Step 4 — Publish Fee Structure

From the structure screen, click **Publish**.

Publishing:

- validates lines (valid active heads, positive amounts, due dates, late fees and duplicate head handling)
- freezes frequency, installment amount and late-fee settings
- assigns a version number
- makes the version immutable

**Rule:** Published structures stay immutable so existing assignments and dues keep their frozen snapshots. Click **Edit** on a published row to create a fresh draft revision, change it, then publish it as the next version.

---



## Step 5 — Create Installment Plans

Go to **Configuration → Installment Plans**.

Plans remain available for custom schedules. If an assignment has no plan, dues are generated directly from the structure's frequency, installment amount and due dates; late-fee settings are copied onto each due.

The module supports both:

- **Overall plan:** amounts split across all applicable heads.
- **Head-wise plan:** each line targets a specific head.

Set **Installment no.** on each line to define the order explicitly. If it is blank, the earliest due date is treated as the first installment. One-time heads are always assigned to installment 1.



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



## Step 11 — Grant a Student Concession

Go to **Student Fees → Student Concession**.

Use this for a **student-specific, one-off discount** that is not part of a reusable discount rule. The accountant enters:

| Field               | Notes                                                                 |
| ------------------- | --------------------------------------------------------------------- |
| Student             | Required. Data is saved against this student and session only.        |
| Fee head            | Optional. Leave as **All heads** to adjust across every pending due.  |
| Discount amount (₹) | Required, positive amount stored internally as integer paise.         |
| Reason              | Required and shown in reports/audit.                                  |

Behaviour:

- The amount is applied to the student's **oldest outstanding dues first**.
- It cannot exceed the student's current outstanding dues for the selected scope.
- The due table now shows **Net**, **Concession**, and **Outstanding**.
- Outstanding is calculated as `net − concession − paid + refunded`.
- Editing an active concession reverses the old allocation and reapplies the new amount.
- Cancelling requires a reason, restores the applied amount to the dues, and is audited.

Example: if Aarav has a ₹15,250 April due and the accountant grants a ₹500 concession, his outstanding becomes ₹14,750. If he has already paid ₹4,000, the collection screen will offer the remaining ₹10,750 to collect.

---



## Step 12 — Collect Fees

Go to **Collection → Collect Fee**.

The collection screen shows the student's outstanding dues. You can:

- select one or more dues with the checkboxes
- let the screen auto-calculate the gross total from the outstanding amount of the checked dues
- choose an applicable discount rule from the **Discount** dropdown, or choose **Custom discount** and enter an amount
- see the discounted **To collect** amount update automatically
- choose mode: Cash, UPI, Cheque, Bank Transfer, Online
- add reference/UTR/remarks
- submit with an auto idempotency key

The backend recalculates the discount from the selected dues and the rule configuration. A custom discount cannot exceed the selected gross total: the input is capped while typing and again if the due selection changes, and the backend rejects an oversized value. The payable amount must remain greater than zero. Gross, discount and net amounts are stored on the receipt; the discount is consumed against the selected dues as a concession.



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



### Example C — Custom discount

Mira selects Hostel Term 1 (₹15,000), chooses **Custom discount** and enters ₹1,000.


| Due           | Gross   | Discount | To collect | Status |
| ------------- | ------- | -------- | ---------- | ------ |
| Hostel Term 1 | ₹15,000 | ₹1,000   | ₹14,000    | Paid   |


The receipt stores gross ₹15,000, discount ₹1,000 and net ₹14,000. The due gets a ₹1,000 concession and ₹14,000 payment, clearing its outstanding balance.


---



## Step 13 — Receipts, History, and Cancellation

Go to **Collection → Receipts / Payment History**.

Each receipt should show:

- receipt number
- student
- date
- payment mode
- amount
- allocation details
- status

Click **View** on a receipt to open a formatted receipt with the student, payment mode, gross total, discount, net collected, refunded amount, head-wise allocations and refund records. Legacy receipts that were saved before allocation records were exposed still open in this format; their detailed allocation table is shown as unavailable.

### Cancellation

Use **Cancel Receipt** only with a mandatory reason.

Cancellation:

- is server-persisted
- records actor and timestamp
- writes audit log
- does not silently erase history

> Cancellation/refund behavior should follow your approved financial policy. Use Audit Trail and Reports to review impact.

---



## Step 14 — Refunds / Reversals

Go to **Collection → Refunds & Reversals**.

Use when a collected amount must be returned or reversed.

Input:

- payment/receipt reference
- allocation(s)
- amount (partial/full as allowed)
- type: refund or reversal
- approver (dropdown of active school employees)
- reason
- idempotency key

Submitting **Send for Approval** creates a `pending` request only. No payment,
allocation or due balance is changed at this stage.

The selected employee signs in and uses **Approve** in the Refund Register.
Only then does the backend post the refund atomically. **Reject** removes the
pending request and records an audit entry so a corrected request can be sent.
A `school_admin` may review any request for that school.

**Example:** Aarav’s Sports Fee was charged by mistake and later collected.

- Refund amount: ₹2,000
- Reason: “Optional sports fee removed by approved adjustment”
- Approver: “Accounts Staff”
- Result: pending request appears in the Refund Register; after approval the
  allocation/due outstanding values update and the audit is logged.

**Controls:**

- cannot refund more than allocation paid minus already refunded
- duplicate idempotency prevented
- reversal constraints enforced by backend rules
- only the selected approver (or the school admin) can approve/reject
- balances are re-validated at approval time, so stale requests cannot overspend

---



## Step 15 — Student Ledger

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



## Step 16 — Reports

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
- Discount report includes both assignment snapshot discounts and active student concessions.
- Outstanding report includes the `Concession` column; cancelled concessions are excluded because their amounts are restored to dues.

---



## Step 17 — Audit Trail

Go to **Audit Trail**.

Use it to review:

- structure publish
- assignment create/approve/update
- due generation
- student concession create/update/cancel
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
9. Grant a student concession if an individual discount is approved.
10. Collect payments against dues.
11. Use refund/reversal only with reason and approval.
12. Review ledger, reports, and audit trail.

---



## 7. Known Notes / Verification Before Production

- Test on a transaction-capable MongoDB (replica set/Atlas) for full transaction behavior.
- Smoke-test end-to-end with real school data in a staging environment.
- Confirm discount approval policy, refund approval policy, and defaulter definition.
- Confirm Razorpay production configuration if online payments will be enabled for this new module.
- Legacy Fee Management and Fee Management (New) are separate; no automatic migration is performed by this implementation.

