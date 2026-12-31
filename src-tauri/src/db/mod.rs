pub mod auth_local;
pub mod backup;
pub mod commands;
pub mod crypto_local;
pub mod ledger;
pub mod migrations;

use chrono::Utc;
use rusqlite::{params, Connection};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use uuid::Uuid;

pub const DEFAULT_LOCAL_USER_ID: &str = "local-owner-default";

pub struct DbState {
    pub conn: Arc<Mutex<Connection>>,
    pub db_path: PathBuf,
    pub default_backup_dir: PathBuf,
}

pub fn open_and_initialize_with_paths(
    db_path: &Path,
    default_backup_dir: &Path,
    legacy_db_path: Option<&Path>,
) -> Result<Connection, String> {
    if let Some(parent) = db_path.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| format!("Failed to create database directory: {e}"))?;
    }

    // Safely preserve any existing Phase 1-3 database at legacy path by copying to %LOCALAPPDATA%\ShayonaEnterprise\shayona.db
    backup::copy_legacy_db_if_present(db_path, legacy_db_path)?;

    // Take an automatic verified SQLite hot snapshot before upgrading an existing schema
    let pre_migration_snapshot =
        backup::create_pre_migration_snapshot_if_needed(db_path, default_backup_dir)?;

    let mut conn = Connection::open(db_path)
        .map_err(|e| format!("Failed to open SQLite database at {}: {e}", db_path.display()))?;

    conn.execute_batch(
        "
        PRAGMA foreign_keys = ON;
        PRAGMA journal_mode = WAL;
        PRAGMA synchronous = NORMAL;
        PRAGMA busy_timeout = 5000;
        ",
    )
    .map_err(|e| format!("Failed to configure SQLite PRAGMAs: {e}"))?;

    migrations::apply_migrations(&mut conn)?;

    if let Some((snapshot_path, from_version, file_size, sha256)) = pre_migration_snapshot {
        let _ = conn.execute(
            "INSERT INTO backup_history (id, backup_path, destination_type, trigger_type, format_version, file_size_bytes, sha256_hex, schema_version, verified, status, error_message, created_at)
             VALUES (?1, ?2, 'DEFAULT_DOCUMENTS', 'PRE_MIGRATION', 'sqlite-snapshot-v1', ?3, ?4, ?5, 1, 'VERIFIED', NULL, ?6)",
            params![
                Uuid::new_v4().to_string(),
                snapshot_path.to_string_lossy().to_string(),
                file_size as i64,
                sha256,
                from_version,
                Utc::now().to_rfc3339()
            ],
        );
    }

    // Verify database integrity at startup
    let integrity: String = conn
        .query_row("PRAGMA integrity_check(1)", [], |r| r.get(0))
        .map_err(|e| format!("Startup SQLite integrity check failed: {e}"))?;
    if !integrity.eq_ignore_ascii_case("ok") {
        return Err(format!(
            "Local SQLite database failed startup integrity check: {integrity}. Restore from a verified backup in Documents\\Shayona Backups."
        ));
    }

    // Trigger periodic 24h auto-backup if business records exist
    backup::maybe_run_periodic_auto_backup(&conn, default_backup_dir);

    Ok(conn)
}

pub fn open_and_initialize(db_path: &Path) -> Result<Connection, String> {
    let default_backup_dir = backup::resolve_default_backup_dir();
    open_and_initialize_with_paths(db_path, &default_backup_dir, None)
}

pub fn open_in_memory() -> Result<Connection, String> {
    let mut conn =
        Connection::open_in_memory().map_err(|e| format!("Failed to open in-memory SQLite: {e}"))?;
    conn.execute_batch("PRAGMA foreign_keys = ON;")
        .map_err(|e| format!("Failed to enable foreign keys: {e}"))?;
    migrations::apply_migrations(&mut conn)?;
    Ok(conn)
}
