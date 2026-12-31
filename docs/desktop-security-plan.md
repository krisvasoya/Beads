# Shayona Desktop — Security Plan

## 1. Threat Model & Security Boundaries

**Shayona Desktop** runs on a Windows user's local machine (`WebView2` + Rust core) and communicates with the shared **Supabase** cloud backend. The desktop client is **untrusted** from the cloud database's perspective—every authorization check MUST remain enforced server-side by Supabase Auth JWTs and PostgreSQL Row Level Security (RLS).

---

## 2. Credentials, Secrets & Environment Hygiene

1. **No Privileged Keys in Desktop Bundle**:
   - NEVER bundle `SUPABASE_SERVICE_ROLE_KEY`, Google Service Account private keys, or database passwords in the React frontend, Vite environment (`VITE_*`), or Rust binary.
   - Only `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (public anon/publishable key) may be present in the client.
2. **Audit Finding Remediation**:
   - Mobile `src/services/supabase/config.ts` currently embeds fallback literal values for `SUPABASE_URL` and `SUPABASE_ANON_KEY`. Desktop will require explicit `.env` configuration during local build/CI, fail fast with a clear setup screen if missing, and keep `.env` / `.env.*` out of Git via `.gitignore`.
3. **Session Token Storage on Windows**:
   - When `Remember Me` is enabled: store Supabase session JSON encrypted via **Windows DPAPI** (`CryptProtectData` / `windows-sys` in Rust, scoped to the current Windows user logon) inside `%LOCALAPPDATA%\com.shayona.desktop\session.bin`, OR Windows Credential Manager (`keyring` crate). Never store refresh tokens in `localStorage` plaintext.
   - When `Remember Me` is disabled: keep session tokens strictly in **memory** (cleared on app exit).
4. **Sign-Out & Account Switching Hygiene**:
   - On Sign Out: call `supabase.auth.signOut()`, wipe encrypted session file, clear in-memory caches, and handle pending sync safely (warn the user if `sync_outbox` has unsynced items before wiping or preserve strictly partitioned by `user_id` only if user cancels sign-out; see `desktop-offline-sync-plan.md`).
   - Account isolation: every SQLite read/write query passes the active `authenticatedUserId` from Rust/Auth state and includes `WHERE user_id = ?`.

---

## 3. Tauri 2 Capabilities & Least-Privilege IPC

1. **Scoped Capabilities (`src-tauri/capabilities/default.json`)**:
   - Disable unrestricted `fs` (`fs:allow-all`) and unrestricted `shell` (`shell:allow-open` / `execute`) access from the WebView.
   - Allow only:
     - `core:default` (window management)
     - Scoped `dialog:allow-save` and `dialog:allow-open` (restricted to `.pdf` for PDF export and `.json` for Backup/Restore)
     - Custom Rust IPC commands that validate paths, canonicalize destinations, and reject path traversal (`..`), UNC paths unless user-selected via native OS dialog, or writes outside user-selected paths / app-data dir.
2. **Strict CSP in `tauri.conf.json`**:
   - Restrict `connect-src` to `https://<project>.supabase.co` and `wss://<project>.supabase.co` (plus localhost in dev).
   - Disallow `eval()`, inline scripts, and arbitrary external remote frames.
3. **HTML/PDF Injection Prevention**:
   - Continue strict HTML entity escaping (`escapeHtml` for `&`, `<`, `>`, `"`, `'`) on all user-supplied fields (`shop_name`, `address`, `party_name`, `item_name`, `notes`) before generating printable/PDF HTML.
   - Avoid loading remote Google Fonts CSS inside offline/desktop PDF HTML when local bundled/system fonts suffice (prevents network leaks & offline blank glyphs).

---

## 4. Backup & Restore Security Controls

1. **No Secrets in Exports**:
   - `AccountBackupV1` JSON exports strictly exclude passwords, JWTs, refresh tokens, and API keys (validated by automated tests).
2. **Cross-Account Import Protection (Requirement 4.J)**:
   - Unlike mobile `backupService.restoreBackup` (which silently remapped `userId`), **Shayona Desktop** checks `backupData.userId === currentUserId`:
     - If `backupData.userId` is present and differs from `currentUserId`, **reject the import by default** with a clear error explaining that the backup belongs to a different account (protecting against accidental cross-tenant mixing).
     - Validate file size (e.g., max 50 MB), strict JSON schema via Zod, `backupVersion === 1`, non-negative integer paise values, `paid_amount <= total_amount`, and valid `party_type` / `invoice_date`.
3. **Path & Input Validation**:
   - Restore files read via Rust/Tauri dialog are validated for UTF-8 and size before parsing.

---

## 5. Logging & Privacy

- Never log access tokens, refresh tokens, passwords, OTP codes, full customer lists, or complete financial ledgers to `console.log`, crash logs, or disk log files.
- Log only anonymized operation codes, entity types, HTTP status codes, and sanitized error messages.
- TLS verification must never be disabled (`danger_accept_invalid_certs` is strictly forbidden).
