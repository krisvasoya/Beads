# Shayona Desktop — Security Validation Report

**Validation Scope:** Reviews `docs/desktop-security-plan.md` against `shayona2` source code, Supabase RLS migrations, and Windows/Tauri 2 security boundaries.

---

## 1. Security Boundary Assessment & Findings

| ID | Security Control & Affected Files | Evidence & Validation Result | Classification |
| :--- | :--- | :--- | :--- |
| **SV-01** | **No Service-Role Key in Client**<br>`src/services/supabase/config.ts`, `client.ts`, `server/index.js`, `supabase/functions/invoice-pdf/index.ts` | Verified mobile client uses only `SUPABASE_URL` and public `anon` / `publishable` key (`sb_publishable_...`). Service-role key exists only in server/edge function env. Desktop must maintain zero service-role keys in Vite (`VITE_*`) and Rust binaries. | **Verified and safe** |
| **SV-02** | **Hardcoded Fallback Credentials in `config.ts`**<br>`src/services/supabase/config.ts:6-12` | Mobile `config.ts` embeds a literal fallback Supabase URL (`https://zuupwlmockewznmnvqik.supabase.co`) and `sb_publishable_...` key. Desktop should require `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` from `.env` (gitignored) and fail cleanly if unconfigured instead of hardcoding project keys in source. | **Requires a code change** (Desktop config) |
| **SV-03** | **Supabase Authoritative RLS**<br>`001_initial_schema.sql`, `002_storage_setup.sql`, `004_security_hardening.sql`, `005_payment_history.sql`, `006_expenses.sql` | RLS is enabled on all 7 tables + `storage.objects`. `004` enforces cross-party ownership on `invoices` and parent-invoice ownership on `invoice_items`. Minor gap in `005` (`payments` `UPDATE` policy does not re-check `invoice_id` ownership and `005`/`006` omit `TO authenticated`). | **Requires a database migration** (minor hardening) |
| **SV-04** | **Frontend Filtering Is Usability-Only** | All client filters (`WHERE user_id = ?`, search queries, UI role/party filters) are usability boundaries only. Cloud data security rests strictly on PostgreSQL RLS + authenticated JWTs; local data isolation rests on SQLite `user_id` partitioning + session lifecycle controls. | **Verified and safe** |
| **SV-05** | **Tauri 2 Capabilities & Filesystem Scope**<br>Proposed `src-tauri/capabilities/default.json` | No `src-tauri/` exists yet (Phase 1). To satisfy least privilege: forbid `fs:allow-all`, `shell:allow-execute`, and unrestricted path access. Only allow `core:default`, `dialog:allow-save` / `dialog:allow-open` (filtered to `.pdf` / `.json`), and custom Rust commands that canonicalize paths, reject `..` traversal, and restrict internal writes to `app_local_data_dir`. | **Requires a code change** (Phase 1 Tauri config) |
| **SV-06** | **Windows Session Token & Local DB Protection Boundary**<br>`docs/desktop-security-plan.md`, `src/services/supabase/storage.ts` | Mobile uses `expo-secure-store` (Android Keystore / iOS Keychain) and wipes local store on `signOut` (`authStore.ts:100`). On Windows:<br>1. `CryptProtectData` (**DPAPI**) encrypts session tokens (`session.bin`) per Windows user profile.<br>2. **Important Windows boundary**: Any other process running under the *same* Windows user account can still read unencrypted SQLite files in `%LOCALAPPDATA%\com.shayona.desktop\shayona.db` and call DPAPI under that same logon. Therefore:<br>   - If `Remember Me` is OFF, keep tokens in memory only and wipe on exit.<br>   - On Shayona `signOut` (when `sync_outbox` has 0 pending items), wipe the signing-out user's SQLite rows (matching `authStore.ts:100`) so shared-Windows-login family/staff devices do not retain offline financial records after logout. | **Requires a design decision** (confirm whether SQLite should also use SQLCipher key in Windows Credential Manager or rely on OS-user DPAPI + sign-out wipe) |
| **SV-07** | **Local Partitioning Enforcement**<br>`src/database/localStore.ts`, `docs/desktop-data-model.md` | Every SQLite table (including `invoice_items`) stores `user_id`. All Rust DB queries require `active_user_id` parameter derived from verified auth state (never trusting arbitrary frontend `user_id` overrides without active session match). | **Requires a code change** (Rust DB command layer) |
| **SV-08** | **Backup Export & Restore Ownership Validation**<br>`src/services/backup.service.ts:95, 191` | Mobile `exportBackup` strips tokens/secrets (verified by `backup.test.ts`), **but** `restoreBackup` silently remaps `backupData.userId` to `currentUserId`. Desktop must reject `backupData.userId !== currentUserId` by default (preventing cross-account data mixing), validate JSON via Zod, cap import file size, and validate `paid <= total` (or explicit overpayment policy). | **Requires a code change** (Desktop `backup.service.ts`) |
| **SV-09** | **Diagnostic Logging Redaction**<br>`docs/desktop-security-plan.md`, `server/index.js` | Desktop must wrap logger/error reporting to strip JWTs, refresh tokens, passwords, OTPs, customer phone numbers, and invoice payloads. Note: uncommitted `server/index.js:354` (`/admin/storage-status`) queries global counts across all users—Desktop must not rely on that endpoint. | **Requires a code change** (Desktop logger) |
| **SV-10** | **HTML/PDF Rendering & Font Security**<br>`src/services/pdf.service.ts:116-123` | `escapeHtml` safely escapes `& < > " '` (verified by `e2e_edge_cases.test.ts`). However, `pdf.service.ts` loads Google Fonts over HTTPS (`fonts.googleapis.com`), which fails offline and leaks document opens externally. Desktop must bundle local `Inter` + `Noto Sans Gujarati` font assets (or system fonts) and enforce strict CSP blocking external font/script requests. | **Requires a code change** (Desktop PDF template & CSP) |
| **SV-11** | **Client `updatePdfStatus` Defense-in-Depth**<br>`src/services/invoice.service.ts:806-809` | Uncommitted `updatePdfStatus` filters `.eq('id', invoiceId)` without `.eq('user_id', userId)` (relies on RLS). Desktop Supabase queries must always pass both `.eq('id', ...)` and `.eq('user_id', userId)` as defense-in-depth. | **Requires a code change** (Desktop services) |

---

## 2. Required Tauri 2 Security Baseline (For Phase 1 Implementation)

1. **`tauri.conf.json` CSP**:
   - `default-src 'self'`
   - `script-src 'self'`
   - `style-src 'self' 'unsafe-inline'` (only if needed by Tailwind/WebView print styles; avoid remote stylesheets)
   - `img-src 'self' data: blob:`
   - `font-src 'self' data:`
   - `connect-src 'self' https://<supabase-project>.supabase.co wss://<supabase-project>.supabase.co`
2. **Capabilities (`src-tauri/capabilities/default.json`)**:
   - Only `core:default` + scoped `dialog:allow-open` / `dialog:allow-save` + custom validated Rust commands (`db_*`, `auth_store_*`, `pdf_save`, `backup_export`, `backup_import`).
   - Zero `shell:allow-execute`, zero `fs:allow-read-all`, zero `fs:allow-write-all`.
3. **Database Location**:
   - `%LOCALAPPDATA%\com.shayona.desktop\shayona.db` (outside OneDrive/cloud-synced Desktop folders so OneDrive file-locking never corrupts SQLite WAL files!).
