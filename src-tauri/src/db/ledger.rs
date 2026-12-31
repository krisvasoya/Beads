use chrono::Utc;
use rusqlite::{params, params_from_iter, types::Value, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use tauri::State;
use uuid::Uuid;

use super::{
    commands::{
        clean_optional, get_invoice_detail, validate_user_id, CustomerInvoiceRow,
        InvoiceDetailRecord, PaymentRecord,
    },
    DbState,
};

// ==============================================================================
// Phase 3 DTOs — Invoice History, Buyers, Payments, Expenses & Dashboard
// ==============================================================================

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct InvoiceFiltersInput {
    pub party_type: Option<String>,
    pub payment_status: Option<String>,
    pub start_date: Option<String>,
    pub end_date: Option<String>,
    pub search_query: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InvoiceSummary {
    pub id: String,
    pub user_id: String,
    pub invoice_number: String,
    pub party_type: String,
    pub party_id: String,
    pub party_name: String,
    pub party_phone: Option<String>,
    pub invoice_date: String,
    pub total_amount: i64,
    pub paid_amount: i64,
    pub remaining_amount: i64,
    pub notes: Option<String>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BuyerSummary {
    pub id: String,
    pub user_id: String,
    pub name: String,
    pub phone: Option<String>,
    pub address: Option<String>,
    pub total_bills: i64,
    pub total_amount: i64,
    pub total_jama: i64,
    pub total_baki: i64,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BuyerDetail {
    pub buyer: BuyerSummary,
    pub invoices: Vec<CustomerInvoiceRow>,
    pub payments: Vec<PaymentRecord>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BuyerInput {
    pub name: String,
    pub phone: Option<String>,
    pub address: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecordPaymentInput {
    pub id: Option<String>,
    pub invoice_id: String,
    pub amount: i64,
    pub payment_date: String,
    pub notes: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExpenseRecord {
    pub id: String,
    pub user_id: String,
    pub expense_date: String,
    pub amount: i64,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExpenseInput {
    pub expense_date: String,
    pub amount: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecentPaymentRow {
    pub id: String,
    pub invoice_id: String,
    pub invoice_number: String,
    pub party_type: String,
    pub party_name: String,
    pub amount: i64,
    pub payment_date: String,
    pub notes: Option<String>,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DashboardSummary {
    pub total_billed_paise: i64,
    pub total_jama_paise: i64,
    pub total_baki_paise: i64,
    pub total_expenses_paise: i64,
    pub total_invoices_count: i64,
    pub paid_transactions_count: i64,
    pub pending_invoices_count: i64,
    pub recent_invoices: Vec<InvoiceSummary>,
    pub recent_payments: Vec<RecentPaymentRow>,
}

// ==============================================================================
// Invoice History
// ==============================================================================

pub fn list_invoices(
    conn: &Connection,
    user_id: &str,
    filters: Option<InvoiceFiltersInput>,
) -> Result<Vec<InvoiceSummary>, String> {
    let uid = validate_user_id(user_id)?;
    let filters = filters.unwrap_or_default();

    let mut sql = String::from(
        "SELECT
           i.id, i.user_id, i.invoice_number, i.party_type, i.party_id,
           CASE
             WHEN i.party_type = 'CUSTOMER' THEN COALESCE(c.name, 'Customer')
             ELSE COALESCE(b.name, 'Buyer')
           END AS party_name,
           CASE
             WHEN i.party_type = 'CUSTOMER' THEN c.phone
             ELSE b.phone
           END AS party_phone,
           i.invoice_date, i.total_amount, i.paid_amount, i.remaining_amount,
           i.notes, i.created_at, i.updated_at
         FROM invoices i
         LEFT JOIN customers c ON i.party_type = 'CUSTOMER' AND c.id = i.party_id AND c.user_id = i.user_id
         LEFT JOIN buyers b ON i.party_type = 'BUYER' AND b.id = i.party_id AND b.user_id = i.user_id
         WHERE i.user_id = ? AND i.deleted_locally = 0",
    );

    let mut bind: Vec<Value> = vec![Value::from(uid)];

    if let Some(pt) = clean_optional(filters.party_type) {
        let upper = pt.to_uppercase();
        if upper == "CUSTOMER" || upper == "BUYER" {
            sql.push_str(" AND i.party_type = ?");
            bind.push(Value::from(upper));
        }
    }

    if let Some(status) = clean_optional(filters.payment_status) {
        let upper = status.to_uppercase();
        if upper == "PAID" {
            sql.push_str(" AND i.remaining_amount = 0");
        } else if upper == "BAKI" {
            sql.push_str(" AND i.remaining_amount > 0");
        }
    }

    if let Some(start) = clean_optional(filters.start_date) {
        sql.push_str(" AND i.invoice_date >= ?");
        bind.push(Value::from(start));
    }

    if let Some(end) = clean_optional(filters.end_date) {
        sql.push_str(" AND i.invoice_date <= ?");
        bind.push(Value::from(end));
    }

    if let Some(q) = clean_optional(filters.search_query) {
        let pattern = format!("%{}%", q.to_lowercase());
        sql.push_str(
            " AND (
                lower(i.invoice_number) LIKE ?
                OR lower(COALESCE(c.name, b.name, '')) LIKE ?
                OR lower(COALESCE(c.phone, b.phone, '')) LIKE ?
            )",
        );
        bind.push(Value::from(pattern.clone()));
        bind.push(Value::from(pattern.clone()));
        bind.push(Value::from(pattern));
    }

    sql.push_str(" ORDER BY i.invoice_date DESC, i.created_at DESC");

    let mut stmt = conn
        .prepare(&sql)
        .map_err(|e| format!("Failed to prepare invoice list query: {e}"))?;
    let rows = stmt
        .query_map(params_from_iter(bind.iter()), |row| {
            Ok(InvoiceSummary {
                id: row.get(0)?,
                user_id: row.get(1)?,
                invoice_number: row.get(2)?,
                party_type: row.get(3)?,
                party_id: row.get(4)?,
                party_name: row.get(5)?,
                party_phone: row.get(6)?,
                invoice_date: row.get(7)?,
                total_amount: row.get(8)?,
                paid_amount: row.get(9)?,
                remaining_amount: row.get(10)?,
                notes: row.get(11)?,
                created_at: row.get(12)?,
                updated_at: row.get(13)?,
            })
        })
        .map_err(|e| format!("Failed to execute invoice list query: {e}"))?;

    rows.collect::<Result<Vec<_>, _>>()
        .map_err(|e| format!("Failed to map invoice summary row: {e}"))
}

// ==============================================================================
// Buyers Directory & Ledger
// ==============================================================================

pub fn list_buyers(
    conn: &Connection,
    user_id: &str,
    search_query: Option<String>,
) -> Result<Vec<BuyerSummary>, String> {
    let uid = validate_user_id(user_id)?;
    let q = clean_optional(search_query).map(|s| s.to_lowercase());

    let sql = "
        SELECT
            b.id,
            b.user_id,
            b.name,
            b.phone,
            b.address,
            COUNT(i.id) AS total_bills,
            COALESCE(SUM(i.total_amount), 0) AS total_amount,
            COALESCE(SUM(i.paid_amount), 0) AS total_jama,
            COALESCE(SUM(i.remaining_amount), 0) AS total_baki,
            b.created_at,
            b.updated_at
        FROM buyers b
        LEFT JOIN invoices i
            ON i.party_type = 'BUYER'
           AND i.party_id = b.id
           AND i.user_id = b.user_id
           AND i.deleted_locally = 0
        WHERE b.user_id = ?1
          AND b.deleted_locally = 0
          AND (?2 IS NULL OR lower(b.name) LIKE '%' || ?2 || '%' OR lower(COALESCE(b.phone, '')) LIKE '%' || ?2 || '%')
        GROUP BY b.id
        ORDER BY b.name COLLATE NOCASE ASC
    ";

    let mut stmt = conn
        .prepare(sql)
        .map_err(|e| format!("Failed to prepare buyer list query: {e}"))?;

    let rows = stmt
        .query_map(params![uid, q], |row| {
            Ok(BuyerSummary {
                id: row.get(0)?,
                user_id: row.get(1)?,
                name: row.get(2)?,
                phone: row.get(3)?,
                address: row.get(4)?,
                total_bills: row.get(5)?,
                total_amount: row.get(6)?,
                total_jama: row.get(7)?,
                total_baki: row.get(8)?,
                created_at: row.get(9)?,
                updated_at: row.get(10)?,
            })
        })
        .map_err(|e| format!("Failed to execute buyer list query: {e}"))?;

    rows.collect::<Result<Vec<_>, _>>()
        .map_err(|e| format!("Failed to read buyer summary row: {e}"))
}

pub fn get_buyer_detail(
    conn: &Connection,
    user_id: &str,
    buyer_id: &str,
) -> Result<BuyerDetail, String> {
    let uid = validate_user_id(user_id)?;

    let buyer = conn
        .query_row(
            "
            SELECT
                b.id,
                b.user_id,
                b.name,
                b.phone,
                b.address,
                COUNT(i.id) AS total_bills,
                COALESCE(SUM(i.total_amount), 0) AS total_amount,
                COALESCE(SUM(i.paid_amount), 0) AS total_jama,
                COALESCE(SUM(i.remaining_amount), 0) AS total_baki,
                b.created_at,
                b.updated_at
            FROM buyers b
            LEFT JOIN invoices i
                ON i.party_type = 'BUYER'
               AND i.party_id = b.id
               AND i.user_id = b.user_id
               AND i.deleted_locally = 0
            WHERE b.id = ?1 AND b.user_id = ?2 AND b.deleted_locally = 0
            GROUP BY b.id
            ",
            params![buyer_id, uid],
            |row| {
                Ok(BuyerSummary {
                    id: row.get(0)?,
                    user_id: row.get(1)?,
                    name: row.get(2)?,
                    phone: row.get(3)?,
                    address: row.get(4)?,
                    total_bills: row.get(5)?,
                    total_amount: row.get(6)?,
                    total_jama: row.get(7)?,
                    total_baki: row.get(8)?,
                    created_at: row.get(9)?,
                    updated_at: row.get(10)?,
                })
            },
        )
        .optional()
        .map_err(|e| format!("Failed to fetch buyer detail: {e}"))?
        .ok_or_else(|| "Buyer not found.".to_string())?;

    let mut inv_stmt = conn
        .prepare(
            "SELECT id, invoice_number, invoice_date, total_amount, paid_amount, remaining_amount, notes, created_at
             FROM invoices
             WHERE user_id = ?1 AND party_type = 'BUYER' AND party_id = ?2 AND deleted_locally = 0
             ORDER BY invoice_date DESC, created_at DESC",
        )
        .map_err(|e| format!("Failed to query buyer invoices: {e}"))?;

    let invoices: Vec<CustomerInvoiceRow> = inv_stmt
        .query_map(params![uid, buyer_id], |row| {
            Ok(CustomerInvoiceRow {
                id: row.get(0)?,
                invoice_number: row.get(1)?,
                invoice_date: row.get(2)?,
                total_amount: row.get(3)?,
                paid_amount: row.get(4)?,
                remaining_amount: row.get(5)?,
                notes: row.get(6)?,
                created_at: row.get(7)?,
            })
        })
        .map_err(|e| format!("Failed to read buyer invoices: {e}"))?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| format!("Failed to map buyer invoice: {e}"))?;

    let mut pay_stmt = conn
        .prepare(
            "SELECT p.id, p.user_id, p.invoice_id, i.invoice_number, p.amount, p.payment_date, p.notes, p.created_at
             FROM payments p
             INNER JOIN invoices i ON i.id = p.invoice_id
             WHERE p.user_id = ?1 AND i.user_id = ?1 AND i.party_type = 'BUYER' AND i.party_id = ?2
               AND p.deleted_locally = 0 AND i.deleted_locally = 0
             ORDER BY p.payment_date DESC, p.created_at DESC",
        )
        .map_err(|e| format!("Failed to query buyer payments: {e}"))?;

    let payments: Vec<PaymentRecord> = pay_stmt
        .query_map(params![uid, buyer_id], |row| {
            Ok(PaymentRecord {
                id: row.get(0)?,
                user_id: row.get(1)?,
                invoice_id: row.get(2)?,
                invoice_number: row.get(3)?,
                amount: row.get(4)?,
                payment_date: row.get(5)?,
                notes: row.get(6)?,
                created_at: row.get(7)?,
            })
        })
        .map_err(|e| format!("Failed to read buyer payments: {e}"))?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| format!("Failed to map buyer payment: {e}"))?;

    Ok(BuyerDetail {
        buyer,
        invoices,
        payments,
    })
}

pub fn create_buyer(
    conn: &mut Connection,
    user_id: &str,
    input: BuyerInput,
) -> Result<BuyerSummary, String> {
    let uid = validate_user_id(user_id)?;
    let name = input.name.trim().to_string();
    if name.len() < 2 {
        return Err("Buyer name must be at least 2 characters.".to_string());
    }
    let phone = clean_optional(input.phone);
    let address = clean_optional(input.address);
    let id = Uuid::new_v4().to_string();
    let now = Utc::now().to_rfc3339();

    let tx = conn
        .transaction()
        .map_err(|e| format!("Failed to start buyer transaction: {e}"))?;

    tx.execute(
        "INSERT INTO buyers (id, user_id, name, phone, address, created_at, updated_at, sync_status, deleted_locally)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 'PENDING_CREATE', 0)",
        params![id, uid, name, phone, address, now, now],
    )
    .map_err(|e| format!("Failed to create buyer: {e}"))?;

    let payload = serde_json::json!({
        "name": name,
        "phone": phone,
        "address": address,
    })
    .to_string();

    tx.execute(
        "INSERT INTO sync_outbox (operation_id, user_id, entity, entity_id, operation, payload_json, status, retry_count, created_at)
         VALUES (?1, ?2, 'BUYER', ?3, 'CREATE', ?4, 'PENDING', 0, ?5)",
        params![Uuid::new_v4().to_string(), uid, id, payload, now],
    )
    .map_err(|e| format!("Failed to enqueue buyer sync operation: {e}"))?;

    tx.commit()
        .map_err(|e| format!("Failed to commit buyer transaction: {e}"))?;

    Ok(BuyerSummary {
        id,
        user_id: uid,
        name,
        phone,
        address,
        total_bills: 0,
        total_amount: 0,
        total_jama: 0,
        total_baki: 0,
        created_at: now.clone(),
        updated_at: now,
    })
}

pub fn update_buyer(
    conn: &mut Connection,
    user_id: &str,
    buyer_id: &str,
    input: BuyerInput,
) -> Result<BuyerSummary, String> {
    let uid = validate_user_id(user_id)?;
    let name = input.name.trim().to_string();
    if name.len() < 2 {
        return Err("Buyer name must be at least 2 characters.".to_string());
    }
    let phone = clean_optional(input.phone);
    let address = clean_optional(input.address);
    let now = Utc::now().to_rfc3339();

    let tx = conn
        .transaction()
        .map_err(|e| format!("Failed to start buyer update tx: {e}"))?;

    let rows_affected = tx
        .execute(
            "UPDATE buyers
             SET name = ?1, phone = ?2, address = ?3, updated_at = ?4,
                 sync_status = CASE WHEN sync_status = 'PENDING_CREATE' THEN 'PENDING_CREATE' ELSE 'PENDING_UPDATE' END
             WHERE id = ?5 AND user_id = ?6 AND deleted_locally = 0",
            params![name, phone, address, now, buyer_id, uid],
        )
        .map_err(|e| format!("Failed to update buyer: {e}"))?;

    if rows_affected == 0 {
        return Err("Buyer not found.".to_string());
    }

    let payload = serde_json::json!({
        "name": name,
        "phone": phone,
        "address": address,
    })
    .to_string();

    tx.execute(
        "INSERT INTO sync_outbox (operation_id, user_id, entity, entity_id, operation, payload_json, status, retry_count, created_at)
         VALUES (?1, ?2, 'BUYER', ?3, 'UPDATE', ?4, 'PENDING', 0, ?5)",
        params![Uuid::new_v4().to_string(), uid, buyer_id, payload, now],
    )
    .map_err(|e| format!("Failed to enqueue buyer update: {e}"))?;

    tx.commit()
        .map_err(|e| format!("Failed to commit buyer update: {e}"))?;

    let detail = get_buyer_detail(conn, &uid, buyer_id)?;
    Ok(detail.buyer)
}

pub fn delete_buyer(conn: &mut Connection, user_id: &str, buyer_id: &str) -> Result<(), String> {
    let uid = validate_user_id(user_id)?;

    let tx = conn
        .transaction()
        .map_err(|e| format!("Failed to start delete buyer tx: {e}"))?;

    let exists: i64 = tx
        .query_row(
            "SELECT COUNT(*) FROM buyers WHERE id = ?1 AND user_id = ?2 AND deleted_locally = 0",
            params![buyer_id, uid],
            |row| row.get(0),
        )
        .map_err(|e| format!("Failed to verify buyer existence: {e}"))?;

    if exists == 0 {
        return Err("Buyer not found.".to_string());
    }

    let invoice_count: i64 = tx
        .query_row(
            "SELECT COUNT(*) FROM invoices WHERE user_id = ?1 AND party_type = 'BUYER' AND party_id = ?2 AND deleted_locally = 0",
            params![uid, buyer_id],
            |row| row.get(0),
        )
        .map_err(|e| format!("Failed to check buyer invoices: {e}"))?;

    if invoice_count > 0 {
        return Err(format!(
            "Cannot delete buyer because they have {invoice_count} existing invoice(s). Buyer records must be preserved for invoice history."
        ));
    }

    let payment_count: i64 = tx
        .query_row(
            "SELECT COUNT(*) FROM payments p
             INNER JOIN invoices i ON i.id = p.invoice_id
             WHERE p.user_id = ?1 AND i.party_type = 'BUYER' AND i.party_id = ?2 AND p.deleted_locally = 0",
            params![uid, buyer_id],
            |row| row.get(0),
        )
        .map_err(|e| format!("Failed to check buyer payments: {e}"))?;

    if payment_count > 0 {
        return Err("Cannot delete buyer because they have payment history.".to_string());
    }

    let now = Utc::now().to_rfc3339();
    tx.execute(
        "UPDATE buyers SET deleted_locally = 1, sync_status = 'PENDING_DELETE', updated_at = ?1
         WHERE id = ?2 AND user_id = ?3",
        params![now, buyer_id, uid],
    )
    .map_err(|e| format!("Failed to delete buyer: {e}"))?;

    tx.execute(
        "INSERT INTO sync_outbox (operation_id, user_id, entity, entity_id, operation, payload_json, status, retry_count, created_at)
         VALUES (?1, ?2, 'BUYER', ?3, 'DELETE', NULL, 'PENDING', 0, ?4)",
        params![Uuid::new_v4().to_string(), uid, buyer_id, now],
    )
    .map_err(|e| format!("Failed to enqueue buyer delete: {e}"))?;

    tx.commit()
        .map_err(|e| format!("Failed to commit buyer deletion: {e}"))?;

    Ok(())
}

// ==============================================================================
// Payments (Atomic Transaction, Stable UUID Idempotency, Immutable Events)
// ==============================================================================

pub fn record_payment(
    conn: &mut Connection,
    user_id: &str,
    input: RecordPaymentInput,
) -> Result<InvoiceDetailRecord, String> {
    let uid = validate_user_id(user_id)?;
    let invoice_id = input.invoice_id.trim().to_string();
    if invoice_id.is_empty() {
        return Err("Invoice ID is required.".to_string());
    }
    if input.amount <= 0 {
        return Err("Payment amount must be greater than zero.".to_string());
    }
    let payment_date = input.payment_date.trim().to_string();
    if payment_date.is_empty() {
        return Err("Payment date is required.".to_string());
    }
    let notes = clean_optional(input.notes);

    // Idempotency check if caller supplied a stable payment UUID
    if let Some(ref supplied_id) = input.id {
        let trimmed = supplied_id.trim();
        if !trimmed.is_empty() {
            let existing_inv: Option<String> = conn
                .query_row(
                    "SELECT invoice_id FROM payments WHERE id = ?1 AND user_id = ?2 AND deleted_locally = 0",
                    params![trimmed, uid],
                    |r| r.get(0),
                )
                .optional()
                .map_err(|e| format!("Failed to check duplicate payment id: {e}"))?;

            if let Some(existing_invoice_id) = existing_inv {
                if existing_invoice_id != invoice_id {
                    return Err("Payment ID already belongs to a different invoice.".to_string());
                }
                return get_invoice_detail(conn, &uid, &existing_invoice_id);
            }
        }
    }

    let payment_id = input
        .id
        .and_then(|s| {
            let t = s.trim().to_string();
            if t.is_empty() {
                None
            } else {
                Some(t)
            }
        })
        .unwrap_or_else(|| Uuid::new_v4().to_string());
    let now = Utc::now().to_rfc3339();

    let tx = conn
        .transaction()
        .map_err(|e| format!("Failed to start payment transaction: {e}"))?;

    let inv_row = tx
        .query_row(
            "SELECT total_amount, paid_amount, remaining_amount
             FROM invoices
             WHERE id = ?1 AND user_id = ?2 AND deleted_locally = 0",
            params![invoice_id, uid],
            |r| Ok((r.get::<_, i64>(0)?, r.get::<_, i64>(1)?, r.get::<_, i64>(2)?)),
        )
        .optional()
        .map_err(|e| format!("Failed to load invoice for payment: {e}"))?
        .ok_or_else(|| "Invoice not found.".to_string())?;

    let (total_amount, current_paid, current_remaining) = inv_row;
    if current_remaining <= 0 {
        return Err("This invoice is already fully paid.".to_string());
    }
    if input.amount > current_remaining {
        return Err(
            "Payment amount cannot exceed the remaining balance due (Baki).".to_string(),
        );
    }

    let new_paid = current_paid
        .checked_add(input.amount)
        .ok_or_else(|| "Paid amount overflow.".to_string())?;
    let new_remaining = total_amount
        .checked_sub(new_paid)
        .ok_or_else(|| "Remaining amount underflow.".to_string())?;
    if new_remaining < 0 {
        return Err(
            "Payment amount would cause paid amount to exceed grand total.".to_string(),
        );
    }

    tx.execute(
        "INSERT INTO payments (id, user_id, invoice_id, amount, payment_date, notes, created_at, updated_at, sync_status, deleted_locally)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 'PENDING_CREATE', 0)",
        params![
            payment_id,
            uid,
            invoice_id,
            input.amount,
            payment_date,
            notes,
            now,
            now
        ],
    )
    .map_err(|e| format!("Failed to record payment: {e}"))?;

    tx.execute(
        "UPDATE invoices
         SET paid_amount = ?1, remaining_amount = ?2, updated_at = ?3,
             sync_status = CASE WHEN sync_status = 'PENDING_CREATE' THEN 'PENDING_CREATE' ELSE 'PENDING_UPDATE' END
         WHERE id = ?4 AND user_id = ?5 AND deleted_locally = 0",
        params![new_paid, new_remaining, now, invoice_id, uid],
    )
    .map_err(|e| format!("Failed to update invoice balance: {e}"))?;

    let pay_payload = serde_json::json!({
        "id": payment_id,
        "user_id": uid,
        "invoice_id": invoice_id,
        "amount": input.amount,
        "payment_date": payment_date,
        "notes": notes,
    })
    .to_string();

    tx.execute(
        "INSERT INTO sync_outbox (operation_id, user_id, entity, entity_id, operation, payload_json, status, retry_count, created_at)
         VALUES (?1, ?2, 'PAYMENT', ?3, 'CREATE', ?4, 'PENDING', 0, ?5)",
        params![Uuid::new_v4().to_string(), uid, payment_id, pay_payload, now],
    )
    .map_err(|e| format!("Failed to enqueue payment outbox: {e}"))?;

    tx.commit()
        .map_err(|e| format!("Failed to commit payment transaction: {e}"))?;

    get_invoice_detail(conn, &uid, &invoice_id)
}

// ==============================================================================
// Expenses Management (Verified Schema: expense_date + amount only)
// ==============================================================================

pub fn list_expenses(
    conn: &Connection,
    user_id: &str,
    start_date: Option<String>,
    end_date: Option<String>,
) -> Result<Vec<ExpenseRecord>, String> {
    let uid = validate_user_id(user_id)?;
    let mut sql = String::from(
        "SELECT id, user_id, expense_date, amount, created_at, updated_at
         FROM expenses
         WHERE user_id = ? AND deleted_locally = 0",
    );
    let mut bind: Vec<Value> = vec![Value::from(uid)];

    if let Some(start) = clean_optional(start_date) {
        sql.push_str(" AND expense_date >= ?");
        bind.push(Value::from(start));
    }
    if let Some(end) = clean_optional(end_date) {
        sql.push_str(" AND expense_date <= ?");
        bind.push(Value::from(end));
    }

    sql.push_str(" ORDER BY expense_date DESC, created_at DESC");

    let mut stmt = conn
        .prepare(&sql)
        .map_err(|e| format!("Failed to prepare expenses query: {e}"))?;
    let rows = stmt
        .query_map(params_from_iter(bind.iter()), |row| {
            Ok(ExpenseRecord {
                id: row.get(0)?,
                user_id: row.get(1)?,
                expense_date: row.get(2)?,
                amount: row.get(3)?,
                created_at: row.get(4)?,
                updated_at: row.get(5)?,
            })
        })
        .map_err(|e| format!("Failed to execute expenses query: {e}"))?;

    rows.collect::<Result<Vec<_>, _>>()
        .map_err(|e| format!("Failed to map expense row: {e}"))
}

pub fn create_expense(
    conn: &mut Connection,
    user_id: &str,
    input: ExpenseInput,
) -> Result<ExpenseRecord, String> {
    let uid = validate_user_id(user_id)?;
    let expense_date = input.expense_date.trim().to_string();
    if expense_date.is_empty() {
        return Err("Expense date is required.".to_string());
    }
    if input.amount <= 0 {
        return Err("Expense amount must be greater than zero.".to_string());
    }

    let id = Uuid::new_v4().to_string();
    let now = Utc::now().to_rfc3339();

    let tx = conn
        .transaction()
        .map_err(|e| format!("Failed to start expense transaction: {e}"))?;

    tx.execute(
        "INSERT INTO expenses (id, user_id, expense_date, amount, created_at, updated_at, sync_status, deleted_locally)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, 'PENDING_CREATE', 0)",
        params![id, uid, expense_date, input.amount, now, now],
    )
    .map_err(|e| format!("Failed to save expense: {e}"))?;

    let payload = serde_json::json!({
        "expense_date": expense_date,
        "amount": input.amount,
    })
    .to_string();

    tx.execute(
        "INSERT INTO sync_outbox (operation_id, user_id, entity, entity_id, operation, payload_json, status, retry_count, created_at)
         VALUES (?1, ?2, 'EXPENSE', ?3, 'CREATE', ?4, 'PENDING', 0, ?5)",
        params![Uuid::new_v4().to_string(), uid, id, payload, now],
    )
    .map_err(|e| format!("Failed to enqueue expense outbox: {e}"))?;

    tx.commit()
        .map_err(|e| format!("Failed to commit expense transaction: {e}"))?;

    Ok(ExpenseRecord {
        id,
        user_id: uid,
        expense_date,
        amount: input.amount,
        created_at: now.clone(),
        updated_at: now,
    })
}

pub fn update_expense(
    conn: &mut Connection,
    user_id: &str,
    expense_id: &str,
    input: ExpenseInput,
) -> Result<ExpenseRecord, String> {
    let uid = validate_user_id(user_id)?;
    let expense_date = input.expense_date.trim().to_string();
    if expense_date.is_empty() {
        return Err("Expense date is required.".to_string());
    }
    if input.amount <= 0 {
        return Err("Expense amount must be greater than zero.".to_string());
    }
    let now = Utc::now().to_rfc3339();

    let tx = conn
        .transaction()
        .map_err(|e| format!("Failed to start expense update tx: {e}"))?;

    let affected = tx
        .execute(
            "UPDATE expenses
             SET expense_date = ?1, amount = ?2, updated_at = ?3,
                 sync_status = CASE WHEN sync_status = 'PENDING_CREATE' THEN 'PENDING_CREATE' ELSE 'PENDING_UPDATE' END
             WHERE id = ?4 AND user_id = ?5 AND deleted_locally = 0",
            params![expense_date, input.amount, now, expense_id, uid],
        )
        .map_err(|e| format!("Failed to update expense: {e}"))?;

    if affected == 0 {
        return Err("Expense not found.".to_string());
    }

    let payload = serde_json::json!({
        "expense_date": expense_date,
        "amount": input.amount,
    })
    .to_string();

    tx.execute(
        "INSERT INTO sync_outbox (operation_id, user_id, entity, entity_id, operation, payload_json, status, retry_count, created_at)
         VALUES (?1, ?2, 'EXPENSE', ?3, 'UPDATE', ?4, 'PENDING', 0, ?5)",
        params![Uuid::new_v4().to_string(), uid, expense_id, payload, now],
    )
    .map_err(|e| format!("Failed to enqueue expense update: {e}"))?;

    tx.commit()
        .map_err(|e| format!("Failed to commit expense update: {e}"))?;

    conn.query_row(
        "SELECT id, user_id, expense_date, amount, created_at, updated_at
         FROM expenses WHERE id = ?1 AND user_id = ?2 AND deleted_locally = 0",
        params![expense_id, uid],
        |row| {
            Ok(ExpenseRecord {
                id: row.get(0)?,
                user_id: row.get(1)?,
                expense_date: row.get(2)?,
                amount: row.get(3)?,
                created_at: row.get(4)?,
                updated_at: row.get(5)?,
            })
        },
    )
    .map_err(|e| format!("Failed to load updated expense: {e}"))
}

pub fn delete_expense(conn: &mut Connection, user_id: &str, expense_id: &str) -> Result<(), String> {
    let uid = validate_user_id(user_id)?;
    let now = Utc::now().to_rfc3339();

    let tx = conn
        .transaction()
        .map_err(|e| format!("Failed to start expense delete tx: {e}"))?;

    let affected = tx
        .execute(
            "UPDATE expenses
             SET deleted_locally = 1, sync_status = 'PENDING_DELETE', updated_at = ?1
             WHERE id = ?2 AND user_id = ?3 AND deleted_locally = 0",
            params![now, expense_id, uid],
        )
        .map_err(|e| format!("Failed to delete expense: {e}"))?;

    if affected == 0 {
        return Err("Expense not found.".to_string());
    }

    tx.execute(
        "INSERT INTO sync_outbox (operation_id, user_id, entity, entity_id, operation, payload_json, status, retry_count, created_at)
         VALUES (?1, ?2, 'EXPENSE', ?3, 'DELETE', NULL, 'PENDING', 0, ?4)",
        params![Uuid::new_v4().to_string(), uid, expense_id, now],
    )
    .map_err(|e| format!("Failed to enqueue expense delete: {e}"))?;

    tx.commit()
        .map_err(|e| format!("Failed to commit expense delete: {e}"))?;

    Ok(())
}

// ==============================================================================
// Dashboard Aggregation (Real Authoritative SQLite Queries)
// ==============================================================================

pub fn get_dashboard_summary(
    conn: &Connection,
    user_id: &str,
    start_date: Option<String>,
    end_date: Option<String>,
) -> Result<DashboardSummary, String> {
    let uid = validate_user_id(user_id)?;
    let start = clean_optional(start_date);
    let end = clean_optional(end_date);

    let invoices = list_invoices(
        conn,
        &uid,
        Some(InvoiceFiltersInput {
            party_type: None,
            payment_status: None,
            start_date: start.clone(),
            end_date: end.clone(),
            search_query: None,
        }),
    )?;

    let expenses = list_expenses(conn, &uid, start.clone(), end.clone())?;

    let total_expenses_paise: i64 = expenses.iter().map(|e| e.amount).sum();
    let mut total_billed_paise: i64 = 0;
    let mut total_jama_paise: i64 = 0;
    let mut total_baki_paise: i64 = 0;
    let mut paid_transactions_count: i64 = 0;
    let mut pending_invoices_count: i64 = 0;

    for inv in &invoices {
        total_billed_paise += inv.total_amount;
        total_jama_paise += inv.paid_amount;
        total_baki_paise += inv.remaining_amount;
        if inv.paid_amount > 0 {
            paid_transactions_count += 1;
        }
        if inv.remaining_amount > 0 {
            pending_invoices_count += 1;
        }
    }

    let total_invoices_count = invoices.len() as i64;
    let recent_invoices: Vec<InvoiceSummary> = invoices.into_iter().take(10).collect();

    let mut pay_sql = String::from(
        "SELECT
           p.id, p.invoice_id, i.invoice_number, i.party_type,
           CASE
             WHEN i.party_type = 'CUSTOMER' THEN COALESCE(c.name, 'Customer')
             ELSE COALESCE(b.name, 'Buyer')
           END AS party_name,
           p.amount, p.payment_date, p.notes, p.created_at
         FROM payments p
         INNER JOIN invoices i ON i.id = p.invoice_id AND i.user_id = p.user_id
         LEFT JOIN customers c ON i.party_type = 'CUSTOMER' AND c.id = i.party_id AND c.user_id = i.user_id
         LEFT JOIN buyers b ON i.party_type = 'BUYER' AND b.id = i.party_id AND b.user_id = i.user_id
         WHERE p.user_id = ? AND p.deleted_locally = 0 AND i.deleted_locally = 0",
    );
    let mut pay_bind: Vec<Value> = vec![Value::from(uid)];
    if let Some(ref s) = start {
        pay_sql.push_str(" AND p.payment_date >= ?");
        pay_bind.push(Value::from(s.clone()));
    }
    if let Some(ref e) = end {
        pay_sql.push_str(" AND p.payment_date <= ?");
        pay_bind.push(Value::from(e.clone()));
    }
    pay_sql.push_str(" ORDER BY p.payment_date DESC, p.created_at DESC LIMIT 10");

    let mut pay_stmt = conn
        .prepare(&pay_sql)
        .map_err(|e| format!("Failed to prepare recent payments query: {e}"))?;
    let recent_payments: Vec<RecentPaymentRow> = pay_stmt
        .query_map(params_from_iter(pay_bind.iter()), |row| {
            Ok(RecentPaymentRow {
                id: row.get(0)?,
                invoice_id: row.get(1)?,
                invoice_number: row.get(2)?,
                party_type: row.get(3)?,
                party_name: row.get(4)?,
                amount: row.get(5)?,
                payment_date: row.get(6)?,
                notes: row.get(7)?,
                created_at: row.get(8)?,
            })
        })
        .map_err(|e| format!("Failed to execute recent payments query: {e}"))?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| format!("Failed to map recent payment row: {e}"))?;

    Ok(DashboardSummary {
        total_billed_paise,
        total_jama_paise,
        total_baki_paise,
        total_expenses_paise,
        total_invoices_count,
        paid_transactions_count,
        pending_invoices_count,
        recent_invoices,
        recent_payments,
    })
}

// ==============================================================================
// Tauri IPC Commands
// ==============================================================================

#[tauri::command]
pub fn db_list_invoices(
    state: State<'_, DbState>,
    user_id: String,
    filters: Option<InvoiceFiltersInput>,
) -> Result<Vec<InvoiceSummary>, String> {
    let conn = state.conn.lock().map_err(|_| "Database lock poisoned.".to_string())?;
    list_invoices(&conn, &user_id, filters)
}

#[tauri::command]
pub fn db_list_buyers(
    state: State<'_, DbState>,
    user_id: String,
    search_query: Option<String>,
) -> Result<Vec<BuyerSummary>, String> {
    let conn = state.conn.lock().map_err(|_| "Database lock poisoned.".to_string())?;
    list_buyers(&conn, &user_id, search_query)
}

#[tauri::command]
pub fn db_get_buyer_detail(
    state: State<'_, DbState>,
    user_id: String,
    buyer_id: String,
) -> Result<BuyerDetail, String> {
    let conn = state.conn.lock().map_err(|_| "Database lock poisoned.".to_string())?;
    get_buyer_detail(&conn, &user_id, &buyer_id)
}

#[tauri::command]
pub fn db_create_buyer(
    state: State<'_, DbState>,
    user_id: String,
    input: BuyerInput,
) -> Result<BuyerSummary, String> {
    let mut conn = state.conn.lock().map_err(|_| "Database lock poisoned.".to_string())?;
    create_buyer(&mut conn, &user_id, input)
}

#[tauri::command]
pub fn db_update_buyer(
    state: State<'_, DbState>,
    user_id: String,
    buyer_id: String,
    input: BuyerInput,
) -> Result<BuyerSummary, String> {
    let mut conn = state.conn.lock().map_err(|_| "Database lock poisoned.".to_string())?;
    update_buyer(&mut conn, &user_id, &buyer_id, input)
}

#[tauri::command]
pub fn db_delete_buyer(
    state: State<'_, DbState>,
    user_id: String,
    buyer_id: String,
) -> Result<(), String> {
    let mut conn = state.conn.lock().map_err(|_| "Database lock poisoned.".to_string())?;
    delete_buyer(&mut conn, &user_id, &buyer_id)
}

#[tauri::command]
pub fn db_record_payment(
    state: State<'_, DbState>,
    user_id: String,
    input: RecordPaymentInput,
) -> Result<InvoiceDetailRecord, String> {
    let mut conn = state.conn.lock().map_err(|_| "Database lock poisoned.".to_string())?;
    record_payment(&mut conn, &user_id, input)
}

#[tauri::command]
pub fn db_list_expenses(
    state: State<'_, DbState>,
    user_id: String,
    start_date: Option<String>,
    end_date: Option<String>,
) -> Result<Vec<ExpenseRecord>, String> {
    let conn = state.conn.lock().map_err(|_| "Database lock poisoned.".to_string())?;
    list_expenses(&conn, &user_id, start_date, end_date)
}

#[tauri::command]
pub fn db_create_expense(
    state: State<'_, DbState>,
    user_id: String,
    input: ExpenseInput,
) -> Result<ExpenseRecord, String> {
    let mut conn = state.conn.lock().map_err(|_| "Database lock poisoned.".to_string())?;
    create_expense(&mut conn, &user_id, input)
}

#[tauri::command]
pub fn db_update_expense(
    state: State<'_, DbState>,
    user_id: String,
    expense_id: String,
    input: ExpenseInput,
) -> Result<ExpenseRecord, String> {
    let mut conn = state.conn.lock().map_err(|_| "Database lock poisoned.".to_string())?;
    update_expense(&mut conn, &user_id, &expense_id, input)
}

#[tauri::command]
pub fn db_delete_expense(
    state: State<'_, DbState>,
    user_id: String,
    expense_id: String,
) -> Result<(), String> {
    let mut conn = state.conn.lock().map_err(|_| "Database lock poisoned.".to_string())?;
    delete_expense(&mut conn, &user_id, &expense_id)
}

#[tauri::command]
pub fn db_get_dashboard_summary(
    state: State<'_, DbState>,
    user_id: String,
    start_date: Option<String>,
    end_date: Option<String>,
) -> Result<DashboardSummary, String> {
    let conn = state.conn.lock().map_err(|_| "Database lock poisoned.".to_string())?;
    get_dashboard_summary(&conn, &user_id, start_date, end_date)
}

// ==============================================================================
// Phase 3 SQLite Integration Tests
// ==============================================================================

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::{
        commands::{
            create_customer, create_invoice, get_customer_detail, list_customers,
            CreateInvoiceInput, CustomerInput, InvoiceItemInput,
        },
        open_in_memory,
    };

    #[test]
    fn buyer_crud_and_safe_deletion() {
        let mut conn = open_in_memory().unwrap();
        let uid = "user-a";

        let buyer = create_buyer(
            &mut conn,
            uid,
            BuyerInput {
                name: "Shree Wholesale".to_string(),
                phone: Some("9876543210".to_string()),
                address: Some("Surat".to_string()),
            },
        )
        .unwrap();

        let buyers = list_buyers(&conn, uid, Some("shree".to_string())).unwrap();
        assert_eq!(buyers.len(), 1);
        assert_eq!(buyers[0].id, buyer.id);

        let updated = update_buyer(
            &mut conn,
            uid,
            &buyer.id,
            BuyerInput {
                name: "Shree Wholesale Textiles".to_string(),
                phone: Some("9876543211".to_string()),
                address: Some("Ring Road, Surat".to_string()),
            },
        )
        .unwrap();
        assert_eq!(updated.name, "Shree Wholesale Textiles");

        // Create a buyer invoice -> deletion must be blocked
        create_invoice(
            &mut conn,
            uid,
            CreateInvoiceInput {
                id: None,
                invoice_number: "INV-0001".to_string(),
                invoice_date: "2026-12-20".to_string(),
                party_type: Some("BUYER".to_string()),
                party_id: Some(buyer.id.clone()),
                customer_id: None,
                walk_in_customer_name: None,
                walk_in_customer_phone: None,
                items: vec![InvoiceItemInput {
                    item_name: "Lace Lot".to_string(),
                    quantity: 2.0,
                    rate: 50000,
                }],
                paid_amount: 0,
                notes: None,
            },
        )
        .unwrap();

        assert!(delete_buyer(&mut conn, uid, &buyer.id).is_err());

        // A buyer with zero invoices CAN be safely deleted
        let empty_buyer = create_buyer(
            &mut conn,
            uid,
            BuyerInput {
                name: "Temporary Buyer".to_string(),
                phone: None,
                address: None,
            },
        )
        .unwrap();
        delete_buyer(&mut conn, uid, &empty_buyer.id).unwrap();
        assert_eq!(list_buyers(&conn, uid, None).unwrap().len(), 1);
    }

    #[test]
    fn customer_and_buyer_ledgers_remain_strictly_isolated() {
        let mut conn = open_in_memory().unwrap();
        let uid = "user-a";

        let cust = create_customer(
            &mut conn,
            uid,
            CustomerInput {
                name: "Retail Customer".to_string(),
                phone: None,
                address: None,
            },
        )
        .unwrap();
        let buyer = create_buyer(
            &mut conn,
            uid,
            BuyerInput {
                name: "Wholesale Buyer".to_string(),
                phone: None,
                address: None,
            },
        )
        .unwrap();

        create_invoice(
            &mut conn,
            uid,
            CreateInvoiceInput {
                id: None,
                invoice_number: "INV-0001".to_string(),
                invoice_date: "2026-12-25".to_string(),
                party_type: Some("CUSTOMER".to_string()),
                party_id: Some(cust.id.clone()),
                customer_id: None,
                walk_in_customer_name: None,
                walk_in_customer_phone: None,
                items: vec![InvoiceItemInput {
                    item_name: "Item C".to_string(),
                    quantity: 1.0,
                    rate: 30000,
                }],
                paid_amount: 10000,
                notes: None,
            },
        )
        .unwrap();

        create_invoice(
            &mut conn,
            uid,
            CreateInvoiceInput {
                id: None,
                invoice_number: "INV-0002".to_string(),
                invoice_date: "2026-12-26".to_string(),
                party_type: Some("BUYER".to_string()),
                party_id: Some(buyer.id.clone()),
                customer_id: None,
                walk_in_customer_name: None,
                walk_in_customer_phone: None,
                items: vec![InvoiceItemInput {
                    item_name: "Item B".to_string(),
                    quantity: 1.0,
                    rate: 80000,
                }],
                paid_amount: 20000,
                notes: None,
            },
        )
        .unwrap();

        let cust_detail = get_customer_detail(&conn, uid, &cust.id).unwrap();
        assert_eq!(cust_detail.customer.total_bills, 1);
        assert_eq!(cust_detail.customer.total_amount, 30000);
        assert_eq!(cust_detail.customer.total_baki, 20000);

        let buyer_detail = get_buyer_detail(&conn, uid, &buyer.id).unwrap();
        assert_eq!(buyer_detail.buyer.total_bills, 1);
        assert_eq!(buyer_detail.buyer.total_amount, 80000);
        assert_eq!(buyer_detail.buyer.total_baki, 60000);

        let baki_buyers = list_invoices(
            &conn,
            uid,
            Some(InvoiceFiltersInput {
                party_type: Some("BUYER".to_string()),
                payment_status: Some("BAKI".to_string()),
                start_date: None,
                end_date: None,
                search_query: None,
            }),
        )
        .unwrap();
        assert_eq!(baki_buyers.len(), 1);
        assert_eq!(baki_buyers[0].invoice_number, "INV-0002");

        // Customer list summary excludes buyer invoices
        let cust_list = list_customers(&conn, uid, None).unwrap();
        assert_eq!(cust_list[0].total_amount, 30000);
    }

    #[test]
    fn partial_multiple_payments_overpayment_guard_and_idempotency() {
        let mut conn = open_in_memory().unwrap();
        let uid = "user-a";

        let inv = create_invoice(
            &mut conn,
            uid,
            CreateInvoiceInput {
                id: None,
                invoice_number: "INV-0001".to_string(),
                invoice_date: "2026-12-20".to_string(),
                party_type: None,
                party_id: None,
                customer_id: None,
                walk_in_customer_name: Some("Rameshbhai".to_string()),
                walk_in_customer_phone: None,
                items: vec![InvoiceItemInput {
                    item_name: "Cutpiece Roll".to_string(),
                    quantity: 1.0,
                    rate: 50000, // ₹500.00
                }],
                paid_amount: 10000, // ₹100.00 initial Jama
                notes: None,
            },
        )
        .unwrap();

        // Record first partial payment ₹150.00 with stable UUID
        let pay_id_1 = Uuid::new_v4().to_string();
        let after_p1 = record_payment(
            &mut conn,
            uid,
            RecordPaymentInput {
                id: Some(pay_id_1.clone()),
                invoice_id: inv.id.clone(),
                amount: 15000,
                payment_date: "2026-12-22".to_string(),
                notes: Some("Cash instalment".to_string()),
            },
        )
        .unwrap();
        assert_eq!(after_p1.paid_amount, 25000);
        assert_eq!(after_p1.remaining_amount, 25000);
        assert_eq!(after_p1.payments.len(), 2);

        // Retry with same UUID is idempotent (no duplicate payment row, no double increment)
        let replay = record_payment(
            &mut conn,
            uid,
            RecordPaymentInput {
                id: Some(pay_id_1),
                invoice_id: inv.id.clone(),
                amount: 15000,
                payment_date: "2026-12-22".to_string(),
                notes: Some("Cash instalment".to_string()),
            },
        )
        .unwrap();
        assert_eq!(replay.paid_amount, 25000);
        assert_eq!(replay.payments.len(), 2);

        // Overpayment (> ₹250.00 remaining) must be rejected and leave state unchanged
        let overpay = record_payment(
            &mut conn,
            uid,
            RecordPaymentInput {
                id: None,
                invoice_id: inv.id.clone(),
                amount: 25001,
                payment_date: "2026-12-23".to_string(),
                notes: None,
            },
        );
        assert!(overpay.is_err());

        // Settle final ₹250.00
        let settled = record_payment(
            &mut conn,
            uid,
            RecordPaymentInput {
                id: None,
                invoice_id: inv.id.clone(),
                amount: 25000,
                payment_date: "2026-12-24".to_string(),
                notes: Some("Final settlement".to_string()),
            },
        )
        .unwrap();
        assert_eq!(settled.paid_amount, 50000);
        assert_eq!(settled.remaining_amount, 0);
        assert_eq!(settled.payments.len(), 3);

        // Any further payment on settled invoice fails
        assert!(record_payment(
            &mut conn,
            uid,
            RecordPaymentInput {
                id: None,
                invoice_id: inv.id,
                amount: 100,
                payment_date: "2026-12-25".to_string(),
                notes: None,
            }
        )
        .is_err());
    }

    #[test]
    fn expense_crud_and_dashboard_aggregation() {
        let mut conn = open_in_memory().unwrap();
        let uid = "user-a";

        create_invoice(
            &mut conn,
            uid,
            CreateInvoiceInput {
                id: None,
                invoice_number: "INV-0001".to_string(),
                invoice_date: "2026-12-29".to_string(),
                party_type: None,
                party_id: None,
                customer_id: None,
                walk_in_customer_name: Some("Cash Customer".to_string()),
                walk_in_customer_phone: None,
                items: vec![InvoiceItemInput {
                    item_name: "Fabric".to_string(),
                    quantity: 2.0,
                    rate: 25000,
                }],
                paid_amount: 30000,
                notes: None,
            },
        )
        .unwrap();

        let exp1 = create_expense(
            &mut conn,
            uid,
            ExpenseInput {
                expense_date: "2026-12-29".to_string(),
                amount: 5500,
            },
        )
        .unwrap();
        let exp2 = create_expense(
            &mut conn,
            uid,
            ExpenseInput {
                expense_date: "2026-11-15".to_string(),
                amount: 10000,
            },
        )
        .unwrap();

        let updated = update_expense(
            &mut conn,
            uid,
            &exp1.id,
            ExpenseInput {
                expense_date: "2026-12-29".to_string(),
                amount: 6500,
            },
        )
        .unwrap();
        assert_eq!(updated.amount, 6500);

        let dec_summary = get_dashboard_summary(
            &conn,
            uid,
            Some("2026-12-01".to_string()),
            Some("2026-12-31".to_string()),
        )
        .unwrap();
        assert_eq!(dec_summary.total_billed_paise, 50000);
        assert_eq!(dec_summary.total_jama_paise, 30000);
        assert_eq!(dec_summary.total_baki_paise, 20000);
        assert_eq!(dec_summary.total_expenses_paise, 6500);
        assert_eq!(dec_summary.total_invoices_count, 1);
        assert_eq!(dec_summary.pending_invoices_count, 1);
        assert_eq!(dec_summary.recent_payments.len(), 1);

        delete_expense(&mut conn, uid, &exp2.id).unwrap();
        let all_expenses = list_expenses(&conn, uid, None, None).unwrap();
        assert_eq!(all_expenses.len(), 1);
    }
}
