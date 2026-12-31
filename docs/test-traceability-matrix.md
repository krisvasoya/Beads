# Shayona Desktop — Test Validation & Traceability Matrix

## 1. Baseline Test Verification (Executed Against `shayona2`)

Command executed in `C:\Users\krish vasoya\OneDrive\Desktop\shayona2`:
- `npx jest --json --passWithNoTests`: **24 passed / 24 total suites**, **183 passed / 183 total tests**, **0 failed**, **0 skipped** (`8.68 s`).
- `npm run typecheck` (`tsc --noEmit`): **Exit code 0**.

### Observed Per-Suite Inventory & Desktop Reuse Classification

| Mobile Test Suite (`shayona2`) | Verified Count | Desktop Reuse Classification | Notes |
| :--- | :---: | :--- | :--- |
| `src/utils/__tests__/phone.test.ts` | 6 | **Direct Reuse** | Pure TS (`isValidIndianMobile`, `normalizePhoneE164`, `extract10DigitPhone`, `formatPhoneDisplay`). |
| `src/localization/__tests__/localization.test.ts` | 6 | **Direct Reuse** | Pure TS dictionary key-parity checks (`en` vs `gu`). |
| `src/features/auth/__tests__/errors.test.ts` | 6 | **Direct Reuse** | Pure TS `mapAuthError`. |
| `src/features/auth/__tests__/validation.test.ts` | 10 | **Direct Reuse** | Pure Zod schemas (`signUpSchema`, `loginSchema`, etc.). |
| `src/features/customers/__tests__/customer.test.ts` | 8 | **Direct Reuse** | Pure Zod + ledger aggregation + safe-delete rule. |
| `src/features/buyers/__tests__/buyer.test.ts` | 8 | **Direct Reuse** | Pure Zod + ledger aggregation + safe-delete rule. |
| `src/features/dashboard/__tests__/dashboard.test.ts` | 10 | **Direct Reuse** | `dateUtils` + dashboard ledger math. |
| `src/features/invoices/__tests__/invoice.test.ts` | 15 | **Direct Reuse** | Invoice item & form Zod + integer-paise arithmetic. |
| `src/theme/__tests__/theme.test.ts` | 8 | **Adapter Required** | Token checks reuse directly; `AsyncStorage` store tests adapt to desktop `app_preferences` / `localStorage` adapter. |
| `src/services/__tests__/pdf.test.ts` | 12 | **Adapter Required** | `generateInvoiceHtml` & `numberToWords` reuse directly; `expo-print` / `expo-sharing` mocks adapt to desktop PDF save/print adapter. |
| `src/services/__tests__/e2e_edge_cases.test.ts` | 14 | **Adapter Required** | Paise math, date filters, HTML escaping reuse directly; remove Expo mocks. |
| `src/services/__tests__/business_profile.test.ts` | 4 | **Adapter Required** | Replace `expo-secure-store` / `expo-print` mocks with desktop Supabase/PDF adapters. |
| `src/services/__tests__/backup.test.ts` | 9 | **Adapter + Update Required** | Re-target from `AsyncStorage`/`expo-file-system` to SQLite/Tauri dialog, AND update cross-account test to verify rejection of foreign `userId` backups. |
| `src/features/invoices/__tests__/payment.test.ts` | 7 | **Desktop Integration Replacement** | Replace `AsyncStorage` `localStore` with real SQLite + atomic `recordPayment` outbox tests. |
| `src/features/invoices/__tests__/payment_history.test.ts` | 7 | **Desktop Integration Replacement** | Replace `localStore` + `expo-*` mocks with SQLite + PDF template assertions. |
| `src/features/expenses/__tests__/expense.test.ts` | 8 | **Desktop Integration Replacement** | Replace `localStore` with SQLite + tombstone `PENDING_DELETE` tests. |
| `src/database/__tests__/localStore.test.ts` | 3 | **Desktop Integration Replacement** | Replaced by Rust `cargo test` + SQLite migration, transaction, and `user_id` isolation tests. |
| `src/services/__tests__/sync.test.ts` | 2 | **Desktop Integration Replacement** | Expand from 2 basic tests into comprehensive outbox/conflict/recovery integration suite. |
| `src/services/__tests__/storage.test.ts` | 4 | **Desktop Integration Replacement** | Replace `SecureStore`/`AsyncStorage` tests with Windows DPAPI + `rememberMe` memory/disk tests. |
| `src/services/__tests__/security.test.ts` | 8 | **Desktop Integration Replacement** | Keep RLS/paise checks and add real SQLite cross-tenant + backup-ownership tests. |
| `src/services/__tests__/multi_user_security.test.ts` | 12 | **Desktop Integration Replacement** | Adapt local partition tests from `AsyncStorage` to SQLite + outbox isolation. |
| `src/services/__tests__/googleDrivePdf.test.ts` | 9 | **Deferred / Conditional** | Only port if migration `008` + `invoice-pdf` Edge Function are enabled by design decision. |
| `src/components/common/__tests__/AppModal.test.tsx` | 1 | **Excluded (Mobile UI)** | Replaced by React Testing Library tests for desktop Dialog/Modal components. |
| `src/services/__tests__/update.test.ts` | 6 | **Excluded (Expo OTA)** | `expo-updates` is mobile-only; desktop installer/upgrade verified in Phase 10. |
| **Total** | **183** | **8 Direct, 5 Adapter, 8 Desktop Integration, 1 Conditional, 2 Excluded** | |

---

## 2. Business Rule & Critical Scenario Traceability Matrix

| Rule ID | Business Rule / Critical Risk | Mobile Coverage (`shayona2`) | Required Desktop Test Coverage | Classification |
| :--- | :--- | :--- | :--- | :--- |
| **TR-01** | **Currency arithmetic & fractional quantities** (`Math.round(qty * rupeesToPaise(rate))`, up to ₹1 Crore) | `invoice.test.ts`, `e2e_edge_cases.test.ts` | Vitest domain unit tests + Rust integer-paise calculation tests | **Verified and safe** |
| **TR-02** | **Duplicate payment retries** (network failure after server insert must not insert 2nd payment or double-add `paid_amount`) | **Gap** (not tested in `sync.test.ts`) | Integration test: replay same `operation_id` / `payment_id` against mock/dev RPC & verify `payments` count = 1 and `paid_amount` incremented once | **Requires a code change** (new Desktop test + RPC) |
| **TR-03** | **Concurrent payments from two devices** (Mobile + Desktop both pay offline on same invoice) | **Gap** (not tested) | Integration test: pull server payment + push local payment via atomic delta RPC -> verify both `payments` rows retained and `paid_amount = p1 + p2` (and overpayment flag if `> total`) | **Requires a code change** + **Requires a database migration** |
| **TR-04** | **Stale invoice updates** (server `updated_at` newer than local `base_server_updated_at`) | **Gap** (mobile silently overwrites `SYNCED`) | Integration test: inbound pull skips/conflicts local `PENDING_UPDATE`; outbound update detects stale `base_server_updated_at` and writes `sync_conflicts` | **Requires a code change** |
| **TR-05** | **Offline invoice creation + offline payment** (must NOT drop `invoice_items` in outbox) | **Gap** (`localStore.enqueueSyncItem` bug) | Integration test: create invoice offline -> record payment offline -> verify `sync_outbox` retains both `INVOICE CREATE` (with `items`) and `PAYMENT CREATE` | **Requires a code change** |
| **TR-06** | **Interrupted queue processing & crash recovery** (`IN_FLIGHT` reset to `PENDING`, non-blocking `DEAD_LETTER`) | **Gap** | Rust + Vitest test: seed `IN_FLIGHT` row -> startup recovery resets to `PENDING`; seed 1 permanently failing (`23514`) row -> moves to `DEAD_LETTER` while subsequent valid rows still sync | **Requires a code change** |
| **TR-07** | **Account switching & cross-user isolation** (User B cannot view, mutate, or sync User A's local SQLite rows) | `localStore.test.ts`, `multi_user_security.test.ts` (mocked) | Real SQLite integration test: seed User A with pending outbox -> switch to User B -> verify User B queries return 0 User A rows and sync worker refuses User A outbox items | **Requires a code change** |
| **TR-08** | **Unauthorized cross-user reads & writes** (RLS + `invoice_items` ownership) | `multi_user_security.test.ts` (simulated) | Integration test verifying `invoice_items` pull query joins `invoices.user_id` + filters `parentInvoice.user_id === activeUserId`; Supabase RLS verified against dev project | **Verified and safe** (add Desktop pull filter test) |
| **TR-09** | **Database migration recovery** (SQLite versioned migrations `001..N` idempotent, rollback on error, WAL integrity) | **N/A** (mobile uses AsyncStorage) | Rust `cargo test`: apply migrations from empty DB, re-run idempotently, simulate partial failure rollback, verify `schema_migrations` state | **Requires a code change** (new Rust tests) |
| **TR-10** | **Backup export & restoration** (schema validation, `paid <= total`, **block foreign `userId`**, idempotent merge) | `backup.test.ts` (note: mobile remaps foreign `userId`) | Vitest + SQLite test: verify export excludes secrets; verify restore rejects wrong `userId`, rejects negative/corrupt JSON, restores idempotently without duplicates | **Requires a code change** |
| **TR-11** | **Non-GST Customer-Facing PDF & Gujarati rendering** (Grand Total only, no Jama/Baki/Subtotal/GST, HTML escaping) | `pdf.test.ts`, `e2e_edge_cases.test.ts`, `business_profile.test.ts` | Vitest template tests + Windows PDF export smoke test with local Gujarati fonts | **Verified and safe** (with local font bundling) |
