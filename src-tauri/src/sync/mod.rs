pub mod ops;
pub mod pairing;
pub mod server;

use tauri::State;

use crate::db::DbState;

use self::pairing::{
    get_sync_status, pair_new_device, revoke_device, set_sync_enabled, MobileSyncStatus,
    PairNewDeviceResponse,
};

#[tauri::command]
pub fn sync_get_status(state: State<'_, DbState>) -> Result<MobileSyncStatus, String> {
    let conn = state
        .conn
        .lock()
        .map_err(|_| "Database lock poisoned.".to_string())?;
    Ok(get_sync_status(&conn))
}

#[tauri::command]
pub fn sync_set_enabled(
    state: State<'_, DbState>,
    enabled: bool,
) -> Result<MobileSyncStatus, String> {
    let conn = state
        .conn
        .lock()
        .map_err(|_| "Database lock poisoned.".to_string())?;
    set_sync_enabled(&conn, enabled)?;
    Ok(get_sync_status(&conn))
}

#[tauri::command]
pub fn sync_pair_new_device(
    state: State<'_, DbState>,
    device_name: String,
) -> Result<PairNewDeviceResponse, String> {
    let conn = state
        .conn
        .lock()
        .map_err(|_| "Database lock poisoned.".to_string())?;
    pair_new_device(&conn, &device_name)
}

#[tauri::command]
pub fn sync_revoke_device(
    state: State<'_, DbState>,
    device_id: String,
) -> Result<MobileSyncStatus, String> {
    let conn = state
        .conn
        .lock()
        .map_err(|_| "Database lock poisoned.".to_string())?;
    revoke_device(&conn, &device_id)?;
    Ok(get_sync_status(&conn))
}

#[cfg(test)]
mod tests {
    use super::ops::{process_sync_request, SyncOpStatus, SyncOperationInput, SyncRequest};
    use super::pairing::{
        get_sync_status, pair_new_device, revoke_device, set_sync_enabled, verify_bearer_token,
    };
    use super::server::{handle_http_request, spawn_ephemeral_test_server};
    use crate::db::commands::{create_invoice, get_next_invoice_number, InvoiceItemInput, CreateInvoiceInput};
    use crate::db::{open_in_memory, DEFAULT_LOCAL_USER_ID};
    use rusqlite::Connection;
    use std::io::{Read, Write};
    use std::net::TcpStream;
    use std::sync::atomic::Ordering;
    use std::sync::{Arc, Mutex};

    fn http_call(addr: std::net::SocketAddr, req_raw: &str) -> (u16, String) {
        let mut stream = TcpStream::connect(addr).expect("connect test http server");
        stream.write_all(req_raw.as_bytes()).expect("write request");
        stream.shutdown(std::net::Shutdown::Write).ok();
        let mut raw = String::new();
        stream.read_to_string(&mut raw).expect("read response");
        let status_line = raw.lines().next().unwrap_or("");
        let status: u16 = status_line
            .split_whitespace()
            .nth(1)
            .and_then(|s| s.parse().ok())
            .unwrap_or(0);
        let body = raw.split("\r\n\r\n").nth(1).unwrap_or("").to_string();
        (status, body)
    }

    #[test]
    fn pairing_defaults_off_assigns_non_inv_prefixes_and_verifies_hashed_tokens() {
        let conn: Connection = open_in_memory().expect("init db");
        let status = get_sync_status(&conn);
        assert!(!status.enabled);
        assert_eq!(status.port, 8787);

        let d1 = pair_new_device(&conn, "Father Phone").expect("pair phone 1");
        assert_eq!(d1.device.prefix, "M1");
        assert!(!d1.device.prefix.contains("INV-"));
        assert_eq!(d1.token.len(), 64);
        assert!(d1.qr_svg.contains("<svg"));

        let d2 = pair_new_device(&conn, "Staff Phone").expect("pair phone 2");
        assert_eq!(d2.device.prefix, "M2");

        // Token is verified in constant time via stored SHA-256 hash; plaintext never stored
        let raw_pref: String = conn
            .query_row(
                "SELECT value FROM app_preferences WHERE key = 'mobile_sync_devices'",
                [],
                |r| r.get(0),
            )
            .unwrap();
        assert!(!raw_pref.contains(&d1.token));

        assert!(verify_bearer_token(&conn, &d1.token).is_some());
        assert!(verify_bearer_token(&conn, "wrong-token").is_none());

        // Revoking a device invalidates its token immediately
        revoke_device(&conn, &d1.device.id).expect("revoke d1");
        assert!(verify_bearer_token(&conn, &d1.token).is_none());
        assert!(verify_bearer_token(&conn, &d2.token).is_some());
    }

    #[test]
    fn tiny_http_server_refuses_when_disabled_and_refuses_wrong_token() {
        let conn = Arc::new(Mutex::new(open_in_memory().expect("init db")));
        let token = {
            let guard = conn.lock().unwrap();
            pair_new_device(&guard, "Test Phone").unwrap().token
        };

        let (addr, stop_flag) = spawn_ephemeral_test_server(Arc::clone(&conn));

        // 1. Off by default -> 503
        let (st_disabled, _) = http_call(
            addr,
            &format!("GET /v1/ping HTTP/1.1\r\nHost: localhost\r\nAuthorization: Bearer {token}\r\nConnection: close\r\n\r\n"),
        );
        assert_eq!(st_disabled, 503);

        // 2. Enable -> wrong token -> 401; missing token -> 401; valid token -> 200
        {
            let guard = conn.lock().unwrap();
            set_sync_enabled(&guard, true).unwrap();
        }

        let (st_missing, _) = http_call(
            addr,
            "GET /v1/ping HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n",
        );
        assert_eq!(st_missing, 401);

        let (st_wrong, _) = http_call(
            addr,
            "GET /v1/ping HTTP/1.1\r\nHost: localhost\r\nAuthorization: Bearer badtoken123\r\nConnection: close\r\n\r\n",
        );
        assert_eq!(st_wrong, 401);

        let (st_ok, body_ok) = http_call(
            addr,
            &format!("GET /v1/ping HTTP/1.1\r\nHost: localhost\r\nAuthorization: Bearer {token}\r\nConnection: close\r\n\r\n"),
        );
        assert_eq!(st_ok, 200);
        assert!(body_ok.contains("\"ok\":true"));
        assert!(body_ok.contains("\"prefix\":\"M1\""));

        stop_flag.store(true, Ordering::Relaxed);
    }

    #[test]
    fn sync_ops_enforce_idempotency_optimistic_edit_conflicts_and_baki_guards() {
        let mut conn = open_in_memory().expect("init db");
        set_sync_enabled(&conn, true).unwrap();
        let token = pair_new_device(&conn, "Field Phone").unwrap().token;

        let cust_id = "cust-mob-1";
        let inv_id = "inv-mob-1";
        let pay_id = "pay-mob-1";

        let sync_body = serde_json::json!({
            "operations": [
                {
                    "opId": "op-inv",
                    "entity": "invoice",
                    "action": "create",
                    "entityId": inv_id,
                    "payload": {
                        "invoiceNumber": "M1-0001",
                        "partyType": "CUSTOMER",
                        "partyId": cust_id,
                        "invoiceDate": "2026-12-31",
                        "paidAmount": 0,
                        "items": [{ "itemName": "Rose Gold Beads", "quantity": 2.0, "rate": 50000 }]
                    }
                },
                {
                    "opId": "op-cust",
                    "entity": "customer",
                    "action": "create",
                    "entityId": cust_id,
                    "payload": {
                        "name": "Piyush Bhai",
                        "phone": "9825098250"
                    }
                },
                {
                    "opId": "op-pay-over",
                    "entity": "payment",
                    "action": "create",
                    "entityId": pay_id,
                    "payload": {
                        "invoiceId": inv_id,
                        "amount": 150000,
                        "paymentDate": "2026-12-31",
                        "notes": "Overpay"
                    }
                }
            ]
        })
        .to_string();

        // Notice op-inv came before op-cust in JSON array, yet server sorts creates before invoices!
        let reply = handle_http_request(
            "POST",
            "/v1/sync",
            Some(&format!("Bearer {token}")),
            &sync_body,
            &mut conn,
        );
        assert_eq!(reply.status, 200);
        let parsed: super::ops::SyncResponse = serde_json::from_str(&reply.body).unwrap();
        assert_eq!(parsed.results[0].op_id, "op-inv");
        assert_eq!(parsed.results[0].status, SyncOpStatus::Applied);
        assert_eq!(parsed.results[1].op_id, "op-cust");
        assert_eq!(parsed.results[1].status, SyncOpStatus::Applied);
        assert_eq!(parsed.results[2].op_id, "op-pay-over");
        assert_eq!(parsed.results[2].status, SyncOpStatus::Rejected);

        // Next desktop invoice number ignores M1-0001 and returns INV-0001
        assert_eq!(
            get_next_invoice_number(&conn, DEFAULT_LOCAL_USER_ID).unwrap(),
            "INV-0001"
        );

        // Retrying the exact same customer & invoice create succeeds idempotently with 0 duplicates
        let retry_res = process_sync_request(
            &mut conn,
            SyncRequest {
                operations: vec![
                    SyncOperationInput {
                        op_id: "op-c-dup".into(),
                        entity: "customer".into(),
                        action: "create".into(),
                        entity_id: cust_id.into(),
                        base_updated_at: None,
                        payload: serde_json::json!({ "name": "Piyush Bhai" }),
                    },
                    SyncOperationInput {
                        op_id: "op-i-dup".into(),
                        entity: "invoice".into(),
                        action: "create".into(),
                        entity_id: inv_id.into(),
                        base_updated_at: None,
                        payload: serde_json::json!({
                            "invoiceNumber": "M1-0001",
                            "partyType": "CUSTOMER",
                            "partyId": cust_id,
                            "invoiceDate": "2026-12-31",
                            "paidAmount": 0,
                            "items": [{ "itemName": "Rose Gold Beads", "quantity": 2.0, "rate": 50000 }]
                        }),
                    },
                ],
            },
        )
        .unwrap();
        assert_eq!(retry_res.results[0].status, SyncOpStatus::Applied);
        assert_eq!(retry_res.results[1].status, SyncOpStatus::Applied);
        assert_eq!(retry_res.snapshot.customers.len(), 1);
        assert_eq!(retry_res.snapshot.invoices.len(), 1);

        // Stale edit produces Conflict; same values report Applied; delete with invoice is Rejected
        let stale_edit = process_sync_request(
            &mut conn,
            SyncRequest {
                operations: vec![
                    SyncOperationInput {
                        op_id: "op-stale".into(),
                        entity: "customer".into(),
                        action: "update".into(),
                        entity_id: cust_id.into(),
                        base_updated_at: Some("1999-01-01T00:00:00Z".into()),
                        payload: serde_json::json!({ "name": "Renamed Elsewhere" }),
                    },
                    SyncOperationInput {
                        op_id: "op-del-party".into(),
                        entity: "customer".into(),
                        action: "delete".into(),
                        entity_id: cust_id.into(),
                        base_updated_at: None,
                        payload: serde_json::json!({}),
                    },
                ],
            },
        )
        .unwrap();
        assert_eq!(stale_edit.results[0].status, SyncOpStatus::Conflict);
        assert_eq!(stale_edit.results[1].status, SyncOpStatus::Rejected);

        // Desktop invoice numbers still start cleanly alongside M1-0001
        let _ = create_invoice(
            &mut conn,
            DEFAULT_LOCAL_USER_ID,
            CreateInvoiceInput {
                id: None,
                invoice_number: "INV-0001".into(),
                invoice_date: "2026-12-31".into(),
                party_type: Some("CUSTOMER".into()),
                party_id: Some(cust_id.into()),
                customer_id: None,
                walk_in_customer_name: None,
                walk_in_customer_phone: None,
                items: vec![InvoiceItemInput {
                    item_name: "Item".into(),
                    quantity: 1.0,
                    rate: 1000,
                }],
                paid_amount: 0,
                notes: None,
            },
        )
        .unwrap();
        assert_eq!(
            get_next_invoice_number(&conn, DEFAULT_LOCAL_USER_ID).unwrap(),
            "INV-0002"
        );
    }
}
