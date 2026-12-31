# Shayona Desktop

Native Windows desktop billing and ledger management application for **Shayona Enterprise**, built with **Tauri 2**, **Rust**, **React**, **TypeScript**, **Vite**, and **Tailwind CSS 4**.

> **Status:** Phase 1 — Desktop Foundation (Validation & Foundation Complete; business feature implementation begins in Phase 2+).

---

## Prerequisites (Windows 10 / 11)

- **Node.js** `v24.x` (verified with `v24.11.0`, npm `11.6.1`)
- **Rust & Cargo** stable (verified with `rustc 1.99.1`, `cargo 1.99.1`)
- **Visual Studio Build Tools** with MSVC C++ x86/x64 workload (`Microsoft.VisualStudio.Component.VC.Tools.x86.x64`)
- **Microsoft Edge WebView2 Runtime** (pre-installed on Windows 11 / modern Windows 10)

---

## Setup Instructions

1. **Install dependencies:**
   ```powershell
   npm install
   ```

2. **Configure environment variables:**
   Copy `.env.example` to `.env` and enter your Supabase project's **public** URL and anon/publishable key:
   ```env
   VITE_SUPABASE_URL=https://your-project-ref.supabase.co
   VITE_SUPABASE_ANON_KEY=your-public-anon-key-here
   ```
   > **Security Notice:** Never place `SUPABASE_SERVICE_ROLE_KEY` or privileged secrets into `.env` or `VITE_*` variables. `.env` is ignored by Git.

---

## Running & Verification Commands

```powershell
# Run desktop app in Tauri development mode (launches native Windows window)
npm run tauri:dev

# Run frontend-only Vite dev server (browser preview on http://localhost:1420)
npm run dev

# TypeScript strict check
npm run typecheck

# ESLint check
npm run lint

# Frontend unit & component tests (Vitest + React Testing Library)
npm test

# Rust unit tests
npm run test:rust

# Production frontend bundle
npm run build

# Full Tauri Windows build (debug/release)
npm run tauri:build
```

---

## Documentation

Phase 0 audit, architecture validation, Migration 009 proposal, and Phase 1 planning docs are stored in `docs/`:
- [docs/desktop-audit.md](docs/desktop-audit.md)
- [docs/desktop-architecture.md](docs/desktop-architecture.md)
- [docs/desktop-feature-mapping.md](docs/desktop-feature-mapping.md)
- [docs/desktop-data-model.md](docs/desktop-data-model.md)
- [docs/desktop-offline-sync-plan.md](docs/desktop-offline-sync-plan.md)
- [docs/desktop-security-plan.md](docs/desktop-security-plan.md)
- [docs/desktop-testing-plan.md](docs/desktop-testing-plan.md)
- [docs/architecture-validation-report.md](docs/architecture-validation-report.md)
- [docs/payment-consistency-design.md](docs/payment-consistency-design.md)
- [docs/migration-009-payment-consistency.md](docs/migration-009-payment-consistency.md)
- [docs/sync-conflict-resolution.md](docs/sync-conflict-resolution.md)
- [docs/security-validation-report.md](docs/security-validation-report.md)
- [docs/test-traceability-matrix.md](docs/test-traceability-matrix.md)
