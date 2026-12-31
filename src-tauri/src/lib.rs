pub mod db;
pub mod pdf_export;
pub mod sync;

use serde::Serialize;
use tauri::Manager;

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct AppRuntimeInfo {
    pub app_name: String,
    pub version: String,
    pub platform: String,
    pub arch: String,
    pub is_tauri: bool,
}

pub fn build_runtime_info() -> AppRuntimeInfo {
    AppRuntimeInfo {
        app_name: "Shayona Enterprise".to_string(),
        version: env!("CARGO_PKG_VERSION").to_string(),
        platform: std::env::consts::OS.to_string(),
        arch: std::env::consts::ARCH.to_string(),
        is_tauri: true,
    }
}

#[tauri::command]
fn get_app_runtime_info() -> AppRuntimeInfo {
    build_runtime_info()
}

pub fn validate_whatsapp_url(url: &str) -> Result<(), String> {
    if url.is_empty() || url.len() > 8000 {
        return Err("Invalid WhatsApp share URL length.".to_string());
    }
    if url.chars().any(|c| c == '\r' || c == '\n' || c == '\0') {
        return Err("WhatsApp share URL contains invalid control characters.".to_string());
    }
    if !(url.starts_with("https://wa.me/")
        || url.starts_with("https://api.whatsapp.com/send?")
        || url.starts_with("whatsapp://"))
    {
        return Err("Only official WhatsApp links are permitted.".to_string());
    }
    Ok(())
}

#[tauri::command]
fn open_whatsapp_url(url: String, fallback_url: Option<String>) -> Result<(), String> {
    validate_whatsapp_url(&url)?;
    if let Some(ref fb) = fallback_url {
        validate_whatsapp_url(fb)?;
    }

    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        let run_launch = |target: &str| -> Result<(), String> {
            let status = std::process::Command::new("powershell")
                .args([
                    "-NoProfile",
                    "-NonInteractive",
                    "-WindowStyle",
                    "Hidden",
                    "-Command",
                    "Start-Process -FilePath $env:SHAYONA_WA_URL",
                ])
                .env("SHAYONA_WA_URL", target)
                .creation_flags(CREATE_NO_WINDOW)
                .status()
                .map_err(|e| format!("Failed to launch WhatsApp: {e}"))?;
            if status.success() {
                Ok(())
            } else {
                Err("Could not launch URL handler.".to_string())
            }
        };

        if run_launch(&url).is_err() {
            if let Some(fb) = fallback_url {
                run_launch(&fb)?;
            } else {
                return Err("Failed to open WhatsApp on this Windows PC.".to_string());
            }
        }
        Ok(())
    }

    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .arg(&url)
            .spawn()
            .map_err(|e| format!("Failed to open WhatsApp: {e}"))?;
        Ok(())
    }

    #[cfg(all(unix, not(target_os = "macos")))]
    {
        std::process::Command::new("xdg-open")
            .arg(&url)
            .spawn()
            .map_err(|e| format!("Failed to open WhatsApp: {e}"))?;
        Ok(())
    }
}

#[tauri::command]
fn export_invoice_html_to_pdf(
    invoice_number: String,
    party_name: String,
    html: String,
    copy_file_to_clipboard: bool,
) -> Result<String, String> {
    pdf_export::export_invoice_html_to_pdf_impl(
        &invoice_number,
        &party_name,
        &html,
        copy_file_to_clipboard,
    )
}

#[tauri::command]
fn reveal_invoice_pdf(pdf_path: String) -> Result<(), String> {
    pdf_export::reveal_invoice_pdf_impl(&pdf_path)
}

#[tauri::command]
fn open_invoice_pdf(pdf_path: String) -> Result<(), String> {
    pdf_export::open_invoice_pdf_impl(&pdf_path)
}

#[tauri::command]
fn copy_invoice_pdf_to_clipboard(pdf_path: String) -> Result<(), String> {
    pdf_export::copy_invoice_pdf_to_clipboard_impl(&pdf_path)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            let db_path = db::backup::resolve_primary_db_path()?;
            let default_backup_dir = db::backup::resolve_default_backup_dir();
            let legacy_db_path = app
                .path()
                .app_local_data_dir()
                .ok()
                .map(|dir| dir.join("shayona.db"));
            let conn = db::open_and_initialize_with_paths(
                &db_path,
                &default_backup_dir,
                legacy_db_path.as_deref(),
            )?;
            let conn_arc = std::sync::Arc::new(std::sync::Mutex::new(conn));
            sync::server::spawn_sync_server(
                app.handle().clone(),
                std::sync::Arc::clone(&conn_arc),
            );
            app.manage(db::DbState {
                conn: conn_arc,
                db_path,
                default_backup_dir,
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_app_runtime_info,
            open_whatsapp_url,
            export_invoice_html_to_pdf,
            reveal_invoice_pdf,
            open_invoice_pdf,
            copy_invoice_pdf_to_clipboard,
            db::commands::db_get_status,
            db::commands::db_get_profile,
            db::commands::db_update_profile,
            db::commands::db_list_customers,
            db::commands::db_get_customer_detail,
            db::commands::db_create_customer,
            db::commands::db_update_customer,
            db::commands::db_delete_customer,
            db::commands::db_list_products,
            db::commands::db_create_product,
            db::commands::db_update_product,
            db::commands::db_delete_product,
            db::commands::db_get_next_invoice_number,
            db::commands::db_create_invoice,
            db::commands::db_get_invoice_detail,
            db::commands::db_get_preference,
            db::commands::db_set_preference,
            db::ledger::db_list_invoices,
            db::ledger::db_list_buyers,
            db::ledger::db_get_buyer_detail,
            db::ledger::db_create_buyer,
            db::ledger::db_update_buyer,
            db::ledger::db_delete_buyer,
            db::ledger::db_record_payment,
            db::ledger::db_list_expenses,
            db::ledger::db_create_expense,
            db::ledger::db_update_expense,
            db::ledger::db_delete_expense,
            db::ledger::db_get_dashboard_summary,
            db::auth_local::auth_get_status,
            db::auth_local::auth_enable_lock,
            db::auth_local::auth_disable_lock,
            db::auth_local::auth_verify_unlock,
            db::auth_local::auth_create_operator,
            db::auth_local::auth_change_pin,
            db::auth_local::auth_delete_operator,
            db::backup::backup_get_status,
            db::backup::backup_list_destinations,
            db::backup::backup_list_history,
            db::backup::backup_scan_available,
            db::backup::backup_create,
            db::backup::backup_inspect_file,
            db::backup::backup_inspect_content,
            db::backup::backup_restore_file,
            db::backup::backup_restore_content,
            sync::sync_get_status,
            sync::sync_set_enabled,
            sync::sync_pair_new_device,
            sync::sync_revoke_device,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Shayona Desktop");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn runtime_info_has_expected_metadata() {
        let info = build_runtime_info();
        assert_eq!(info.app_name, "Shayona Enterprise");
        assert_eq!(info.version, env!("CARGO_PKG_VERSION"));
        assert!(info.is_tauri);
        assert!(!info.platform.is_empty());
        assert!(!info.arch.is_empty());
    }

    #[test]
    fn validate_whatsapp_url_allows_only_official_https_links() {
        assert!(validate_whatsapp_url("https://wa.me/919898967433?text=Hello%20Bill").is_ok());
        assert!(validate_whatsapp_url("https://wa.me/?text=Hello").is_ok());
        assert!(validate_whatsapp_url("whatsapp://send?phone=919898967433").is_ok());
        assert!(validate_whatsapp_url("http://wa.me/919898967433").is_err());
        assert!(validate_whatsapp_url("file:///C:/Windows/System32/calc.exe").is_err());
        assert!(validate_whatsapp_url("https://example.com/?x=1").is_err());
        assert!(validate_whatsapp_url("https://wa.me/919898967433\ncalc.exe").is_err());
    }
}
