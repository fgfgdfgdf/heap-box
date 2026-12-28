mod commands;

/// 启动应用。后续新增的原生命令统一注册到 `invoke_handler`。
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![commands::app_info, commands::list_ports])
        .run(tauri::generate_context!())
        .expect("heapbox failed to start");
}
