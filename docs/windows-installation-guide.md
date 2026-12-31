# Shayona Enterprise — Windows Installation, Update & Uninstall Guide

**Application:** Shayona Enterprise (`1.0.0`)  
**Platform:** Windows 10 / Windows 11 (x64)  
**Architecture:** 100% Offline Local-First Desktop Application (Tauri 2 + SQLite)

---

## 1. Installer Packages

Built native Windows installers under `src-tauri\target\release\bundle\`:

| Installer | Filename | Size | Recommended For |
| --- | --- | --- | --- |
| **NSIS Setup (`.exe`)** | `Shayona Enterprise_1.0.0_x64-setup.exe` | 3.33 MiB (3,492,822 bytes) | Standard per-user shop PC install (`%LOCALAPPDATA%\Shayona Enterprise`) without requiring administrator prompts |
| **WiX MSI (`.msi`)** | `Shayona Enterprise_1.0.0_x64_en-US.msi` | 4.56 MiB (4,780,032 bytes) | Machine-wide / IT-managed installation (`Program Files\Shayona Enterprise`) |

Both installers require **Windows WebView2 Runtime** (pre-installed on Windows 11 and modern Windows 10). No internet connection is required during daily use once installed.

---

## 2. Fresh Installation Steps (NSIS Recommended)

1. Double-click `Shayona Enterprise_1.0.0_x64-setup.exe`.
2. Follow the setup wizard to install into the default folder (`%LOCALAPPDATA%\Shayona Enterprise`).
3. On completion, the installer creates:
   - **Desktop Shortcut:** `Shayona Enterprise`
   - **Start Menu Shortcut:** `Start -> Shayona Enterprise`
4. Launch **Shayona Enterprise** from the Desktop or Start Menu shortcut.

---

## 3. Canonical Database & Backup Locations

- **Primary SQLite Database (Single Authoritative File):**  
  `%LOCALAPPDATA%\ShayonaEnterprise\shayona.db`  
  (Example: `C:\Users\<User>\AppData\Local\ShayonaEnterprise\shayona.db`)
- **Default Backup Directory:**  
  `%USERPROFILE%\Documents\Shayona Backups`
- **Legacy Phase 1–3 Data Migration:**  
  If a prior database exists at `%LOCALAPPDATA%\com.shayona.desktop\shayona.db` on first startup, **Shayona Enterprise** copies it automatically into `%LOCALAPPDATA%\ShayonaEnterprise\shayona.db` using SQLite's online Backup API without deleting the original file.

> [!IMPORTANT]
> Never store or move the active `shayona.db` file onto a removable USB drive or synced cloud folder (such as OneDrive). Keep backups on USB drives, and keep `shayona.db` strictly in `%LOCALAPPDATA%\ShayonaEnterprise\shayona.db`.

---

## 4. Updating to a Newer Version

1. Before running a newer installer, open **Backup & Restore** inside Shayona Enterprise and create a manual verified backup (optional extra precaution; automatic pre-migration backups also run on schema upgrades).
2. Close **Shayona Enterprise** cleanly.
3. Run the new `Shayona Enterprise_<version>_x64-setup.exe` or `.msi` installer.
4. Launch the updated application:
   - Your existing `%LOCALAPPDATA%\ShayonaEnterprise\shayona.db` file is **never overwritten or reset** during installation or updates.
   - If the new release includes a schema upgrade, Shayona Enterprise automatically writes a verified SQLite hot snapshot (`auto-pre-migration-*.db`) in `%USERPROFILE%\Documents\Shayona Backups` before running migrations.

---

## 5. Uninstallation & Data Preservation Warning

1. Open **Windows Settings -> Apps -> Installed apps** (or `Add or Remove Programs`), select **Shayona Enterprise**, and choose **Uninstall** (or run `uninstall.exe`).
2. **Important Data Preservation Behavior:**
   - Uninstalling **Shayona Enterprise** removes only the application program binaries, Start Menu shortcut, Desktop shortcut, and uninstall registry entry.
   - Your financial database (`%LOCALAPPDATA%\ShayonaEnterprise\shayona.db`) and your backup folder (`%USERPROFILE%\Documents\Shayona Backups`) are **intentionally preserved** so accidental uninstallation never destroys shop billing records.
   - Reinstalling Shayona Enterprise at any time reconnects automatically to `%LOCALAPPDATA%\ShayonaEnterprise\shayona.db`, or you can restore any `.shayonabackup` file cleanly via **Backup & Restore**.
3. If you intentionally want to wipe a shop PC before decommission, export a final USB backup first, then manually remove `%LOCALAPPDATA%\ShayonaEnterprise`.
