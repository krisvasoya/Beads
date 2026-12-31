use chrono::Utc;
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use tauri::State;
use uuid::Uuid;

use super::DbState;

// ==============================================================================
// DTOs
// ==============================================================================

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ShopProfile {
    pub id: String,
    pub name: Option<String>,
    pub email: Option<String>,
    pub phone: Option<String>,
    pub shop_name: String,
    pub address: Option<String>,
    pub language: String,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateShopProfileInput {
    pub shop_name: String,
    pub phone: Option<String>,
    pub address: Option<String>,
    pub language: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CustomerSummary {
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
pub struct CustomerInvoiceRow {
    pub id: String,
    pub invoice_number: String,
    pub invoice_date: String,
    pub total_amount: i64,
    pub paid_amount: i64,
    pub remaining_amount: i64,
    pub notes: Option<String>,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PaymentRecord {
    pub id: String,
    pub user_id: String,
    pub invoice_id: String,
    pub invoice_number: String,
    pub amount: i64,
    pub payment_date: String,
    pub notes: Option<String>,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CustomerDetail {
    pub customer: CustomerSummary,
    pub invoices: Vec<CustomerInvoiceRow>,
    pub payments: Vec<PaymentRecord>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CustomerInput {
    pub name: String,
    pub phone: Option<String>,
    pub address: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProductRecord {
    pub id: String,
    pub user_id: String,
    pub name: String,
    pub unit: String,
    pub selling_rate: i64,
    pub description: Option<String>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProductInput {
    pub name: String,
    pub unit: String,
    pub selling_rate: i64,
    pub description: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InvoiceItemInput {
    pub item_name: String,
    pub quantity: f64,
    pub rate: i64,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateInvoiceInput {
    pub id: Option<String>,
    pub invoice_number: String,
    pub invoice_date: String,
    #[serde(default)]
    pub party_type: Option<String>,
    #[serde(default)]
    pub party_id: Option<String>,
    pub customer_id: Option<String>,
    pub walk_in_customer_name: Option<String>,
    pub walk_in_customer_phone: Option<String>,
    pub items: Vec<InvoiceItemInput>,
    pub paid_amount: i64,
    pub notes: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InvoiceItemRecord {
    pub id: String,
    pub invoice_id: String,
    pub item_name: String,
    pub quantity: f64,
    pub rate: i64,
    pub amount: i64,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InvoiceDetailRecord {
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
    pub items: Vec<InvoiceItemRecord>,
    pub payments: Vec<PaymentRecord>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DbStatusInfo {
    pub db_path: String,
    pub applied_migrations: Vec<i64>,
    pub foreign_keys_enabled: bool,
}

// ==============================================================================
// Pure Financial Helpers (Integer Paise)
// ==============================================================================

pub fn compute_line_amount_paise(quantity: f64, rate_paise: i64) -> Result<i64, String> {
    if !quantity.is_finite() || quantity <= 0.0 {
        return Err("Item quantity must be greater than zero.".to_string());
    }
    if rate_paise < 0 {
        return Err("Item rate cannot be negative.".to_string());
    }
    // Scale quantity to 3 decimal places (milli-units) using integer arithmetic
    let qty_milli = (quantity * 1000.0).round() as i128;
    if qty_milli <= 0 {
        return Err("Item quantity is too small.".to_string());
    }
    let numerator = qty_milli
        .checked_mul(rate_paise as i128)
        .ok_or_else(|| "Line item amount overflow.".to_string())?;
    let rounded = (numerator + 500) / 1000;
    i64::try_from(rounded).map_err(|_| "Line item amount exceeds 64-bit range.".to_string())
}

pub(crate) fn clean_optional(val: Option<String>) -> Option<String> {
    val.and_then(|s| {
        let trimmed = s.trim().to_string();
        if trimmed.is_empty() {
            None
        } else {
            Some(trimmed)
        }
    })
}

pub(crate) fn validate_user_id(user_id: &str) -> Result<String, String> {
    let trimmed = user_id.trim();
    if trimmed.is_empty() {
        return Err("Active user ID is required.".to_string());
    }
    Ok(trimmed.to_string())
}

// ==============================================================================
// Core Database Operations (Testable without Tauri State)
// ==============================================================================

pub fn get_or_create_profile(conn: &Connection, user_id: &str) -> Result<ShopProfile, String> {
    let uid = validate_user_id(user_id)?;
    let existing = conn
        .query_row(
            "SELECT id, name, email, phone, shop_name, address, language, created_at, updated_at
             FROM profiles WHERE id = ?1",
            [&uid],
            |row| {
                Ok(ShopProfile {
                    id: row.get(0)?,
                    name: row.get(1)?,
                    email: row.get(2)?,
                    phone: row.get(3)?,
                    shop_name: row.get(4)?,
                    address: row.get(5)?,
                    language: row.get(6)?,
                    created_at: row.get(7)?,
                    updated_at: row.get(8)?,
                })
            },
        )
        .optional()
        .map_err(|e| format!("Failed to read profile: {e}"))?;

    if let Some(profile) = existing {
        return Ok(profile);
    }

    let now = Utc::now().to_rfc3339();
    conn.execute(
        "INSERT INTO profiles (id, shop_name, language, created_at, updated_at)
         VALUES (?1, 'Shayona Enterprise', 'en', ?2, ?3)",
        params![uid, now, now],
    )
    .map_err(|e| format!("Failed to initialize default profile: {e}"))?;

    Ok(ShopProfile {
        id: uid,
        name: None,
        email: None,
        phone: None,
        shop_name: "Shayona Enterprise".to_string(),
        address: None,
        language: "en".to_string(),
        created_at: now.clone(),
        updated_at: now,
    })
}

pub fn update_profile(
    conn: &Connection,
    user_id: &str,
    input: UpdateShopProfileInput,
) -> Result<ShopProfile, String> {
    let uid = validate_user_id(user_id)?;
    let _ = get_or_create_profile(conn, &uid)?;
    let shop_name = input.shop_name.trim().to_string();
    if shop_name.len() < 2 {
        return Err("Shop name must be at least 2 characters.".to_string());
    }
    let phone = clean_optional(input.phone);
    let address = clean_optional(input.address);
    let lang = match input.language.as_deref() {
        Some("gu") => "gu".to_string(),
        _ => "en".to_string(),
    };
    let now = Utc::now().to_rfc3339();

    conn.execute(
        "UPDATE profiles SET shop_name = ?1, phone = ?2, address = ?3, language = ?4, updated_at = ?5
         WHERE id = ?6",
        params![shop_name, phone, address, lang, now, uid],
    )
    .map_err(|e| format!("Failed to update profile: {e}"))?;

    get_or_create_profile(conn, &uid)
}

pub fn list_customers(
    conn: &Connection,
    user_id: &str,
    search_query: Option<String>,
) -> Result<Vec<CustomerSummary>, String> {
    let uid = validate_user_id(user_id)?;
    let q = search_query
        .map(|s| s.trim().to_lowercase())
        .filter(|s| !s.is_empty());

    let mut stmt = conn
        .prepare(
            "SELECT
               c.id, c.user_id, c.name, c.phone, c.address, c.created_at, c.updated_at,
               COALESCE(COUNT(i.id), 0) AS total_bills,
               COALESCE(SUM(i.total_amount), 0) AS total_amount,
               COALESCE(SUM(i.paid_amount), 0) AS total_jama,
               COALESCE(SUM(i.remaining_amount), 0) AS total_baki
             FROM customers c
             LEFT JOIN invoices i
               ON i.party_id = c.id
              AND i.party_type = 'CUSTOMER'
              AND i.user_id = c.user_id
              AND i.deleted_locally = 0
             WHERE c.user_id = ?1
               AND c.deleted_locally = 0
             GROUP BY c.id
             ORDER BY lower(c.name) ASC",
        )
        .map_err(|e| format!("Failed to prepare customer query: {e}"))?;

    let rows = stmt
        .query_map([&uid], |row| {
            Ok(CustomerSummary {
                id: row.get(0)?,
                user_id: row.get(1)?,
                name: row.get(2)?,
                phone: row.get(3)?,
                address: row.get(4)?,
                created_at: row.get(5)?,
                updated_at: row.get(6)?,
                total_bills: row.get(7)?,
                total_amount: row.get(8)?,
                total_jama: row.get(9)?,
                total_baki: row.get(10)?,
            })
        })
        .map_err(|e| format!("Failed to query customers: {e}"))?;

    let mut result = Vec::new();
    for item in rows {
        let c = item.map_err(|e| format!("Failed to map customer row: {e}"))?;
        if let Some(ref query) = q {
            let name_match = c.name.to_lowercase().contains(query);
            let phone_match = c
                .phone
                .as_deref()
                .map(|p| p.to_lowercase().contains(query))
                .unwrap_or(false);
            if !name_match && !phone_match {
                continue;
            }
        }
        result.push(c);
    }

    Ok(result)
}

pub fn get_customer_detail(
    conn: &Connection,
    user_id: &str,
    customer_id: &str,
) -> Result<CustomerDetail, String> {
    let uid = validate_user_id(user_id)?;
    let customers = list_customers(conn, &uid, None)?;
    let customer = customers
        .into_iter()
        .find(|c| c.id == customer_id)
        .ok_or_else(|| "Customer not found.".to_string())?;

    let mut inv_stmt = conn
        .prepare(
            "SELECT id, invoice_number, invoice_date, total_amount, paid_amount, remaining_amount, notes, created_at
             FROM invoices
             WHERE user_id = ?1 AND party_type = 'CUSTOMER' AND party_id = ?2 AND deleted_locally = 0
             ORDER BY invoice_date DESC, created_at DESC",
        )
        .map_err(|e| format!("Failed to prepare customer invoices: {e}"))?;

    let invoices: Vec<CustomerInvoiceRow> = inv_stmt
        .query_map(params![uid, customer_id], |row| {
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
        .map_err(|e| format!("Failed to query customer invoices: {e}"))?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| format!("Failed to map customer invoice: {e}"))?;

    let mut pay_stmt = conn
        .prepare(
            "SELECT p.id, p.user_id, p.invoice_id, i.invoice_number, p.amount, p.payment_date, p.notes, p.created_at
             FROM payments p
             INNER JOIN invoices i ON i.id = p.invoice_id
             WHERE p.user_id = ?1
               AND p.deleted_locally = 0
               AND i.user_id = ?1
               AND i.party_type = 'CUSTOMER'
               AND i.party_id = ?2
               AND i.deleted_locally = 0
             ORDER BY p.payment_date DESC, p.created_at DESC",
        )
        .map_err(|e| format!("Failed to prepare customer payments: {e}"))?;

    let payments: Vec<PaymentRecord> = pay_stmt
        .query_map(params![uid, customer_id], |row| {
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
        .map_err(|e| format!("Failed to query customer payments: {e}"))?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| format!("Failed to map customer payment: {e}"))?;

    Ok(CustomerDetail {
        customer,
        invoices,
        payments,
    })
}

pub fn create_customer(
    conn: &mut Connection,
    user_id: &str,
    input: CustomerInput,
) -> Result<CustomerSummary, String> {
    let uid = validate_user_id(user_id)?;
    let name = input.name.trim().to_string();
    if name.len() < 2 {
        return Err("Customer name must be at least 2 characters.".to_string());
    }
    let phone = clean_optional(input.phone);
    let address = clean_optional(input.address);
    let id = Uuid::new_v4().to_string();
    let now = Utc::now().to_rfc3339();

    let tx = conn
        .transaction()
        .map_err(|e| format!("Failed to start customer transaction: {e}"))?;

    tx.execute(
        "INSERT INTO customers (id, user_id, name, phone, address, created_at, updated_at, sync_status, deleted_locally)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 'PENDING_CREATE', 0)",
        params![id, uid, name, phone, address, now, now],
    )
    .map_err(|e| format!("Failed to insert customer: {e}"))?;

    let payload = serde_json::json!({
        "name": name,
        "phone": phone,
        "address": address,
    })
    .to_string();

    tx.execute(
        "INSERT INTO sync_outbox (operation_id, user_id, entity, entity_id, operation, payload_json, status, retry_count, created_at)
         VALUES (?1, ?2, 'CUSTOMER', ?3, 'CREATE', ?4, 'PENDING', 0, ?5)",
        params![Uuid::new_v4().to_string(), uid, id, payload, now],
    )
    .map_err(|e| format!("Failed to enqueue customer outbox: {e}"))?;

    tx.commit()
        .map_err(|e| format!("Failed to commit customer transaction: {e}"))?;

    Ok(CustomerSummary {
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

pub fn update_customer(
    conn: &mut Connection,
    user_id: &str,
    customer_id: &str,
    input: CustomerInput,
) -> Result<CustomerSummary, String> {
    let uid = validate_user_id(user_id)?;
    let name = input.name.trim().to_string();
    if name.len() < 2 {
        return Err("Customer name must be at least 2 characters.".to_string());
    }
    let phone = clean_optional(input.phone);
    let address = clean_optional(input.address);
    let now = Utc::now().to_rfc3339();

    let tx = conn
        .transaction()
        .map_err(|e| format!("Failed to start customer update tx: {e}"))?;

    let rows_affected = tx
        .execute(
            "UPDATE customers
             SET name = ?1, phone = ?2, address = ?3, updated_at = ?4,
                 sync_status = CASE WHEN sync_status = 'PENDING_CREATE' THEN 'PENDING_CREATE' ELSE 'PENDING_UPDATE' END
             WHERE id = ?5 AND user_id = ?6 AND deleted_locally = 0",
            params![name, phone, address, now, customer_id, uid],
        )
        .map_err(|e| format!("Failed to update customer: {e}"))?;

    if rows_affected == 0 {
        return Err("Customer not found.".to_string());
    }

    let payload = serde_json::json!({
        "name": name,
        "phone": phone,
        "address": address,
    })
    .to_string();

    tx.execute(
        "INSERT INTO sync_outbox (operation_id, user_id, entity, entity_id, operation, payload_json, status, retry_count, created_at)
         VALUES (?1, ?2, 'CUSTOMER', ?3, 'UPDATE', ?4, 'PENDING', 0, ?5)",
        params![Uuid::new_v4().to_string(), uid, customer_id, payload, now],
    )
    .map_err(|e| format!("Failed to enqueue customer update: {e}"))?;

    tx.commit()
        .map_err(|e| format!("Failed to commit customer update: {e}"))?;

    let detail = get_customer_detail(conn, &uid, customer_id)?;
    Ok(detail.customer)
}

pub fn delete_customer(conn: &mut Connection, user_id: &str, customer_id: &str) -> Result<(), String> {
    let uid = validate_user_id(user_id)?;

    let tx = conn
        .transaction()
        .map_err(|e| format!("Failed to start delete customer tx: {e}"))?;

    let exists: i64 = tx
        .query_row(
            "SELECT COUNT(*) FROM customers WHERE id = ?1 AND user_id = ?2 AND deleted_locally = 0",
            params![customer_id, uid],
            |row| row.get(0),
        )
        .map_err(|e| format!("Failed to verify customer existence: {e}"))?;

    if exists == 0 {
        return Err("Customer not found.".to_string());
    }

    let invoice_count: i64 = tx
        .query_row(
            "SELECT COUNT(*) FROM invoices WHERE user_id = ?1 AND party_type = 'CUSTOMER' AND party_id = ?2 AND deleted_locally = 0",
            params![uid, customer_id],
            |row| row.get(0),
        )
        .map_err(|e| format!("Failed to check customer invoices: {e}"))?;

    if invoice_count > 0 {
        return Err(format!(
            "Cannot delete customer because they have {invoice_count} existing invoice(s). Customer records must be preserved for invoice history."
        ));
    }

    let payment_count: i64 = tx
        .query_row(
            "SELECT COUNT(*) FROM payments p
             INNER JOIN invoices i ON i.id = p.invoice_id
             WHERE p.user_id = ?1 AND i.party_type = 'CUSTOMER' AND i.party_id = ?2 AND p.deleted_locally = 0",
            params![uid, customer_id],
            |row| row.get(0),
        )
        .map_err(|e| format!("Failed to check customer payments: {e}"))?;

    if payment_count > 0 {
        return Err("Cannot delete customer because they have payment history.".to_string());
    }

    let now = Utc::now().to_rfc3339();
    tx.execute(
        "UPDATE customers SET deleted_locally = 1, sync_status = 'PENDING_DELETE', updated_at = ?1
         WHERE id = ?2 AND user_id = ?3",
        params![now, customer_id, uid],
    )
    .map_err(|e| format!("Failed to delete customer: {e}"))?;

    tx.execute(
        "INSERT INTO sync_outbox (operation_id, user_id, entity, entity_id, operation, payload_json, status, retry_count, created_at)
         VALUES (?1, ?2, 'CUSTOMER', ?3, 'DELETE', NULL, 'PENDING', 0, ?4)",
        params![Uuid::new_v4().to_string(), uid, customer_id, now],
    )
    .map_err(|e| format!("Failed to enqueue customer delete: {e}"))?;

    tx.commit()
        .map_err(|e| format!("Failed to commit customer deletion: {e}"))?;

    Ok(())
}

// ==============================================================================
// Products Catalog (Local SQLite Only)
// ==============================================================================

pub fn list_products(
    conn: &Connection,
    user_id: &str,
    search_query: Option<String>,
) -> Result<Vec<ProductRecord>, String> {
    let uid = validate_user_id(user_id)?;
    let q = search_query
        .map(|s| s.trim().to_lowercase())
        .filter(|s| !s.is_empty());

    let mut stmt = conn
        .prepare(
            "SELECT id, user_id, name, unit, selling_rate, description, created_at, updated_at
             FROM products
             WHERE user_id = ?1 AND deleted_locally = 0
             ORDER BY lower(name) ASC",
        )
        .map_err(|e| format!("Failed to prepare products query: {e}"))?;

    let rows = stmt
        .query_map([&uid], |row| {
            Ok(ProductRecord {
                id: row.get(0)?,
                user_id: row.get(1)?,
                name: row.get(2)?,
                unit: row.get(3)?,
                selling_rate: row.get(4)?,
                description: row.get(5)?,
                created_at: row.get(6)?,
                updated_at: row.get(7)?,
            })
        })
        .map_err(|e| format!("Failed to query products: {e}"))?;

    let mut result = Vec::new();
    for item in rows {
        let p = item.map_err(|e| format!("Failed to map product row: {e}"))?;
        if let Some(ref query) = q {
            let name_match = p.name.to_lowercase().contains(query);
            let unit_match = p.unit.to_lowercase().contains(query);
            let desc_match = p
                .description
                .as_deref()
                .map(|d| d.to_lowercase().contains(query))
                .unwrap_or(false);
            if !name_match && !unit_match && !desc_match {
                continue;
            }
        }
        result.push(p);
    }

    Ok(result)
}

pub fn create_product(
    conn: &Connection,
    user_id: &str,
    input: ProductInput,
) -> Result<ProductRecord, String> {
    let uid = validate_user_id(user_id)?;
    let name = input.name.trim().to_string();
    if name.is_empty() {
        return Err("Product name is required.".to_string());
    }
    let unit = input.unit.trim().to_string();
    if unit.is_empty() {
        return Err("Unit of measurement is required.".to_string());
    }
    if input.selling_rate < 0 {
        return Err("Selling rate cannot be negative.".to_string());
    }
    let description = clean_optional(input.description);
    let id = Uuid::new_v4().to_string();
    let now = Utc::now().to_rfc3339();

    conn.execute(
        "INSERT INTO products (id, user_id, name, unit, selling_rate, description, created_at, updated_at, deleted_locally)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 0)",
        params![id, uid, name, unit, input.selling_rate, description, now, now],
    )
    .map_err(|e| {
        if e.to_string().contains("UNIQUE constraint failed") {
            format!("Product \"{name}\" already exists.")
        } else {
            format!("Failed to create product: {e}")
        }
    })?;

    Ok(ProductRecord {
        id,
        user_id: uid,
        name,
        unit,
        selling_rate: input.selling_rate,
        description,
        created_at: now.clone(),
        updated_at: now,
    })
}

pub fn update_product(
    conn: &Connection,
    user_id: &str,
    product_id: &str,
    input: ProductInput,
) -> Result<ProductRecord, String> {
    let uid = validate_user_id(user_id)?;
    let name = input.name.trim().to_string();
    if name.is_empty() {
        return Err("Product name is required.".to_string());
    }
    let unit = input.unit.trim().to_string();
    if unit.is_empty() {
        return Err("Unit of measurement is required.".to_string());
    }
    if input.selling_rate < 0 {
        return Err("Selling rate cannot be negative.".to_string());
    }
    let description = clean_optional(input.description);
    let now = Utc::now().to_rfc3339();

    let updated = conn
        .execute(
            "UPDATE products
             SET name = ?1, unit = ?2, selling_rate = ?3, description = ?4, updated_at = ?5
             WHERE id = ?6 AND user_id = ?7 AND deleted_locally = 0",
            params![name, unit, input.selling_rate, description, now, product_id, uid],
        )
        .map_err(|e| {
            if e.to_string().contains("UNIQUE constraint failed") {
                format!("Product \"{name}\" already exists.")
            } else {
                format!("Failed to update product: {e}")
            }
        })?;

    if updated == 0 {
        return Err("Product not found.".to_string());
    }

    conn.query_row(
        "SELECT id, user_id, name, unit, selling_rate, description, created_at, updated_at
         FROM products WHERE id = ?1 AND user_id = ?2 AND deleted_locally = 0",
        params![product_id, uid],
        |row| {
            Ok(ProductRecord {
                id: row.get(0)?,
                user_id: row.get(1)?,
                name: row.get(2)?,
                unit: row.get(3)?,
                selling_rate: row.get(4)?,
                description: row.get(5)?,
                created_at: row.get(6)?,
                updated_at: row.get(7)?,
            })
        },
    )
    .map_err(|e| format!("Failed to fetch updated product: {e}"))
}

pub fn delete_product(conn: &Connection, user_id: &str, product_id: &str) -> Result<(), String> {
    let uid = validate_user_id(user_id)?;
    let now = Utc::now().to_rfc3339();
    let updated = conn
        .execute(
            "UPDATE products SET deleted_locally = 1, updated_at = ?1
             WHERE id = ?2 AND user_id = ?3 AND deleted_locally = 0",
            params![now, product_id, uid],
        )
        .map_err(|e| format!("Failed to delete product: {e}"))?;

    if updated == 0 {
        return Err("Product not found.".to_string());
    }
    Ok(())
}

// ==============================================================================
// Counter Billing & Invoices (Atomic SQLite Transaction)
// ==============================================================================

pub fn get_next_invoice_number(conn: &Connection, user_id: &str) -> Result<String, String> {
    let uid = validate_user_id(user_id)?;
    let mut stmt = conn
        .prepare("SELECT invoice_number FROM invoices WHERE user_id = ?1 AND deleted_locally = 0")
        .map_err(|e| format!("Failed to query invoice numbers: {e}"))?;

    let numbers = stmt
        .query_map([&uid], |row| row.get::<_, String>(0))
        .map_err(|e| format!("Failed to iterate invoice numbers: {e}"))?;

    let mut max_num: u64 = 0;
    for res in numbers {
        let num_str = res.map_err(|e| format!("Failed to read invoice number: {e}"))?;
        let upper = num_str.trim().to_uppercase();
        if let Some(idx) = upper.find("INV-") {
            let tail = &upper[idx + 4..];
            let digits: String = tail.chars().take_while(|c| c.is_ascii_digit()).collect();
            if let Ok(parsed) = digits.parse::<u64>() {
                if parsed > max_num {
                    max_num = parsed;
                }
            }
        }
    }

    Ok(format!("INV-{:04}", max_num + 1))
}

pub fn get_invoice_detail(
    conn: &Connection,
    user_id: &str,
    invoice_id: &str,
) -> Result<InvoiceDetailRecord, String> {
    let uid = validate_user_id(user_id)?;

    let row = conn
        .query_row(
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
             WHERE i.id = ?1 AND i.user_id = ?2 AND i.deleted_locally = 0",
            params![invoice_id, uid],
            |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, String>(1)?,
                    r.get::<_, String>(2)?,
                    r.get::<_, String>(3)?,
                    r.get::<_, String>(4)?,
                    r.get::<_, String>(5)?,
                    r.get::<_, Option<String>>(6)?,
                    r.get::<_, String>(7)?,
                    r.get::<_, i64>(8)?,
                    r.get::<_, i64>(9)?,
                    r.get::<_, i64>(10)?,
                    r.get::<_, Option<String>>(11)?,
                    r.get::<_, String>(12)?,
                    r.get::<_, String>(13)?,
                ))
            },
        )
        .optional()
        .map_err(|e| format!("Failed to fetch invoice: {e}"))?
        .ok_or_else(|| "Invoice not found.".to_string())?;

    let mut items_stmt = conn
        .prepare(
            "SELECT id, invoice_id, item_name, quantity, rate, amount, created_at
             FROM invoice_items
             WHERE invoice_id = ?1 AND user_id = ?2
             ORDER BY rowid ASC",
        )
        .map_err(|e| format!("Failed to prepare invoice items query: {e}"))?;

    let items: Vec<InvoiceItemRecord> = items_stmt
        .query_map(params![invoice_id, uid], |r| {
            Ok(InvoiceItemRecord {
                id: r.get(0)?,
                invoice_id: r.get(1)?,
                item_name: r.get(2)?,
                quantity: r.get(3)?,
                rate: r.get(4)?,
                amount: r.get(5)?,
                created_at: r.get(6)?,
            })
        })
        .map_err(|e| format!("Failed to query invoice items: {e}"))?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| format!("Failed to map invoice item: {e}"))?;

    let mut pay_stmt = conn
        .prepare(
            "SELECT id, user_id, invoice_id, amount, payment_date, notes, created_at
             FROM payments
             WHERE invoice_id = ?1 AND user_id = ?2 AND deleted_locally = 0
             ORDER BY payment_date DESC, created_at DESC",
        )
        .map_err(|e| format!("Failed to prepare invoice payments query: {e}"))?;

    let inv_num = row.2.clone();
    let payments: Vec<PaymentRecord> = pay_stmt
        .query_map(params![invoice_id, uid], |r| {
            Ok(PaymentRecord {
                id: r.get(0)?,
                user_id: r.get(1)?,
                invoice_id: r.get(2)?,
                invoice_number: inv_num.clone(),
                amount: r.get(3)?,
                payment_date: r.get(4)?,
                notes: r.get(5)?,
                created_at: r.get(6)?,
            })
        })
        .map_err(|e| format!("Failed to query invoice payments: {e}"))?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| format!("Failed to map invoice payment: {e}"))?;

    Ok(InvoiceDetailRecord {
        id: row.0,
        user_id: row.1,
        invoice_number: row.2,
        party_type: row.3,
        party_id: row.4,
        party_name: row.5,
        party_phone: row.6,
        invoice_date: row.7,
        total_amount: row.8,
        paid_amount: row.9,
        remaining_amount: row.10,
        notes: row.11,
        items,
        payments,
        created_at: row.12,
        updated_at: row.13,
    })
}

pub fn create_invoice(
    conn: &mut Connection,
    user_id: &str,
    input: CreateInvoiceInput,
) -> Result<InvoiceDetailRecord, String> {
    let uid = validate_user_id(user_id)?;
    let invoice_number = input.invoice_number.trim().to_string();
    if invoice_number.is_empty() {
        return Err("Invoice number is required.".to_string());
    }
    let invoice_date = input.invoice_date.trim().to_string();
    if invoice_date.is_empty() {
        return Err("Invoice date is required.".to_string());
    }
    if input.items.is_empty() {
        return Err("At least one line item is required.".to_string());
    }
    if input.paid_amount < 0 {
        return Err("Initial payment cannot be negative.".to_string());
    }

    // Idempotency check if caller supplied a stable invoice UUID
    if let Some(ref supplied_id) = input.id {
        let already_exists: Option<String> = conn
            .query_row(
                "SELECT id FROM invoices WHERE id = ?1 AND user_id = ?2 AND deleted_locally = 0",
                params![supplied_id, uid],
                |r| r.get(0),
            )
            .optional()
            .map_err(|e| format!("Failed to check duplicate invoice id: {e}"))?;
        if let Some(existing_id) = already_exists {
            return get_invoice_detail(conn, &uid, &existing_id);
        }
    }

    let invoice_id = input
        .id
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| Uuid::new_v4().to_string());
    let now = Utc::now().to_rfc3339();
    let notes = clean_optional(input.notes);

    // Pre-compute and validate all line items using integer-paise arithmetic
    let mut computed_items: Vec<(String, String, f64, i64, i64)> =
        Vec::with_capacity(input.items.len());
    let mut total_amount: i64 = 0;

    for item in &input.items {
        let item_name = item.item_name.trim().to_string();
        if item_name.is_empty() {
            return Err("Item name cannot be empty.".to_string());
        }
        let line_amount = compute_line_amount_paise(item.quantity, item.rate)?;
        total_amount = total_amount
            .checked_add(line_amount)
            .ok_or_else(|| "Invoice total amount overflow.".to_string())?;
        computed_items.push((
            Uuid::new_v4().to_string(),
            item_name,
            item.quantity,
            item.rate,
            line_amount,
        ));
    }

    if input.paid_amount > total_amount {
        return Err("Paid amount (Jama) cannot exceed Grand Total.".to_string());
    }

    let remaining_amount = total_amount - input.paid_amount;

    // Begin atomic transaction
    let tx = conn
        .transaction()
        .map_err(|e| format!("Failed to begin invoice transaction: {e}"))?;

    // Resolve party (CUSTOMER or BUYER) inside the same transaction
    let requested_party_type = clean_optional(input.party_type)
        .unwrap_or_else(|| "CUSTOMER".to_string())
        .to_uppercase();
    if requested_party_type != "CUSTOMER" && requested_party_type != "BUYER" {
        return Err("Invalid party type. Expected CUSTOMER or BUYER.".to_string());
    }

    let mut created_walk_in: Option<(String, String, Option<String>)> = None;
    let resolved_party_id = if requested_party_type == "BUYER" {
        let bid = clean_optional(input.party_id)
            .ok_or_else(|| "Please select a buyer for a buyer invoice.".to_string())?;
        let found: i64 = tx
            .query_row(
                "SELECT COUNT(*) FROM buyers WHERE id = ?1 AND user_id = ?2 AND deleted_locally = 0",
                params![bid, uid],
                |r| r.get(0),
            )
            .map_err(|e| format!("Failed to validate buyer: {e}"))?;
        if found == 0 {
            return Err("Selected buyer does not belong to the active account.".to_string());
        }
        bid
    } else if let Some(cid) = clean_optional(input.party_id).or_else(|| clean_optional(input.customer_id)) {
        let found: i64 = tx
            .query_row(
                "SELECT COUNT(*) FROM customers WHERE id = ?1 AND user_id = ?2 AND deleted_locally = 0",
                params![cid, uid],
                |r| r.get(0),
            )
            .map_err(|e| format!("Failed to validate customer: {e}"))?;
        if found == 0 {
            return Err("Selected customer does not belong to the active account.".to_string());
        }
        cid
    } else {
        let walk_in_name = clean_optional(input.walk_in_customer_name)
            .ok_or_else(|| "Please select a customer or enter a walk-in customer name.".to_string())?;
        let walk_in_phone = clean_optional(input.walk_in_customer_phone);

        // Reuse existing walk-in customer if exact case-insensitive name matches without phone mismatch
        let existing_walk_in: Option<String> = tx
            .query_row(
                "SELECT id FROM customers
                 WHERE user_id = ?1 AND deleted_locally = 0 AND lower(trim(name)) = lower(trim(?2))
                   AND (phone IS ?3 OR (?3 IS NULL AND phone IS NULL))
                 LIMIT 1",
                params![uid, walk_in_name, walk_in_phone],
                |r| r.get(0),
            )
            .optional()
            .map_err(|e| format!("Failed to lookup walk-in customer: {e}"))?;

        if let Some(eid) = existing_walk_in {
            eid
        } else {
            let new_cid = Uuid::new_v4().to_string();
            tx.execute(
                "INSERT INTO customers (id, user_id, name, phone, address, created_at, updated_at, sync_status, deleted_locally)
                 VALUES (?1, ?2, ?3, ?4, NULL, ?5, ?6, 'PENDING_CREATE', 0)",
                params![new_cid, uid, walk_in_name, walk_in_phone, now, now],
            )
            .map_err(|e| format!("Failed to create walk-in customer: {e}"))?;
            created_walk_in = Some((new_cid.clone(), walk_in_name, walk_in_phone));
            new_cid
        }
    };

    if let Some((ref cid, ref cname, ref cphone)) = created_walk_in {
        let cust_payload = serde_json::json!({
            "name": cname,
            "phone": cphone,
            "address": serde_json::Value::Null,
        })
        .to_string();
        tx.execute(
            "INSERT INTO sync_outbox (operation_id, user_id, entity, entity_id, operation, payload_json, status, retry_count, created_at)
             VALUES (?1, ?2, 'CUSTOMER', ?3, 'CREATE', ?4, 'PENDING', 0, ?5)",
            params![Uuid::new_v4().to_string(), uid, cid, cust_payload, now],
        )
        .map_err(|e| format!("Failed to enqueue walk-in customer: {e}"))?;
    }

    // Insert invoice header
    tx.execute(
        "INSERT INTO invoices (
           id, user_id, invoice_number, party_type, party_id, invoice_date,
           total_amount, paid_amount, remaining_amount, notes, pdf_path,
           created_at, updated_at, sync_status, deleted_locally
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, NULL, ?11, ?12, 'PENDING_CREATE', 0)",
        params![
            invoice_id,
            uid,
            invoice_number,
            requested_party_type,
            resolved_party_id,
            invoice_date,
            total_amount,
            input.paid_amount,
            remaining_amount,
            notes,
            now,
            now
        ],
    )
    .map_err(|e| {
        if e.to_string().contains("UNIQUE constraint failed") {
            format!("Invoice number \"{invoice_number}\" already exists.")
        } else {
            format!("Failed to save invoice: {e}")
        }
    })?;

    // Insert invoice line items
    let mut items_json = Vec::with_capacity(computed_items.len());
    for (item_id, item_name, qty, rate, amount) in &computed_items {
        tx.execute(
            "INSERT INTO invoice_items (id, invoice_id, user_id, item_name, quantity, rate, amount, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
            params![item_id, invoice_id, uid, item_name, qty, rate, amount, now],
        )
        .map_err(|e| format!("Failed to insert invoice item: {e}"))?;

        items_json.push(serde_json::json!({
            "id": item_id,
            "invoice_id": invoice_id,
            "item_name": item_name,
            "quantity": qty,
            "rate": rate,
            "amount": amount,
            "created_at": now,
        }));
    }

    let inv_payload = serde_json::json!({
        "invoice_number": invoice_number,
        "party_type": requested_party_type,
        "party_id": resolved_party_id,
        "invoice_date": invoice_date,
        "total_amount": total_amount,
        "paid_amount": input.paid_amount,
        "remaining_amount": remaining_amount,
        "notes": notes,
        "items": items_json,
    })
    .to_string();

    tx.execute(
        "INSERT INTO sync_outbox (operation_id, user_id, entity, entity_id, operation, payload_json, status, retry_count, created_at)
         VALUES (?1, ?2, 'INVOICE', ?3, 'CREATE', ?4, 'PENDING', 0, ?5)",
        params![Uuid::new_v4().to_string(), uid, invoice_id, inv_payload, now],
    )
    .map_err(|e| format!("Failed to enqueue invoice outbox: {e}"))?;

    // Record initial payment as an individual immutable payment event in the same transaction
    if input.paid_amount > 0 {
        let payment_id = Uuid::new_v4().to_string();
        let payment_note = "Initial payment at billing".to_string();
        tx.execute(
            "INSERT INTO payments (id, user_id, invoice_id, amount, payment_date, notes, created_at, updated_at, sync_status, deleted_locally)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 'PENDING_CREATE', 0)",
            params![
                payment_id,
                uid,
                invoice_id,
                input.paid_amount,
                invoice_date,
                payment_note,
                now,
                now
            ],
        )
        .map_err(|e| format!("Failed to record initial payment: {e}"))?;

        let pay_payload = serde_json::json!({
            "id": payment_id,
            "user_id": uid,
            "invoice_id": invoice_id,
            "amount": input.paid_amount,
            "payment_date": invoice_date,
            "notes": payment_note,
        })
        .to_string();

        tx.execute(
            "INSERT INTO sync_outbox (operation_id, user_id, entity, entity_id, operation, payload_json, status, retry_count, created_at)
             VALUES (?1, ?2, 'PAYMENT', ?3, 'CREATE', ?4, 'PENDING', 0, ?5)",
            params![Uuid::new_v4().to_string(), uid, payment_id, pay_payload, now],
        )
        .map_err(|e| format!("Failed to enqueue payment outbox: {e}"))?;
    }

    tx.commit()
        .map_err(|e| format!("Failed to commit invoice transaction: {e}"))?;

    get_invoice_detail(conn, &uid, &invoice_id)
}

pub fn get_preference(conn: &Connection, key: &str) -> Result<Option<String>, String> {
    conn.query_row(
        "SELECT value FROM app_preferences WHERE key = ?1",
        [key],
        |row| row.get(0),
    )
    .optional()
    .map_err(|e| format!("Failed to read preference {key}: {e}"))
}

pub fn set_preference(conn: &Connection, key: &str, value: &str) -> Result<(), String> {
    conn.execute(
        "INSERT INTO app_preferences (key, value) VALUES (?1, ?2)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        params![key, value],
    )
    .map_err(|e| format!("Failed to save preference {key}: {e}"))?;
    Ok(())
}

// ==============================================================================
// Tauri IPC Commands
// ==============================================================================

#[tauri::command]
pub fn db_get_status(state: State<'_, DbState>) -> Result<DbStatusInfo, String> {
    let conn = state.conn.lock().map_err(|_| "Database lock poisoned.".to_string())?;
    let fk: i64 = conn
        .query_row("PRAGMA foreign_keys", [], |r| r.get(0))
        .map_err(|e| format!("Failed to read foreign_keys pragma: {e}"))?;
    let mut stmt = conn
        .prepare("SELECT version FROM schema_migrations ORDER BY version ASC")
        .map_err(|e| format!("Failed to read schema_migrations: {e}"))?;
    let versions: Vec<i64> = stmt
        .query_map([], |r| r.get(0))
        .map_err(|e| format!("Failed to query migrations: {e}"))?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| format!("Failed to collect migrations: {e}"))?;

    Ok(DbStatusInfo {
        db_path: state.db_path.to_string_lossy().to_string(),
        applied_migrations: versions,
        foreign_keys_enabled: fk == 1,
    })
}

#[tauri::command]
pub fn db_get_profile(state: State<'_, DbState>, user_id: String) -> Result<ShopProfile, String> {
    let conn = state.conn.lock().map_err(|_| "Database lock poisoned.".to_string())?;
    get_or_create_profile(&conn, &user_id)
}

#[tauri::command]
pub fn db_update_profile(
    state: State<'_, DbState>,
    user_id: String,
    input: UpdateShopProfileInput,
) -> Result<ShopProfile, String> {
    let conn = state.conn.lock().map_err(|_| "Database lock poisoned.".to_string())?;
    update_profile(&conn, &user_id, input)
}

#[tauri::command]
pub fn db_list_customers(
    state: State<'_, DbState>,
    user_id: String,
    search_query: Option<String>,
) -> Result<Vec<CustomerSummary>, String> {
    let conn = state.conn.lock().map_err(|_| "Database lock poisoned.".to_string())?;
    list_customers(&conn, &user_id, search_query)
}

#[tauri::command]
pub fn db_get_customer_detail(
    state: State<'_, DbState>,
    user_id: String,
    customer_id: String,
) -> Result<CustomerDetail, String> {
    let conn = state.conn.lock().map_err(|_| "Database lock poisoned.".to_string())?;
    get_customer_detail(&conn, &user_id, &customer_id)
}

#[tauri::command]
pub fn db_create_customer(
    state: State<'_, DbState>,
    user_id: String,
    input: CustomerInput,
) -> Result<CustomerSummary, String> {
    let mut conn = state.conn.lock().map_err(|_| "Database lock poisoned.".to_string())?;
    create_customer(&mut conn, &user_id, input)
}

#[tauri::command]
pub fn db_update_customer(
    state: State<'_, DbState>,
    user_id: String,
    customer_id: String,
    input: CustomerInput,
) -> Result<CustomerSummary, String> {
    let mut conn = state.conn.lock().map_err(|_| "Database lock poisoned.".to_string())?;
    update_customer(&mut conn, &user_id, &customer_id, input)
}

#[tauri::command]
pub fn db_delete_customer(
    state: State<'_, DbState>,
    user_id: String,
    customer_id: String,
) -> Result<(), String> {
    let mut conn = state.conn.lock().map_err(|_| "Database lock poisoned.".to_string())?;
    delete_customer(&mut conn, &user_id, &customer_id)
}

#[tauri::command]
pub fn db_list_products(
    state: State<'_, DbState>,
    user_id: String,
    search_query: Option<String>,
) -> Result<Vec<ProductRecord>, String> {
    let conn = state.conn.lock().map_err(|_| "Database lock poisoned.".to_string())?;
    list_products(&conn, &user_id, search_query)
}

#[tauri::command]
pub fn db_create_product(
    state: State<'_, DbState>,
    user_id: String,
    input: ProductInput,
) -> Result<ProductRecord, String> {
    let conn = state.conn.lock().map_err(|_| "Database lock poisoned.".to_string())?;
    create_product(&conn, &user_id, input)
}

#[tauri::command]
pub fn db_update_product(
    state: State<'_, DbState>,
    user_id: String,
    product_id: String,
    input: ProductInput,
) -> Result<ProductRecord, String> {
    let conn = state.conn.lock().map_err(|_| "Database lock poisoned.".to_string())?;
    update_product(&conn, &user_id, &product_id, input)
}

#[tauri::command]
pub fn db_delete_product(
    state: State<'_, DbState>,
    user_id: String,
    product_id: String,
) -> Result<(), String> {
    let conn = state.conn.lock().map_err(|_| "Database lock poisoned.".to_string())?;
    delete_product(&conn, &user_id, &product_id)
}

#[tauri::command]
pub fn db_get_next_invoice_number(
    state: State<'_, DbState>,
    user_id: String,
) -> Result<String, String> {
    let conn = state.conn.lock().map_err(|_| "Database lock poisoned.".to_string())?;
    get_next_invoice_number(&conn, &user_id)
}

#[tauri::command]
pub fn db_create_invoice(
    state: State<'_, DbState>,
    user_id: String,
    input: CreateInvoiceInput,
) -> Result<InvoiceDetailRecord, String> {
    let mut conn = state.conn.lock().map_err(|_| "Database lock poisoned.".to_string())?;
    create_invoice(&mut conn, &user_id, input)
}

#[tauri::command]
pub fn db_get_invoice_detail(
    state: State<'_, DbState>,
    user_id: String,
    invoice_id: String,
) -> Result<InvoiceDetailRecord, String> {
    let conn = state.conn.lock().map_err(|_| "Database lock poisoned.".to_string())?;
    get_invoice_detail(&conn, &user_id, &invoice_id)
}

#[tauri::command]
pub fn db_get_preference(state: State<'_, DbState>, key: String) -> Result<Option<String>, String> {
    let conn = state.conn.lock().map_err(|_| "Database lock poisoned.".to_string())?;
    get_preference(&conn, &key)
}

#[tauri::command]
pub fn db_set_preference(
    state: State<'_, DbState>,
    key: String,
    value: String,
) -> Result<(), String> {
    let conn = state.conn.lock().map_err(|_| "Database lock poisoned.".to_string())?;
    set_preference(&conn, &key, &value)
}

// ==============================================================================
// Comprehensive Rust SQLite Integration Tests
// ==============================================================================

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::{migrations::apply_migrations, open_in_memory};

    #[test]
    fn sqlite_initializes_with_migrations_and_foreign_keys() {
        let mut conn = open_in_memory().expect("open_in_memory");
        // Re-running migrations must be idempotent
        apply_migrations(&mut conn).expect("idempotent migrations");

        let fk: i64 = conn
            .query_row("PRAGMA foreign_keys", [], |r| r.get(0))
            .unwrap();
        assert_eq!(fk, 1);

        let count: i64 = conn
            .query_row("SELECT COUNT(*) FROM schema_migrations", [], |r| r.get(0))
            .unwrap();
        assert_eq!(count, 2);
    }

    #[test]
    fn customer_crud_and_safe_deletion_rules() {
        let mut conn = open_in_memory().unwrap();
        let uid = "user-a";

        let created = create_customer(
            &mut conn,
            uid,
            CustomerInput {
                name: "Ramesh Patel".to_string(),
                phone: Some("+919876543210".to_string()),
                address: Some("Surat".to_string()),
            },
        )
        .unwrap();

        let list = list_customers(&conn, uid, Some("98765".to_string())).unwrap();
        assert_eq!(list.len(), 1);
        assert_eq!(list[0].name, "Ramesh Patel");

        let updated = update_customer(
            &mut conn,
            uid,
            &created.id,
            CustomerInput {
                name: "Rameshbhai Patel".to_string(),
                phone: Some("+919876543210".to_string()),
                address: Some("Ring Road, Surat".to_string()),
            },
        )
        .unwrap();
        assert_eq!(updated.name, "Rameshbhai Patel");

        // Create invoice for customer -> deletion must now be blocked
        create_invoice(
            &mut conn,
            uid,
            CreateInvoiceInput {
                id: None,
                invoice_number: "INV-0001".to_string(),
                invoice_date: "2026-12-31".to_string(),
                party_type: None,
                party_id: None,
                customer_id: Some(created.id.clone()),
                walk_in_customer_name: None,
                walk_in_customer_phone: None,
                items: vec![InvoiceItemInput {
                    item_name: "Cotton Roll".to_string(),
                    quantity: 2.0,
                    rate: 50000,
                }],
                paid_amount: 0,
                notes: None,
            },
        )
        .unwrap();

        let del_err = delete_customer(&mut conn, uid, &created.id).unwrap_err();
        assert!(del_err.contains("existing invoice"));

        // Customer with zero invoices can be deleted
        let fresh = create_customer(
            &mut conn,
            uid,
            CustomerInput {
                name: "Deletable Customer".to_string(),
                phone: None,
                address: None,
            },
        )
        .unwrap();
        delete_customer(&mut conn, uid, &fresh.id).unwrap();
        let after = list_customers(&conn, uid, Some("Deletable".to_string())).unwrap();
        assert!(after.is_empty());
    }

    #[test]
    fn product_crud_and_duplicate_name_prevention() {
        let conn = open_in_memory().unwrap();
        let uid = "user-a";

        let p = create_product(
            &conn,
            uid,
            ProductInput {
                name: "Cotton Fabric".to_string(),
                unit: "meter".to_string(),
                selling_rate: 12550,
                description: Some("Premium white".to_string()),
            },
        )
        .unwrap();
        assert_eq!(p.selling_rate, 12550);

        let dup = create_product(
            &conn,
            uid,
            ProductInput {
                name: "  cotton fabric  ".to_string(),
                unit: "meter".to_string(),
                selling_rate: 13000,
                description: None,
            },
        );
        assert!(dup.is_err());

        let updated = update_product(
            &conn,
            uid,
            &p.id,
            ProductInput {
                name: "Cotton Fabric Deluxe".to_string(),
                unit: "meter".to_string(),
                selling_rate: 15000,
                description: None,
            },
        )
        .unwrap();
        assert_eq!(updated.selling_rate, 15000);

        delete_product(&conn, uid, &p.id).unwrap();
        assert!(list_products(&conn, uid, None).unwrap().is_empty());
    }

    #[test]
    fn invoice_fractional_paise_initial_payment_and_idempotency() {
        let mut conn = open_in_memory().unwrap();
        let uid = "user-a";

        let fixed_id = Uuid::new_v4().to_string();
        let detail = create_invoice(
            &mut conn,
            uid,
            CreateInvoiceInput {
                id: Some(fixed_id.clone()),
                invoice_number: "INV-0001".to_string(),
                invoice_date: "2026-12-31".to_string(),
                party_type: None,
                party_id: None,
                customer_id: None,
                walk_in_customer_name: Some("Cash Walk-In".to_string()),
                walk_in_customer_phone: None,
                items: vec![
                    InvoiceItemInput {
                        item_name: "Rose Gold Lace".to_string(),
                        quantity: 2.5,
                        rate: 3333, // ₹33.33 -> 2.5 * 3333 = 8332.5 -> 8333 paise
                    },
                    InvoiceItemInput {
                        item_name: "Silk Thread".to_string(),
                        quantity: 1.25,
                        rate: 20000, // ₹200.00 -> 1.25 * 20000 = 25000 paise
                    },
                ],
                paid_amount: 10000, // ₹100.00
                notes: Some("Counter sale".to_string()),
            },
        )
        .unwrap();

        assert_eq!(detail.total_amount, 33333);
        assert_eq!(detail.paid_amount, 10000);
        assert_eq!(detail.remaining_amount, 23333);
        assert_eq!(detail.items.len(), 2);
        assert_eq!(detail.payments.len(), 1);
        assert_eq!(detail.payments[0].amount, 10000);

        // Re-submitting same invoice ID is idempotent (no duplicate invoice or payment)
        let replay = create_invoice(
            &mut conn,
            uid,
            CreateInvoiceInput {
                id: Some(fixed_id),
                invoice_number: "INV-0001".to_string(),
                invoice_date: "2026-12-31".to_string(),
                party_type: None,
                party_id: None,
                customer_id: None,
                walk_in_customer_name: Some("Cash Walk-In".to_string()),
                walk_in_customer_phone: None,
                items: vec![InvoiceItemInput {
                    item_name: "Rose Gold Lace".to_string(),
                    quantity: 2.5,
                    rate: 3333,
                }],
                paid_amount: 10000,
                notes: None,
            },
        )
        .unwrap();
        assert_eq!(replay.payments.len(), 1);

        // Duplicate invoice number with different ID must fail
        let dup_num = create_invoice(
            &mut conn,
            uid,
            CreateInvoiceInput {
                id: None,
                invoice_number: "INV-0001".to_string(),
                invoice_date: "2026-12-31".to_string(),
                party_type: None,
                party_id: None,
                customer_id: Some(detail.party_id.clone()),
                walk_in_customer_name: None,
                walk_in_customer_phone: None,
                items: vec![InvoiceItemInput {
                    item_name: "Another item".to_string(),
                    quantity: 1.0,
                    rate: 1000,
                }],
                paid_amount: 0,
                notes: None,
            },
        );
        assert!(dup_num.is_err());

        // Next invoice number increments cleanly
        assert_eq!(get_next_invoice_number(&conn, uid).unwrap(), "INV-0002");
    }

    #[test]
    fn transaction_rolls_back_atomically_on_duplicate_or_error() {
        let mut conn = open_in_memory().unwrap();
        let uid = "user-a";

        // Seed INV-0001
        create_invoice(
            &mut conn,
            uid,
            CreateInvoiceInput {
                id: None,
                invoice_number: "INV-0001".to_string(),
                invoice_date: "2026-12-31".to_string(),
                party_type: None,
                party_id: None,
                customer_id: None,
                walk_in_customer_name: Some("First Customer".to_string()),
                walk_in_customer_phone: None,
                items: vec![InvoiceItemInput {
                    item_name: "Item A".to_string(),
                    quantity: 1.0,
                    rate: 5000,
                }],
                paid_amount: 5000,
                notes: None,
            },
        )
        .unwrap();

        // Attempt a second invoice with a new walk-in customer BUT duplicate INV-0001:
        // transaction must roll back the walk-in customer creation too!
        let err = create_invoice(
            &mut conn,
            uid,
            CreateInvoiceInput {
                id: None,
                invoice_number: "INV-0001".to_string(),
                invoice_date: "2026-12-31".to_string(),
                party_type: None,
                party_id: None,
                customer_id: None,
                walk_in_customer_name: Some("Rolled Back Walk-In".to_string()),
                walk_in_customer_phone: None,
                items: vec![InvoiceItemInput {
                    item_name: "Item B".to_string(),
                    quantity: 1.0,
                    rate: 5000,
                }],
                paid_amount: 5000,
                notes: None,
            },
        );
        assert!(err.is_err());

        let customers = list_customers(&conn, uid, None).unwrap();
        assert_eq!(customers.len(), 1);
        assert_eq!(customers[0].name, "First Customer");
    }

    #[test]
    fn strict_user_isolation_across_customers_products_and_invoices() {
        let mut conn = open_in_memory().unwrap();
        let user_a = "user-a";
        let user_b = "user-b";

        let cust_a = create_customer(
            &mut conn,
            user_a,
            CustomerInput {
                name: "User A Customer".to_string(),
                phone: None,
                address: None,
            },
        )
        .unwrap();

        create_product(
            &conn,
            user_a,
            ProductInput {
                name: "User A Saree".to_string(),
                unit: "pcs".to_string(),
                selling_rate: 100000,
                description: None,
            },
        )
        .unwrap();

        let inv_a = create_invoice(
            &mut conn,
            user_a,
            CreateInvoiceInput {
                id: None,
                invoice_number: "INV-0001".to_string(),
                invoice_date: "2026-12-31".to_string(),
                party_type: None,
                party_id: None,
                customer_id: Some(cust_a.id.clone()),
                walk_in_customer_name: None,
                walk_in_customer_phone: None,
                items: vec![InvoiceItemInput {
                    item_name: "User A Saree".to_string(),
                    quantity: 1.0,
                    rate: 100000,
                }],
                paid_amount: 20000,
                notes: None,
            },
        )
        .unwrap();

        // User B sees zero records from User A
        assert!(list_customers(&conn, user_b, None).unwrap().is_empty());
        assert!(list_products(&conn, user_b, None).unwrap().is_empty());
        assert!(get_invoice_detail(&conn, user_b, &inv_a.id).is_err());
        assert!(get_customer_detail(&conn, user_b, &cust_a.id).is_err());
        assert!(delete_customer(&mut conn, user_b, &cust_a.id).is_err());

        // User B creating invoice using User A's customer_id is blocked
        let cross_err = create_invoice(
            &mut conn,
            user_b,
            CreateInvoiceInput {
                id: None,
                invoice_number: "INV-0001".to_string(),
                invoice_date: "2026-12-31".to_string(),
                party_type: None,
                party_id: None,
                customer_id: Some(cust_a.id),
                walk_in_customer_name: None,
                walk_in_customer_phone: None,
                items: vec![InvoiceItemInput {
                    item_name: "Hijack".to_string(),
                    quantity: 1.0,
                    rate: 1000,
                }],
                paid_amount: 0,
                notes: None,
            },
        );
        assert!(cross_err.is_err());
    }
}
