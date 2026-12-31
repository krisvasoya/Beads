# Shayona Enterprise Desktop — Phase 5 Completion & Release Report

**Project:** Shayona Enterprise Desktop  
**Version:** `1.0.0`  
**Phase:** 5 — Windows Installer, Production Readiness & Release  
**Date:** 2026-12-31  
**Workspace:** `C:\Users\krish vasoya\OneDrive\Desktop\shayon deck`  
**Reference Mobile App (`shayona2`):** Unmodified

---

## 1. Windows Native Application & Installer Artifacts

Configured complete Windows packaging and branding across `package.json`, `src-tauri/Cargo.toml`, `src-tauri/tauri.conf.json`, `index.html`, and `src-tauri/src/lib.rs`:

| Artifact | Path | Verified Size / Metadata |
| --- | --- | --- |
| **Release Binary** | `src-tauri\target\release\shayona-desktop.exe` | Version `1.0.0`, ProductName `Shayona Enterprise`, FileDescription `Shayona Enterprise` |
| **NSIS Installer (Recommended)** | `src-tauri\target\release\bundle\nsis\Shayona Enterprise_1.0.0_x64-setup.exe` | **3,492,822 bytes (3.33 MiB)** — per-user install, creates Desktop shortcut, Start Menu shortcut, uninstaller |
| **WiX MSI Installer** | `src-tauri\target\release\bundle\msi\Shayona Enterprise_1.0.0_x64_en-US.msi` | **4,780,032 bytes (4.56 MiB)** — MSI package with `ProductIcon`, Desktop shortcut, Start Menu & Uninstall shortcuts |

### Live Windows Installer & Uninstaller Verification Results
Executed `Shayona Enterprise_1.0.0_x64-setup.exe /S` on Windows:
- `InstalledExe=True` (`%LOCALAPPDATA%\Shayona Enterprise\shayona-desktop.exe`)
- `DesktopShortcut=True` (`Desktop\Shayona Enterprise.lnk`)
- `StartMenuShortcut=True` (`Start Menu\Programs\Shayona Enterprise.lnk`)
- `InstalledLaunchAlive=True`, `Title=Shayona Enterprise`
- Ran `uninstall.exe /S`:
  - `AfterUninstallExeExists=False`
  - `DbPreserved=True` (`%LOCALAPPDATA%\ShayonaEnterprise\shayona.db`: `163,840 bytes` before uninstall -> `163,840 bytes` after uninstall — untouched!)

---

## 2. Phase 5 Security, Reliability & Bundle Improvements

1. **Brute-Force PIN Protection (`src-tauri/src/db/auth_local.rs`, `src/services/db.service.ts`):**
   - 5 consecutive failed unlock attempts trigger a persistent 30-second cooldown across restarts.
2. **Automatic Inactivity Lock (`src/App.tsx`, `src/features/settings/SettingsPage.tsx`, `src/features/billing/hooks.ts`):**
   - Configurable idle lock timer (`5 / 10 / 15 / 30 Minutes` or `Never`, default `10 Minutes`) locks the workspace automatically when App Lock is active, alongside manual **Lock App** (`Ctrl+L`).
3. **Strict Backup Validation & USB Transfer Verification (`src-tauri/src/db/backup.rs`, `src/features/backups/BackupsPage.tsx`):**
   - Added explicit header `recordCounts` vs payload verification alongside SHA-256 checksum, schema compatibility (`v1..v3`), FK integrity, and `PRAGMA integrity_check(1)` after restore.
   - Added clear UI security disclosure noting SHA-256 verifies integrity without encrypting JSON contents.
4. **Production Chunk Optimization (`vite.config.ts`):**
   - Added Rolldown `manualChunks` (`vendor-react`, `vendor-forms`, `vendor-query`, `vendor-icons`), eliminating all >500 kB Vite build warnings cleanly (`index` 326.54 kB, `vendor-react` 411.31 kB).

---

## 3. Final Test & Build Gate Results (Run After Final Code Edit)

| Gate | Command | Result |
| --- | --- | --- |
| TypeScript | `npm run typecheck` | **Passed** (`0` errors) |
| ESLint | `npm run lint` | **Passed** (`0` errors, `0` warnings) |
| Frontend + E2E Suite | `npm test` (`vitest run`) | **Passed — 7 files, 22 tests passed** (includes `phase5-release-e2e.test.tsx`: full 14-step customer/product/invoice/partial-payment/English-only print/ledger/expense/USB-backup/restart/restore flow, PIN cooldown & `Ctrl+L` lock) |
| Rust & SQLite Suite | `npm run test:rust` | **Passed — 20/20 tests passed**, `0` warnings (includes PBKDF2 lockout, USB fresh-PC restore, tampered header count rejection, pre-migration snapshots) |
| Frontend Release Build | `npm run build` | **Passed** (`551ms`, zero chunk warnings) |
| Windows Installer Build | `npm run tauri build` | **Passed** (NSIS `.exe` + WiX `.msi` generated in `src-tauri\target\release\bundle\`) |

---

## 4. English-Only Printing & Offline Independence Verification

- **Printed Invoices (`PrintableInvoiceSheet.tsx`, `invoicePrint.ts`):** Guaranteed 100% English-only with exact labels (`BILLED TO`, `Invoice No.`, `Date`, `Status`, `PAID` / `BAKI DUE`, `Item Description`, `Qty`, `Rate (₹)`, `Amount (₹)`, `Grand Total`, `Paid Amount`, `Remaining Balance Due`, `Amount in Words (EN)`, `Thank you for your business!`, `AUTHORIZED SIGNATORY`), even when the desktop UI is set to Gujarati (`ગુજરાતી`).
- **Offline Operation:** Operates completely offline against `%LOCALAPPDATA%\ShayonaEnterprise\shayona.db` with zero Supabase/cloud dependencies.

---

## 5. Release Deliverables & Known Limitations

- **Documentation Created:**
  - `docs/phase-5-completion-report.md`
  - `docs/windows-installation-guide.md`
  - `docs/backup-recovery-guide.md`
  - `docs/final-security-audit.md`
- **Known Limitations:**
  - **Code Signing:** Release `.exe` / `.msi` installers are unsigned (internal/direct distribution); Windows SmartScreen may show an "Unknown publisher" prompt until signed with an Authenticode certificate.
  - **Screenshots:** Live Chrome/GUI screenshots were not captured automatically because Chrome remote debugging was inactive in the workspace environment (`DevToolsActivePort` ENOENT).
  - **Backup Encryption:** `.shayonabackup` files use SHA-256 tamper verification without symmetric encryption (documented in `docs/backup-recovery-guide.md` and `docs/final-security-audit.md`).

---

**Phase 5 Complete — Waiting for final acceptance / sign-off.**
