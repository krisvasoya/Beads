# Shayona Desktop — Architecture Specification

**Target Platform:** Windows 10 / Windows 11 (x64) Native Desktop Application  
**Framework:** Tauri 2 + Rust (stable `1.99.1`) + React + TypeScript + Vite

---

## 1. High-Level Layered Architecture

```
┌─────────────────────────────────────────────────────────────────────────┐
│                        Tauri 2 Desktop Window (WebView2)                │
│  ┌───────────────────────────────────────────────────────────────────┐  │
│  │  React 19 + TypeScript (Strict) + Tailwind CSS 4 + Lucide Icons   │  │
│  │  • Desktop Shell (Persistent Sidebar + Top Bar + Workspace)       │  │
│  │  • Forms: React Hook Form + Zod                                   │  │
│  │  • Server/Local Cache: TanStack Query v5                          │  │
│  │  • UI Global State: Zustand v5 (Auth session, Theme, Language)    │  │
│  └───────────────────────────────┬───────────────────────────────────┘  │
│                                  │ Typed Repository & Service Layer     │
│  ┌───────────────────────────────▼───────────────────────────────────┐  │
│  │  Shared Domain Core (Pure TS: Paise math, Words, Phone, i18n)     │  │
│  │  Local Persistence Adapter  <──>  Sync Engine & Conflict Detector │  │
│  └───────────────┬───────────────────────────────┬───────────────────┘  │
└──────────────────┼───────────────────────────────┼──────────────────────┘
                   │ Tauri IPC Commands (Scoped)   │ HTTPS (Public Anon)
┌──────────────────▼──────────────────┐  ┌─────────▼──────────────────────┐
│       Rust Native Layer (src-tauri) │  │        Supabase Cloud          │
│  • SQLite + Versioned Migrations    │  │  • Auth (Phone/Pass, Google,   │
│  • Transactional Writes & SyncQueue │  │    SMS OTP Recovery)           │
│  • Secure Token Storage (AppData/   │  │  • PostgreSQL + RLS Policies   │
│    DPAPI or Stronghold/Keyring)     │  │  • Edge Function (invoice-pdf) │
│  • Native PDF Print / Save Dialogs  │  │    [optional/when deployed]      │
└─────────────────────────────────────┘  └────────────────────────────────┘
```

---

## 2. Approved Technology Stack

| Layer | Technology | Rationale |
| :--- | :--- | :--- |
| **Desktop Shell** | Tauri 2 (`@tauri-apps/api`, `@tauri-apps/cli`) | Native Windows executable, small footprint, WebView2 rendering (good Gujarati shaping), strict capability ACLs. |
| **Native Backend** | Rust (stable `1.99.1`), `rusqlite` (bundled SQLite) or `tauri-plugin-sql` | Transactional SQLite persistence, safe path handling, Windows DPAPI/credential protection, native file/print helpers. |
| **Frontend UI** | React 19, TypeScript (strict), Vite | Fast HMR, strict type safety, zero RN/Expo coupling. |
| **Styling & Icons** | Tailwind CSS 4, Lucide React | Desktop-first layout, CSS variables for Light/Dark/System themes, crisp vector icons. |
| **Forms & Validation** | React Hook Form, Zod, `@hookform/resolvers` | Reuses existing mobile Zod validation semantics. |
| **State & Queries** | TanStack Query v5, Zustand v5 | Matches mobile query invalidation model; Zustand strictly for auth, theme, language, and sync status. |
| **Cloud Backend** | `@supabase/supabase-js` v2 | Reuses existing Supabase project, PostgreSQL schema, Auth, and RLS policies. |
| **Testing & QA** | Vitest, React Testing Library, `tsc --noEmit`, ESLint, `cargo test` | Full-stack verification across UI, financial math, SQLite, sync, and Rust commands. |

---

## 3. Proposed Desktop Project Structure

```
shayon deck/
├── docs/                                # Phase 0 architecture & audit documentation
├── src/                                 # React + TypeScript frontend
│   ├── app/                             # App entry, router, providers (Query, Auth, Theme, i18n)
│   ├── components/
│   │   ├── layout/                      # Sidebar, TopBar, SyncIndicator, GlobalSearch
│   │   ├── common/                      # Button, Input, Modal, ConfirmDialog, DataTable, Badge
│   │   └── invoices/                    # InvoicePreviewSheet, LineItemsEditor, PaymentModal
│   ├── domain/                          # Pure TypeScript business rules (ported & tested)
│   │   ├── currency.ts                  # formatCurrency, rupeesToPaise, paiseToRupees
│   │   ├── numberToWords.ts             # EN & GU Indian currency words
│   │   ├── phone.ts                     # Indian mobile validation & E.164 normalization
│   │   ├── dateUtils.ts                 # Local calendar date range filters
│   │   ├── invoicePdfTemplate.ts        # Customer-facing non-GST HTML invoice builder
│   │   └── validation/                  # Zod schemas (auth, invoice, customer, buyer, expense)
│   ├── localization/                    # translations.ts (en/gu) + languageStore
│   ├── theme/                           # Tailwind CSS v4 tokens + themeStore (light/dark/system)
│   ├── services/                        # Desktop service layer
│   │   ├── supabase/                    # client.ts, config.ts, desktopAuthStorage.ts
│   │   ├── auth.service.ts
│   │   ├── db.service.ts                # Typed IPC wrapper over SQLite Rust commands
│   │   ├── sync.service.ts              # Durable outbox worker, backoff, conflict detection
│   │   ├── invoice.service.ts
│   │   ├── customer.service.ts
│   │   ├── buyer.service.ts
│   │   ├── payment.service.ts
│   │   ├── expense.service.ts
│   │   ├── dashboard.service.ts
│   │   ├── pdf.service.ts               # Save PDF (Tauri dialog) + Native Print
│   │   └── backup.service.ts            # Validated JSON export/import with account guard
│   ├── features/                        # Feature hooks (TanStack Query) & pages
│   │   ├── auth/
│   │   ├── dashboard/
│   │   ├── invoices/
│   │   ├── customers/
│   │   ├── buyers/
│   │   ├── expenses/
│   │   └── settings/
│   ├── store/                           # authStore, syncStore
│   └── types/                           # database.ts & domain DTOs
├── src-tauri/                           # Rust native core
│   ├── Cargo.toml
│   ├── tauri.conf.json
│   ├── capabilities/                    # Scoped Tauri 2 permissions (no unrestricted fs/shell)
│   ├── icons/                           # Generated from shayona2 branding assets
│   └── src/
│       ├── lib.rs
│       ├── db/                          # SQLite connection, migrations, transactional commands
│       ├── security/                    # Windows DPAPI secret storage & path validation
│       └── pdf/                         # Save/print/open helper commands
├── tests/                               # Vitest unit & integration tests
├── package.json
├── tsconfig.json
└── vite.config.ts
```

---

## 4. Desktop UX & Layout Design

Unlike the mobile bottom-tab + floating-settings + slide-out drawer layout, **Shayona Desktop** uses a classic, restrained accounting-software layout:

1. **Persistent Left Sidebar (`240px`)**:
   - Shayona logo + active Shop Name + role subtitle
   - Primary links (only features existing in Shayona):
     - Dashboard
     - Invoices (with quick `+ New Bill` CTA)
     - Customers
     - Buyers
     - Expenses
     - Settings (Business Profile, Language, Theme, Sync, Backup & Restore, Account)
2. **Top Navigation Bar (`56px`)**:
   - Active page title / breadcrumb
   - Global search bar (`Ctrl+K` focus): searches invoices (`#INV-...`), customers, and buyers
   - Connection & Sync Status pill (`Online / Offline` + pending queue count + manual `Sync Now`)
   - Quick Language toggle (`EN / ગુજરાતી`)
   - Quick Theme switcher (`Light / Dark / System`)
   - Account badge & Sign Out menu
3. **Desktop Productivity Workflows**:
   - Split/wide invoice editor with keyboard-navigable line items (`Tab` / `Enter` to add row), live paise totals, and instant preview.
   - Sortable, filterable, paginated tables for Invoices, Customers, Buyers, and Expenses.
   - In-app Print Preview & 1-click **Save PDF** (`Invoice-INV-XXXX.pdf`) + **Print** (`window.print()` / WebView print dialog).
   - Confirmation modals for all destructive actions (Delete Invoice, Delete Customer/Buyer, Delete Expense, Sign Out, Backup Restore).
   - Font stack prioritizing **Inter** + **Noto Sans Gujarati** / Windows native **Nirmala UI** / **Shruti** fallback for crisp Gujarati rendering both on-screen and in PDFs without requiring external internet fonts when offline.
