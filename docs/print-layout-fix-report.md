# Shayona Desktop — Print Layout Fix Report (Part A)

**Date:** 2026-12-31  
**Workspace:** `C:\Users\krish vasoya\OneDrive\Desktop\shayon deck`  
**Status:** Implemented & Verified at Code, CSS, and Automated Test Levels (Live Chrome Print-Preview Inspection Blocked by Disabled Remote Debugging)

---

## 1. Root Cause & Architectural Solution

In early Phase 2 prototypes, printing from the receipt modal could leak surrounding UI elements (modal header, close/print buttons, counter-summary cards, sidebar chrome) if the modal resided inside the main screen container without print isolation.

To guarantee clean, isolated A4 output from both **Counter Billing (`InvoiceReceiptModal`)** and **Invoices History / Invoice Detail (`InvoicesPage`)**:

1. **Dual-Root Print Architecture (`src/App.tsx`):**
   - The interactive desktop UI renders inside `#app-shell-root`.
   - A dedicated sibling container `#shayona-print-root` mounts `<PrintableInvoiceSheet />` for the requested invoice.
   - `App.tsx` tracks `printJob: { invoice, nonce }` and invokes `window.print()` via `requestAnimationFrame` inside `useEffect` *after* React commits `#shayona-print-root` to the DOM, preventing blank prints caused by stale or unmounted print content.

2. **A4 Print Isolation CSS (`src/index.css`):**
   - `#shayona-print-root` is `display: none` on screen.
   - `@page` configures `size: A4 portrait; margin: 12mm;`.
   - Under `@media print`:
     - `#app-shell-root` is set to `display: none !important;` (hiding navigation, headers, overlays, modal chrome, footer buttons, and counter-only summary cards).
     - `#shayona-print-root` is set to `display: block !important;` with pure white background (`#ffffff`), crisp black text (`#000000`), zero modal shadows/border-radius, and explicit Gujarati Unicode font stack (`'Nirmala UI', 'Shruti', 'Noto Sans Gujarati'`).
     - `.print-invoice-table thead` repeats via `display: table-header-group;`, while `.print-invoice-table tr` and `.print-avoid-break` use `break-inside: avoid; page-break-inside: avoid;` so multi-item invoices do not split table rows or summary blocks awkwardly across pages.

3. **Verified Customer-Facing Invoice Rule (`src/domain/invoicePrint.ts`, `src/components/invoices/PrintableInvoiceSheet.tsx`):**
   - Following the confirmed `shayona2` rule and explicit user confirmation during Phase 3 scoping, the printed sheet displays:
     - **Shop Header:** Shop name (`SHAYONA ENTERPRISE`), subtitle, shop mobile, shop address.
     - **Invoice Info:** Party label (`CUSTOMER` / `BUYER`), party name, Invoice Number, Invoice Date.
     - **Item Table:** `#`, Description, Qty, Rate (`₹`), Amount (`₹`).
     - **Summary:** **Grand Total** and **Amount in Words (English + Gujarati)** ONLY.
     - **Hidden on Paper:** `Jama` (Paid Amount), `Baki` (Remaining Balance Due), Subtotal, and GST remain strictly hidden from printed output while shown in the on-screen counter UI.

---

## 2. Verification Results

- **Automated Vitest Print Isolation Tests (`tests/billing.test.tsx`, `tests/phase3-ledger-payments.test.tsx`, `tests/domain.test.ts`):**
  - Verified `#shayona-print-root` mounts clean invoice data from both newly created counter bills and previously saved bills in Invoice History.
  - Verified `window.print()` is invoked after `#shayona-print-root` contains Invoice #, Grand Total, and English + Gujarati amount in words, with zero occurrences of `Jama`, `Baki`, or `Remaining Balance`.
- **Browser Print-Preview Limitation:**
  - Launching the automated Chromium verifier against `http://localhost:4173` failed with `Could not find DevToolsActivePort for chrome at C:\Users\krish vasoya\AppData\Local\Google\Chrome\User Data\DevToolsActivePort (ENOENT)`. Interactive visual inspection inside Chrome DevTools remains pending enabling remote debugging (`chrome://inspect/#remote-debugging`) or manual print-preview inspection inside the native Tauri window (`Ctrl+P`).
