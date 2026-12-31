use serde::Serialize;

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
        app_name: "Shayona Desktop".to_string(),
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

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![get_app_runtime_info])
        .run(tauri::generate_context!())
        .expect("error while running Shayona Desktop");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn runtime_info_has_expected_metadata() {
        let info = build_runtime_info();
        assert_eq!(info.app_name, "Shayona Desktop");
        assert_eq!(info.version, env!("CARGO_PKG_VERSION"));
        assert!(info.is_tauri);
        assert!(!info.platform.is_empty());
        assert!(!info.arch.is_empty());
    }
}
