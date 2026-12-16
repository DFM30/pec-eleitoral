#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
use tauri::Manager;

// Only writes after a user-selected save dialog. The frontend cannot provide a path.
#[tauri::command]
async fn save_export(name: String, data: Vec<u8>) -> Result<bool, String> {
    if !matches!(name.as_str(), "pec-resultado.png" | "pec-resultado.pdf" | "pec-resultado.csv" | "pec-backup.pecbak" | "pec-config.json") || data.len() > 32 * 1024 * 1024 {
        return Err("Exportação inválida ou muito grande.".into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        let Some(path) = rfd::FileDialog::new().set_file_name(&name).save_file() else { return Ok(false); };
        std::fs::write(path, data).map_err(|e| format!("Falha ao salvar: {e}"))?;
        Ok(true)
    }).await.map_err(|e| e.to_string())?
}
fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            if let Some(w) = app.get_webview_window("main") { let _ = w.unminimize(); let _ = w.set_focus(); }
        }))
        .invoke_handler(tauri::generate_handler![save_export])
        .run(tauri::generate_context!())
        .expect("Falha ao iniciar PEC Eleitoral");
}
