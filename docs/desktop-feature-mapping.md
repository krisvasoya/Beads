# Shayona Desktop — Mobile-to-Desktop Feature Mapping

This document maps every feature discovered in `krisvasoya/shayona2` to its **Shayona Desktop** counterpart, explicitly noting mobile-only features that are excluded or adapted for Windows.

---

## 1. Feature Parity & Adaptation Matrix

| Feature Area | Mobile Implementation (`shayona2`) | Desktop Equivalent (`Shayona Desktop`) | Notes & Constraints |
| :--- | :--- | :--- | :--- |
| **Authentication** | `app/(auth)/login.tsx`, `signup.tsx`, `forgot-password.tsx`, `auth.service.ts` | Dedicated Auth views (`Login`, `Sign Up`, `Forgot Password`) | Supports `+91` 10-digit Indian mobile + password, `Remember Me`, SMS OTP password reset, and Google OAuth (adapted via localhost loopback / system browser callback). |
| **Session & Account Isolation** | `authStore.ts` + `localStore.clearUserStore` + `authStorage` (`SecureStore`) | `authStore` + DPAPI-protected token persistence + SQLite `user_id` isolation | Switching accounts never leaks local records; un-persisted sessions stay in memory when `Remember Me` is off. |
| **Dashboard** | `app/(app)/(tabs)/index.tsx`, `dashboard.service.ts`, `dateUtils.ts` | Full-width Dashboard workspace | Date filters: `Today`, `This Week`, `This Month`, `This Year`, `Custom`. KPI cards: `Total Billed Sales` (with bill count), `Jama Received` (with tx count), `Baki Pending` (with pending bill count), `Expenses`, Quick Actions, Recent Bills table (top 10). |
| **Invoices List** | `app/(app)/(tabs)/invoices.tsx`, `invoice.service.ts` | Filterable, sortable, paginated Invoices table | Summary bar (`Count`, `Total Amount`, `Baki`), search (`#` or party name), filter chips (`All`, `Customers`, `Buyers`, `Baki Due`, `Paid`), pagination. |
| **Create / Edit Invoice** | `app/(app)/invoices/create.tsx` | Wide desktop Invoice Editor | Auto-numbered `INV-0001`..`INV-NNNN` (editable on create, locked on edit), `YYYY-MM-DD` date picker, `CUSTOMER` / `BUYER` toggle + searchable party selector, multi-line items (`item_name`, `quantity`, `rate_rupees`), live paise totals, `Paid (Jama)` with `100% Paid` shortcut, `Remaining (Baki)` indicator, `Notes`. |
| **Invoice Detail & Payments** | `app/(app)/invoices/[id].tsx` | Split/Detail view with Items, Ledger & Payment History | Displays party, date, items table, `Total`, `Paid (Jama)`, `Remaining (Baki)`, `+ Record Payment (Jama)` modal (validates `> 0`, `<= remaining_amount`, optional `payment_date` & `notes`), `Payment History` list newest-first, Edit & Delete (with confirmation). |
| **Invoice PDF & Printing** | `pdf.service.ts` (`expo-print`, `expo-sharing`), `PdfViewerModal.tsx` | In-app A4 Preview + **Save PDF** + **Print** | Strictly preserves non-GST, **Grand Total only** (NO Subtotal, NO Jama, NO Baki, NO Payment History, NO GST). Embedded/local Gujarati font support so offline PDFs render cleanly. |
| **Google Drive PDF Sync** *(Uncommitted WIP in mobile)* | `googleDrivePdf.service.ts` + `invoice-pdf` Edge Function | Optional / Deferred behind feature check | Only enabled if `008_google_drive_pdf_storage.sql` and Edge Function are verified live in Supabase; never blocks local PDF save/print or invoice creation. |
| **Customers Directory & Ledger** | `app/(app)/(tabs)/customers.tsx`, `customers/[id].tsx` | Customers Table + Customer Ledger Detail | Search by name/phone, total Baki summary, Add/Edit Customer modal (`name`, optional 10-digit `phone`, optional `address`), Safe Delete (blocked if `total_bills > 0`), Ledger summary (`Total Bills`, `Total Amount`, `Total Jama`, `Total Baki`), Bill History with client-side **Monthly grouping/filter** + `+ Create Bill`. |
| **Buyers Directory & Ledger** | `app/(app)/(tabs)/buyers.tsx`, `buyers/[id].tsx` | Buyers Table + Buyer Ledger Detail | Same workflow as Customers for `BUYER` (`party_type = 'BUYER'`), wholesale terminology, client-side **Monthly grouping/filter**, Safe Delete, `+ Create Bill`. |
| **Expenses** | `app/(app)/expenses.tsx`, `expense.service.ts` | Expenses Table + Summary Banner + Date Filters | Date filters (`Today`, `This Week`, `This Month`, `This Year`, `Custom`), `Total Expenses` banner, Add/Edit/Delete modal with **exact existing fields** (`expense_date`, `amount`). |
| **Business Profile** | `app/(app)/business-profile.tsx` | Settings -> Business Profile tab/section | Edits `shop_name` (required), `phone` (optional 10-digit), `address` (optional multi-line shown on invoice headers when present). |
| **Language & Appearance** | `src/localization/`, `src/theme/`, `settings.tsx` | Top Bar quick switchers + Settings preferences | `English` & `ગુજરાતી (Gujarati)`; `System Default`, `Light`, `Dark` themes persisted locally (and `language` synced to `profiles.language`). |
| **Backup & Restore** | `backup.service.ts`, `settings.tsx` | Settings -> Backup & Restore with Native File Picker | Version 1 JSON format (`AccountBackupV1`) using Tauri Save/Open file dialogs + paste fallback. Validates JSON, version `1`, negative amounts, `paid > total`, and **blocks cross-account import by default**. |
| **Sync Status & Manual Sync** | `settings.tsx`, `sync.service.ts`, `network.service.ts` | Top Bar Sync Status + Settings Sync Diagnostics | Live Online/Offline indicator, pending outbox count, conflict alerts, manual `Sync Now`. |

---

## 2. Mobile-Only Features Excluded / Replaced on Desktop

1. **Android/iOS Native Share Sheet & `whatsapp://send` Intent**: Windows does not have mobile `expo-sharing`. Replaced with **Save PDF to Disk** (via Windows Save Dialog) + **Open File / Print**, plus optional WhatsApp Web/Desktop link helper where a phone number exists.
2. **Direct Phone Dialer (`tel:`)**: Excluded as primary action on desktop (or shown as copyable phone number).
3. **Expo OTA Updates (`app-updates.tsx`, `update.service.ts`)**: `expo-updates` is Expo-specific and inapplicable to Windows desktop binaries. Replaced in Phase 10 with standard Windows installer version metadata (and signed Tauri updater only if explicitly configured).
4. **Floating Settings Button & Mobile Bottom Tabs**: Replaced with persistent desktop sidebar navigation.
