//! Sync operation processor and snapshot builder.
//! Processes mobile outbox operations in strict dependency order using existing
//! business validation and integer-paise arithmetic, forcing `DEFAULT_LOCAL_USER_ID`.

use chrono::Utc;
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use std::collections::HashSet;

use crate::db::commands::{
    clean_optional, create_customer, create_customer_with_id, create_invoice,
    create_product_with_id, delete_customer, delete_product, get_or_create_profile,
    list_customers, list_products, CreateInvoiceInput, CustomerInput, InvoiceItemInput,
    ProductInput, ShopProfile,
};
use crate::db::ledger::{
    create_buyer_with_id, create_expense_with_id, delete_buyer, delete_expense, list_buyers,
    list_expenses, record_payment, BuyerInput, ExpenseInput, RecordPaymentInput,
};
use crate::db::DEFAULT_LOCAL_USER_ID;

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncRequest {
    #[serde(default)]
    pub operations: Vec<SyncOperationInput>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncOperationInput {
    pub op_id: String,
    pub entity: String,
    pub action: String,
    pub entity_id: String,
    pub base_updated_at: Option<String>,
    pub payload: serde_json::Value,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum SyncOpStatus {
    Applied,
    Conflict,
    Rejected,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncOperationResult {
    pub op_id: String,
    pub status: SyncOpStatus,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SnapshotCustomerRow {
    pub id: String,
    pub name: String,
    pub phone: Option<String>,
    pub address: Option<String>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SnapshotBuyerRow {
    pub id: String,
    pub name: String,
    pub phone: Option<String>,
    pub address: Option<String>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SnapshotProductRow {
    pub id: String,
    pub name: String,
    pub unit: String,
    pub selling_rate: i64,
    pub description: Option<String>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SnapshotInvoiceRow {
    pub id: String,
    pub invoice_number: String,
    pub party_type: String,
    pub party_id: String,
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
pub struct SnapshotInvoiceItemRow {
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
pub struct SnapshotPaymentRow {
    pub id: String,
    pub invoice_id: String,
    pub amount: i64,
    pub payment_date: String,
    pub notes: Option<String>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SnapshotExpenseRow {
    pub id: String,
    pub expense_date: String,
    pub amount: i64,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncSnapshot {
    pub generated_at: String,
    pub profile: ShopProfile,
    pub customers: Vec<SnapshotCustomerRow>,
    pub buyers: Vec<SnapshotBuyerRow>,
    pub products: Vec<SnapshotProductRow>,
    pub invoices: Vec<SnapshotInvoiceRow>,
    pub invoice_items: Vec<SnapshotInvoiceItemRow>,
    pub payments: Vec<SnapshotPaymentRow>,
    pub expenses: Vec<SnapshotExpenseRow>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncResponse {
    pub results: Vec<SyncOperationResult>,
    pub mutated: bool,
    pub snapshot: SyncSnapshot,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct PartyPayload {
    name: String,
    phone: Option<String>,
    address: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ProductPayload {
    name: String,
    unit: String,
    selling_rate: i64,
    description: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ExpensePayload {
    expense_date: String,
    amount: i64,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct InvoiceItemPayload {
    item_name: String,
    quantity: f64,
    rate: i64,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct InvoicePayload {
    invoice_number: String,
    party_type: Option<String>,
    party_id: Option<String>,
    customer_id: Option<String>,
    walk_in_customer_name: Option<String>,
    walk_in_customer_phone: Option<String>,
    invoice_date: String,
    paid_amount: i64,
    notes: Option<String>,
    items: Vec<InvoiceItemPayload>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct PaymentPayload {
    invoice_id: String,
    amount: i64,
    payment_date: String,
    notes: Option<String>,
}

fn operation_priority(op: &SyncOperationInput) -> u8 {
    let entity = op.entity.to_ascii_lowercase();
    let action = op.action.to_ascii_lowercase();
    match (entity.as_str(), action.as_str()) {
        ("customer" | "buyer" | "product" | "expense", "create" | "update") => 1,
        ("invoice", "create") => 2,
        ("payment", "create") => 3,
        (_, "delete") => 4,
        _ => 5,
    }
}

type PartyRowTuple = (String, Option<String>, Option<String>, String, i64);

fn apply_customer_update(
    conn: &mut Connection,
    entity_id: &str,
    base_updated_at: Option<&str>,
    payload: PartyPayload,
) -> SyncOperationResultStatus {
    let name = payload.name.trim().to_string();
    if name.len() < 2 {
        return SyncOperationResultStatus::rejected("Customer name must be at least 2 characters.");
    }
    let phone = clean_optional(payload.phone);
    let address = clean_optional(payload.address);

    let current: Option<PartyRowTuple> = match conn
        .query_row(
            "SELECT name, phone, address, updated_at, deleted_locally
             FROM customers WHERE id = ?1 AND user_id = ?2",
            params![entity_id, DEFAULT_LOCAL_USER_ID],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)),
        )
        .optional()
    {
        Ok(row) => row,
        Err(e) => return SyncOperationResultStatus::rejected(format!("DB error: {e}")),
    };

    let Some((cur_name, cur_phone, cur_addr, cur_updated, deleted_flag)) = current else {
        return SyncOperationResultStatus::rejected("Customer not found on desktop.");
    };
    if deleted_flag != 0 {
        return SyncOperationResultStatus::conflict("Customer was deleted on desktop.");
    }

    if cur_name == name && cur_phone == phone && cur_addr == address {
        return SyncOperationResultStatus::applied("Already up to date.");
    }

    if base_updated_at.map(str::trim) != Some(cur_updated.as_str()) {
        return SyncOperationResultStatus::conflict(
            "Customer was modified on desktop since last sync.",
        );
    }

    let now = Utc::now().to_rfc3339();
    match conn.execute(
        "UPDATE customers
         SET name = ?1, phone = ?2, address = ?3, updated_at = ?4, sync_status = 'LOCAL_ONLY'
         WHERE id = ?5 AND user_id = ?6 AND deleted_locally = 0",
        params![name, phone, address, now, entity_id, DEFAULT_LOCAL_USER_ID],
    ) {
        Ok(1) => SyncOperationResultStatus::applied("Customer updated."),
        Ok(_) => SyncOperationResultStatus::conflict("Customer update conflicted."),
        Err(e) => SyncOperationResultStatus::rejected(format!("Failed to update customer: {e}")),
    }
}

fn apply_buyer_update(
    conn: &mut Connection,
    entity_id: &str,
    base_updated_at: Option<&str>,
    payload: PartyPayload,
) -> SyncOperationResultStatus {
    let name = payload.name.trim().to_string();
    if name.len() < 2 {
        return SyncOperationResultStatus::rejected("Buyer name must be at least 2 characters.");
    }
    let phone = clean_optional(payload.phone);
    let address = clean_optional(payload.address);

    let current: Option<PartyRowTuple> = match conn
        .query_row(
            "SELECT name, phone, address, updated_at, deleted_locally
             FROM buyers WHERE id = ?1 AND user_id = ?2",
            params![entity_id, DEFAULT_LOCAL_USER_ID],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)),
        )
        .optional()
    {
        Ok(row) => row,
        Err(e) => return SyncOperationResultStatus::rejected(format!("DB error: {e}")),
    };

    let Some((cur_name, cur_phone, cur_addr, cur_updated, deleted_flag)) = current else {
        return SyncOperationResultStatus::rejected("Buyer not found on desktop.");
    };
    if deleted_flag != 0 {
        return SyncOperationResultStatus::conflict("Buyer was deleted on desktop.");
    }

    if cur_name == name && cur_phone == phone && cur_addr == address {
        return SyncOperationResultStatus::applied("Already up to date.");
    }

    if base_updated_at.map(str::trim) != Some(cur_updated.as_str()) {
        return SyncOperationResultStatus::conflict(
            "Buyer was modified on desktop since last sync.",
        );
    }

    let now = Utc::now().to_rfc3339();
    match conn.execute(
        "UPDATE buyers
         SET name = ?1, phone = ?2, address = ?3, updated_at = ?4, sync_status = 'LOCAL_ONLY'
         WHERE id = ?5 AND user_id = ?6 AND deleted_locally = 0",
        params![name, phone, address, now, entity_id, DEFAULT_LOCAL_USER_ID],
    ) {
        Ok(1) => SyncOperationResultStatus::applied("Buyer updated."),
        Ok(_) => SyncOperationResultStatus::conflict("Buyer update conflicted."),
        Err(e) => SyncOperationResultStatus::rejected(format!("Failed to update buyer: {e}")),
    }
}

fn apply_product_update(
    conn: &mut Connection,
    entity_id: &str,
    base_updated_at: Option<&str>,
    payload: ProductPayload,
) -> SyncOperationResultStatus {
    let name = payload.name.trim().to_string();
    let unit = payload.unit.trim().to_string();
    if name.is_empty() || unit.is_empty() || payload.selling_rate < 0 {
        return SyncOperationResultStatus::rejected("Invalid product values.");
    }
    let description = clean_optional(payload.description);

    let current: Option<(String, String, i64, Option<String>, String, i64)> = match conn
        .query_row(
            "SELECT name, unit, selling_rate, description, updated_at, deleted_locally
             FROM products WHERE id = ?1 AND user_id = ?2",
            params![entity_id, DEFAULT_LOCAL_USER_ID],
            |r| {
                Ok((
                    r.get(0)?,
                    r.get(1)?,
                    r.get(2)?,
                    r.get(3)?,
                    r.get(4)?,
                    r.get(5)?,
                ))
            },
        )
        .optional()
    {
        Ok(row) => row,
        Err(e) => return SyncOperationResultStatus::rejected(format!("DB error: {e}")),
    };

    let Some((cur_name, cur_unit, cur_rate, cur_desc, cur_updated, deleted_flag)) = current else {
        return SyncOperationResultStatus::rejected("Product not found on desktop.");
    };
    if deleted_flag != 0 {
        return SyncOperationResultStatus::conflict("Product was deleted on desktop.");
    }

    if cur_name == name
        && cur_unit == unit
        && cur_rate == payload.selling_rate
        && cur_desc == description
    {
        return SyncOperationResultStatus::applied("Already up to date.");
    }

    if base_updated_at.map(str::trim) != Some(cur_updated.as_str()) {
        return SyncOperationResultStatus::conflict(
            "Product was modified on desktop since last sync.",
        );
    }

    let now = Utc::now().to_rfc3339();
    match conn.execute(
        "UPDATE products
         SET name = ?1, unit = ?2, selling_rate = ?3, description = ?4, updated_at = ?5
         WHERE id = ?6 AND user_id = ?7 AND deleted_locally = 0",
        params![
            name,
            unit,
            payload.selling_rate,
            description,
            now,
            entity_id,
            DEFAULT_LOCAL_USER_ID
        ],
    ) {
        Ok(1) => SyncOperationResultStatus::applied("Product updated."),
        Ok(_) => SyncOperationResultStatus::conflict("Product update conflicted."),
        Err(e) => SyncOperationResultStatus::rejected(format!("Failed to update product: {e}")),
    }
}

fn apply_expense_update(
    conn: &mut Connection,
    entity_id: &str,
    base_updated_at: Option<&str>,
    payload: ExpensePayload,
) -> SyncOperationResultStatus {
    let expense_date = payload.expense_date.trim().to_string();
    if expense_date.is_empty() || payload.amount <= 0 {
        return SyncOperationResultStatus::rejected("Invalid expense date or amount.");
    }

    let current: Option<(String, i64, String, i64)> = match conn
        .query_row(
            "SELECT expense_date, amount, updated_at, deleted_locally
             FROM expenses WHERE id = ?1 AND user_id = ?2",
            params![entity_id, DEFAULT_LOCAL_USER_ID],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
        )
        .optional()
    {
        Ok(row) => row,
        Err(e) => return SyncOperationResultStatus::rejected(format!("DB error: {e}")),
    };

    let Some((cur_date, cur_amount, cur_updated, deleted_flag)) = current else {
        return SyncOperationResultStatus::rejected("Expense not found on desktop.");
    };
    if deleted_flag != 0 {
        return SyncOperationResultStatus::conflict("Expense was deleted on desktop.");
    }

    if cur_date == expense_date && cur_amount == payload.amount {
        return SyncOperationResultStatus::applied("Already up to date.");
    }

    if base_updated_at.map(str::trim) != Some(cur_updated.as_str()) {
        return SyncOperationResultStatus::conflict(
            "Expense was modified on desktop since last sync.",
        );
    }

    let now = Utc::now().to_rfc3339();
    match conn.execute(
        "UPDATE expenses
         SET expense_date = ?1, amount = ?2, updated_at = ?3, sync_status = 'LOCAL_ONLY'
         WHERE id = ?4 AND user_id = ?5 AND deleted_locally = 0",
        params![
            expense_date,
            payload.amount,
            now,
            entity_id,
            DEFAULT_LOCAL_USER_ID
        ],
    ) {
        Ok(1) => SyncOperationResultStatus::applied("Expense updated."),
        Ok(_) => SyncOperationResultStatus::conflict("Expense update conflicted."),
        Err(e) => SyncOperationResultStatus::rejected(format!("Failed to update expense: {e}")),
    }
}

struct SyncOperationResultStatus {
    status: SyncOpStatus,
    message: String,
    mutated: bool,
}

impl SyncOperationResultStatus {
    fn applied(msg: impl Into<String>) -> Self {
        Self {
            status: SyncOpStatus::Applied,
            message: msg.into(),
            mutated: true,
        }
    }

    fn applied_noop(msg: impl Into<String>) -> Self {
        Self {
            status: SyncOpStatus::Applied,
            message: msg.into(),
            mutated: false,
        }
    }

    fn conflict(msg: impl Into<String>) -> Self {
        Self {
            status: SyncOpStatus::Conflict,
            message: msg.into(),
            mutated: false,
        }
    }

    fn rejected(msg: impl Into<String>) -> Self {
        Self {
            status: SyncOpStatus::Rejected,
            message: msg.into(),
            mutated: false,
        }
    }
}

fn handle_single_operation(
    conn: &mut Connection,
    op: &SyncOperationInput,
) -> SyncOperationResultStatus {
    let entity = op.entity.to_ascii_lowercase();
    let action = op.action.to_ascii_lowercase();
    let entity_id = op.entity_id.trim();

    if entity_id.is_empty() {
        return SyncOperationResultStatus::rejected("Entity ID is required.");
    }

    match (entity.as_str(), action.as_str()) {
        ("customer", "create") => match serde_json::from_value::<PartyPayload>(op.payload.clone()) {
            Ok(p) => match create_customer_with_id(
                conn,
                DEFAULT_LOCAL_USER_ID,
                Some(entity_id),
                CustomerInput {
                    name: p.name,
                    phone: p.phone,
                    address: p.address,
                },
            ) {
                Ok(_) => SyncOperationResultStatus::applied("Customer synced."),
                Err(e) => SyncOperationResultStatus::rejected(e),
            },
            Err(e) => SyncOperationResultStatus::rejected(format!("Invalid customer payload: {e}")),
        },
        ("customer", "update") => match serde_json::from_value::<PartyPayload>(op.payload.clone()) {
            Ok(p) => apply_customer_update(conn, entity_id, op.base_updated_at.as_deref(), p),
            Err(e) => SyncOperationResultStatus::rejected(format!("Invalid customer payload: {e}")),
        },
        ("customer", "delete") => {
            let deleted: Option<i64> = conn
                .query_row(
                    "SELECT deleted_locally FROM customers WHERE id = ?1 AND user_id = ?2",
                    params![entity_id, DEFAULT_LOCAL_USER_ID],
                    |r| r.get(0),
                )
                .optional()
                .ok()
                .flatten();
            if deleted == Some(1) || deleted.is_none() {
                return SyncOperationResultStatus::applied_noop("Customer already removed.");
            }
            match delete_customer(conn, DEFAULT_LOCAL_USER_ID, entity_id) {
                Ok(()) => SyncOperationResultStatus::applied("Customer deleted."),
                Err(e) => SyncOperationResultStatus::rejected(e),
            }
        }

        ("buyer", "create") => match serde_json::from_value::<PartyPayload>(op.payload.clone()) {
            Ok(p) => match create_buyer_with_id(
                conn,
                DEFAULT_LOCAL_USER_ID,
                Some(entity_id),
                BuyerInput {
                    name: p.name,
                    phone: p.phone,
                    address: p.address,
                },
            ) {
                Ok(_) => SyncOperationResultStatus::applied("Buyer synced."),
                Err(e) => SyncOperationResultStatus::rejected(e),
            },
            Err(e) => SyncOperationResultStatus::rejected(format!("Invalid buyer payload: {e}")),
        },
        ("buyer", "update") => match serde_json::from_value::<PartyPayload>(op.payload.clone()) {
            Ok(p) => apply_buyer_update(conn, entity_id, op.base_updated_at.as_deref(), p),
            Err(e) => SyncOperationResultStatus::rejected(format!("Invalid buyer payload: {e}")),
        },
        ("buyer", "delete") => {
            let deleted: Option<i64> = conn
                .query_row(
                    "SELECT deleted_locally FROM buyers WHERE id = ?1 AND user_id = ?2",
                    params![entity_id, DEFAULT_LOCAL_USER_ID],
                    |r| r.get(0),
                )
                .optional()
                .ok()
                .flatten();
            if deleted == Some(1) || deleted.is_none() {
                return SyncOperationResultStatus::applied_noop("Buyer already removed.");
            }
            match delete_buyer(conn, DEFAULT_LOCAL_USER_ID, entity_id) {
                Ok(()) => SyncOperationResultStatus::applied("Buyer deleted."),
                Err(e) => SyncOperationResultStatus::rejected(e),
            }
        }

        ("product", "create") => {
            match serde_json::from_value::<ProductPayload>(op.payload.clone()) {
                Ok(p) => match create_product_with_id(
                    conn,
                    DEFAULT_LOCAL_USER_ID,
                    Some(entity_id),
                    ProductInput {
                        name: p.name,
                        unit: p.unit,
                        selling_rate: p.selling_rate,
                        description: p.description,
                    },
                ) {
                    Ok(_) => SyncOperationResultStatus::applied("Product synced."),
                    Err(e) => SyncOperationResultStatus::rejected(e),
                },
                Err(e) => {
                    SyncOperationResultStatus::rejected(format!("Invalid product payload: {e}"))
                }
            }
        }
        ("product", "update") => {
            match serde_json::from_value::<ProductPayload>(op.payload.clone()) {
                Ok(p) => apply_product_update(conn, entity_id, op.base_updated_at.as_deref(), p),
                Err(e) => {
                    SyncOperationResultStatus::rejected(format!("Invalid product payload: {e}"))
                }
            }
        }
        ("product", "delete") => {
            let deleted: Option<i64> = conn
                .query_row(
                    "SELECT deleted_locally FROM products WHERE id = ?1 AND user_id = ?2",
                    params![entity_id, DEFAULT_LOCAL_USER_ID],
                    |r| r.get(0),
                )
                .optional()
                .ok()
                .flatten();
            if deleted == Some(1) || deleted.is_none() {
                return SyncOperationResultStatus::applied_noop("Product already removed.");
            }
            match delete_product(conn, DEFAULT_LOCAL_USER_ID, entity_id) {
                Ok(()) => SyncOperationResultStatus::applied("Product deleted."),
                Err(e) => SyncOperationResultStatus::rejected(e),
            }
        }

        ("expense", "create") => {
            match serde_json::from_value::<ExpensePayload>(op.payload.clone()) {
                Ok(p) => match create_expense_with_id(
                    conn,
                    DEFAULT_LOCAL_USER_ID,
                    Some(entity_id),
                    ExpenseInput {
                        expense_date: p.expense_date,
                        amount: p.amount,
                    },
                ) {
                    Ok(_) => SyncOperationResultStatus::applied("Expense synced."),
                    Err(e) => SyncOperationResultStatus::rejected(e),
                },
                Err(e) => {
                    SyncOperationResultStatus::rejected(format!("Invalid expense payload: {e}"))
                }
            }
        }
        ("expense", "update") => {
            match serde_json::from_value::<ExpensePayload>(op.payload.clone()) {
                Ok(p) => apply_expense_update(conn, entity_id, op.base_updated_at.as_deref(), p),
                Err(e) => {
                    SyncOperationResultStatus::rejected(format!("Invalid expense payload: {e}"))
                }
            }
        }
        ("expense", "delete") => {
            let deleted: Option<i64> = conn
                .query_row(
                    "SELECT deleted_locally FROM expenses WHERE id = ?1 AND user_id = ?2",
                    params![entity_id, DEFAULT_LOCAL_USER_ID],
                    |r| r.get(0),
                )
                .optional()
                .ok()
                .flatten();
            if deleted == Some(1) || deleted.is_none() {
                return SyncOperationResultStatus::applied_noop("Expense already removed.");
            }
            match delete_expense(conn, DEFAULT_LOCAL_USER_ID, entity_id) {
                Ok(()) => SyncOperationResultStatus::applied("Expense deleted."),
                Err(e) => SyncOperationResultStatus::rejected(e),
            }
        }

        ("invoice", "create") => {
            match serde_json::from_value::<InvoicePayload>(op.payload.clone()) {
                Ok(p) => match create_invoice(
                    conn,
                    DEFAULT_LOCAL_USER_ID,
                    CreateInvoiceInput {
                        id: Some(entity_id.to_string()),
                        invoice_number: p.invoice_number,
                        invoice_date: p.invoice_date,
                        party_type: p.party_type,
                        party_id: p.party_id,
                        customer_id: p.customer_id,
                        walk_in_customer_name: p.walk_in_customer_name,
                        walk_in_customer_phone: p.walk_in_customer_phone,
                        items: p
                            .items
                            .into_iter()
                            .map(|it| InvoiceItemInput {
                                item_name: it.item_name,
                                quantity: it.quantity,
                                rate: it.rate,
                            })
                            .collect(),
                        paid_amount: p.paid_amount,
                        notes: p.notes,
                    },
                ) {
                    Ok(_) => SyncOperationResultStatus::applied("Invoice created."),
                    Err(e) => SyncOperationResultStatus::rejected(e),
                },
                Err(e) => {
                    SyncOperationResultStatus::rejected(format!("Invalid invoice payload: {e}"))
                }
            }
        }

        ("payment", "create") => {
            match serde_json::from_value::<PaymentPayload>(op.payload.clone()) {
                Ok(p) => match record_payment(
                    conn,
                    DEFAULT_LOCAL_USER_ID,
                    RecordPaymentInput {
                        id: Some(entity_id.to_string()),
                        invoice_id: p.invoice_id,
                        amount: p.amount,
                        payment_date: p.payment_date,
                        notes: p.notes,
                    },
                ) {
                    Ok(_) => SyncOperationResultStatus::applied("Payment recorded."),
                    Err(e) => SyncOperationResultStatus::rejected(e),
                },
                Err(e) => {
                    SyncOperationResultStatus::rejected(format!("Invalid payment payload: {e}"))
                }
            }
        }

        _ => SyncOperationResultStatus::rejected(format!(
            "Unsupported sync operation: {entity}.{action}"
        )),
    }
}

pub fn build_full_snapshot(conn: &Connection) -> Result<SyncSnapshot, String> {
    let profile = get_or_create_profile(conn, DEFAULT_LOCAL_USER_ID)?;

    let customers = list_customers(conn, DEFAULT_LOCAL_USER_ID, None)?
        .into_iter()
        .map(|c| SnapshotCustomerRow {
            id: c.id,
            name: c.name,
            phone: c.phone,
            address: c.address,
            created_at: c.created_at,
            updated_at: c.updated_at,
        })
        .collect();

    let buyers = list_buyers(conn, DEFAULT_LOCAL_USER_ID, None)?
        .into_iter()
        .map(|b| SnapshotBuyerRow {
            id: b.id,
            name: b.name,
            phone: b.phone,
            address: b.address,
            created_at: b.created_at,
            updated_at: b.updated_at,
        })
        .collect();

    let products = list_products(conn, DEFAULT_LOCAL_USER_ID, None)?
        .into_iter()
        .map(|p| SnapshotProductRow {
            id: p.id,
            name: p.name,
            unit: p.unit,
            selling_rate: p.selling_rate,
            description: p.description,
            created_at: p.created_at,
            updated_at: p.updated_at,
        })
        .collect();

    let expenses = list_expenses(conn, DEFAULT_LOCAL_USER_ID, None, None)?
        .into_iter()
        .map(|e| SnapshotExpenseRow {
            id: e.id,
            expense_date: e.expense_date,
            amount: e.amount,
            created_at: e.created_at,
            updated_at: e.updated_at,
        })
        .collect();

    let mut inv_stmt = conn
        .prepare(
            "SELECT id, invoice_number, party_type, party_id, invoice_date,
                    total_amount, paid_amount, remaining_amount, notes, created_at, updated_at
             FROM invoices
             WHERE user_id = ?1 AND deleted_locally = 0
             ORDER BY invoice_date DESC, created_at DESC",
        )
        .map_err(|e| format!("Failed to prepare invoice snapshot: {e}"))?;

    let invoices: Vec<SnapshotInvoiceRow> = inv_stmt
        .query_map([DEFAULT_LOCAL_USER_ID], |r| {
            Ok(SnapshotInvoiceRow {
                id: r.get(0)?,
                invoice_number: r.get(1)?,
                party_type: r.get(2)?,
                party_id: r.get(3)?,
                invoice_date: r.get(4)?,
                total_amount: r.get(5)?,
                paid_amount: r.get(6)?,
                remaining_amount: r.get(7)?,
                notes: r.get(8)?,
                created_at: r.get(9)?,
                updated_at: r.get(10)?,
            })
        })
        .map_err(|e| format!("Failed to query invoice snapshot: {e}"))?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| format!("Failed to map invoice snapshot: {e}"))?;

    let active_invoice_ids: HashSet<String> = invoices.iter().map(|i| i.id.clone()).collect();

    let mut item_stmt = conn
        .prepare(
            "SELECT id, invoice_id, item_name, quantity, rate, amount, created_at
             FROM invoice_items
             WHERE user_id = ?1
             ORDER BY rowid ASC",
        )
        .map_err(|e| format!("Failed to prepare item snapshot: {e}"))?;

    let invoice_items: Vec<SnapshotInvoiceItemRow> = item_stmt
        .query_map([DEFAULT_LOCAL_USER_ID], |r| {
            Ok(SnapshotInvoiceItemRow {
                id: r.get(0)?,
                invoice_id: r.get(1)?,
                item_name: r.get(2)?,
                quantity: r.get(3)?,
                rate: r.get(4)?,
                amount: r.get(5)?,
                created_at: r.get(6)?,
            })
        })
        .map_err(|e| format!("Failed to query item snapshot: {e}"))?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| format!("Failed to map item snapshot: {e}"))?
        .into_iter()
        .filter(|it| active_invoice_ids.contains(&it.invoice_id))
        .collect();

    let mut pay_stmt = conn
        .prepare(
            "SELECT id, invoice_id, amount, payment_date, notes, created_at, updated_at
             FROM payments
             WHERE user_id = ?1 AND deleted_locally = 0
             ORDER BY payment_date DESC, created_at DESC",
        )
        .map_err(|e| format!("Failed to prepare payment snapshot: {e}"))?;

    let payments: Vec<SnapshotPaymentRow> = pay_stmt
        .query_map([DEFAULT_LOCAL_USER_ID], |r| {
            Ok(SnapshotPaymentRow {
                id: r.get(0)?,
                invoice_id: r.get(1)?,
                amount: r.get(2)?,
                payment_date: r.get(3)?,
                notes: r.get(4)?,
                created_at: r.get(5)?,
                updated_at: r.get(6)?,
            })
        })
        .map_err(|e| format!("Failed to query payment snapshot: {e}"))?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| format!("Failed to map payment snapshot: {e}"))?
        .into_iter()
        .filter(|p| active_invoice_ids.contains(&p.invoice_id))
        .collect();

    Ok(SyncSnapshot {
        generated_at: Utc::now().to_rfc3339(),
        profile,
        customers,
        buyers,
        products,
        invoices,
        invoice_items,
        payments,
        expenses,
    })
}

pub fn process_sync_request(
    conn: &mut Connection,
    req: SyncRequest,
) -> Result<SyncResponse, String> {
    let mut indexed_ops: Vec<(usize, SyncOperationInput)> =
        req.operations.into_iter().enumerate().collect();
    indexed_ops.sort_by_key(|(original_idx, op)| (operation_priority(op), *original_idx));

    let mut results: Vec<Option<SyncOperationResult>> = vec![None; indexed_ops.len()];
    let mut any_mutated = false;

    for (original_idx, op) in indexed_ops {
        let outcome = handle_single_operation(conn, &op);
        if outcome.mutated {
            any_mutated = true;
        }
        results[original_idx] = Some(SyncOperationResult {
            op_id: op.op_id,
            status: outcome.status,
            message: outcome.message,
        });
    }

    let ordered_results = results.into_iter().flatten().collect();
    let snapshot = build_full_snapshot(conn)?;

    Ok(SyncResponse {
        results: ordered_results,
        mutated: any_mutated,
        snapshot,
    })
}

#[allow(dead_code)]
fn _keep_walkin_customer_compile_parity() {
    let _ = create_customer;
}
