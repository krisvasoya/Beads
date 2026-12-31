//! Offline A4 PDF export for customer invoices and Windows file-clipboard preparation
//! so shop owners can attach and send the generated invoice PDF directly inside WhatsApp.

use std::fs;
use std::path::{Path, PathBuf};
use uuid::Uuid;

pub fn resolve_invoices_export_dir() -> PathBuf {
    #[cfg(target_os = "windows")]
    {
        if let Ok(profile) = std::env::var("USERPROFILE") {
            let trimmed = profile.trim();
            if !trimmed.is_empty() {
                return PathBuf::from(trimmed)
                    .join("Documents")
                    .join("Shayona Invoices");
            }
        }
        if let Ok(local) = std::env::var("LOCALAPPDATA") {
            let trimmed = local.trim();
            if !trimmed.is_empty() {
                return PathBuf::from(trimmed)
                    .join("ShayonaEnterprise")
                    .join("Invoices");
            }
        }
    }

    if let Ok(home) = std::env::var("HOME") {
        let trimmed = home.trim();
        if !trimmed.is_empty() {
            return PathBuf::from(trimmed)
                .join("Documents")
                .join("Shayona Invoices");
        }
    }

    std::env::temp_dir().join("Shayona Invoices")
}

pub fn sanitize_invoice_filename(invoice_number: &str, party_name: &str) -> String {
    let clean = |input: &str| -> String {
        let mapped: String = input
            .trim()
            .chars()
            .map(|c| {
                if c.is_ascii_alphanumeric() || c == '-' || c == '_' {
                    c
                } else {
                    '_'
                }
            })
            .collect();
        mapped
            .split('_')
            .filter(|part| !part.is_empty())
            .collect::<Vec<_>>()
            .join("_")
    };

    let inv = clean(invoice_number);
    let party = clean(party_name);
    let inv_part = if inv.is_empty() {
        "INVOICE".to_string()
    } else {
        inv.chars().take(40).collect()
    };
    let party_part: String = party.chars().take(40).collect();

    if party_part.is_empty() {
        format!("{inv_part}.pdf")
    } else {
        format!("{inv_part}_{party_part}.pdf")
    }
}

pub fn validate_invoice_html(html: &str) -> Result<(), String> {
    if html.trim().is_empty() || html.len() > 1_048_576 {
        return Err("Invoice HTML payload is empty or too large.".to_string());
    }
    let lower = html.to_ascii_lowercase();
    if lower.contains("<script") {
        return Err("Active scripts are not permitted inside invoice PDF markup.".to_string());
    }
    Ok(())
}

#[cfg(target_os = "windows")]
fn find_chromium_pdf_binary() -> Option<PathBuf> {
    let mut candidates: Vec<PathBuf> = Vec::new();
    for env_key in ["ProgramFiles(x86)", "ProgramFiles", "LOCALAPPDATA"] {
        if let Ok(base) = std::env::var(env_key) {
            let root = PathBuf::from(base);
            candidates.push(root.join("Microsoft/Edge/Application/msedge.exe"));
            candidates.push(root.join("Google/Chrome/Application/chrome.exe"));
        }
    }
    candidates.into_iter().find(|p| p.is_file())
}

#[cfg(not(target_os = "windows"))]
fn find_chromium_pdf_binary() -> Option<PathBuf> {
    for candidate in [
        "/usr/bin/google-chrome",
        "/usr/bin/chromium",
        "/usr/bin/chromium-browser",
        "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
        "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    ] {
        let p = PathBuf::from(candidate);
        if p.is_file() {
            return Some(p);
        }
    }
    None
}

#[cfg(target_os = "windows")]
fn copy_file_to_windows_clipboard(pdf_path: &Path) -> Result<(), String> {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;

    let path_str = pdf_path
        .to_str()
        .ok_or_else(|| "Invalid non-UTF8 PDF path for clipboard copy.".to_string())?;

    let status = std::process::Command::new("powershell")
        .args([
            "-NoProfile",
            "-NonInteractive",
            "-Sta",
            "-WindowStyle",
            "Hidden",
            "-Command",
            "Add-Type -AssemblyName System.Windows.Forms; $col = New-Object System.Collections.Specialized.StringCollection; $null = $col.Add($env:SHAYONA_PDF_PATH); [System.Windows.Forms.Clipboard]::SetFileDropList($col)",
        ])
        .env("SHAYONA_PDF_PATH", path_str)
        .creation_flags(CREATE_NO_WINDOW)
        .status()
        .map_err(|e| format!("Failed to invoke clipboard helper: {e}"))?;

    if !status.success() {
        return Err("Could not copy generated PDF file onto the Windows clipboard.".to_string());
    }
    Ok(())
}

#[cfg(not(target_os = "windows"))]
fn copy_file_to_windows_clipboard(_pdf_path: &Path) -> Result<(), String> {
    Ok(())
}

fn validate_existing_export_pdf(pdf_path: &str) -> Result<PathBuf, String> {
    let candidate = Path::new(pdf_path);
    let export_dir = resolve_invoices_export_dir();

    let canon_dir = fs::canonicalize(&export_dir)
        .map_err(|_| "Invoice export directory does not exist.".to_string())?;
    let canon_file = fs::canonicalize(candidate)
        .map_err(|_| "Invoice PDF file could not be found.".to_string())?;

    if !canon_file.starts_with(&canon_dir)
        || canon_file
            .extension()
            .and_then(|e| e.to_str())
            .map(|e| !e.eq_ignore_ascii_case("pdf"))
            .unwrap_or(true)
    {
        return Err("Access denied: path must point to a PDF inside Shayona Invoices.".to_string());
    }

    Ok(canon_file)
}

pub fn export_invoice_html_to_pdf_impl(
    invoice_number: &str,
    party_name: &str,
    html: &str,
    copy_to_clipboard: bool,
) -> Result<String, String> {
    validate_invoice_html(html)?;

    let export_dir = resolve_invoices_export_dir();
    fs::create_dir_all(&export_dir)
        .map_err(|e| format!("Failed to create invoice export folder: {e}"))?;

    let filename = sanitize_invoice_filename(invoice_number, party_name);
    let pdf_path = export_dir.join(filename);

    let run_id = Uuid::new_v4().to_string();
    let temp_html = std::env::temp_dir().join(format!("shayona_inv_{run_id}.html"));
    let temp_profile = std::env::temp_dir().join(format!("shayona_pdf_prof_{run_id}"));

    fs::write(&temp_html, html.as_bytes())
        .map_err(|e| format!("Failed to write temporary invoice markup: {e}"))?;

    let browser = find_chromium_pdf_binary().ok_or_else(|| {
        let _ = fs::remove_file(&temp_html);
        "Microsoft Edge or Chrome was not found on this PC to render invoice PDF.".to_string()
    })?;

    let pdf_arg = format!("--print-to-pdf={}", pdf_path.display());
    let profile_arg = format!("--user-data-dir={}", temp_profile.display());
    let html_arg = temp_html.to_string_lossy().to_string();

    let mut cmd = std::process::Command::new(&browser);
    cmd.args([
        "--headless=new",
        "--disable-gpu",
        "--no-first-run",
        "--no-default-browser-check",
        &profile_arg,
        "--no-pdf-header-footer",
        &pdf_arg,
        &html_arg,
    ]);

    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }

    let output = cmd.output();
    let _ = fs::remove_file(&temp_html);
    let _ = fs::remove_dir_all(&temp_profile);

    let output = output.map_err(|e| format!("Failed to launch PDF renderer: {e}"))?;
    if !output.status.success() {
        return Err(format!(
            "Invoice PDF rendering failed (exit status: {}).",
            output.status
        ));
    }

    let bytes = fs::read(&pdf_path)
        .map_err(|e| format!("Generated PDF could not be verified on disk: {e}"))?;
    if bytes.len() < 8 || &bytes[..5] != b"%PDF-" {
        return Err("Generated output is not a valid PDF file.".to_string());
    }

    if copy_to_clipboard {
        copy_file_to_windows_clipboard(&pdf_path)?;
    }

    Ok(pdf_path.to_string_lossy().to_string())
}

pub fn reveal_invoice_pdf_impl(pdf_path: &str) -> Result<(), String> {
    let canon_file = validate_existing_export_pdf(pdf_path)?;

    #[cfg(target_os = "windows")]
    {
        let select_arg = format!("/select,{}", canon_file.display());
        std::process::Command::new("explorer")
            .arg(select_arg)
            .spawn()
            .map_err(|e| format!("Failed to open File Explorer: {e}"))?;
        Ok(())
    }

    #[cfg(not(target_os = "windows"))]
    {
        let _ = canon_file;
        Ok(())
    }
}

pub fn open_invoice_pdf_impl(pdf_path: &str) -> Result<(), String> {
    let canon_file = validate_existing_export_pdf(pdf_path)?;

    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        let path_str = canon_file
            .to_str()
            .ok_or_else(|| "Invalid non-UTF8 PDF path.".to_string())?;

        std::process::Command::new("powershell")
            .args([
                "-NoProfile",
                "-NonInteractive",
                "-WindowStyle",
                "Hidden",
                "-Command",
                "Start-Process -FilePath $env:SHAYONA_OPEN_PDF",
            ])
            .env("SHAYONA_OPEN_PDF", path_str)
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .map_err(|e| format!("Failed to open PDF: {e}"))?;
        Ok(())
    }

    #[cfg(not(target_os = "windows"))]
    {
        let _ = canon_file;
        Ok(())
    }
}

pub fn copy_invoice_pdf_to_clipboard_impl(pdf_path: &str) -> Result<(), String> {
    let canon_file = validate_existing_export_pdf(pdf_path)?;
    copy_file_to_windows_clipboard(&canon_file)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sanitizes_invoice_pdf_filenames_safely() {
        assert_eq!(
            sanitize_invoice_filename("INV-0001", "Piyush Bhai"),
            "INV-0001_Piyush_Bhai.pdf"
        );
        assert_eq!(
            sanitize_invoice_filename("../bad/inv#2", "Shop/Owner\\Test"),
            "bad_inv_2_Shop_Owner_Test.pdf"
        );
    }

    #[test]
    fn validates_invoice_html_rejects_scripts_and_empty() {
        assert!(validate_invoice_html("").is_err());
        assert!(validate_invoice_html("<html><body><script>alert(1)</script></body></html>").is_err());
        assert!(validate_invoice_html("<!doctype html><html><body>INVOICE</body></html>").is_ok());
    }
}
