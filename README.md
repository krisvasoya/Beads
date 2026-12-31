# Shayona Enterprise Desktop

Native **100% local-first offline Windows desktop** billing, ledger, expense, and backup management application for **Shayona Enterprise**, built with **Tauri 2**, **Rust**, **React 19**, **TypeScript**, **Vite**, **Tailwind CSS 4**, and **SQLite**.

---

## Core Capabilities

- **100% Local Offline SQLite Storage:** All shop data lives securely on the Windows PC (`%LOCALAPPDATA%\ShayonaEnterprise\shayona.db`) with foreign-key enforcement, atomic transactions, and integer-paise currency math (`1 INR = 100 paise`).
- **Counter Billing & Printing:** Keyboard-friendly billing (`Ctrl+N`, `Ctrl+Enter`, `Ctrl+P`) with fractional quantities, catalog rate insertion, partial payment (`Jama`), `Baki` tracking, and dedicated **English-only A4 invoice printing** (displaying **Grand Total**).
- **Directories & Ledgers:** Isolated **Customer** and **Buyer** directories with itemized monthly transaction histories and safe deletion checks, plus **Product** catalog management and **Expense** tracking.
- **Dashboard & Local Analytics:** Business overview hero with live Windows date/time, 6 KPI cards, interactive Daily Sales & Collections and Monthly Sales vs Expenses charts, and recent activity logs.
- **Verified Backups & Local App Lock:** SHA-256 verified `.shayonabackup` snapshots to PC or removable USB drives, automatic pre-restore safety backups, and optional PBKDF2-hashed multi-operator local PIN/password lock (`Ctrl+L`).
- **Bilingual UI & Themes:** Instant **English / Gujarati** interface toggle and **Pure Black Dark Mode / Off-White Light Mode / System** theme switching with persistent preferences.

---

## Prerequisites (Windows 10 / 11)

- **Node.js** `v24.x` (verified with `v24.11.0`, npm `11.6.1`)
- **Rust & Cargo** stable (`rustc` / `cargo`)
- **Visual Studio Build Tools** with MSVC C++ x86/x64 workload
- **Microsoft Edge WebView2 Runtime** (pre-installed on Windows 11 / modern Windows 10)

---

## Setup & Commands

```powershell
# Install frontend dependencies
npm install

# Launch native Windows desktop app (uses real SQLite database)
npm run tauri:dev

# Launch browser-only UI preview (in-memory preview store on http://localhost:1420)
npm run dev

# Verification checks
npm run typecheck
npm run lint
npm test
npm run test:rust
npm run build

# Package Windows NSIS / MSI installers
npm run tauri:build
```

---

## Documentation

Desktop architecture, data model, security audit, installation, backup recovery, print layout, and completion reports are available in `docs/`:
- [docs/desktop-architecture.md](docs/desktop-architecture.md)
- [docs/desktop-data-model.md](docs/desktop-data-model.md)
- [docs/desktop-feature-mapping.md](docs/desktop-feature-mapping.md)
- [docs/desktop-security-plan.md](docs/desktop-security-plan.md)
- [docs/final-security-audit.md](docs/final-security-audit.md)
- [docs/windows-installation-guide.md](docs/windows-installation-guide.md)
- [docs/backup-recovery-guide.md](docs/backup-recovery-guide.md)
- [docs/print-layout-fix-report.md](docs/print-layout-fix-report.md)
- [docs/ui-ux-redesign-completion-report.md](docs/ui-ux-redesign-completion-report.md)
