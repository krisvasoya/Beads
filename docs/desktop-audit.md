# Shayona Desktop — Phase 0 Repository Audit

**Source Repository:** `https://github.com/krisvasoya/shayona2`  
**Local Reference Inspected:** `C:\Users\krish vasoya\OneDrive\Desktop\shayona2`  
**Desktop Workspace:** `C:\Users\krish vasoya\OneDrive\Desktop\shayon deck`  
**Audit Date:** 2026-12-31

---

## 1. Executive Summary

**Shayona Invoice** (`package.json` name: `shayona-invoice`, version `1.0.0` / `app.json` `1.0.1`) is an offline-first, multi-tenant retail and wholesale billing and ledger management application built with **React Native `0.86.3`**, **Expo SDK `57`**, **React `19.2.3`**, **TypeScript `6.0.3`**, **TanStack React Query `v5`**, **Zustand `v5`**, **React Hook Form + Zod**, and **Supabase (PostgreSQL + Auth + Storage)**.

This audit is derived directly from inspecting the checked-out source files, SQL migrations, TypeScript types, services, screens, and automated tests—not solely from `README.md`.

### Verification Baseline Observed in Reference Repo
- `npx jest --passWithNoTests`: **24 test suites passed, 183 tests passed** (`23.726 s`).
- `npm run typecheck` (`tsc --noEmit`): **Passed (exit code 0)**.
- Local Windows toolchain verified for upcoming desktop phases: Node `v24.11.0`, npm `11.6.1`, `rustc 1.99.1`, `cargo 1.99.1`, `winget v1.30.320`.

---

## 2. Git Repository State & Uncommitted WIP Findings

1. **Branch Divergence (`master` vs `main`)**:
   - Remote `HEAD` (`origin/master`) points to `c9bf9bd` (`05bcb96` in reflog/history), whereas `origin/main` is ahead at `2e4b0d5` (`fix(theme): complete professional dark mode redesign and reposition floating settings button`, preceded by `7263a8e` README/tests/theme updates).
2. **Uncommitted Local Work-in-Progress in `shayona2` (`main`)**:
   The local `shayona2` working tree contains uncommitted changes implementing central **Google Drive PDF storage** (`shayonagroup6@gmail.com`):
   - `supabase/migrations/008_google_drive_pdf_storage.sql`
   - `supabase/functions/invoice-pdf/index.ts` (Deno Supabase Edge Function)
   - `server/index.js`, `server/package.json`, `server/.env.example` (Node/Express alternative backend using `googleapis`)
   - `src/services/googleDrivePdf.service.ts` + `src/services/__tests__/googleDrivePdf.test.ts`
   - `src/components/invoices/PdfViewerModal.tsx`
   - Modified: `src/types/database.ts`, `src/database/localStore.ts`, `src/services/invoice.service.ts`, `src/services/sync.service.ts`, `src/services/index.ts`, `src/localization/translations.ts`, `app/(app)/invoices/[id].tsx`, `supabase/migrations/007_profile_address.sql`, `tsconfig.json`, `.eslintignore`.
   - **Risk**: Because `008_google_drive_pdf_storage.sql` is uncommitted, we must treat those 5 `invoices` columns (`google_drive_file_id`, `pdf_storage`, `pdf_status`, `pdf_error`, `pdf_updated_at`) as **optional/pending verification** against the live Supabase project before desktop writes reference them in SQL inserts/updates.

---

## 3. Critical Discrepancies: `README.md` vs Actual Source Code

| Area | Claimed in `README.md` / Prompt Expectations | Actual Implementation in Source Code | Desktop Action |
| :--- | :--- | :--- | :--- |
| **Expenses Schema** | Categorized expenses (`Rent`, `Utilities`, `Salary`, etc.) | `public.expenses` (`006_expenses.sql`) has **only** `id`, `user_id`, `expense_date`, `amount` (BIGINT paise), `created_at`, `updated_at`. No `category` or `notes` columns. | Match actual DB schema (`expense_date`, `amount`). Do not invent unbacked `category` columns on production DB. |
| **Payments Schema** | Separate `payment_mode` field; `payment_history` table | Table is `public.payments` (`005_payment_history.sql`) with `id`, `user_id`, `invoice_id`, `amount`, `payment_date`, `notes`, `created_at`, `updated_at`. Payment mode is free-text in `notes` (e.g., `"Cash, UPI, Cheque, GPay..."`). | Preserve `payments` table contract; optionally offer quick-fill mode chips in UI that populate `notes`. |
| **Invoices Party & Status** | `customer_id`, `buyer_id`, `status` columns | Polymorphic `party_type` (`'CUSTOMER' \| 'BUYER'`) + `party_id` (`UUID`). No `status` column; Paid/Baki status is derived from `remaining_amount === 0` vs `> 0`. | Keep polymorphic `(party_type, party_id)` and derived status. |
| **Customer/Buyer Monthly Ledger** | "Detailed Monthly Ledger breakdown" | `customers/[id].tsx` & `buyers/[id].tsx` show summary totals (`total_bills`, `total_amount`, `total_jama`, `total_baki`) + flat invoice list. No month grouping UI in mobile. | Preserve summary + bill list and add client-side monthly grouping/filter view using `invoice_date`. |
| **Dashboard Net Profit** | "Net Profit/Balance" metric | `dashboard.service.ts` returns `totalBilledPaise`, `totalJamaPaise`, `totalBakiPaise`, `totalExpensesPaise`, `totalInvoicesCount`, `paidTransactionsCount`, `pendingInvoicesCount`, `recentInvoices`. No "Net Profit" KPI card is rendered. | Implement exact `DashboardMetrics` values from authoritative records. |

---

## 4. Existing Architecture & Reusable Business Logic

### Reusable Pure TypeScript Logic (Platform-Agnostic)
These modules have zero React Native / Expo runtime imports and can be ported or shared cleanly with `Shayona Desktop`:
- `src/utils/index.ts`: `formatCurrency` (`en-IN`, `INR`, 2 decimals), `rupeesToPaise` (`Math.round(num * 100)`), `paiseToRupees`.
- `src/utils/numberToWords.ts`: `numberToWordsEn`, `numberToWordsGu`, `amountInWords` (Indian numbering: Crore, Lakh, Thousand, Hundred).
- `src/utils/phone.ts`: `isValidIndianMobile`, `normalizePhoneE164`, `extract10DigitPhone`, `formatPhoneDisplay`.
- `src/features/dashboard/dateUtils.ts`: `getDateRange` (`TODAY`, `THIS_WEEK`, `THIS_MONTH`, `THIS_YEAR`, `CUSTOM`), `formatLocalDate`.
- `src/features/*/validation.ts`: Zod schemas for auth, invoices, customers, buyers, expenses.
- `src/features/auth/errors.ts`: `mapAuthError`.
- `src/localization/translations.ts`: Complete `en` and `gu` dictionaries (`nav`, `dashboard`, `invoices`, `createInvoice`, `customers`, `buyers`, `settings`, `businessProfile`, `updates`, `expenses`, `common`).
- `src/theme/colors.ts`, `spacing.ts`, `borderRadius.ts`, `typography.ts`: Exact light & dark palettes (`primary`, `accent`, `jama`, `baki`, `expense`, surfaces, borders).
- `src/services/pdf.service.ts` (`generateInvoiceHtml`, `formatInvoiceDate`, `escapeHtml`): Pure HTML/CSS A4 invoice template enforcing non-GST, Grand-Total-only, zero-Jama/Baki rules.

### Authoritative Business & Financial Rules
1. **Integer-Paise Arithmetic**: All monetary columns (`total_amount`, `paid_amount`, `remaining_amount`, `rate`, `amount`) are stored as `BIGINT` in **paise** (`1 INR = 100 paise`).
2. **Line Item Calculation**: `item.rate = rupeesToPaise(rate_rupees)`, `item.amount = Math.round(quantity * item.rate)`. `quantity` allows decimals (`NUMERIC(12, 3)` in PostgreSQL).
3. **Invoice Totals & Balance Invariant**:
   - `total_amount = SUM(item.amount)`
   - `remaining_amount = MAX(0, total_amount - paid_amount)`
   - `paid_amount` cannot exceed `total_amount` on creation/edit (`paidExceedsTotal` check).
4. **Sequential Invoice Numbering**: `INV-0001`, `INV-0002`, ... computed from `max(INV-(\d+)) + 1` per `user_id`, enforced in PostgreSQL by `UNIQUE (user_id, invoice_number)`.
5. **Partial Payment (`recordPayment`)**:
   - Requires `paymentRupees > 0`, existing `remaining_amount > 0`, and `paymentPaise <= remaining_amount`.
   - Inserts a `payments` row (`amount > 0`), increments `invoices.paid_amount`, and updates `invoices.remaining_amount`.
6. **Customer/Buyer Delete Protection**: Deletion is blocked if any invoice exists for that `party_id` and `party_type`.
7. **Customer-Facing PDF Rule**: Must render **only** Shop info (optional address if non-empty), Invoice # & Date, Party Name, Item rows, Amount in Words, **Grand Total**, Notes (if any), and Authorised Signatory. Strictly **no** `Subtotal`, `Jama`, `Paid Amount`, `Baki`, `Remaining Due`, `Payment History`, or `GST/CGST/SGST/IGST/HSN`.

---

## 5. Mobile-Specific Dependencies & Limitations

| Mobile Package / Pattern | Usage in `shayona2` | Limitation / Desktop Replacement |
| :--- | :--- | :--- |
| `expo-router`, `react-native`, `@expo/vector-icons`, `react-native-safe-area-context` | Mobile navigation, tabs, drawer, modals | Replace with React + Vite + React Router (or TanStack Router / view state) + Tailwind CSS 4 + Lucide React desktop shell. |
| `@react-native-async-storage/async-storage` | `localStore.ts`, `themeStore.ts`, `localization/index.ts`, web auth storage | Replace with **SQLite** (via Tauri SQL plugin / Rust DB layer) for business records & sync queue; typed settings store for preferences. |
| `expo-secure-store` | Native token persistence (`authStorage`) | Replace with Windows-appropriate secure session persistence (Tauri Stronghold / Windows Credential Manager or encrypted app-data store + memory fallback when `rememberMe` is false). |
| `expo-crypto` | `Crypto.randomUUID()` | Replace with Web Crypto `crypto.randomUUID()` (or Rust `uuid` v4). |
| `expo-print`, `expo-sharing`, `expo-file-system/legacy` | PDF file creation, native share sheet, WhatsApp sharing, print | Replace with Tauri native HTML-to-PDF / WebView print / Chromium/Edge headless or native Rust/print dialog + Save PDF via Tauri Dialog (`save`) + WhatsApp Web/Desktop `wa.me` / file drag-or-open-folder flow. |
| `expo-auth-session`, `expo-web-browser` | Google OAuth via `shayonainvoice://auth/callback` | Replace with Tauri loopback localhost OAuth callback listener or deep-link scheme (`tauri-plugin-oauth` / local HTTP listener). |
| `@react-native-community/netinfo` | `networkService` online/offline detection | Replace with browser `navigator.onLine` + `online`/`offline` events + lightweight Supabase reachability probe. |
| `expo-updates` | OTA updates (`update.service.ts`) | Desktop uses Windows installer upgrades (or optional signed Tauri Updater if configured later; disabled unless securely signed). |

---

## 6. Discovered Bugs, Technical Risks & Gaps in Existing Mobile Implementation

1. **CRITICAL — Offline `syncQueueItem` Overwrite Drops Line Items**:
   - `localStore.enqueueSyncItem` deduplicates by `(entity_id, entity)` and overwrites the earlier queue item. Creating an invoice offline (`CREATE` with `items`) and then recording a payment offline (`UPDATE` without `items`) overwrites the `INVOICE` queue payload, causing line items to never reach Supabase.
2. **CRITICAL — `supabase.auth.getUser()` Called on Local Reads/Writes**:
   - `invoiceService`, `customerService`, `buyerService`, `expenseService`, and `dashboardService` call `await supabase.auth.getUser()` before accessing `localStore`. In Supabase JS v2, `getUser()` performs a network request to `/auth/v1/user`, which fails or stalls when genuinely offline. Desktop must read the verified local session/user ID from `authStore` / `getSession()` for offline-first operations.
3. **Invoice `paid_amount` Concurrent Edit Conflict**:
   - `syncService` uses last-write-wins upsert on `invoices`. If Mobile and Desktop both record partial payments offline on the same invoice, the second `invoices` upsert overwrites `paid_amount` instead of reconciling from `payments`.
4. **Invoice Number Collision Offline**:
   - `getNextInvoiceNumber()` inspects only local invoices. Simultaneous offline billing on Mobile and Desktop can produce duplicate `INV-XXXX`, violating `invoices_user_invoice_number_unique` on sync.
5. **Non-Transactional `invoice_items` Sync Replacement**:
   - `syncQueueItem` deletes all server `invoice_items` for an `invoice_id` and then inserts the new list. Failure between `delete` and `insert` leaves the server invoice temporarily itemless.
6. **Hardcoded Fallback Supabase Credentials**:
   - `src/services/supabase/config.ts` contains a fallback `SUPABASE_URL` and `sb_publishable_...` key literal. Desktop should load public client config strictly from environment/build-time config without committing `.env`.
7. **Incomplete `priorityMap` in `syncService.processQueue`**:
   - `PAYMENT` and `EXPENSE` are absent from `priorityMap`, falling back to priority `99`.
8. **Cross-Account Backup Restore Behavior**:
   - `backupService.restoreBackup` silently remaps `backupData.userId` to `currentUserId` even if the backup came from another account. Desktop must explicitly guard against importing another account's backup (Section 4.J).
9. **Unused `payments` Update Trigger**:
   - `005_payment_history.sql` and `006_expenses.sql` define `updated_at` columns without `BEFORE UPDATE` triggers (unlike `001_initial_schema.sql`), so client `updated_at` timestamps must be supplied explicitly on upsert.
10. **Expense Deletion Asymmetry**:
    - `localStore.deleteExpense` hard-deletes immediately without a `PENDING_DELETE` tombstone, unlike `deleteInvoice` / `deleteCustomer` / `deleteBuyer`.
