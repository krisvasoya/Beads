use chrono::Utc;
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use tauri::State;
use uuid::Uuid;

use super::{
    commands::{get_preference, set_preference},
    crypto_local::{constant_time_eq, hash_pin_pbkdf2},
    DbState,
};

const APP_LOCK_PREF_KEY: &str = "local_app_lock_enabled";
const LOCKOUT_PREF_KEY: &str = "auth_lockout_state";
const MAX_FAILED_ATTEMPTS: u32 = 5;
const LOCKOUT_SECONDS: i64 = 30;

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
struct AuthLockoutState {
    failed_attempts: u32,
    locked_until_epoch: i64,
}

fn read_lockout_state(conn: &Connection) -> AuthLockoutState {
    get_preference(conn, LOCKOUT_PREF_KEY)
        .ok()
        .flatten()
        .and_then(|raw| serde_json::from_str::<AuthLockoutState>(&raw).ok())
        .unwrap_or_default()
}

fn write_lockout_state(conn: &Connection, state: &AuthLockoutState) {
    if let Ok(json) = serde_json::to_string(state) {
        let _ = set_preference(conn, LOCKOUT_PREF_KEY, &json);
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalOperatorInfo {
    pub id: String,
    pub username: String,
    pub display_name: String,
    pub role: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalAuthStatus {
    pub app_lock_enabled: bool,
    pub has_owner: bool,
    pub operators: Vec<LocalOperatorInfo>,
}

fn validate_pin_or_password(secret: &str) -> Result<String, String> {
    let trimmed = secret.trim();
    if trimmed.len() < 4 {
        return Err("PIN / Password must be at least 4 characters.".to_string());
    }
    if trimmed.len() > 64 {
        return Err("PIN / Password cannot exceed 64 characters.".to_string());
    }
    Ok(trimmed.to_string())
}

fn list_active_operators(conn: &Connection) -> Result<Vec<LocalOperatorInfo>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT id, username, display_name, role, created_at
             FROM local_operators
             WHERE is_active = 1
             ORDER BY CASE WHEN role = 'OWNER' THEN 0 ELSE 1 END, created_at ASC",
        )
        .map_err(|e| format!("Failed to query local operators: {e}"))?;

    let rows = stmt
        .query_map([], |r| {
            Ok(LocalOperatorInfo {
                id: r.get(0)?,
                username: r.get(1)?,
                display_name: r.get(2)?,
                role: r.get(3)?,
                created_at: r.get(4)?,
            })
        })
        .map_err(|e| format!("Failed to map local operator: {e}"))?;

    rows.collect::<Result<Vec<_>, _>>()
        .map_err(|e| format!("Failed to collect local operators: {e}"))
}

pub fn get_auth_status(conn: &Connection) -> Result<LocalAuthStatus, String> {
    let lock_pref = get_preference(conn, APP_LOCK_PREF_KEY)?;
    let operators = list_active_operators(conn)?;
    let has_owner = operators.iter().any(|op| op.role == "OWNER");
    let app_lock_enabled = lock_pref.as_deref() == Some("1") && has_owner;

    Ok(LocalAuthStatus {
        app_lock_enabled,
        has_owner,
        operators,
    })
}

fn generate_salt_hex() -> String {
    format!("{}{}", Uuid::new_v4().simple(), Uuid::new_v4().simple())
}

fn verify_operator_secret(conn: &Connection, operator_id: &str, secret: &str) -> Result<LocalOperatorInfo, String> {
    let row = conn
        .query_row(
            "SELECT id, username, display_name, role, pin_salt, pin_hash, created_at
             FROM local_operators
             WHERE id = ?1 AND is_active = 1",
            [operator_id],
            |r| {
                Ok((
                    LocalOperatorInfo {
                        id: r.get(0)?,
                        username: r.get(1)?,
                        display_name: r.get(2)?,
                        role: r.get(3)?,
                        created_at: r.get(6)?,
                    },
                    r.get::<_, String>(4)?,
                    r.get::<_, String>(5)?,
                ))
            },
        )
        .optional()
        .map_err(|e| format!("Failed to verify operator: {e}"))?
        .ok_or_else(|| "Invalid PIN or password.".to_string())?;

    let (info, salt, stored_hash) = row;
    let candidate = hash_pin_pbkdf2(secret.trim(), &salt);
    if !constant_time_eq(candidate.as_bytes(), stored_hash.as_bytes()) {
        return Err("Invalid PIN or password.".to_string());
    }
    Ok(info)
}

fn verify_any_owner_secret(conn: &Connection, owner_secret: &str) -> Result<LocalOperatorInfo, String> {
    let mut stmt = conn
        .prepare(
            "SELECT id, username, display_name, role, pin_salt, pin_hash, created_at
             FROM local_operators
             WHERE role = 'OWNER' AND is_active = 1",
        )
        .map_err(|e| format!("Failed to query owner credentials: {e}"))?;

    let rows = stmt
        .query_map([], |r| {
            Ok((
                LocalOperatorInfo {
                    id: r.get(0)?,
                    username: r.get(1)?,
                    display_name: r.get(2)?,
                    role: r.get(3)?,
                    created_at: r.get(6)?,
                },
                r.get::<_, String>(4)?,
                r.get::<_, String>(5)?,
            ))
        })
        .map_err(|e| format!("Failed to read owner row: {e}"))?;

    let trimmed = owner_secret.trim();
    for item in rows {
        let (info, salt, stored_hash) = item.map_err(|e| format!("Owner read error: {e}"))?;
        let candidate = hash_pin_pbkdf2(trimmed, &salt);
        if constant_time_eq(candidate.as_bytes(), stored_hash.as_bytes()) {
            return Ok(info);
        }
    }

    Err("Owner PIN / password verification failed.".to_string())
}

pub fn enable_app_lock(
    conn: &mut Connection,
    display_name: &str,
    pin_or_password: &str,
) -> Result<LocalAuthStatus, String> {
    let name = display_name.trim();
    if name.len() < 2 {
        return Err("Operator display name must be at least 2 characters.".to_string());
    }
    let secret = validate_pin_or_password(pin_or_password)?;
    let now = Utc::now().to_rfc3339();
    let salt = generate_salt_hex();
    let hash = hash_pin_pbkdf2(&secret, &salt);

    let tx = conn
        .transaction()
        .map_err(|e| format!("Failed to start app lock transaction: {e}"))?;

    let existing_owner_id: Option<String> = tx
        .query_row(
            "SELECT id FROM local_operators WHERE role = 'OWNER' AND is_active = 1 LIMIT 1",
            [],
            |r| r.get(0),
        )
        .optional()
        .map_err(|e| format!("Failed to check existing owner: {e}"))?;

    if let Some(oid) = existing_owner_id {
        tx.execute(
            "UPDATE local_operators
             SET display_name = ?1, pin_salt = ?2, pin_hash = ?3, updated_at = ?4
             WHERE id = ?5",
            params![name, salt, hash, now, oid],
        )
        .map_err(|e| format!("Failed to update owner lock credentials: {e}"))?;
    } else {
        let id = Uuid::new_v4().to_string();
        tx.execute(
            "INSERT INTO local_operators (id, username, display_name, role, pin_salt, pin_hash, is_active, created_at, updated_at)
             VALUES (?1, 'owner', ?2, 'OWNER', ?3, ?4, 1, ?5, ?6)",
            params![id, name, salt, hash, now, now],
        )
        .map_err(|e| format!("Failed to create owner operator: {e}"))?;
    }

    tx.execute(
        "INSERT INTO app_preferences (key, value) VALUES (?1, '1')
         ON CONFLICT(key) DO UPDATE SET value = '1'",
        [APP_LOCK_PREF_KEY],
    )
    .map_err(|e| format!("Failed to enable app lock preference: {e}"))?;

    tx.commit()
        .map_err(|e| format!("Failed to commit app lock configuration: {e}"))?;

    get_auth_status(conn)
}

pub fn disable_app_lock(conn: &mut Connection, owner_pin: &str) -> Result<LocalAuthStatus, String> {
    verify_any_owner_secret(conn, owner_pin)?;
    set_preference(conn, APP_LOCK_PREF_KEY, "0")?;
    get_auth_status(conn)
}

pub fn verify_unlock(
    conn: &Connection,
    operator_id: Option<String>,
    pin_or_password: &str,
) -> Result<LocalOperatorInfo, String> {
    let status = get_auth_status(conn)?;
    if !status.app_lock_enabled {
        return Ok(LocalOperatorInfo {
            id: "local-owner-default".to_string(),
            username: "owner".to_string(),
            display_name: "Shop Owner".to_string(),
            role: "OWNER".to_string(),
            created_at: Utc::now().to_rfc3339(),
        });
    }

    let now_epoch = Utc::now().timestamp();
    let mut lockout = read_lockout_state(conn);
    if lockout.locked_until_epoch > now_epoch {
        let remaining = lockout.locked_until_epoch - now_epoch;
        return Err(format!(
            "Too many failed PIN attempts. Wait {remaining} seconds before trying again."
        ));
    }

    let result = if let Some(op_id) = operator_id.filter(|s| !s.trim().is_empty()) {
        verify_operator_secret(conn, &op_id, pin_or_password)
    } else {
        verify_any_owner_secret(conn, pin_or_password)
            .map_err(|_| "Invalid PIN or password.".to_string())
    };

    match result {
        Ok(info) => {
            if lockout.failed_attempts > 0 || lockout.locked_until_epoch > 0 {
                write_lockout_state(conn, &AuthLockoutState::default());
            }
            Ok(info)
        }
        Err(_) => {
            lockout.failed_attempts = lockout.failed_attempts.saturating_add(1);
            if lockout.failed_attempts >= MAX_FAILED_ATTEMPTS {
                lockout.locked_until_epoch = now_epoch + LOCKOUT_SECONDS;
                lockout.failed_attempts = 0;
                write_lockout_state(conn, &lockout);
                return Err(format!(
                    "Too many failed PIN attempts. Wait {LOCKOUT_SECONDS} seconds before trying again."
                ));
            }
            write_lockout_state(conn, &lockout);
            Err("Invalid PIN or password.".to_string())
        }
    }
}

pub fn create_local_operator(
    conn: &mut Connection,
    owner_pin: &str,
    display_name: &str,
    role: &str,
    pin_or_password: &str,
) -> Result<LocalAuthStatus, String> {
    verify_any_owner_secret(conn, owner_pin)?;
    let name = display_name.trim();
    if name.len() < 2 {
        return Err("Operator name must be at least 2 characters.".to_string());
    }
    let normalized_role = role.trim().to_uppercase();
    if normalized_role != "OWNER" && normalized_role != "STAFF" {
        return Err("Role must be OWNER or STAFF.".to_string());
    }
    let secret = validate_pin_or_password(pin_or_password)?;

    let slug: String = name
        .to_lowercase()
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() { c } else { '-' })
        .collect();
    let username = format!("{}-{}", slug.trim_matches('-'), &Uuid::new_v4().simple().to_string()[..6]);
    let id = Uuid::new_v4().to_string();
    let salt = generate_salt_hex();
    let hash = hash_pin_pbkdf2(&secret, &salt);
    let now = Utc::now().to_rfc3339();

    conn.execute(
        "INSERT INTO local_operators (id, username, display_name, role, pin_salt, pin_hash, is_active, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, 1, ?7, ?8)",
        params![id, username, name, normalized_role, salt, hash, now, now],
    )
    .map_err(|e| format!("Failed to create local operator: {e}"))?;

    get_auth_status(conn)
}

pub fn change_operator_pin(
    conn: &mut Connection,
    operator_id: &str,
    current_pin: &str,
    new_pin: &str,
) -> Result<(), String> {
    verify_operator_secret(conn, operator_id, current_pin)?;
    let validated = validate_pin_or_password(new_pin)?;
    let salt = generate_salt_hex();
    let hash = hash_pin_pbkdf2(&validated, &salt);
    let now = Utc::now().to_rfc3339();

    conn.execute(
        "UPDATE local_operators SET pin_salt = ?1, pin_hash = ?2, updated_at = ?3 WHERE id = ?4 AND is_active = 1",
        params![salt, hash, now, operator_id],
    )
    .map_err(|e| format!("Failed to update PIN: {e}"))?;

    Ok(())
}

pub fn delete_local_operator(
    conn: &mut Connection,
    owner_pin: &str,
    operator_id: &str,
) -> Result<LocalAuthStatus, String> {
    verify_any_owner_secret(conn, owner_pin)?;

    let role: Option<String> = conn
        .query_row(
            "SELECT role FROM local_operators WHERE id = ?1 AND is_active = 1",
            [operator_id],
            |r| r.get(0),
        )
        .optional()
        .map_err(|e| format!("Failed to inspect operator role: {e}"))?;

    let target_role = role.ok_or_else(|| "Operator not found.".to_string())?;
    if target_role == "OWNER" {
        let owner_count: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM local_operators WHERE role = 'OWNER' AND is_active = 1",
                [],
                |r| r.get(0),
            )
            .map_err(|e| format!("Failed to count owner operators: {e}"))?;
        if owner_count <= 1 {
            return Err("Cannot remove the primary Owner profile while App Lock is active.".to_string());
        }
    }

    conn.execute(
        "UPDATE local_operators SET is_active = 0, updated_at = ?1 WHERE id = ?2",
        params![Utc::now().to_rfc3339(), operator_id],
    )
    .map_err(|e| format!("Failed to remove operator: {e}"))?;

    get_auth_status(conn)
}

// ==============================================================================
// Tauri IPC Commands
// ==============================================================================

#[tauri::command]
pub fn auth_get_status(state: State<'_, DbState>) -> Result<LocalAuthStatus, String> {
    let conn = state.conn.lock().map_err(|_| "Database lock poisoned.".to_string())?;
    get_auth_status(&conn)
}

#[tauri::command]
pub fn auth_enable_lock(
    state: State<'_, DbState>,
    display_name: String,
    pin_or_password: String,
) -> Result<LocalAuthStatus, String> {
    let mut conn = state.conn.lock().map_err(|_| "Database lock poisoned.".to_string())?;
    enable_app_lock(&mut conn, &display_name, &pin_or_password)
}

#[tauri::command]
pub fn auth_disable_lock(
    state: State<'_, DbState>,
    owner_pin: String,
) -> Result<LocalAuthStatus, String> {
    let mut conn = state.conn.lock().map_err(|_| "Database lock poisoned.".to_string())?;
    disable_app_lock(&mut conn, &owner_pin)
}

#[tauri::command]
pub fn auth_verify_unlock(
    state: State<'_, DbState>,
    operator_id: Option<String>,
    pin_or_password: String,
) -> Result<LocalOperatorInfo, String> {
    let conn = state.conn.lock().map_err(|_| "Database lock poisoned.".to_string())?;
    verify_unlock(&conn, operator_id, &pin_or_password)
}

#[tauri::command]
pub fn auth_create_operator(
    state: State<'_, DbState>,
    owner_pin: String,
    display_name: String,
    role: String,
    pin_or_password: String,
) -> Result<LocalAuthStatus, String> {
    let mut conn = state.conn.lock().map_err(|_| "Database lock poisoned.".to_string())?;
    create_local_operator(&mut conn, &owner_pin, &display_name, &role, &pin_or_password)
}

#[tauri::command]
pub fn auth_change_pin(
    state: State<'_, DbState>,
    operator_id: String,
    current_pin: String,
    new_pin: String,
) -> Result<(), String> {
    let mut conn = state.conn.lock().map_err(|_| "Database lock poisoned.".to_string())?;
    change_operator_pin(&mut conn, &operator_id, &current_pin, &new_pin)
}

#[tauri::command]
pub fn auth_delete_operator(
    state: State<'_, DbState>,
    owner_pin: String,
    operator_id: String,
) -> Result<LocalAuthStatus, String> {
    let mut conn = state.conn.lock().map_err(|_| "Database lock poisoned.".to_string())?;
    delete_local_operator(&mut conn, &owner_pin, &operator_id)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::open_in_memory;

    #[test]
    fn app_lock_hashes_pin_and_rejects_plaintext_or_wrong_pin() {
        let mut conn = open_in_memory().unwrap();
        let initial = get_auth_status(&conn).unwrap();
        assert!(!initial.app_lock_enabled);
        assert!(!initial.has_owner);

        // Too-short PIN is rejected
        assert!(enable_app_lock(&mut conn, "Shop Owner", "12").is_err());

        let enabled = enable_app_lock(&mut conn, "Shayona Owner", "4829").unwrap();
        assert!(enabled.app_lock_enabled);
        assert!(enabled.has_owner);
        assert_eq!(enabled.operators.len(), 1);
        let owner_id = enabled.operators[0].id.clone();

        // Confirm stored row is salted PBKDF2 hash, NEVER plaintext
        let (salt, hash): (String, String) = conn
            .query_row(
                "SELECT pin_salt, pin_hash FROM local_operators WHERE id = ?1",
                [&owner_id],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .unwrap();
        assert!(!salt.is_empty());
        assert_ne!(hash, "4829");
        assert_eq!(hash.len(), 64);

        // Wrong PIN rejected, valid PIN accepted
        assert!(verify_unlock(&conn, Some(owner_id.clone()), "0000").is_err());
        let verified = verify_unlock(&conn, Some(owner_id.clone()), "4829").unwrap();
        assert_eq!(verified.display_name, "Shayona Owner");

        // Add staff operator gated on Owner PIN
        assert!(create_local_operator(&mut conn, "0000", "Counter Staff", "STAFF", "1122").is_err());
        let with_staff =
            create_local_operator(&mut conn, "4829", "Counter Staff", "STAFF", "1122").unwrap();
        assert_eq!(with_staff.operators.len(), 2);

        // Staff PIN works for staff operator
        let staff = with_staff.operators.iter().find(|o| o.role == "STAFF").unwrap();
        assert!(verify_unlock(&conn, Some(staff.id.clone()), "1122").is_ok());

        // Cannot delete last owner
        assert!(delete_local_operator(&mut conn, "4829", &owner_id).is_err());
        // Can remove staff
        let after_del = delete_local_operator(&mut conn, "4829", &staff.id).unwrap();
        assert_eq!(after_del.operators.len(), 1);

        // Disabling requires valid owner PIN
        assert!(disable_app_lock(&mut conn, "0000").is_err());
        let disabled = disable_app_lock(&mut conn, "4829").unwrap();
        assert!(!disabled.app_lock_enabled);
    }

    #[test]
    fn pin_attempt_rate_limiting_locks_after_five_failures() {
        let mut conn = open_in_memory().unwrap();
        let enabled = enable_app_lock(&mut conn, "Shop Owner", "4829").unwrap();
        let owner_id = enabled.operators[0].id.clone();

        for _ in 0..4 {
            let err = verify_unlock(&conn, Some(owner_id.clone()), "0000").unwrap_err();
            assert_eq!(err, "Invalid PIN or password.");
        }

        // 5th consecutive failure triggers 30s cooldown
        let locked_err = verify_unlock(&conn, Some(owner_id.clone()), "0000").unwrap_err();
        assert!(locked_err.contains("Too many failed PIN attempts"));

        // Even valid PIN is blocked while cooldown is active
        let still_locked = verify_unlock(&conn, Some(owner_id), "4829").unwrap_err();
        assert!(still_locked.contains("Too many failed PIN attempts"));
    }
}
