# Shayona Enterprise — Final Security Audit Report

**Release Version:** `1.0.0`  
**Audit Date:** 2026-12-31  
**Deployment Model:** 100% Local-First Offline Windows Desktop Application

---

## 1. Network, Cloud & Tauri Capability Boundary

| Control Area | Verification Result | Details |
| --- | --- | --- |
| Cloud Dependencies | **Zero Cloud Runtime Code** | Zero Supabase SDK packages in `package.json`; zero Supabase URLs/keys in `src/` or `src-tauri/`. CSP `connect-src` in `src-tauri/tauri.conf.json` allows `'self'` + local Vite dev ports only. |
| Sync Queue Removal | **Dropped Safely** | All `sync_outbox` writes removed from `commands.rs` and `ledger.rs`; Migration 003 executes `DROP TABLE IF EXISTS sync_outbox;`. |
| Tauri Capabilities | **Least-Privilege (`core:default`)** | `src-tauri/capabilities/default.json` grants `core:default` only. No `shell`, unrestricted `fs`, or HTTP plugins are exposed to the frontend webview. |
| Reference Mobile Repo | **Untouched** | Verified `shayona2` repository and its production Supabase configuration were not modified. |

---

## 2. Local Authentication & Access Control

- **Salted PBKDF2-HMAC-SHA256 (`src-tauri/src/db/crypto_local.rs`, `auth_local.rs`):**
  - Implements RFC 6234 SHA-256, RFC 2104 HMAC-SHA256, and RFC 2898 PBKDF2-HMAC-SHA256 (**100,000 iterations**) verified against NIST / RFC 4231 / RFC 6070 test vectors.
  - Each operator stores an independent random 64-hex-character salt (`pin_salt`) and derived 256-bit digest (`pin_hash`); plaintext PINs/passwords are never stored, returned via IPC, or logged.
  - Constant-time slice comparison (`constant_time_eq`) prevents timing side-channels.
- **Brute-Force Rate Limiting:**
  - Persists consecutive failed attempts in SQLite `app_preferences['auth_lockout_state']`. After **5 consecutive failed unlock attempts**, verification enforces a **30-second lockout cooldown** blocking both invalid and valid guesses until expiry.
- **Session Locking & Idle Timeout:**
  - Immediate manual lock via header **Lock App** button or `Ctrl+L` shortcut (`App.tsx`).
  - Automatic inactivity lock (`local_inactivity_lock_minutes`, default `10` minutes, configurable `5 / 10 / 15 / 30 min` or `Never` in Settings) monitors mouse/keyboard/touch activity when App Lock is enabled.

---

## 3. SQLite Database & Filesystem Security

- **Parameterized Queries & Relational Integrity:**
  - All SQLite queries use parameter bindings (`rusqlite::params!` / `params_from_iter`). Foreign keys (`PRAGMA foreign_keys = ON;`) and `CHECK` constraints enforce non-negative integer-paise monetary amounts and valid party types.
  - Related writes (invoice + walk-in customer + items + initial payment; payment + balance update; atomic backup restore) run inside explicit SQLite transactions with automatic rollback on failure.
- **Filesystem Boundaries (`src-tauri/src/db/backup.rs`):**
  - Primary DB lives strictly at `%LOCALAPPDATA%\ShayonaEnterprise\shayona.db` (per-user Windows profile boundary).
  - Path validators block `..` parent traversal, empty paths, Windows OS directories (`\Windows`, `\Program Files`, `\System32`), unsupported file extensions (`.shayonabackup` / `.json` only), and restore payloads exceeding 50 MB.
- **Sensitive Data Logging Audit:**
  - Inspected `src-tauri/src/` and `src/`: no operator PINs, password hashes, customer PII, or financial ledger dumps are written to console or Tauri logs.

---

## 4. Backup Format Security Assessment

- **Tamper Detection Verified:** Every `.shayonabackup` file enforces `formatVersion === "shayona-desktop-backup-v1"`, `schemaVersion` compatibility (`v1..v3`), canonical payload **SHA-256 checksum** matching, **header `recordCounts` vs payload parity**, non-negative monetary invariants, and parent-child referential consistency before modifying any database row.
- **Plaintext Disclosure & Future Hardening Recommendation:**
  - SHA-256 verifies integrity only — it **does not encrypt** `.shayonabackup` JSON contents. This limitation is explicitly surfaced in the Backup UI (`securityNotice`), `docs/backup-recovery-guide.md`, and here so operators safeguard physical USB media.
  - If off-site/untrusted backup media encryption is required in a future release, add audited `aes-gcm` + `argon2` Rust crates for optional password-encrypted `.shayonaenc` envelopes.
