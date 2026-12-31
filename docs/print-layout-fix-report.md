# Shayona Desktop — Print Layout Fix Report (English-Only A4 Invoice)

**Date:** 2026-12-31  
**Workspace:** `C:\Users\krish vasoya\OneDrive\Desktop\shayon deck`  
**Status:** Implemented & Verified at Code, CSS, and Automated Test Levels

---

## 1. Root Cause & Dual-Root A4 Isolation

1. **Print Container Isolation (`src/App.tsx`, `src/index.css`):**
   - Interactive screens, sidebar navigation, headers, and modals render inside `#app-shell-root`.
   - `#shayona-print-root` renders only `<PrintableInvoiceSheet />`.
   - Under `@page { size: A4 portrait; margin: 12mm; }` and `@media print`:
     - `#app-shell-root` is set to `display: none !important;`.
     - `#shayona-print-root` is set to `display: block !important;` with pure white background (`#ffffff`), black crisp typography (`#000000`), and `.print-invoice-table thead { display: table-header-group; }` + `.print-invoice-table tr, .print-avoid-break { break-inside: avoid; page-break-inside: avoid; }` so multi-page invoices keep rows and summary blocks intact.
   - `App.tsx` triggers `window.print()` inside `useEffect` (`requestAnimationFrame`) after `#shayona-print-root` commits to the DOM.

2. **100% English-Only Printed Output (`src/domain/invoicePrint.ts`, `src/components/invoices/PrintableInvoiceSheet.tsx`):**
   - Removed all Gujarati labels, translations, dual-language brackets, and Gujarati amount-in-words output from both `buildPrintableInvoiceModel` and `PrintableInvoiceSheet`.
   - Switching the desktop application UI to Gujarati (`ગુજરાતી`) keeps all app screens localized in Gujarati (navigation, Dashboard, Counter Billing, Customers, Buyers, Products, Expenses, Backups, Settings, and `numberToWordsGu`), while printed invoices remain **strictly 100% English-only** with these exact required labels:
     - `INVOICE` / `Wholesale & Retail Counter Billing`
     - `BILLED TO`
     - `Invoice No.` / `Date` / `Status` (`PAID` or `BAKI DUE`)
     - Table headers: `#`, `Item Description`, `Qty`, `Rate (₹)`, `Amount (₹)`
     - Financial summary: `Grand Total`, `Paid Amount`, `Remaining Balance Due`
     - `Amount in Words (EN)` (e.g., `Three Lakh Six Thousand Rupees Only`)
     - Footer: `Thank you for your business!` and `AUTHORIZED SIGNATORY`

---

## 2. Verification Results

- **Unit & Integration Regression Tests:**
  - `tests/domain.test.ts`: Verified `buildPrintableInvoiceModel(inv, profile, 'gu')` outputs strictly English labels (`Three Lakh Six Thousand Rupees Only` for ₹3,06,000), omits `wordsGu`, and contains **zero Gujarati Unicode characters (`[\u0A80-\u0AFF]`)** while `numberToWordsGu` continues functioning for UI workflows.
  - `tests/billing.test.tsx`: Verified `#shayona-print-root` contains all required English-only labels and currency figures and excludes modal chrome (`Saved in local SQLite`, `Print A4 Invoice`) and Gujarati characters.
  - `tests/phase3-ledger-payments.test.tsx`: Switched the live app UI to Gujarati (`ગુજરાતી`), verified the UI rendered Gujarati controls (`બિલની વસ્તુઓ`, `A4 બિલ પ્રિન્ટ કરો`), printed a previously saved invoice with partial payment updated to ₹600 paid / ₹400 due, and asserted `#shayona-print-root` contained all English labels and zero Gujarati characters (`[\u0A80-\u0AFF]`).
- **Environment Limitation:** Interactive Chrome print-preview screenshot capture was blocked because Chrome remote debugging was inactive (`DevToolsActivePort` ENOENT).
