# Shayona Enterprise — Backup & Recovery Guide

**Format Version:** `shayona-desktop-backup-v1` (`.shayonabackup`)  
**Default Folder:** `%USERPROFILE%\Documents\Shayona Backups`  
**Primary Database:** `%LOCALAPPDATA%\ShayonaEnterprise\shayona.db`

---

## 1. Automatic Protection Layers

Shayona Enterprise protects shop records automatically without requiring manual intervention:

1. **Startup SQLite Integrity Check:** Runs `PRAGMA integrity_check(1)` and enforces `PRAGMA foreign_keys = ON;` on every launch.
2. **Automatic Pre-Migration Snapshot (`PRE_MIGRATION`):** Before upgrading an existing database schema, creates a verified SQLite online hot backup (`auto-pre-migration-v{old}-to-v{new}-{ts}.db`).
3. **24-Hour Periodic Auto-Backup (`AUTO_PERIODIC`):** When business records exist and more than 24 hours have passed since the last verified backup, automatically writes and verifies a `.shayonabackup` file in `%USERPROFILE%\Documents\Shayona Backups`.
4. **Automatic Pre-Restore Safety Snapshot (`PRE_RESTORE`):** Every restore operation writes a verified safety backup of the current database **before** modifying any table.

---

## 2. Manual & USB Drive Backups

1. Open **Backup & Restore** from the left sidebar (or click **Backup Now** on the Dashboard).
2. Choose a destination:
   - **Documents (Shayona Backups)** (default internal backup folder)
   - Any auto-detected **USB / Removable Drive** (`E:\Shayona Backups`, etc.) or **Local / External Drive**
   - Or enter a custom folder path (for example `D:\ShopBackups`) and click **Use Custom Folder**.
3. Click **Create Verified Backup Now**.
4. Shayona Enterprise writes atomically via temp file + OS disk flush + rename, re-reads the file immediately, validates its SHA-256 checksum & record counts, and logs it in **Backup Verification History**.

> [!NOTE]
> Unplugging a USB drive never damages daily billing because the primary database always stays on internal storage (`%LOCALAPPDATA%\ShayonaEnterprise\shayona.db`). Reconnect the drive anytime to take your next external backup.

> [!WARNING]
> **Integrity vs Encryption:** SHA-256 checksums verify file integrity and detect tampering or truncation, but `.shayonabackup` files are structured JSON and are **not encrypted**. Store USB backup drives and backup folders securely.

---

## 3. Restoring From a Backup (Same PC or New PC)

1. Open **Backup & Restore**.
2. Select a backup via:
   - **Detected Backups on PC & Connected Drives** list, OR
   - **Choose .shayonabackup File from PC / USB...** (Windows File Picker), OR
   - Paste the exact path and click **Inspect & Verify**.
3. Review the validation card before confirming:
   - Confirm **`Integrity & SHA-256 Verified`** appears in green.
   - Review backup timestamp, file size, schema compatibility (`v1..v3`), and exact counts for Invoices, Payments, Customers/Buyers, and Expenses.
   - Corrupted JSON files, tampered amounts, altered header counts, or incompatible future versions are blocked automatically.
4. Click **Restore This Backup** and confirm the replacement warning dialog.
5. Shayona Enterprise creates an automatic `PRE_RESTORE` backup, restores all records inside a single atomic SQLite transaction, verifies `PRAGMA integrity_check(1)` and `pragma_foreign_key_check`, and updates every dashboard and ledger screen immediately.

---

## 4. Emergency Recovery Scenarios

- **Restored the wrong backup file:** Immediately open **Backup & Restore**, locate the most recent `shayona-pre-restore-*.shayonabackup` created seconds earlier, inspect it, and restore back to your prior state.
- **PC hardware replacement / fresh Windows install:** Install Shayona Enterprise (`Shayona Enterprise_1.0.0_x64-setup.exe`), plug in your USB backup drive, open **Backup & Restore**, select your latest `.shayonabackup` file, and restore cleanly.
