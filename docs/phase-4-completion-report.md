# Shayona Desktop — Phase 4 Completion Report (100% Local-First Storage & Backup System)

**Project:** Shayona Desktop  
**Phase:** 4 (Revised — Permanent Local-First Desktop Architecture)  
**Date:** 2026-12-31  
**Workspace:** `C:\Users\krish vasoya\OneDrive\Desktop\shayon deck`  
**Reference Mobile App (`shayona2`):** Unmodified (verified via `git -C ...\shayona2 status`)

---

## 1. Local Storage Architecture & Cloud Dependency Removal

Shayona Desktop now operates **100% offline as a standalone Windows desktop application** with zero cloud storage, zero cloud synchronization, zero online authentication, and zero Supabase runtime dependency:

- **Removed Cloud & Sync Artifacts:**
  - Removed `https://*.supabase.co` and `wss://*.supabase.co` from Tauri CSP (`src-tauri/tauri.conf.json`).
  - Replaced Supabase env validation (`src/domain/environment.ts`, `.env.example`) with local-only descriptor `getLocalRuntimeEnvironment()` (`mode: 'local-only'`, `cloudSyncEnabled: false`, `requiresInternet: false`).
  - Removed all `sync_outbox` queue insertions from `src-tauri/src/db/commands.rs` and `src-tauri/src/db/ledger.rs`.
  - Added forward **Migration 3 (`003_local_first_auth_and_backups`)** in `src-tauri/src/db/migrations.rs`, which cleanly executes `DROP TABLE IF EXISTS sync_outbox;` without altering or deleting any authoritative business data (`profiles`, `customers`, `buyers`, `products`, `invoices`, `invoice_items`, `payments`, `expenses`).

- **Authoritative SQLite Database Location:**
  - Primary storage path: `%LOCALAPPDATA%\ShayonaEnterprise\shayona.db` (verified created at `C:\Users\krish vasoya\AppData\Local\ShayonaEnterprise\shayona.db` during launch smoke check).
  - **Seamless Legacy Data Preservation:** On startup, if `%LOCALAPPDATA%\ShayonaEnterprise\shayona.db` does not exist yet while a Phase 1–3 database exists at `%LOCALAPPDATA%\com.shayona.desktop\shayona.db`, `copy_legacy_db_if_present` uses SQLite's online `Backup` API (`rusqlite::backup::Backup`) to copy all records including WAL frames safely to `ShayonaEnterprise\shayona.db` while leaving the legacy file untouched.
  - **Startup Hardening:** Enables `PRAGMA foreign_keys = ON;`, `PRAGMA journal_mode = WAL;`, `PRAGMA synchronous = NORMAL;`, `PRAGMA busy_timeout = 5000;`, and runs `PRAGMA integrity_check(1)` at startup.

---

## 2. Backup Implementation & External Drive Support

Implemented in `src-tauri/src/db/backup.rs` and `src/features/backups/BackupsPage.tsx`:

- **Documented Format (`shayona-desktop-backup-v1`):**
  - Stored as `.shayonabackup` JSON envelopes containing: `formatVersion`, `schemaVersion`, `createdAt`, `appVersion`, `databaseEngine` (`sqlite3`), `recordCounts` (`profiles`, `customers`, `buyers`, `products`, `invoices`, `invoiceItems`, `payments`, `expenses`), `checksumSha256` (SHA-256 hex digest over canonical serialized `payload`), and `payload`.
- **Automatic Backups:**
  - **Pre-Migration Hot Snapshot:** Before applying pending schema upgrades (`has_pending_migrations`) on an existing database, `create_pre_migration_snapshot_if_needed` writes a verified SQLite online hot backup (`auto-pre-migration-v{old}-to-v{new}-{ts}.db`), checks `PRAGMA integrity_check(1)`, and logs it into `backup_history`.
  - **Periodic Auto-Backup:** On startup (`maybe_run_periodic_auto_backup`), if active business records exist and no verified backup exists within the last 24 hours, automatically writes and verifies an `AUTO_PERIODIC` backup in `%USERPROFILE%\Documents\Shayona Backups`.
  - **Pre-Restore Safety Backup:** Every restore automatically writes a verified `PRE_RESTORE` backup before touching existing tables.
- **Manual Backup & USB / External Drive Support:**
  - Destination selector lists `%USERPROFILE%\Documents\Shayona Backups`, Windows drives `D:`..`Z:` detected via `kernel32::GetDriveTypeW` (`DRIVE_REMOVABLE` USB drives & `DRIVE_FIXED` secondary drives), plus validated custom local folders.
  - All backup writes use atomic temp-file creation (`write` + `sync_all` + `rename`) followed by immediate read-back SHA-256 verification.
  - Primary database strictly remains in `%LOCALAPPDATA%\ShayonaEnterprise\shayona.db`. Disconnecting a USB drive returns a clear user-facing error (`Drive "..." is disconnected or unavailable...`) while daily shop billing continues normally.

---

## 3. Restore Verification & Database Integrity

- **Pre-Restore Validation (`parse_and_validate_backup_content` / `inspect_backup_file`):**
  - Rejects malformed/corrupted JSON, unsupported `formatVersion`, incompatible `schemaVersion > 3`, SHA-256 checksum mismatches, negative monetary amounts, and orphaned `invoice_items` or `payments` before opening a write transaction.
- **Atomic Transactional Restore (`restore_from_validated_envelope`):**
  - Runs inside a single SQLite transaction (automatic rollback on error), inserts records in strict FK parent-to-child order, preserves `local_operators`, verifies `PRAGMA integrity_check(1)` and `pragma_foreign_key_check` after commit, and returns restored record counts + pre-restore safety backup path.

---

## 4. Security & Local PIN / Password Authentication

Implemented in `src-tauri/src/db/crypto_local.rs`, `src-tauri/src/db/auth_local.rs`, `src/components/security/AppLockOverlay.tsx`, and `src/features/settings/SettingsPage.tsx`:

- **Cryptographic Hashing:** Pure-Rust RFC 6234 SHA-256, RFC 2104 HMAC-SHA256, and RFC 2898 PBKDF2-HMAC-SHA256 (**100,000 iterations** with per-operator random salt) + constant-time verification (`constant_time_eq`). Zero plaintext passwords or PINs are stored or logged.
- **Operator Experience:** Single-operator shops open directly when App Lock is disabled. When enabled in Settings, startup and `Ctrl+L` / **Lock App** require PIN/password verification cleanly, with support for Owner + Counter Staff operator profiles.
- **Filesystem & Capability Boundaries:** `capabilities/default.json` remains restricted to `core:default`. Path validation blocks `..` traversal, Windows system directories (`\Windows`, `\Program Files`, `\System32`), unsupported file extensions, and backup payloads exceeding 50 MB.

---

## 5. Dashboard Local Status

Updated `src/features/dashboard/DashboardPage.tsx` (removing all cloud sync terminology):
- Displays live **SQLite Integrity Verified** badge, resolved `%LOCALAPPDATA%\ShayonaEnterprise\shayona.db` path, **Last Verified Backup** timestamp, **Backup Reminder** banner when due, and direct **Backup Now** + **Backup & Restore** actions.

---

## 6. English-Only Printed Invoice Verification

In addition to local storage & backups, the printable A4 invoice ([src/components/invoices/PrintableInvoiceSheet.tsx](file:///C:/Users/krish%20vasoya/OneDrive/Desktop/shayon%20deck/src/components/invoices/PrintableInvoiceSheet.tsx) & [src/domain/invoicePrint.ts](file:///C:/Users/krish%20vasoya/OneDrive/Desktop/shayon%20deck/src/domain/invoicePrint.ts)) was updated and verified to output **100% English-only text** even when the application UI is set to Gujarati (`ગુજરાતી`):
- Uses exact required labels: `BILLED TO`, `Invoice No.`, `Date`, `Status` (`PAID` / `BAKI DUE`), `Item Description`, `Qty`, `Rate (₹)`, `Amount (₹)`, `Grand Total`, `Paid Amount`, `Remaining Balance Due`, `Amount in Words (EN)`, `Thank you for your business!`, and `AUTHORIZED SIGNATORY`.
- Outputs English amount in words only (e.g., `Three Lakh Six Thousand Rupees Only`), removing Gujarati words from printed bills while preserving `numberToWordsGu` and full Gujarati UI localization everywhere else in the app.
- Regression tests in `tests/domain.test.ts`, `tests/billing.test.tsx`, and `tests/phase3-ledger-payments.test.tsx` assert `/[\u0A80-\u0AFF]/` does not appear anywhere in `#shayona-print-root`.

---

## 7. Test & Verification Results

All automated checks passed **after final edits** with exit code `0`:

| Check | Command | Observed Result |
| --- | --- | --- |
| TypeScript | `npm run typecheck` | **Passed** (0 errors) |
| ESLint | `npm run lint` | **Passed** (0 errors, 0 warnings) |
| Vitest + RTL | `npm test` | **Passed: 6 files, 20 tests passed** (`domain.test.ts` 11, `app.test.tsx` 1, `billing.test.tsx` 2, `customers-products.test.tsx` 2, `phase3-ledger-payments.test.tsx` 2, `phase4-local-backup-auth.test.tsx` 2) |
| Rust & SQLite Tests | `npm run test:rust` | **Passed: 18/18 tests passed**, 0 warnings (`crypto_local` NIST/RFC vectors, `auth_local` PBKDF2 lock/operators, `backup` pre-migration snapshot, legacy copy, checksum corruption rejection, schema version check, atomic restore, disconnected drive handling, plus Phase 2–3 ledger & payment suites) |
| Frontend Build | `npm run build` | **Passed** (`443ms`) |
| Tauri Desktop Build | `npx tauri build --debug --no-bundle` | **Passed** (`src-tauri\target\debug\shayona-desktop.exe`) |
| Launch & DB Check | `shayona-desktop.exe` launch | **Alive=True Title=Shayona Desktop**; `C:\Users\krish vasoya\AppData\Local\ShayonaEnterprise\shayona.db` created (`DbExists=True`) |

**Visual Screenshots Limitation:** Live Chrome DevTools UI screenshot capture remains unavailable until Chrome remote debugging (`chrome://inspect/#remote-debugging`) is enabled locally. UI flows are covered by React Testing Library integration tests (`tests/phase4-local-backup-auth.test.tsx`, `tests/app.test.tsx`) and native desktop launch verification.

---

## 8. Recovery Instructions

1. **Undo a Mistaken Restore:** Open **Backup & Restore**, locate the automatic `shayona-pre-restore-*.shayonabackup` file created in `%USERPROFILE%\Documents\Shayona Backups`, click **Inspect & Verify**, and click **Restore This Backup**.
2. **Recover on a Fresh Windows Installation / Reinstall:** Copy your latest `.shayonabackup` file from USB/Documents, launch **Shayona Desktop**, go to **Backup & Restore -> Choose .shayonabackup File from PC / USB...**, verify green `Integrity & SHA-256 Verified`, and click **Restore This Backup**.
3. **Database Migration Failure:** Check `%USERPROFILE%\Documents\Shayona Backups\auto-pre-migration-*.db` (verified SQLite hot snapshot taken automatically before any schema upgrade).

---

## 9. Files Created & Modified

- **Rust Backend:** `src-tauri/Cargo.toml`, `src-tauri/tauri.conf.json`, `src-tauri/src/lib.rs`, `src-tauri/src/db/mod.rs`, `src-tauri/src/db/migrations.rs`, `src-tauri/src/db/commands.rs`, `src-tauri/src/db/ledger.rs`, `src-tauri/src/db/crypto_local.rs` (new), `src-tauri/src/db/auth_local.rs` (new), `src-tauri/src/db/backup.rs` (new).
- **Frontend & Domain:** `.env.example`, `src/domain/environment.ts`, `src/types/billing.ts`, `src/services/db.service.ts`, `src/features/billing/hooks.ts`, `src/store/workspaceStore.ts`, `src/localization/translations.ts`, `src/components/security/AppLockOverlay.tsx` (new), `src/features/backups/BackupsPage.tsx` (new), `src/features/dashboard/DashboardPage.tsx`, `src/features/settings/SettingsPage.tsx`, `src/components/layout/DesktopShell.tsx`, `src/App.tsx`.
- **Tests & Docs:** `tests/domain.test.ts`, `tests/app.test.tsx`, `tests/phase4-local-backup-auth.test.tsx` (new), `docs/phase-4-completion-report.md` (new).

---

**Ready for Review:** Phase 4 is complete. Waiting for your approval before proceeding to **Phase 5 (Packaging / Polish / Windows Release)**.
