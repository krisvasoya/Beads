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
    use super::server::{
        handle_http_request, spawn_ephemeral_test_server, MAX_BODY_BYTES, MAX_SYNC_OPERATIONS,
    };
    use crate::db::backup::{create_verified_backup, restore_backup_from_file};
    use crate::db::commands::{
        create_invoice, get_next_invoice_number, CreateInvoiceInput, InvoiceItemInput,
    };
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

    #[test]
    fn sync_server_limits_body_size_and_operation_count() {
        let conn = Arc::new(Mutex::new(open_in_memory().expect("init db")));
        let token = {
            let guard = conn.lock().unwrap();
            set_sync_enabled(&guard, true).unwrap();
            pair_new_device(&guard, "Phone A").unwrap().token
        };

        // 1. Over MAX_SYNC_OPERATIONS -> 400
        let too_many: Vec<serde_json::Value> = (0..=MAX_SYNC_OPERATIONS)
            .map(|i| {
                serde_json::json!({
                    "opId": format!("op-{i}"),
                    "entity": "expense",
                    "action": "create",
                    "entityId": format!("exp-{i}"),
                    "payload": { "expenseDate": "2026-12-31", "amount": 100 }
                })
            })
            .collect();
        let body = serde_json::json!({ "operations": too_many }).to_string();
        let mut guard = conn.lock().unwrap();
        let reply_ops = handle_http_request(
            "POST",
            "/v1/sync",
            Some(&format!("Bearer {token}")),
            &body,
            &mut guard,
        );
        assert_eq!(reply_ops.status, 400);
        assert!(reply_ops.body.contains("Too many operations"));
        drop(guard);

        // 2. Over MAX_BODY_BYTES -> 413 over live TCP
        let (addr, stop_flag) = spawn_ephemeral_test_server(Arc::clone(&conn));
        let oversized_len = MAX_BODY_BYTES + 128;
        let mut stream = TcpStream::connect(addr).expect("connect");
        let req_hdr = format!(
            "POST /v1/sync HTTP/1.1\r\nHost: localhost\r\nAuthorization: Bearer {token}\r\nContent-Length: {oversized_len}\r\nConnection: close\r\n\r\n"
        );
        stream.write_all(req_hdr.as_bytes()).unwrap();
        let chunk = vec![b'a'; 65536];
        let mut remaining = oversized_len;
        while remaining > 0 {
            let take = remaining.min(chunk.len());
            if stream.write_all(&chunk[..take]).is_err() {
                break;
            }
            remaining -= take;
        }
        stream.shutdown(std::net::Shutdown::Write).ok();
        let mut raw = String::new();
        stream.read_to_string(&mut raw).unwrap();
        assert!(raw.starts_with("HTTP/1.1 413"));

        stop_flag.store(true, Ordering::Relaxed);
    }

    #[test]
    fn slow_stalled_client_does_not_block_other_sync_requests() {
        let conn = Arc::new(Mutex::new(open_in_memory().expect("init db")));
        let token = {
            let guard = conn.lock().unwrap();
            set_sync_enabled(&guard, true).unwrap();
            pair_new_device(&guard, "Fast Phone").unwrap().token
        };
        let (addr, stop_flag) = spawn_ephemeral_test_server(Arc::clone(&conn));

        // Client 1 opens POST /v1/sync claiming 4096 bytes and stalls without sending body
        let mut stalled = TcpStream::connect(addr).expect("connect stalled client");
        let stalled_req = format!(
            "POST /v1/sync HTTP/1.1\r\nHost: localhost\r\nAuthorization: Bearer {token}\r\nContent-Length: 4096\r\n\r\n{{\"operations\":"
        );
        stalled.write_all(stalled_req.as_bytes()).unwrap();
        stalled.flush().unwrap();

        // Client 2 sends GET /v1/ping while Client 1 is still stalled -> succeeds cleanly!
        let mut fast = TcpStream::connect(addr).expect("connect fast client");
        fast.set_read_timeout(Some(std::time::Duration::from_secs(2)))
            .unwrap();
        let fast_req = format!(
            "GET /v1/ping HTTP/1.1\r\nHost: localhost\r\nAuthorization: Bearer {token}\r\nConnection: close\r\n\r\n"
        );
        fast.write_all(fast_req.as_bytes()).unwrap();
        fast.shutdown(std::net::Shutdown::Write).ok();
        let mut fast_resp = String::new();
        fast.read_to_string(&mut fast_resp).unwrap();
        assert!(fast_resp.starts_with("HTTP/1.1 200"));
        assert!(fast_resp.contains("\"ok\":true"));

        drop(stalled);
        stop_flag.store(true, Ordering::Relaxed);
    }

    #[test]
    fn retrying_edits_and_deletes_after_lost_response_is_idempotent_and_lock_or_revoke_behave_as_documented() {
        let mut conn = open_in_memory().expect("init db");
        set_sync_enabled(&conn, true).unwrap();
        let device = pair_new_device(&conn, "Counter").unwrap();
        let token = device.token.clone();

        // Create then edit customer, buyer, product, expense, and verify retrying edit & delete returns Applied
        let setup_res = process_sync_request(
            &mut conn,
            SyncRequest {
                operations: vec![
                    SyncOperationInput {
                        op_id: "c1".into(),
                        entity: "customer".into(),
                        action: "create".into(),
                        entity_id: "c-edit".into(),
                        base_updated_at: None,
                        payload: serde_json::json!({ "name": "Old Cust" }),
                    },
                    SyncOperationInput {
                        op_id: "b1".into(),
                        entity: "buyer".into(),
                        action: "create".into(),
                        entity_id: "b-edit".into(),
                        base_updated_at: None,
                        payload: serde_json::json!({ "name": "Old Buyer" }),
                    },
                    SyncOperationInput {
                        op_id: "p1".into(),
                        entity: "product".into(),
                        action: "create".into(),
                        entity_id: "p-edit".into(),
                        base_updated_at: None,
                        payload: serde_json::json!({ "name": "Beads", "unit": "PCS", "sellingRate": 1000 }),
                    },
                    SyncOperationInput {
                        op_id: "e1".into(),
                        entity: "expense".into(),
                        action: "create".into(),
                        entity_id: "e-edit".into(),
                        base_updated_at: None,
                        payload: serde_json::json!({ "expenseDate": "2026-12-31", "amount": 5000 }),
                    },
                ],
            },
        )
        .unwrap();

        let c_base = setup_res.snapshot.customers[0].updated_at.clone();
        let b_base = setup_res.snapshot.buyers[0].updated_at.clone();
        let p_base = setup_res.snapshot.products[0].updated_at.clone();
        let e_base = setup_res.snapshot.expenses[0].updated_at.clone();

        let edit_req = || SyncRequest {
            operations: vec![
                SyncOperationInput {
                    op_id: "cu".into(),
                    entity: "customer".into(),
                    action: "update".into(),
                    entity_id: "c-edit".into(),
                    base_updated_at: Some(c_base.clone()),
                    payload: serde_json::json!({ "name": "New Cust" }),
                },
                SyncOperationInput {
                    op_id: "bu".into(),
                    entity: "buyer".into(),
                    action: "update".into(),
                    entity_id: "b-edit".into(),
                    base_updated_at: Some(b_base.clone()),
                    payload: serde_json::json!({ "name": "New Buyer" }),
                },
                SyncOperationInput {
                    op_id: "pu".into(),
                    entity: "product".into(),
                    action: "update".into(),
                    entity_id: "p-edit".into(),
                    base_updated_at: Some(p_base.clone()),
                    payload: serde_json::json!({ "name": "Beads XL", "unit": "PCS", "sellingRate": 1200 }),
                },
                SyncOperationInput {
                    op_id: "eu".into(),
                    entity: "expense".into(),
                    action: "update".into(),
                    entity_id: "e-edit".into(),
                    base_updated_at: Some(e_base.clone()),
                    payload: serde_json::json!({ "expenseDate": "2026-12-31", "amount": 7500 }),
                },
            ],
        };

        let first_edit = process_sync_request(&mut conn, edit_req()).unwrap();
        assert!(first_edit.results.iter().all(|r| r.status == SyncOpStatus::Applied));

        // Retry exact same edit after response was lost -> still Applied (values match)
        let retry_edit = process_sync_request(&mut conn, edit_req()).unwrap();
        assert!(retry_edit.results.iter().all(|r| r.status == SyncOpStatus::Applied));

        // Delete all 4, then retry delete -> still Applied with 0 active rows
        let del_req = || SyncRequest {
            operations: vec![
                SyncOperationInput {
                    op_id: "dc".into(),
                    entity: "customer".into(),
                    action: "delete".into(),
                    entity_id: "c-edit".into(),
                    base_updated_at: None,
                    payload: serde_json::json!({}),
                },
                SyncOperationInput {
                    op_id: "db".into(),
                    entity: "buyer".into(),
                    action: "delete".into(),
                    entity_id: "b-edit".into(),
                    base_updated_at: None,
                    payload: serde_json::json!({}),
                },
                SyncOperationInput {
                    op_id: "dp".into(),
                    entity: "product".into(),
                    action: "delete".into(),
                    entity_id: "p-edit".into(),
                    base_updated_at: None,
                    payload: serde_json::json!({}),
                },
                SyncOperationInput {
                    op_id: "de".into(),
                    entity: "expense".into(),
                    action: "delete".into(),
                    entity_id: "e-edit".into(),
                    base_updated_at: None,
                    payload: serde_json::json!({}),
                },
            ],
        };
        let del1 = process_sync_request(&mut conn, del_req()).unwrap();
        let del2 = process_sync_request(&mut conn, del_req()).unwrap();
        assert!(del1.results.iter().all(|r| r.status == SyncOpStatus::Applied));
        assert!(del2.results.iter().all(|r| r.status == SyncOpStatus::Applied));
        assert_eq!(del2.snapshot.customers.len(), 0);

        // UI App Lock (local_app_lock_enabled) leaves LAN sync active when mobile_sync_enabled is true;
        // turning sync off or revoking token takes effect immediately on the very next HTTP call.
        conn.execute(
            "INSERT OR REPLACE INTO app_preferences (key, value) VALUES ('local_app_lock_enabled', 'true')",
            [],
        )
        .unwrap();
        let ping_while_locked = handle_http_request(
            "GET",
            "/v1/ping",
            Some(&format!("Bearer {token}")),
            "",
            &mut conn,
        );
        assert_eq!(ping_while_locked.status, 200);

        set_sync_enabled(&conn, false).unwrap();
        let ping_disabled = handle_http_request(
            "GET",
            "/v1/ping",
            Some(&format!("Bearer {token}")),
            "",
            &mut conn,
        );
        assert_eq!(ping_disabled.status, 503);
        assert!(!ping_disabled.body.contains(&token));

        set_sync_enabled(&conn, true).unwrap();
        revoke_device(&conn, &device.device.id).unwrap();
        let ping_revoked = handle_http_request(
            "GET",
            "/v1/ping",
            Some(&format!("Bearer {token}")),
            "",
            &mut conn,
        );
        assert_eq!(ping_revoked.status, 401);
        assert!(!ping_revoked.body.contains(&token));
    }

    #[test]
    fn backup_restore_revokes_paired_phones_and_disables_sync_on_temp_db() {
        let mut conn = open_in_memory().expect("init temp db");
        set_sync_enabled(&conn, true).unwrap();
        let old_phone = pair_new_device(&conn, "Old Phone Before Backup").unwrap();

        let temp_dir = std::env::temp_dir().join(format!(
            "shayona_sync_restore_test_{}",
            uuid::Uuid::new_v4()
        ));
        let backup_record =
            create_verified_backup(&conn, None, &temp_dir, "MANUAL").unwrap();

        // Pair another phone after taking backup, then restore older backup
        let newer_phone = pair_new_device(&conn, "Phone After Backup").unwrap();
        let _ = restore_backup_from_file(
            &mut conn,
            std::path::Path::new(&backup_record.backup_path),
            &temp_dir,
        )
        .unwrap();

        // Sync is disabled (503) AND both pre-backup & post-backup tokens are revoked (401 when re-enabled)
        let ping_after_restore = handle_http_request(
            "GET",
            "/v1/ping",
            Some(&format!("Bearer {}", old_phone.token)),
            "",
            &mut conn,
        );
        assert_eq!(ping_after_restore.status, 503);

        set_sync_enabled(&conn, true).unwrap();
        assert_eq!(
            handle_http_request(
                "GET",
                "/v1/ping",
                Some(&format!("Bearer {}", old_phone.token)),
                "",
                &mut conn,
            )
            .status,
            401
        );
        assert_eq!(
            handle_http_request(
                "GET",
                "/v1/ping",
                Some(&format!("Bearer {}", newer_phone.token)),
                "",
                &mut conn,
            )
            .status,
            401
        );

        let _ = std::fs::remove_dir_all(&temp_dir);
    }
}
