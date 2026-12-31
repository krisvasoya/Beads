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
        handle_http_request, spawn_deadline_test_server, spawn_dual_test_server,
        spawn_ephemeral_test_server, ConnectionTracker, BODY_READ_DEADLINE, HEADER_READ_DEADLINE,
        MAX_BODY_BYTES, MAX_CONCURRENT_CONNECTIONS, MAX_CONNECTIONS_PER_IP, MAX_SYNC_OPERATIONS,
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
    fn http_server_refuses_when_disabled_and_refuses_wrong_token() {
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
                        base_updated_at: Some(parsed.snapshot.customers[0].updated_at.clone()),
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

        // 2. Over MAX_BODY_BYTES -> 413 over live TCP (both Content-Length and chunked)
        let (addr, stop_flag) = spawn_ephemeral_test_server(Arc::clone(&conn));
        let oversized_len = MAX_BODY_BYTES + 128;
        let mut stream = TcpStream::connect(addr).expect("connect");
        stream
            .set_read_timeout(Some(std::time::Duration::from_secs(3)))
            .ok();
        let req_hdr = format!(
            "POST /v1/sync HTTP/1.1\r\nHost: localhost\r\nAuthorization: Bearer {token}\r\nContent-Length: {oversized_len}\r\nConnection: close\r\n\r\n"
        );
        stream.write_all(req_hdr.as_bytes()).unwrap();
        stream.flush().unwrap();
        let mut raw = String::new();
        let _ = stream.read_to_string(&mut raw);
        assert!(raw.starts_with("HTTP/1.1 413"), "expected 413 response, got: {raw}");

        // Also verify Transfer-Encoding: chunked exceeding MAX_BODY_BYTES returns 413
        let mut chunk_stream = TcpStream::connect(addr).expect("connect chunked");
        chunk_stream
            .set_read_timeout(Some(std::time::Duration::from_secs(5)))
            .ok();
        let chunk_hdr = format!(
            "POST /v1/sync HTTP/1.1\r\nHost: localhost\r\nAuthorization: Bearer {token}\r\nTransfer-Encoding: chunked\r\nConnection: close\r\n\r\n"
        );
        chunk_stream.write_all(chunk_hdr.as_bytes()).unwrap();
        let mut writer_clone = chunk_stream.try_clone().unwrap();
        let writer_handle = std::thread::spawn(move || {
            let payload = vec![b'a'; 65536];
            let frame_hdr = format!("{:x}\r\n", payload.len());
            let mut sent = 0usize;
            while sent <= MAX_BODY_BYTES + 65536 {
                if writer_clone.write_all(frame_hdr.as_bytes()).is_err()
                    || writer_clone.write_all(&payload).is_err()
                    || writer_clone.write_all(b"\r\n").is_err()
                {
                    break;
                }
                sent += payload.len();
            }
            let _ = writer_clone.write_all(b"0\r\n\r\n");
        });
        let mut chunk_raw = String::new();
        let _ = chunk_stream.read_to_string(&mut chunk_raw);
        let _ = writer_handle.join();
        assert!(
            chunk_raw.starts_with("HTTP/1.1 413"),
            "expected 413 chunked response, got: {chunk_raw}"
        );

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

        let c_del_base = retry_edit.snapshot.customers[0].updated_at.clone();
        let b_del_base = retry_edit.snapshot.buyers[0].updated_at.clone();
        let p_del_base = retry_edit.snapshot.products[0].updated_at.clone();
        let e_del_base = retry_edit.snapshot.expenses[0].updated_at.clone();

        // Delete all 4 with current baseUpdatedAt, then retry delete -> still Applied with 0 active rows
        let del_req = || SyncRequest {
            operations: vec![
                SyncOperationInput {
                    op_id: "dc".into(),
                    entity: "customer".into(),
                    action: "delete".into(),
                    entity_id: "c-edit".into(),
                    base_updated_at: Some(c_del_base.clone()),
                    payload: serde_json::json!({}),
                },
                SyncOperationInput {
                    op_id: "db".into(),
                    entity: "buyer".into(),
                    action: "delete".into(),
                    entity_id: "b-edit".into(),
                    base_updated_at: Some(b_del_base.clone()),
                    payload: serde_json::json!({}),
                },
                SyncOperationInput {
                    op_id: "dp".into(),
                    entity: "product".into(),
                    action: "delete".into(),
                    entity_id: "p-edit".into(),
                    base_updated_at: Some(p_del_base.clone()),
                    payload: serde_json::json!({}),
                },
                SyncOperationInput {
                    op_id: "de".into(),
                    entity: "expense".into(),
                    action: "delete".into(),
                    entity_id: "e-edit".into(),
                    base_updated_at: Some(e_del_base.clone()),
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

    #[test]
    fn unauthenticated_stalled_posts_fail_before_reading_body_and_do_not_block_ping() {
        let conn = Arc::new(Mutex::new(open_in_memory().expect("init db")));
        let token = {
            let guard = conn.lock().unwrap();
            set_sync_enabled(&guard, true).unwrap();
            pair_new_device(&guard, "Ping Phone").unwrap().token
        };
        let (addr, stop_flag) = spawn_ephemeral_test_server(Arc::clone(&conn));

        // Open 4 POST requests with NO token and an unfinished body (one per worker thread)
        let mut stalled_clients = Vec::new();
        for _ in 0..4 {
            let mut stream = TcpStream::connect(addr).expect("connect stalled unauth client");
            stream
                .set_read_timeout(Some(std::time::Duration::from_secs(2)))
                .ok();
            let req = "POST /v1/sync HTTP/1.1\r\nHost: localhost\r\nContent-Length: 4096\r\n\r\n{\"operations\":";
            stream.write_all(req.as_bytes()).unwrap();
            stream.flush().unwrap();
            stalled_clients.push(stream);
        }

        // Allow workers to accept all 4 unauthenticated POSTs before issuing GET /v1/ping
        std::thread::sleep(std::time::Duration::from_millis(80));

        let mut ping_stream = TcpStream::connect(addr).expect("connect valid ping client");
        ping_stream
            .set_read_timeout(Some(std::time::Duration::from_secs(2)))
            .unwrap();
        let ping_req = format!(
            "GET /v1/ping HTTP/1.1\r\nHost: localhost\r\nAuthorization: Bearer {token}\r\nConnection: close\r\n\r\n"
        );
        ping_stream.write_all(ping_req.as_bytes()).unwrap();
        ping_stream.shutdown(std::net::Shutdown::Write).ok();
        let mut ping_resp = String::new();
        ping_stream
            .read_to_string(&mut ping_resp)
            .expect("GET /v1/ping should not be blocked by unauthenticated stalled POSTs");
        assert!(
            ping_resp.starts_with("HTTP/1.1 200"),
            "expected 200 OK for GET /v1/ping, got: {ping_resp}"
        );
        assert!(ping_resp.contains("\"ok\":true"));

        // Each of the 4 stalled unauthenticated POSTs should already have received 401 without body drain
        for mut stalled in stalled_clients {
            let mut buf = [0u8; 256];
            let n = stalled.read(&mut buf).unwrap_or(0);
            let hdr = String::from_utf8_lossy(&buf[..n]);
            assert!(
                hdr.starts_with("HTTP/1.1 401"),
                "expected early 401 on stalled unauthenticated POST, got: {hdr}"
            );
        }

        stop_flag.store(true, Ordering::Relaxed);
    }

    #[test]
    fn deletes_require_base_updated_at_conflict_on_stale_and_allow_retries() {
        let mut conn = open_in_memory().expect("init db");
        set_sync_enabled(&conn, true).unwrap();

        let created = process_sync_request(
            &mut conn,
            SyncRequest {
                operations: vec![
                    SyncOperationInput {
                        op_id: "c-create".into(),
                        entity: "customer".into(),
                        action: "create".into(),
                        entity_id: "c-del-test".into(),
                        base_updated_at: None,
                        payload: serde_json::json!({ "name": "Cust One" }),
                    },
                    SyncOperationInput {
                        op_id: "b-create".into(),
                        entity: "buyer".into(),
                        action: "create".into(),
                        entity_id: "b-del-test".into(),
                        base_updated_at: None,
                        payload: serde_json::json!({ "name": "Buyer One" }),
                    },
                    SyncOperationInput {
                        op_id: "p-create".into(),
                        entity: "product".into(),
                        action: "create".into(),
                        entity_id: "p-del-test".into(),
                        base_updated_at: None,
                        payload: serde_json::json!({ "name": "Prod One", "unit": "PCS", "sellingRate": 1000 }),
                    },
                    SyncOperationInput {
                        op_id: "e-create".into(),
                        entity: "expense".into(),
                        action: "create".into(),
                        entity_id: "e-del-test".into(),
                        base_updated_at: None,
                        payload: serde_json::json!({ "expenseDate": "2026-12-31", "amount": 2500 }),
                    },
                ],
            },
        )
        .unwrap();

        let c_t0 = created.snapshot.customers[0].updated_at.clone();
        let b_t0 = created.snapshot.buyers[0].updated_at.clone();
        let p_t0 = created.snapshot.products[0].updated_at.clone();
        let e_t0 = created.snapshot.expenses[0].updated_at.clone();

        // 1. Delete without baseUpdatedAt must be rejected and keep all records
        let missing_base = process_sync_request(
            &mut conn,
            SyncRequest {
                operations: vec![
                    SyncOperationInput {
                        op_id: "del-c-none".into(),
                        entity: "customer".into(),
                        action: "delete".into(),
                        entity_id: "c-del-test".into(),
                        base_updated_at: None,
                        payload: serde_json::json!({}),
                    },
                    SyncOperationInput {
                        op_id: "del-b-none".into(),
                        entity: "buyer".into(),
                        action: "delete".into(),
                        entity_id: "b-del-test".into(),
                        base_updated_at: Some("   ".into()),
                        payload: serde_json::json!({}),
                    },
                    SyncOperationInput {
                        op_id: "del-p-none".into(),
                        entity: "product".into(),
                        action: "delete".into(),
                        entity_id: "p-del-test".into(),
                        base_updated_at: None,
                        payload: serde_json::json!({}),
                    },
                    SyncOperationInput {
                        op_id: "del-e-none".into(),
                        entity: "expense".into(),
                        action: "delete".into(),
                        entity_id: "e-del-test".into(),
                        base_updated_at: None,
                        payload: serde_json::json!({}),
                    },
                ],
            },
        )
        .unwrap();
        assert!(missing_base.results.iter().all(|r| r.status == SyncOpStatus::Rejected));
        assert_eq!(missing_base.snapshot.customers.len(), 1);
        assert_eq!(missing_base.snapshot.buyers.len(), 1);
        assert_eq!(missing_base.snapshot.products.len(), 1);
        assert_eq!(missing_base.snapshot.expenses.len(), 1);

        // Modify all 4 records on desktop so *_t0 becomes stale
        std::thread::sleep(std::time::Duration::from_millis(10));
        let edited = process_sync_request(
            &mut conn,
            SyncRequest {
                operations: vec![
                    SyncOperationInput {
                        op_id: "c-upd".into(),
                        entity: "customer".into(),
                        action: "update".into(),
                        entity_id: "c-del-test".into(),
                        base_updated_at: Some(c_t0.clone()),
                        payload: serde_json::json!({ "name": "Cust Updated" }),
                    },
                    SyncOperationInput {
                        op_id: "b-upd".into(),
                        entity: "buyer".into(),
                        action: "update".into(),
                        entity_id: "b-del-test".into(),
                        base_updated_at: Some(b_t0.clone()),
                        payload: serde_json::json!({ "name": "Buyer Updated" }),
                    },
                    SyncOperationInput {
                        op_id: "p-upd".into(),
                        entity: "product".into(),
                        action: "update".into(),
                        entity_id: "p-del-test".into(),
                        base_updated_at: Some(p_t0.clone()),
                        payload: serde_json::json!({ "name": "Prod Updated", "unit": "PCS", "sellingRate": 1500 }),
                    },
                    SyncOperationInput {
                        op_id: "e-upd".into(),
                        entity: "expense".into(),
                        action: "update".into(),
                        entity_id: "e-del-test".into(),
                        base_updated_at: Some(e_t0.clone()),
                        payload: serde_json::json!({ "expenseDate": "2026-12-31", "amount": 3500 }),
                    },
                ],
            },
        )
        .unwrap();
        let c_t1 = edited.snapshot.customers[0].updated_at.clone();
        let b_t1 = edited.snapshot.buyers[0].updated_at.clone();
        let p_t1 = edited.snapshot.products[0].updated_at.clone();
        let e_t1 = edited.snapshot.expenses[0].updated_at.clone();

        // 2. Delete with stale *_t0 must return Conflict and keep all 4 records
        let stale_delete = process_sync_request(
            &mut conn,
            SyncRequest {
                operations: vec![
                    SyncOperationInput {
                        op_id: "del-c-stale".into(),
                        entity: "customer".into(),
                        action: "delete".into(),
                        entity_id: "c-del-test".into(),
                        base_updated_at: Some(c_t0),
                        payload: serde_json::json!({}),
                    },
                    SyncOperationInput {
                        op_id: "del-b-stale".into(),
                        entity: "buyer".into(),
                        action: "delete".into(),
                        entity_id: "b-del-test".into(),
                        base_updated_at: Some(b_t0),
                        payload: serde_json::json!({}),
                    },
                    SyncOperationInput {
                        op_id: "del-p-stale".into(),
                        entity: "product".into(),
                        action: "delete".into(),
                        entity_id: "p-del-test".into(),
                        base_updated_at: Some(p_t0),
                        payload: serde_json::json!({}),
                    },
                    SyncOperationInput {
                        op_id: "del-e-stale".into(),
                        entity: "expense".into(),
                        action: "delete".into(),
                        entity_id: "e-del-test".into(),
                        base_updated_at: Some(e_t0),
                        payload: serde_json::json!({}),
                    },
                ],
            },
        )
        .unwrap();
        assert!(stale_delete.results.iter().all(|r| r.status == SyncOpStatus::Conflict));
        assert_eq!(stale_delete.snapshot.customers.len(), 1);
        assert_eq!(stale_delete.snapshot.buyers.len(), 1);
        assert_eq!(stale_delete.snapshot.products.len(), 1);
        assert_eq!(stale_delete.snapshot.expenses.len(), 1);

        // 3. Delete with current *_t1 succeeds, and retrying the same delete still succeeds
        let fresh_del = || SyncRequest {
            operations: vec![
                SyncOperationInput {
                    op_id: "del-c-ok".into(),
                    entity: "customer".into(),
                    action: "delete".into(),
                    entity_id: "c-del-test".into(),
                    base_updated_at: Some(c_t1.clone()),
                    payload: serde_json::json!({}),
                },
                SyncOperationInput {
                    op_id: "del-b-ok".into(),
                    entity: "buyer".into(),
                    action: "delete".into(),
                    entity_id: "b-del-test".into(),
                    base_updated_at: Some(b_t1.clone()),
                    payload: serde_json::json!({}),
                },
                SyncOperationInput {
                    op_id: "del-p-ok".into(),
                    entity: "product".into(),
                    action: "delete".into(),
                    entity_id: "p-del-test".into(),
                    base_updated_at: Some(p_t1.clone()),
                    payload: serde_json::json!({}),
                },
                SyncOperationInput {
                    op_id: "del-e-ok".into(),
                    entity: "expense".into(),
                    action: "delete".into(),
                    entity_id: "e-del-test".into(),
                    base_updated_at: Some(e_t1.clone()),
                    payload: serde_json::json!({}),
                },
            ],
        };
        let del_first = process_sync_request(&mut conn, fresh_del()).unwrap();
        assert!(del_first.results.iter().all(|r| r.status == SyncOpStatus::Applied));
        assert_eq!(del_first.snapshot.customers.len(), 0);
        assert_eq!(del_first.snapshot.buyers.len(), 0);
        assert_eq!(del_first.snapshot.products.len(), 0);
        assert_eq!(del_first.snapshot.expenses.len(), 0);

        let del_retry = process_sync_request(&mut conn, fresh_del()).unwrap();
        assert!(del_retry.results.iter().all(|r| r.status == SyncOpStatus::Applied));
        assert_eq!(del_retry.snapshot.customers.len(), 0);
        assert_eq!(del_retry.snapshot.buyers.len(), 0);
        assert_eq!(del_retry.snapshot.products.len(), 0);
        assert_eq!(del_retry.snapshot.expenses.len(), 0);
    }

    #[test]
    fn connection_tracker_enforces_64_global_and_4_per_ip_caps() {
        assert_eq!(MAX_CONCURRENT_CONNECTIONS, 64);
        assert_eq!(MAX_CONNECTIONS_PER_IP, 4);
        assert_eq!(HEADER_READ_DEADLINE, std::time::Duration::from_secs(5));
        assert_eq!(BODY_READ_DEADLINE, std::time::Duration::from_secs(15));

        let tracker = ConnectionTracker::new();
        let mut guards = Vec::new();

        // Fill 16 distinct IPs x 4 connections = 64 total
        for ip_last in 1..=16u8 {
            let ip = std::net::IpAddr::V4(std::net::Ipv4Addr::new(10, 0, 0, ip_last));
            for _ in 0..4 {
                guards.push(
                    tracker
                        .try_acquire(ip)
                        .expect("slot within 4/IP and 64 global cap"),
                );
            }
            // 5th connection from same IP must be refused
            assert!(tracker.try_acquire(ip).is_none());
        }
        assert_eq!(tracker.active_total(), 64);

        // 65th connection even from a fresh IP must be refused
        let extra_ip = std::net::IpAddr::V4(std::net::Ipv4Addr::new(10, 0, 0, 99));
        assert!(tracker.try_acquire(extra_ip).is_none());

        // Dropping one guard frees both total and that IP's slot
        guards.pop();
        assert_eq!(tracker.active_total(), 63);
        assert!(tracker.try_acquire(extra_ip).is_some());
    }

    #[test]
    fn four_silent_connections_hit_per_ip_cap_and_ping_returns_200_quickly() {
        let conn = Arc::new(Mutex::new(open_in_memory().expect("init db")));
        let token = {
            let guard = conn.lock().unwrap();
            set_sync_enabled(&guard, true).unwrap();
            pair_new_device(&guard, "Valid Phone").unwrap().token
        };
        let (addr_v4, addr_v6, stop_flag) = spawn_dual_test_server(Arc::clone(&conn));

        // Open 4 completely silent connections from 127.0.0.1 (0 bytes sent)
        let mut silent_clients = Vec::new();
        for _ in 0..4 {
            let stream = TcpStream::connect(addr_v4).expect("connect silent client");
            silent_clients.push(stream);
        }
        std::thread::sleep(std::time::Duration::from_millis(60));

        // 5th connection from the same IP (127.0.0.1) is capped at 4 per IP -> 503
        let (fifth_status, _) = http_call(
            addr_v4,
            &format!(
                "GET /v1/ping HTTP/1.1\r\nHost: localhost\r\nAuthorization: Bearer {token}\r\nConnection: close\r\n\r\n"
            ),
        );
        assert_eq!(fifth_status, 503);

        // A valid GET /v1/ping from another peer IP (::1) must return 200 quickly
        let start = std::time::Instant::now();
        let (ping_status, ping_body) = http_call(
            addr_v6,
            &format!(
                "GET /v1/ping HTTP/1.1\r\nHost: localhost\r\nAuthorization: Bearer {token}\r\nConnection: close\r\n\r\n"
            ),
        );
        assert_eq!(ping_status, 200);
        assert!(ping_body.contains("\"ok\":true"));
        assert!(
            start.elapsed() < std::time::Duration::from_secs(1),
            "GET /v1/ping took too long: {:?}",
            start.elapsed()
        );

        drop(silent_clients);
        stop_flag.store(true, Ordering::Relaxed);
    }

    #[test]
    fn four_trickled_header_connections_do_not_block_ping() {
        let conn = Arc::new(Mutex::new(open_in_memory().expect("init db")));
        let token = {
            let guard = conn.lock().unwrap();
            set_sync_enabled(&guard, true).unwrap();
            pair_new_device(&guard, "Ping Phone").unwrap().token
        };
        let (addr_v4, addr_v6, stop_flag) = spawn_dual_test_server(Arc::clone(&conn));

        // Spawn 4 clients trickling 1 header byte every 40ms with no CRLF termination
        let stop_trickle = Arc::new(std::sync::atomic::AtomicBool::new(false));
        let mut trickle_handles = Vec::new();
        for _ in 0..4 {
            let stop_c = Arc::clone(&stop_trickle);
            trickle_handles.push(std::thread::spawn(move || {
                if let Ok(mut s) = TcpStream::connect(addr_v4) {
                    let bytes = b"POST /v1/sync HTTP/1.1\r\nHost: slow-client";
                    for &b in bytes {
                        if stop_c.load(Ordering::Relaxed) || s.write_all(&[b]).is_err() {
                            break;
                        }
                        let _ = s.flush();
                        std::thread::sleep(std::time::Duration::from_millis(40));
                    }
                    while !stop_c.load(Ordering::Relaxed) {
                        std::thread::sleep(std::time::Duration::from_millis(20));
                    }
                }
            }));
        }

        std::thread::sleep(std::time::Duration::from_millis(80));

        // Valid GET /v1/ping on another peer IP returns 200 immediately despite trickling sockets
        let start = std::time::Instant::now();
        let (ping_status, ping_body) = http_call(
            addr_v6,
            &format!(
                "GET /v1/ping HTTP/1.1\r\nHost: localhost\r\nAuthorization: Bearer {token}\r\nConnection: close\r\n\r\n"
            ),
        );
        assert_eq!(ping_status, 200);
        assert!(ping_body.contains("\"ok\":true"));
        assert!(
            start.elapsed() < std::time::Duration::from_secs(1),
            "GET /v1/ping took too long: {:?}",
            start.elapsed()
        );

        stop_trickle.store(true, Ordering::Relaxed);
        stop_flag.store(true, Ordering::Relaxed);
        for h in trickle_handles {
            let _ = h.join();
        }
    }

    #[test]
    fn total_header_and_body_deadlines_reject_slowloris_trickle() {
        let conn = Arc::new(Mutex::new(open_in_memory().expect("init db")));
        let token = {
            let guard = conn.lock().unwrap();
            set_sync_enabled(&guard, true).unwrap();
            pair_new_device(&guard, "Deadline Phone").unwrap().token
        };
        let (addr, stop_flag) = spawn_deadline_test_server(
            Arc::clone(&conn),
            std::time::Duration::from_millis(200),
            std::time::Duration::from_millis(200),
        );

        // 1. Trickled headers: 1 byte every 35ms (well below 200ms per-read!) must fail at total 200ms header deadline
        let mut hdr_stream = TcpStream::connect(addr).expect("connect hdr trickle");
        hdr_stream
            .set_read_timeout(Some(std::time::Duration::from_secs(2)))
            .ok();
        let mut hdr_writer = hdr_stream.try_clone().unwrap();
        let hdr_handle = std::thread::spawn(move || {
            for &b in b"GET /v1/ping HTTP/1.1\r\nHost: slow\r\n\r\n" {
                if hdr_writer.write_all(&[b]).is_err() || hdr_writer.flush().is_err() {
                    break;
                }
                std::thread::sleep(std::time::Duration::from_millis(35));
            }
        });
        let mut hdr_resp = String::new();
        let _ = hdr_stream.read_to_string(&mut hdr_resp);
        let _ = hdr_handle.join();
        assert!(
            hdr_resp.starts_with("HTTP/1.1 408"),
            "expected 408 on trickled headers exceeding total deadline, got: {hdr_resp}"
        );

        // 2. Trickled body: complete headers, then trickle 1 body byte every 35ms -> 408 at total 200ms body deadline
        let mut body_stream = TcpStream::connect(addr).expect("connect body trickle");
        body_stream
            .set_read_timeout(Some(std::time::Duration::from_secs(2)))
            .ok();
        let valid_headers = format!(
            "POST /v1/sync HTTP/1.1\r\nHost: localhost\r\nAuthorization: Bearer {token}\r\nContent-Length: 500\r\nConnection: close\r\n\r\n"
        );
        body_stream.write_all(valid_headers.as_bytes()).unwrap();
        body_stream.flush().unwrap();
        let mut body_writer = body_stream.try_clone().unwrap();
        let body_handle = std::thread::spawn(move || {
            for _ in 0..20 {
                if body_writer.write_all(b"{").is_err() || body_writer.flush().is_err() {
                    break;
                }
                std::thread::sleep(std::time::Duration::from_millis(35));
            }
        });
        let mut body_resp = String::new();
        let _ = body_stream.read_to_string(&mut body_resp);
        let _ = body_handle.join();
        assert!(
            body_resp.starts_with("HTTP/1.1 408"),
            "expected 408 on trickled body exceeding total deadline, got: {body_resp}"
        );

        stop_flag.store(true, Ordering::Relaxed);
    }
}
