# Shayona Desktop — Testing & Quality Assurance Plan

## 1. Automated Testing Stack

| Layer | Tooling | Scope |
| :--- | :--- | :--- |
| **Unit & Domain Tests** | Vitest | Paise arithmetic, `numberToWords` (EN & GU), Indian phone normalization, `dateUtils`, Zod schemas, non-GST HTML template assertions, backup validation. |
| **Component & Workflow Tests** | Vitest + React Testing Library | Auth forms, Dashboard filters, Invoice line-item editor, Payment modal validation, Customer/Buyer ledgers, Expense CRUD, Bilingual & Theme switching. |
| **Local DB & Sync Integration Tests** | Rust `cargo test` + Vitest integration suite | SQLite migrations, transactional atomicity, outbox ordering (`CUSTOMER`/`BUYER` -> `INVOICE` -> `PAYMENT`), crash recovery (`IN_FLIGHT` -> `PENDING`), `23505` collision handling, conflict detection, cross-account isolation. |
| **Static Verification** | `tsc --noEmit`, `eslint`, `cargo check`, `cargo clippy` | Zero TypeScript errors, zero lint errors, clean Rust build. |

---

## 2. Regression Baseline Ported from `shayona2`

The mobile repository (`shayona2`) has **24 Jest suites / 183 tests** all passing. Every domain invariant tested in `shayona2` must have an equivalent automated test in **Shayona Desktop**:

1. **Integer-Paise Arithmetic & Rounding**:
   - `3 * 33.33 -> 9999 paise` (₹99.99)
   - Multi-item decimal quantity (`1.5`, `2.5`, `5.5`) totals up to `₹1,00,00,000.00` (1 Crore)
   - `remaining_amount = Math.max(0, total_amount - paid_amount)`
2. **Invoice & Payment Business Rules**:
   - Empty items rejected; quantity `<= 0` rejected; negative rate rejected; rate `0` allowed
   - `paid_amount > total_amount` rejected
   - `recordPayment`: rejects `0`, negative, NaN, `> remaining_amount`, or payment on already-paid invoice
   - Sequential partial payments (`₹10,000` + `₹5,000` + `₹14,500` on `₹29,500` bill -> `0` Baki)
3. **Customer-Facing PDF Privacy & Non-GST Compliance**:
   - Contains shop name, phone, optional address (omitted when null/empty), party name, items, Amount in Words (EN & GU), **Grand Total**, Authorised Signatory
   - Strictly **excludes** `Subtotal`, `Jama`, `Paid Amount`, `Baki`, `Remaining Due`, `Payment History`, `GST`, `CGST`, `SGST`, `IGST`, `HSN`, `Tax`
   - HTML escapes `& < > " '`
4. **Account & Multi-User Isolation**:
   - SQLite queries for `User B` return zero rows belonging to `User A`
   - `recordPayment` / `getInvoiceById` by `User B` on `User A` invoice fails
   - Cross-account `AccountBackupV1` JSON import blocked when `backup.userId !== currentUserId`
5. **Offline Sync & Recovery**:
   - Offline invoice creation + offline payment does **not** drop `invoice_items` in outbox
   - Dependency ordering: `CUSTOMER`/`BUYER` synced before `INVOICE`, `INVOICE` before `PAYMENT`
   - Offline abort preserves outbox items across app restart
   - Duplicate retry / replay is idempotent (`no duplicate rows`)
   - Concurrent server modification triggers additive payment merge or conflict log instead of silent loss
6. **Localization & Theme**:
   - Exact key parity between `translations.en` and `translations.gu`
   - Light, Dark, System theme switching & persistence

---

## 3. Phase-by-Phase Verification Gates

After every development phase (Phases 1–10):
1. `npm run typecheck` (`tsc --noEmit`)
2. `npm run lint` (`eslint`)
3. `npm test` (Vitest unit & component tests)
4. `cargo test` (in `src-tauri/`)
5. `npm run tauri build` / `npm run tauri dev` launch verification (where applicable)
6. Git checkpoint commit with summary of changes, changed files, test outputs, and known issues.

---

## 4. Phase 10 Windows Release Verification Checklist

- Clean Windows 10/11 install verification (NSIS / MSI installer).
- Verify application icon, window title, version metadata, and Start Menu/Desktop shortcut.
- Verify Gujarati font rendering in UI and exported/printed PDFs on clean Windows without internet access.
- Verify upgrade from `v1.0.0` -> `v1.0.1` retains SQLite database, pending outbox items, preferences, and session safely.
- Verify mobile app (`shayona2`) remains completely unaffected and interoperates with shared Supabase data.
